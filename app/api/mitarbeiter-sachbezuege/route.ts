import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { pruefeSachbezug } from '@/lib/sachbezuege';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Dauerhafte monatliche Sachbezüge je Mitarbeiter (z. B. Tankgutschein). NUR Chef (admin).
// GET    ?employee_id=…                              → Liste
// POST   { employee_id, bezeichnung, betrag, ab_monat 'JJJJ-MM', bis_monat?, notiz? }
// PATCH  { id, bis_monat }                           → Sachbezug beenden (letzter Monat) oder wieder unbefristet (leer)
// DELETE ?id=…
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const TABELLE_FEHLT = /employee_sachbezuege|42P01|PGRST205|schema cache/i;
const MELDUNG_TABELLE = 'Die Datenbank-Erweiterung für Sachbezüge fehlt noch (SQL phase-190-sachbezuege.sql im Supabase SQL Editor ausführen).';

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('employee_id') || '';
  if (!UUID.test(id)) return fehler('employee_id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/employee_sachbezuege?employee_id=eq.${filterWert(id)}&select=id,bezeichnung,betrag,ab_monat,bis_monat,notiz&order=ab_monat.desc`, { headers });
    if (!r.ok) {
      const t = await r.text();
      if (TABELLE_FEHLT.test(t)) return fehler(MELDUNG_TABELLE, 503);
      throw new Error(t);
    }
    const liste = ((await r.json()) as any[]).map((z) => ({ ...z, betrag: Number(z.betrag) }));
    return NextResponse.json({ success: true, sachbezuege: liste });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-sachbezuege/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const employeeId = String(b?.employee_id || '');
  if (!UUID.test(employeeId)) return fehler('employee_id erforderlich');
  const p = pruefeSachbezug(b);
  if (!p.ok) return fehler(p.fehler);
  try {
    const emp = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}&select=id`, { headers });
    if (!emp.ok || (await emp.json()).length === 0) return fehler('Mitarbeiter nicht gefunden', 404);
    const { ok: _ok, ...daten } = p;
    const r = await fetch(`${url}/rest/v1/employee_sachbezuege`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ employee_id: employeeId, ...daten, created_by: rolle.userId }) });
    if (!r.ok) {
      const t = await r.text();
      if (TABELLE_FEHLT.test(t)) return fehler(MELDUNG_TABELLE, 503);
      throw new Error(t);
    }
    return NextResponse.json({ success: true, sachbezug: (await r.json())[0] });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-sachbezuege/POST');
  }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = String(b?.id || '');
  if (!UUID.test(id)) return fehler('id erforderlich');
  const bis = b?.bis_monat === null || b?.bis_monat === '' || b?.bis_monat === undefined ? null : String(b.bis_monat);
  if (bis !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(bis)) return fehler('Der Monat bei „bis“ ist ungültig.');
  try {
    const alt = await fetch(`${url}/rest/v1/employee_sachbezuege?id=eq.${filterWert(id)}&select=ab_monat`, { headers });
    if (!alt.ok) throw new Error(await alt.text());
    const zeile = (await alt.json())[0];
    if (!zeile) return fehler('Eintrag nicht gefunden', 404);
    if (bis !== null && bis < zeile.ab_monat) return fehler('„Bis Monat“ liegt vor „ab Monat“.');
    const r = await fetch(`${url}/rest/v1/employee_sachbezuege?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ bis_monat: bis }) });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-sachbezuege/PATCH');
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/employee_sachbezuege?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-sachbezuege/DELETE');
  }
}
