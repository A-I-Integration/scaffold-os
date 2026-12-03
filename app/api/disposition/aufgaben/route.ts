import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';

// ============================================================
// SCAFFOLD OS – Disposition: Aufgaben / Meldungen vom Bauleiter
// GET                                 → offene und in Arbeit befindliche Aufgaben
// POST  { project_id?, einsatz_id?, art?, text }   (Meldung, z. B. „Abbau heute nicht möglich“; setzt bei art='hindernis' das Hindernis am Einsatz)
// PATCH { id, status }                → offen | in_arbeit | erledigt
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const ARTEN = ['meldung', 'hindernis', 'nachbestellung', 'umplanung', 'sonstiges'];
const STATUS = ['offen', 'in_arbeit', 'erledigt'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const tabelleFehlt = (t: string) => /dispo_aufgaben|relation|schema cache/i.test(t);

export async function GET() {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  try {
    const r = await fetch(`${url}/rest/v1/dispo_aufgaben?select=*,projects(name)&status=neq.erledigt&order=created_at.desc&limit=200`, { headers });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler('Die Datenbank ist für die Disposition noch nicht vorbereitet (Phase 150 fehlt).', 503); throw new Error(t); }
    return NextResponse.json({ success: true, aufgaben: await r.json() });
  } catch (e) { return serverErrorResponse(e, 'dispo aufgaben GET'); }
}

export async function POST(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 1000) : '';
  if (!text) return fehler('Bitte die Meldung beschreiben.');
  const art = typeof b.art === 'string' && ARTEN.includes(b.art) ? b.art : 'meldung';
  const projectId = typeof b.project_id === 'string' && UUID.test(b.project_id) ? b.project_id : null;
  const einsatzId = typeof b.einsatz_id === 'string' && UUID.test(b.einsatz_id) ? b.einsatz_id : null;
  try {
    const r = await fetch(`${url}/rest/v1/dispo_aufgaben`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ project_id: projectId, einsatz_id: einsatzId, art, text, gemeldet_von: auth.userId }) });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler('Die Datenbank ist für die Disposition noch nicht vorbereitet (Phase 150 fehlt).', 503); throw new Error(t); }
    if (art === 'hindernis' && einsatzId) {
      await fetch(`${url}/rest/v1/dispo_einsaetze?id=eq.${einsatzId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ hindernis: text.slice(0, 500), updated_at: new Date().toISOString() }) }).catch(() => {});
    }
    return NextResponse.json({ success: true, id: (await r.json())[0]?.id });
  } catch (e) { return serverErrorResponse(e, 'dispo aufgaben POST'); }
}

export async function PATCH(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = typeof b.id === 'string' ? b.id : '';
  const status = typeof b.status === 'string' ? b.status : '';
  if (!UUID.test(id) || !STATUS.includes(status)) return fehler('Angaben unvollständig.');
  try {
    const felder = status === 'erledigt' ? { status, erledigt_von: auth.userId, erledigt_am: new Date().toISOString() } : { status, erledigt_von: null, erledigt_am: null };
    const r = await fetch(`${url}/rest/v1/dispo_aufgaben?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(felder) });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (e) { return serverErrorResponse(e, 'dispo aufgaben PATCH'); }
}
