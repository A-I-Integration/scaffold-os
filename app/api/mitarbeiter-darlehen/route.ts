import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ereignisVorBeginn, pruefeDarlehen, pruefeDarlehenEreignis } from '@/lib/darlehen';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Arbeitgeberdarlehen je Mitarbeiter (Reiter „Lohn & Konditionen“). NUR Chef (admin).
// Voraussetzung: supabase/phase-211-arbeitgeberdarlehen.sql – fehlt sie, bleibt der Rest der Seite nutzbar.
//
// GET    ?employee_id=…  → Darlehen des Mitarbeiters, je mit Verlauf (Aufstockung, Sondertilgung, Rate, Zinssatz)
// POST   { typ: 'darlehen', employee_id, bezeichnung?, start_datum, start_betrag, zinssatz?, rate?, rate_ab 'JJJJ-MM', notiz? }
//        { typ: 'ereignis', employee_id, darlehen_id, art, datum, wert, notiz? }
// PATCH  { typ: 'darlehen', employee_id, id, bezeichnung?, start_datum, start_betrag, zinssatz?, rate?, rate_ab, notiz? }   → Darlehen ändern
//        { typ: 'ereignis', employee_id, id, art, datum, wert, notiz? }   → eine Änderung im Verlauf ändern
// DELETE ?typ=darlehen|ereignis&id=…
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const SQL_FEHLT = 'Die Tabellen für das Arbeitgeberdarlehen fehlen noch. Bitte supabase/phase-211-arbeitgeberdarlehen.sql im Supabase SQL Editor ausführen.';
const tabelleFehlt = (t: string) => /does not exist|schema cache|PGRST205|42P01/i.test(t);

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('employee_id') || '';
  if (!UUID.test(id)) return fehler('employee_id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/employee_darlehen?employee_id=eq.${filterWert(id)}&select=*&order=start_datum.asc`, { headers });
    if (!r.ok) {
      const t = await r.text();
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, darlehen: [], tabellenFehlen: true });
      throw new Error(t);
    }
    type Zeile = Record<string, unknown> & { id: string; datum?: string };
    const darlehen: Zeile[] = await r.json();
    let ereignisse: Zeile[] = [];
    if (darlehen.length) {
      const e = await fetch(`${url}/rest/v1/employee_darlehen_ereignisse?darlehen_id=in.(${darlehen.map(d => d.id).join(',')})&select=*&order=datum.asc`, { headers });
      if (!e.ok) throw new Error(await e.text());
      ereignisse = await e.json();
    }
    return NextResponse.json({
      success: true,
      darlehen: darlehen.map(d => ({ ...d, start_betrag: Number(d.start_betrag), zinssatz: Number(d.zinssatz), rate: Number(d.rate), ereignisse: ereignisse.filter(x => x.darlehen_id === d.id).map(x => ({ ...x, wert: Number(x.wert) })).sort((a, b) => String(a.datum).localeCompare(String(b.datum))) })),
    });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-darlehen/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage');
  const employeeId = String(b.employee_id || '');
  if (!UUID.test(employeeId)) return fehler('employee_id erforderlich');
  try {
    const emp = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}&select=id`, { headers });
    if (!emp.ok || (await emp.json()).length === 0) return fehler('Mitarbeiter nicht gefunden', 404);
    const post = async (pfad: string, body: unknown) => {
      const r = await fetch(`${url}/rest/v1/${pfad}`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(body) });
      if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) throw Object.assign(new Error(t), { sqlFehlt: true }); throw new Error(t); }
      return (await r.json())[0];
    };

    if (b.typ === 'darlehen') {
      const p = pruefeDarlehen(b);
      if (!p.ok) return fehler(p.fehler);
      const d = await post('employee_darlehen', { employee_id: employeeId, bezeichnung: p.bezeichnung, start_datum: p.start_datum, start_betrag: p.start_betrag, zinssatz: p.zinssatz, rate: p.rate, rate_ab: p.rate_ab, notiz: p.notiz, created_by: rolle.userId });
      return NextResponse.json({ success: true, darlehen: d });
    }
    if (b.typ === 'ereignis') {
      const darlehenId = String(b.darlehen_id || '');
      if (!UUID.test(darlehenId)) return fehler('darlehen_id erforderlich');
      const dl = await fetch(`${url}/rest/v1/employee_darlehen?id=eq.${darlehenId}&employee_id=eq.${employeeId}&select=id,start_datum`, { headers });
      const zeilen = dl.ok ? await dl.json() : [];
      if (!zeilen.length) return fehler('Darlehen nicht gefunden', 404);
      const p = pruefeDarlehenEreignis(b, String(zeilen[0].start_datum));
      if (!p.ok) return fehler(p.fehler);
      const e = await post('employee_darlehen_ereignisse', { darlehen_id: darlehenId, art: p.art, datum: p.datum, wert: p.wert, notiz: p.notiz, created_by: rolle.userId });
      return NextResponse.json({ success: true, ereignis: e });
    }
    return fehler('Unbekannter Typ');
  } catch (err) {
    if ((err as { sqlFehlt?: boolean })?.sqlFehlt) return fehler(SQL_FEHLT, 409);
    return serverErrorResponse(err, 'mitarbeiter-darlehen/POST');
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const q = new URL(req.url).searchParams;
  const id = q.get('id') || '', typ = q.get('typ') || '';
  const tabelle = typ === 'darlehen' ? 'employee_darlehen' : typ === 'ereignis' ? 'employee_darlehen_ereignisse' : '';
  if (!tabelle) return fehler('Unbekannter Typ');
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/${tabelle}?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-darlehen/DELETE');
  }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage');
  const employeeId = String(b.employee_id || '');
  const id = String(b.id || '');
  if (!UUID.test(employeeId) || !UUID.test(id)) return fehler('employee_id und id erforderlich');
  try {
    const hole = async (pfad: string) => {
      const r = await fetch(`${url}/rest/v1/${pfad}`, { headers });
      if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) throw Object.assign(new Error(t), { sqlFehlt: true }); throw new Error(t); }
      return (await r.json()) as Record<string, unknown>[];
    };
    const patch = async (tabelle: string, body: unknown) => {
      const r = await fetch(`${url}/rest/v1/${tabelle}?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(await r.text());
      return (await r.json())[0];
    };
    if (b.typ === 'darlehen') {
      const zeilen = await hole(`employee_darlehen?id=eq.${filterWert(id)}&employee_id=eq.${employeeId}&select=id`);
      if (!zeilen.length) return fehler('Darlehen nicht gefunden', 404);
      const p = pruefeDarlehen(b);
      if (!p.ok) return fehler(p.fehler);
      const ereignisse = await hole(`employee_darlehen_ereignisse?darlehen_id=eq.${filterWert(id)}&select=datum`);
      const f = ereignisVorBeginn(p.start_datum, ereignisse.map(e => ({ datum: String(e.datum) })));
      if (f) return fehler(f);
      const d = await patch('employee_darlehen', { bezeichnung: p.bezeichnung, start_datum: p.start_datum, start_betrag: p.start_betrag, zinssatz: p.zinssatz, rate: p.rate, rate_ab: p.rate_ab, notiz: p.notiz });
      return NextResponse.json({ success: true, darlehen: d });
    }
    if (b.typ === 'ereignis') {
      const e = await hole(`employee_darlehen_ereignisse?id=eq.${filterWert(id)}&select=id,darlehen_id`);
      if (!e.length) return fehler('Änderung nicht gefunden', 404);
      const dl = await hole(`employee_darlehen?id=eq.${filterWert(String(e[0].darlehen_id))}&employee_id=eq.${employeeId}&select=id,start_datum`);
      if (!dl.length) return fehler('Darlehen nicht gefunden', 404);
      const p = pruefeDarlehenEreignis(b, String(dl[0].start_datum));
      if (!p.ok) return fehler(p.fehler);
      const neu = await patch('employee_darlehen_ereignisse', { art: p.art, datum: p.datum, wert: p.wert, notiz: p.notiz });
      return NextResponse.json({ success: true, ereignis: neu });
    }
    return fehler('Unbekannter Typ');
  } catch (err) {
    if ((err as { sqlFehlt?: boolean })?.sqlFehlt) return fehler(SQL_FEHLT, 409);
    return serverErrorResponse(err, 'mitarbeiter-darlehen/PATCH');
  }
}
