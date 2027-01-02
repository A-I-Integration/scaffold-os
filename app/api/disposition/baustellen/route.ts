import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { PHASEN, SONDERZUSTAENDE } from '@/lib/disposition/konstanten';
import { pruefeAbgabe } from '@/lib/abgabetermine';

// ============================================================
// SCAFFOLD OS – Disposition: Baustellen (schlank, ohne Projektdaten/Preise)
// GET                         → Baustellen mit Phase, Sonderzustand, Zufahrtsgrenzen
// PATCH { id, dispo_phase?, dispo_sonderzustand?, zufahrt_max_*?, zufahrt_notiz?, bauleiter_id? }
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const GRENZEN: Record<string, number> = { zufahrt_max_hoehe_m: 9.99, zufahrt_max_breite_m: 9.99, zufahrt_max_laenge_m: 99.99, zufahrt_max_gewicht_t: 99.99 };

export async function GET() {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  try {
    const r = await fetch(`${url}/rest/v1/projects?select=id,name,adresse,lat,lng,status,customer_id,dispo_phase,dispo_sonderzustand,bauleiter_id,zufahrt_max_hoehe_m,zufahrt_max_breite_m,zufahrt_max_laenge_m,zufahrt_max_gewicht_t,zufahrt_notiz,beginn:data->step1->>projektbeginn,ende:data->step1->>projektende,verlaengert:data->>mietVerlaengertBis,customer:customer_id(name),dispo_einsaetze(art,datum,status)&order=created_at.desc&limit=3000`, { headers });
    if (!r.ok) {
      const t = await r.text();
      if (/dispo_phase|zufahrt|column/i.test(t)) return fehler('Die Datenbank ist für die Disposition noch nicht vorbereitet (Phase 150 fehlt).', 503);
      throw new Error(t);
    }
    return NextResponse.json({ success: true, baustellen: await r.json() });
  } catch (e) { return serverErrorResponse(e, 'dispo baustellen GET'); }
}

export async function PATCH(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = typeof b.id === 'string' ? b.id : '';
  if (!UUID.test(id)) return fehler('Baustelle fehlt.');
  const felder: Record<string, unknown> = {};
  if (b.dispo_phase !== undefined) { if (!(PHASEN as readonly string[]).includes(String(b.dispo_phase))) return fehler('Unbekannte Phase.'); felder.dispo_phase = b.dispo_phase; }
  if (b.dispo_sonderzustand !== undefined) {
    if (b.dispo_sonderzustand === null || b.dispo_sonderzustand === '') felder.dispo_sonderzustand = null;
    else if ((SONDERZUSTAENDE as readonly string[]).includes(String(b.dispo_sonderzustand))) felder.dispo_sonderzustand = b.dispo_sonderzustand;
    else return fehler('Unbekannter Sonderzustand.');
  }
  for (const [feld, max] of Object.entries(GRENZEN)) {
    if (b[feld] === undefined) continue;
    if (b[feld] === null || b[feld] === '') { felder[feld] = null; continue; }
    const n = Number(b[feld]);
    if (!Number.isFinite(n) || n <= 0 || n > max) return fehler('Die Zufahrtsgrenzen sind ungültig.');
    felder[feld] = n;
  }
  if (b.zufahrt_notiz !== undefined) felder.zufahrt_notiz = typeof b.zufahrt_notiz === 'string' ? b.zufahrt_notiz.trim().slice(0, 500) || null : null;
  if (b.bauleiter_id !== undefined) {
    if (b.bauleiter_id === null || b.bauleiter_id === '') felder.bauleiter_id = null;
    else if (typeof b.bauleiter_id === 'string' && UUID.test(b.bauleiter_id)) felder.bauleiter_id = b.bauleiter_id;
    else return fehler('Ungültiger Bauleiter.');
  }
  if (b.abgabedatum !== undefined || b.abgabe_uhrzeit !== undefined) {
    // Abgabetermin: neues Datum startet die Erinnerungen von vorn
    const ab = pruefeAbgabe(b);
    if (!ab.ok) return fehler(ab.fehler);
    felder.abgabedatum = ab.datum; felder.abgabe_uhrzeit = ab.uhrzeit; felder.abgabe_erinnerungen = {};
  }
  if (Object.keys(felder).length === 0) return fehler('Nichts zu ändern.');
  try {
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(felder) });
    if (!r.ok) { const t = await r.text(); if (felder.abgabedatum !== undefined && /abgabe|column/i.test(t)) return fehler('Die Datenbank kennt den Abgabetermin noch nicht (SQL phase-projekt-abgabe fehlt).', 503); throw new Error(t); }
    if (felder.dispo_phase !== undefined || felder.dispo_sonderzustand !== undefined) {
      await fetch(`${url}/rest/v1/dispo_aenderungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ project_id: id, aktion: 'baustelle_geaendert', neu: felder, user_id: auth.userId }) }).catch(() => {});
    }
    return NextResponse.json({ success: true });
  } catch (e) { return serverErrorResponse(e, 'dispo baustellen PATCH'); }
}
