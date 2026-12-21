import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { kiRateLimitPruefen } from '@/lib/rate-limit';
import { dateiLaden, dateiLoeschen } from '@/lib/anhang-storage';
import { LV_MAX_BYTES, lvPfadGehoertZu } from '@/lib/lv-upload';
import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch';
import { versucheDirektenPdfText } from '@/lib/grundriss-parsing';
import { parseGaebPositions } from '@/lib/gaeb';
import {
  leseLb, lbTypVonName, blockAusPdfText, bloeckeAusBlaettern, bloeckeAusGaebPositionen, type LbTextBlock,
} from '@/lib/lb-einlesen';
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { erkenneSprache, positionenAusFranzoesisch, type LvSprache } from '@/lib/lb-franzoesisch'
import { uebersetzePositionen } from '@/lib/lb-uebersetzen'
import { kiGuard } from '@/lib/ki-schalter'

// ============================================================
// SCAFFOLD OS – LV hochladen und auslesen
// POST multipart (file) oder JSON { pfad, name } (große Datei, vorher direkt hochgeladen) → { typ, ergebnis }. Nichts bleibt gespeichert.
// PDF: Text direkt (ohne KI); nur bei Scans OCR (Mistral, wie bei der Grundriss-Analyse).
// GAEB X83/X84: Positionen aus der Datei. Excel: Zellen.
// Gelesen wird nur, was wörtlich im Text steht (lib/lb-einlesen.ts) – die KI liest nur Text (OCR), sie entscheidet nichts.
// ============================================================

