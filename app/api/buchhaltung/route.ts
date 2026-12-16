import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { skr03Konten, SKR03_GUELTIGE_KLASSEN } from '@/lib/buchhaltung/skr03';
import { KONTONUMMER, pruefeBuchung, saldenliste, stornoBuchung, istStorniert, summenProbe, type Buchung, type Konto, type KontoArt } from '@/lib/buchhaltung/journal';

// ============================================================
// SCAFFOLD OS – Buchhaltung, Baustein 1 (Phase 127): Kontenplan und Buchungsjournal
//
// GET  ?was=konten | buchungen | salden[&bis=JJJJ-MM-TT]
// POST { aktion: 'konto', nummer, name, art }                         → Konto anlegen
//      { aktion: 'buchung', belegdatum, belegnummer, text, positionen[], belegRef? } → Buchung (geprüft: Soll = Haben, Konten, Datum)
//      { aktion: 'storno', id, datum }                                 → Gegenbuchung zu einer Buchung (einmalig)
// Gebuchtes wird nie geändert oder gelöscht (Datenbank blockiert es). Nur Admin und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const tabelleFehlt = (t: string) => /buchhaltung_/.test(t) && /(does not exist|schema cache|PGRST205|42P01)/i.test(t);
const SQL_HINWEIS = 'Die Tabellen der Buchhaltung fehlen noch. Bitte supabase/phase-127-buchhaltung-journal.sql im Supabase SQL-Editor ausführen.';
const fehlt = () => NextResponse.json({ success: false, code: 'TABELLE_FEHLT', error: SQL_HINWEIS }, { status: 503 });

