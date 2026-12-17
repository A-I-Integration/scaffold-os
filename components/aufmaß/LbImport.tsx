'use client';

import { useState } from 'react';
import DateiDrop from '@/components/DateiDrop';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { LV_DIREKT_AB_BYTES, LV_MAX_BYTES } from '@/lib/lv-upload';
import type { LbErgebnis, LbFund } from '@/lib/lb-einlesen';
import { bereinigeLvPositionen, type LvPosition } from '@/lib/lv-preise';
import { aufmassZuCad, CAD_UEBERNAHME_KEY } from '@/lib/cad/aufmass-zu-cad';


// ============================================================
// SCAFFOLD OS – LV (Leistungsverzeichnis) hochladen
// Datei → /api/lb-einlesen → Vorschau mit Fundstelle → Nutzer wählt aus →
// Übernahme in Aufmaß (Schritt 2) und/oder direkt ins CAD.
// Nur wörtlich im LV stehende Werte; gerechnete Werte sind nicht vorausgewählt.
// ============================================================

const SCHRITT2_FELDER = ['laenge', 'breite', 'hoehe', 'traufhoehe', 'dachform'] as const;

function lies(key: string): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; }
}

export default function LbImport({ onKlassen, onLvPositionen }: { onKlassen?: (k: { lastklasse?: number; breitenklasse?: string }) => void; onLvPositionen?: (p: LvPosition[]) => void }) {
  const router = useRouter();
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [quelle, setQuelle] = useState('');
  const [spracheHinweis, setSpracheHinweis] = useState('');
  const [erg, setErg] = useState<LbErgebnis | null>(null);
  const [funde, setFunde] = useState<LbFund[]>([]);
  const [an, setAn] = useState<Record<number, boolean>>({});
  const [hinweis, setHinweis] = useState<string | null>(null);

  async function hochladen(e: React.ChangeEvent<HTMLInputElement>) {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei) return;
    await lvLesen(datei);
  }
  async function lvLesen(datei: File) {
    setLaedt(true); setFehler(null); setErg(null); setHinweis(null); setSpracheHinweis('');
    try {
      let res: Response;
      if (datei.size > LV_DIREKT_AB_BYTES) {
        // Große Datei: direkt in den privaten Speicher hochladen (der Hoster nimmt pro Anfrage nur ca. 4,5 MB), der Server liest sie dort.
        if (datei.size > LV_MAX_BYTES) throw new Error(`Die Datei ist ${(datei.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB groß. Möglich sind höchstens 15 MB. Bitte das PDF verkleinern (nur die Seiten mit dem Leistungsverzeichnis) oder als GAEB-Datei bzw. Excel hochladen.`);
        const vor = await fetch('/api/lb-einlesen/vorbereiten', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: datei.name, size: datei.size }) });
        const vj = await vor.json().catch(() => null);
        if (!vj?.success) throw new Error(vj?.error || 'Der Upload konnte nicht vorbereitet werden.');
        const { error: upErr } = await createClient().storage.from(vj.bucket).uploadToSignedUrl(vj.pfad, vj.token, datei, { contentType: vj.mime });
        if (upErr) throw new Error('Hochladen fehlgeschlagen: ' + upErr.message);
        res = await fetch('/api/lb-einlesen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad: vj.pfad, name: datei.name }) });
      } else {
        const fd = new FormData();
        fd.append('file', datei);
        res = await fetch('/api/lb-einlesen', { method: 'POST', body: fd });
      }
      if (res.status === 413) throw new Error('Die Datei ist zu groß für den Upload. Bitte als GAEB-Datei oder Excel hochladen oder das PDF verkleinern.');
      const j = await res.json().catch(() => null);
      if (!j) throw new Error(`Der Server hat nicht lesbar geantwortet (Status ${res.status}). Bitte später erneut versuchen.`);
      if (!res.ok || !j.success) throw new Error(j.error || 'Auslesen fehlgeschlagen');
      const r: LbErgebnis = j.ergebnis;
      setErg(r); setQuelle(j.quelle); setSpracheHinweis(typeof j.hinweis === 'string' ? j.hinweis : ''); setFunde(r.funde);
      setAn(Object.fromEntries(r.funde.map((f, i) => [i, !f.abgeleitet])));
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Auslesen fehlgeschlagen');
    } finally { setLaedt(false); }
  }

  function waehleUneindeutig(label: string, anzeige: string, feldVonLabel: string) {
    // Nutzer entscheidet sich für einen der widersprüchlichen Werte
    const feld = feldVonLabel as LbFund['feld'];
    const zahlen = parseFloat(anzeige.replace(/\./g, '').replace(',', '.'));
    const wert: number | string = ['lastklasse'].includes(feld) ? Number(anzeige.replace(/\D/g, '')) : Number.isFinite(zahlen) && !/^W\d/i.test(anzeige) && feld !== 'dachform' ? zahlen : anzeige;
    setFunde((alt) => [...alt, { feld, label, wert, anzeige, fundstelle: 'vom Nutzer gewählt (LV nennt mehrere Werte)', zitat: '' }]);
    setAn((a) => ({ ...a, [funde.length]: true }));
    setErg((e) => (e ? { ...e, uneindeutig: e.uneindeutig.filter((u) => u.label !== label) } : e));
  }

  const FELD_VON_LABEL: Record<string, string> = {
    'Lastklasse': 'lastklasse', 'Breitenklasse': 'breitenklasse', 'Höhe (Gerüst/Gebäude)': 'hoehe', 'Traufhöhe': 'traufhoehe',
    'Länge (Fassade/Gerüst)': 'laenge', 'Breite/Tiefe des Gebäudes': 'breite', 'Dachform': 'dachform',
  };

  function gewaehlt(): LbFund[] { return funde.filter((_, i) => an[i]); }

  function inAufmassSchreiben(): Record<string, unknown> {
    const g = gewaehlt();
    const daten = lies('scaffold_grundriss_daten');
    const s1 = lies('scaffold_step1');
    for (const f of g) {
      if ((SCHRITT2_FELDER as readonly string[]).includes(f.feld)) daten[f.feld] = f.wert;
      if (f.feld === 'lastklasse') s1.lastklasse = f.wert;
      if (f.feld === 'breitenklasse') s1.breitenklasse = f.wert;
    }
    localStorage.setItem('scaffold_grundriss_daten', JSON.stringify(daten));
    localStorage.setItem('scaffold_step1', JSON.stringify(s1));
    localStorage.setItem('scaffold_grundriss_fresh', '1');
    onKlassen?.({
      ...(typeof s1.lastklasse === 'number' && g.some((f) => f.feld === 'lastklasse') ? { lastklasse: s1.lastklasse } : {}),
      ...(typeof s1.breitenklasse === 'string' && g.some((f) => f.feld === 'breitenklasse') ? { breitenklasse: s1.breitenklasse } : {}),
    });
    return { ...daten, lastklasse: s1.lastklasse, breitenklasse: s1.breitenklasse };
  }

  function lvPreiseUebernehmen() {
    const pos = bereinigeLvPositionen(erg?.positionen.map((p) => ({ nr: p.nr, text: p.text, menge: p.menge, einheit: p.einheit, einzelpreis: p.einzelpreis ?? null })));
    const s1 = lies('scaffold_step1');
    s1.lvPositionen = pos;
    try { localStorage.setItem('scaffold_step1', JSON.stringify(s1)); } catch { /* ignore */ }
    onLvPositionen?.(pos);
    const mitPreis = pos.filter((p) => p.einzelpreis != null).length;
    setHinweis(`${pos.length} LV-Position(en) fürs Angebot übernommen, ${mitPreis} mit LV-Preis. Im Angebot (Schritt 6) gelten diese Preise; Positionen ohne Preis werden dort aus dem Lager kalkuliert und markiert.`);
  }

  function uebernehmen() {
    if (!gewaehlt().length) { setHinweis('Nichts ausgewählt.'); return; }
    inAufmassSchreiben();
    setHinweis(`${gewaehlt().length} Wert(e) für den Aufmaß übernommen. In Schritt 2 stehen sie jetzt in den Feldern – bitte dort prüfen.`);
  }

  function imCadOeffnen() {
    if (!gewaehlt().length) { setHinweis('Nichts ausgewählt.'); return; }
    const s2 = inAufmassSchreiben();
    const r = aufmassZuCad({ step2: s2, step3: {}, kiResult: null, planImport: null });
    if (!r.ok || !r.building) {
      setHinweis(`Für das CAD fehlen noch: ${r.fehlend.join(', ')}. Die gefundenen Werte sind im Aufmaß übernommen – fehlende Maße bitte in Schritt 2 ergänzen (sie stehen nicht im LV und werden nicht geraten).`);
      return;
    }
    try {
      sessionStorage.setItem(CAD_UEBERNAHME_KEY, JSON.stringify({ building: r.building, systemId: r.systemId, hinweise: r.hinweise }));
    } catch { setHinweis('Browser-Speicher gesperrt – CAD konnte nicht vorbereitet werden.'); return; }
    router.push('/cad?aus=aufmass');
  }

  return (
    <div className="rounded-xl border border-black/10 p-6 bg-black/5">
      <h3 className="text-lg font-bold text-[#1d1d1f] mb-2">Leistungsverzeichnis (LV) einlesen</h3>
      <p className="text-sm text-[#86868b] mb-4">
        PDF (Text oder Scan), GAEB (X83/X84/XML) oder Excel hochladen. Übernommen wird nur, was im LV ausdrücklich steht – mit Fundstelle.
        Was fehlt (z. B. Gebäudetiefe), bleibt leer und wird nicht geraten.
      </p>
      <DateiDrop accept=".pdf,.x83,.x84,.x81,.d83,.d84,.xml,.xlsx,.xls,.xlsm" mehrere={false} disabled={laedt} testId="lv-drop" onFiles={(f) => { if (f[0]) void lvLesen(f[0]) }} className="bg-white">
        <input type="file" accept=".pdf,.x83,.x84,.x81,.d83,.d84,.xml,.xlsx,.xls,.xlsm" onChange={hochladen} disabled={laedt} className="text-sm" />
      </DateiDrop>
      {laedt && <p className="text-sm mt-3">LV wird gelesen …</p>}
      {fehler && <p className="text-sm mt-3 text-red-600">{fehler}</p>}

      {erg && (
        <div className="mt-4 space-y-4">
          <p className="text-xs text-[#86868b]">Quelle: {quelle}</p>
          {spracheHinweis && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2" data-testid="lv-sprach-hinweis">{spracheHinweis}</p>}

          {funde.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Gefunden – bitte prüfen und auswählen:</p>
              {funde.map((f, i) => (
                <label key={i} className="flex gap-3 items-start text-sm bg-white rounded-lg p-3 border border-black/10">
                  <input type="checkbox" checked={!!an[i]} onChange={(e) => setAn((a) => ({ ...a, [i]: e.target.checked }))} className="mt-1" />
                  <span>
                    <b>{f.label}: {f.anzeige}</b>{f.abgeleitet ? ' – gerechnet, nicht im LV genannt' : ''}
                    <br /><span className="text-xs text-[#86868b]">{f.fundstelle}{f.zitat ? ` · „${f.zitat}“` : ''}</span>
                  </span>
                </label>
              ))}
            </div>
          ) : <p className="text-sm">Im LV wurden keine übernehmbaren Maße oder Klassen gefunden.</p>}

          {erg.uneindeutig.map((u) => (
            <div key={u.label} className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
              <b>{u.label}</b>: Das LV nennt mehrere Werte – welcher gilt?
              <div className="flex flex-wrap gap-2 mt-2">
                {u.werte.map((w) => (
                  <button key={w} type="button" onClick={() => waehleUneindeutig(u.label, w, FELD_VON_LABEL[u.label] || '')} disabled={!FELD_VON_LABEL[u.label]}
                    className="px-3 py-1 rounded-full border border-black/20 bg-white">{w}</button>
                ))}
              </div>
            </div>
          ))}

          {erg.nichtGefunden.length > 0 && (
            <p className="text-sm text-[#86868b]">Nicht im LV gefunden: {erg.nichtGefunden.join(', ')}.</p>
          )}

          {erg.positionen.length > 0 && (
            <details className="text-sm" open={!!spracheHinweis}>
              <summary className="cursor-pointer">{erg.positionen.length} Position(en) mit Menge im LV, {erg.positionen.filter((p) => (p.einzelpreis ?? 0) > 0).length} davon mit Preis</summary>
              <ul className="mt-2 space-y-1">
                {erg.positionen.slice(0, 40).map((p, i) => (
                  <li key={i}>
                    <span className="whitespace-pre-line">{p.nr} · {p.text}</span> · {p.menge.toLocaleString('de-DE')} {p.einheit}{(p.einzelpreis ?? 0) > 0 ? ` · EP ${p.einzelpreis!.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €` : ' · kein LV-Preis'}
                    {p.textOriginal && <span className="block text-xs text-[#86868b]">Original: {p.textOriginal}{p.pruefen ? ' · bitte prüfen (nicht übersetzt)' : ''}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={uebernehmen} className="px-4 py-2 rounded-lg bg-[#0071e3] text-white text-sm font-semibold">Ins Aufmaß übernehmen</button>
            {erg.positionen.length > 0 && <button type="button" onClick={lvPreiseUebernehmen} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">LV-Positionen und Preise fürs Angebot übernehmen</button>}
            <button type="button" onClick={imCadOeffnen} className="px-4 py-2 rounded-lg border border-black/20 bg-white text-sm font-semibold">Übernehmen und im CAD öffnen</button>
          </div>
          {hinweis && <p className="text-sm">{hinweis}</p>}
        </div>
      )}
    </div>
  );
}