export const maxDuration = 60;
const MAX_BYTES = LV_MAX_BYTES;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: 'Nicht eingeloggt' }, { status: 401 });
    const kiAus = await kiGuard();
    if (kiAus) return kiAus;

    // Kleine Dateien kommen als Formular, große (über 4 MB) lädt der Browser direkt in den Speicher und nennt hier nur den Pfad.
    let dateiname = '';
    let puffer: Buffer;
    let tempPfad: string | null = null;
    if ((req.headers.get('content-type') || '').includes('application/json')) {
      const b = await req.json().catch(() => ({})) as { pfad?: unknown; name?: unknown };
      const pfad = typeof b.pfad === 'string' ? b.pfad : '';
      if (!lvPfadGehoertZu(user.id, pfad)) {
        return NextResponse.json({ success: false, error: 'Ungültiger Dateipfad.' }, { status: 400 });
      }
      tempPfad = pfad;
      dateiname = typeof b.name === 'string' && b.name ? b.name : pfad.split('/').pop() || '';
      try { puffer = await dateiLaden(pfad, MAX_BYTES); }
      catch { await dateiLoeschen(pfad); return NextResponse.json({ success: false, error: 'Die hochgeladene Datei wurde nicht gefunden oder ist zu groß (max. 15 MB).' }, { status: 400 }); }
    } else {
      const form = await req.formData();
      const datei = form.get('file');
      if (!(datei instanceof File)) return NextResponse.json({ success: false, error: 'Keine Datei übergeben.' }, { status: 400 });
      if (datei.size > MAX_BYTES) return NextResponse.json({ success: false, error: 'Datei zu groß (max. 15 MB).' }, { status: 400 });
      dateiname = datei.name;
      puffer = Buffer.from(await datei.arrayBuffer());
    }
    try {
    const typ = lbTypVonName(dateiname);
    if (typ === 'unbekannt') {
      return NextResponse.json({ success: false, error: 'Dateityp nicht unterstützt. Erlaubt: PDF, GAEB (X83/X84/XML), Excel (xlsx).' }, { status: 400 });
    }
    let bloecke: LbTextBlock[] = [];
    let quelle = '';
    let gaebPositionen: { oz: string; menge: number; einheit: string; text: string; lvPreis: number | null }[] | undefined;

    if (typ === 'pdf') {
      const text = await versucheDirektenPdfText(puffer);
      if (text) {
        bloecke = blockAusPdfText(text, dateiname);
        quelle = 'PDF-Text direkt gelesen (ohne KI)';
      } else {
        const apiKey = kiApiKey();
        if (!apiKey) {
          return NextResponse.json({ success: false, error: 'Das PDF ist ein Scan ohne Text. Für die Texterkennung fehlt KI_API_KEY (Vercel → Environment Variables).' }, { status: 400 });
        }
        const rl = await kiRateLimitPruefen(req, user.id);
        if (!rl.ok) return rl.response;
        const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1';
        const res = await kiFetchMitRetry(`${baseUrl}/ocr`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: kiModell('KI_OCR_MODEL', 'mistral-ocr-latest'),
            document: { type: 'document_url', document_url: `data:application/pdf;base64,${puffer.toString('base64')}` },
          }),
        });
        if (!res.ok) {
          const t = await res.text();
          return NextResponse.json({ success: false, error: res.status === 429 || res.status === 503 ? KI_UEBERLASTET_MELDUNG : `Texterkennung fehlgeschlagen (${res.status}): ${t.slice(0, 150)}` }, { status: 502 });
        }
        const j = await res.json();
        const seiten: string[] = (j.pages || []).map((p: { markdown?: string }) => p.markdown || '').filter(Boolean);
        if (!seiten.length) return NextResponse.json({ success: false, error: 'Im Scan wurde kein Text erkannt.' }, { status: 422 });
        bloecke = seiten.map((t, i) => ({ text: t, fundstelle: `${dateiname}, Seite ${i + 1} (Texterkennung)` }));
        quelle = 'Scan per Texterkennung gelesen – bitte Werte besonders genau prüfen';
      }
    } else if (typ === 'gaeb') {
      const xml = puffer.toString('utf8');
      const pos = parseGaebPositions(xml);
      if (!pos.length) return NextResponse.json({ success: false, error: 'In der GAEB-Datei wurden keine Positionen gefunden.' }, { status: 422 });
      bloecke = bloeckeAusGaebPositionen(pos, dateiname);
      gaebPositionen = pos;
      quelle = `GAEB-Datei, ${pos.length} Positionen`;
    } else {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(puffer, { type: 'buffer' });
      const blaetter = wb.SheetNames.map((name) => ({
        name,
        zeilen: XLSX.utils.sheet_to_json<(string | number | null)[]>(wb.Sheets[name], { header: 1, blankrows: false, defval: null }),
      }));
      bloecke = bloeckeAusBlaettern(blaetter);
      quelle = `Excel, ${blaetter.length} Blatt/Blätter`;
    }

    if (!bloecke.length) return NextResponse.json({ success: false, error: 'Es wurde kein lesbarer Text gefunden.' }, { status: 422 });
    const ergebnis = leseLb(bloecke, { gaebPositionen, dateiname });
    // Fremdsprachige Ausschreibung (z. B. Luxemburg): Positionen aus dem französischen Bordereau lesen und Titel ins Deutsche übersetzen.
    // Das Original bleibt bei jeder Position erhalten; nur lesen, nichts erfinden.
    let sprache: LvSprache = 'de';
    let hinweis: string | undefined;
    if (typ !== 'gaeb') {
      sprache = erkenneSprache(bloecke.map((b) => b.text).join('\n'));
      if (sprache === 'fr') {
        const fr = positionenAusFranzoesisch(bloecke);
        if (fr.length && ergebnis.positionen.length === 0) {
          const rl = await kiRateLimitPruefen(req, user.id);
          if (!rl.ok) return rl.response;
          const ue = await uebersetzePositionen(fr.map((p) => ({ nr: p.nr, text: p.text })), 'fr');
          ergebnis.positionen = fr.map((p, i) => {
            const t = ue.ok ? ue.ergebnis[i] : null;
            const titel = t?.uebersetzt ? t.text : p.text;
            return {
              ...p, textOriginal: p.text, uebersetzt: !!t?.uebersetzt, pruefen: ue.ok ? !!t?.pruefen : true,
              text: p.abschnitt ? `${titel}\n(${p.abschnitt})` : titel,
            };
          });
          hinweis = ue.ok
            ? 'Französische Ausschreibung: Positionstitel wurden ins Deutsche übersetzt, das Original bleibt bei jeder Position erhalten. Bitte die Übersetzung prüfen.'
            : `Französische Ausschreibung: Positionen gelesen, aber nicht übersetzt (${ue.fehler}). Die Titel stehen im Original.`;
        } else if (!fr.length) {
          hinweis = 'Die Ausschreibung ist auf Französisch. Positionen mit Menge konnten nicht erkannt werden (anderes Format).';
        }
      }
    }
    return NextResponse.json({ success: true, typ, quelle, sprache, hinweis, ergebnis });
    } finally {
      if (tempPfad) await dateiLoeschen(tempPfad);
    }
  } catch (e) {
    return serverErrorResponse(e);
  }
}