async function holeKonten(): Promise<Konto[]> {
  const res = await fetch(`${url}/rest/v1/buchhaltung_konten?select=nummer,name,art,aktiv&order=nummer.asc`, { headers });
  if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
  return res.json();
}
type Zeile = { id: string; belegdatum: string; belegnummer: string; buchungstext: string; beleg_ref: string | null; storno_von: string | null; created_at: string; positionen: Buchung['positionen'] };
async function holeBuchungen(): Promise<Buchung[]> {
  const res = await fetch(`${url}/rest/v1/buchhaltung_buchungen?select=id,belegdatum,belegnummer,buchungstext,beleg_ref,storno_von,created_at,positionen&order=belegdatum.asc,created_at.asc&limit=20000`, { headers });
  if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
  return ((await res.json()) as Zeile[]).map((z) => ({ id: z.id, belegdatum: z.belegdatum, belegnummer: z.belegnummer, text: z.buchungstext, belegRef: z.beleg_ref, stornoVon: z.storno_von, erstelltAm: z.created_at, positionen: z.positionen }));
}
const alsFehler = (err: unknown) => (err instanceof Error && (err as { roh?: boolean }).roh && tabelleFehlt(err.message) ? fehlt() : null);

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!r.ok) return r.response;
  try {
    const was = req.nextUrl.searchParams.get('was') || 'buchungen';
    if (was === 'konten') return NextResponse.json({ success: true, konten: await holeKonten() });
    const [konten, buchungen] = await Promise.all([holeKonten(), holeBuchungen()]);
    if (was === 'salden') {
      const bis = req.nextUrl.searchParams.get('bis') || undefined;
      if (bis && !DATUM.test(bis)) return NextResponse.json({ success: false, error: 'Stichtag ungültig.' }, { status: 400 });
      return NextResponse.json({ success: true, salden: saldenliste(buchungen, konten, bis), probe: summenProbe(buchungen) });
    }
    return NextResponse.json({ success: true, buchungen: buchungen.map((b) => ({ ...b, storniert: istStorniert(b.id, buchungen) })).reverse(), konten });
  } catch (err) {
    return alsFehler(err) ?? serverErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!r.ok) return r.response;
  try {
    const body = await req.json();
    if (body?.aktion === 'konto') {
      const nummer = String(body.nummer ?? '').trim(); const name = String(body.name ?? '').trim(); const art = body.art as KontoArt;
      if (!KONTONUMMER.test(nummer)) return NextResponse.json({ success: false, error: 'Die Kontonummer muss 3 bis 8 Ziffern haben.' }, { status: 400 });
      if (!name || name.length > 120) return NextResponse.json({ success: false, error: 'Der Kontoname fehlt oder ist zu lang.' }, { status: 400 });
      if (!['bestand', 'aufwand', 'ertrag'].includes(art)) return NextResponse.json({ success: false, error: 'Die Kontoart ist ungültig.' }, { status: 400 });
      const res = await fetch(`${url}/rest/v1/buchhaltung_konten`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ nummer, name, art }) });
      if (!res.ok) {
        const t = await res.text();
        if (tabelleFehlt(t)) return fehlt();
        if (/duplicate key|23505/i.test(t)) return NextResponse.json({ success: false, error: `Das Konto ${nummer} gibt es schon.` }, { status: 409 });
        throw new Error(t);
      }
      return NextResponse.json({ success: true, konto: (await res.json())[0] });
    }

    if (body?.aktion === 'skr03') {
      // Vorschlag SKR 03: legt nur die gewählten Klassen an und lässt vorhandene Konten unverändert
      const klassen = Array.isArray(body.klassen) ? (body.klassen as unknown[]).map(String) : [];
      if (klassen.length === 0 || klassen.some((k) => !SKR03_GUELTIGE_KLASSEN.includes(k))) return NextResponse.json({ success: false, error: 'Bitte mindestens eine gültige Kontenklasse wählen.' }, { status: 400 });
      const vorhanden = new Set((await holeKonten()).map((k) => k.nummer));
      const neu = skr03Konten(klassen).filter((k) => !vorhanden.has(k.nummer));
      for (let i = 0; i < neu.length; i += 500) {
        const res = await fetch(`${url}/rest/v1/buchhaltung_konten?on_conflict=nummer`, { method: 'POST', headers: { ...headers, Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(neu.slice(i, i + 500)) });
        if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehlt(); throw new Error(t); }
      }
      return NextResponse.json({ success: true, angelegt: neu.length, schonVorhanden: skr03Konten(klassen).length - neu.length });
    }

    if (body?.aktion === 'buchung' || body?.aktion === 'storno') {
      const [konten, buchungen] = await Promise.all([holeKonten(), holeBuchungen()]);
      let neu: Omit<Buchung, 'id'> & { id?: string };
      if (body.aktion === 'storno') {
        if (!UUID.test(String(body.id)) || !DATUM.test(String(body.datum))) return NextResponse.json({ success: false, error: 'Buchung oder Datum ungültig.' }, { status: 400 });
        const orig = buchungen.find((b) => b.id === body.id);
        if (!orig) return NextResponse.json({ success: false, error: 'Buchung nicht gefunden.' }, { status: 404 });
        if (orig.stornoVon) return NextResponse.json({ success: false, error: 'Eine Stornobuchung kann nicht noch einmal storniert werden. Bitte neu buchen.' }, { status: 409 });
        if (istStorniert(orig.id, buchungen)) return NextResponse.json({ success: false, error: 'Diese Buchung wurde schon storniert.' }, { status: 409 });
        neu = stornoBuchung(orig, 'neu', String(body.datum));
      } else {
        neu = { belegdatum: String(body.belegdatum ?? ''), belegnummer: String(body.belegnummer ?? ''), text: String(body.text ?? ''), positionen: Array.isArray(body.positionen) ? body.positionen : [], belegRef: body.belegRef ? String(body.belegRef).slice(0, 200) : null, stornoVon: null };
      }
      const p = pruefeBuchung(neu, konten);
      if (!p.ok) return NextResponse.json({ success: false, error: p.fehler.join(' ') }, { status: 400 });
      const zeile = { created_by: r.userId, belegdatum: neu.belegdatum, belegnummer: neu.belegnummer.trim(), buchungstext: neu.text.trim().slice(0, 300), beleg_ref: neu.belegRef ?? null, storno_von: neu.stornoVon ?? null, positionen: neu.positionen.map((x) => ({ konto: x.konto, seite: x.seite, betragCent: x.betragCent })) };
      const res = await fetch(`${url}/rest/v1/buchhaltung_buchungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(zeile) });
      if (!res.ok) {
        const t = await res.text();
        if (tabelleFehlt(t)) return fehlt();
        if (/duplicate key|23505/i.test(t)) return NextResponse.json({ success: false, error: 'Diese Buchung wurde schon storniert.' }, { status: 409 });
        throw new Error(t);
      }
      return NextResponse.json({ success: true, buchung: (await res.json())[0] });
    }
    return NextResponse.json({ success: false, error: 'Unbekannte Aktion.' }, { status: 400 });
  } catch (err) {
    return alsFehler(err) ?? serverErrorResponse(err);
  }
}
