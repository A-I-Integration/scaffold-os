import { pruefePersonalnummer } from '@/lib/personalnummer';
import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { pruefePersonalEingabe } from '@/lib/personalstamm';
import { sammleStammFristen } from '@/lib/personal-fristen';
import { FUEHRERSCHEIN_KLASSEN } from '@/lib/touren/fuehrerschein';
import { istIsoDatum, KOSTENSTELLEN } from '@/lib/personalstamm';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Personalstamm (Reiter „Mitarbeiter“)
// Enthält SV-Nummer, Steuer-ID, IBAN usw.: NUR Chef (admin). Tabelle employee_personal hat RLS ohne Policy.
//
// GET                    → Liste aller Mitarbeiter (Name, Status, Führerschein)
// GET ?employee_id=…     → ein Mitarbeiter mit allen Stammdaten
// POST { employee_id?, first_name, last_name, phone?, weekly_hours?, fuehrerschein_klassen?, license_expires?, …Stammdaten }
//        ohne employee_id wird ein neuer Mitarbeiter angelegt (ohne Login)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const MA_FELDER = 'id,first_name,last_name,email,phone,role,status,weekly_hours,fuehrerschein_klassen,license_expires,user_id';
// zeitkonto_ab kommt per SQL (phase-zeitkonto.sql); fehlt die Spalte noch, wird ohne sie gelesen
const mitKonto = async (pfad: (felder: string) => string) => {
  // befaehigte_person kommt per SQL (phase-befaehigte-person.sql). Fehlt eine Spalte, wird schrittweise ohne sie gelesen.
  // fuehrerschein_module_gueltig_bis kommt per SQL (phase-199)
  const r0000 = await fetch(pfad(`${MA_FELDER},zeitkonto_ab,befaehigte_person,personalnummer,fahrerkarte_gueltig_bis,fahrerkarte_nummer,fuehrerschein_module_gueltig_bis`), { headers });
  if (r0000.ok) return r0000;
  const r000 = await fetch(pfad(`${MA_FELDER},zeitkonto_ab,befaehigte_person,personalnummer,fahrerkarte_gueltig_bis,fahrerkarte_nummer`), { headers });
  if (r000.ok) return r000;
  const r00 = await fetch(pfad(`${MA_FELDER},zeitkonto_ab,befaehigte_person,personalnummer,fahrerkarte_gueltig_bis`), { headers });
  if (r00.ok) return r00;
  const r0 = await fetch(pfad(`${MA_FELDER},zeitkonto_ab,befaehigte_person,personalnummer`), { headers });
  if (r0.ok) return r0;
  const r = await fetch(pfad(`${MA_FELDER},zeitkonto_ab,befaehigte_person`), { headers });
  if (r.ok) return r;
  const r2 = await fetch(pfad(`${MA_FELDER},zeitkonto_ab`), { headers });
  return r2.ok ? r2 : fetch(pfad(MA_FELDER), { headers });
};
const ROLLEN = ['monteur', 'fahrer', 'teamleiter', 'bauleiter', 'helfer', 'lagerist', 'buero', 'geschaeftsfuehrer'];
const STATUS = ['active', 'inactive', 'on_leave'];

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('employee_id');
  try {
    if (!id && new URL(req.url).searchParams.get('faellig') === '1') {
      // fahrerkarte_gueltig_bis kommt per SQL (phase-180); fehlt die Spalte noch, wird ohne sie gelesen
      const mNeu = await fetch(`${url}/rest/v1/employees?select=id,first_name,last_name,status,license_expires,fahrerkarte_gueltig_bis,fuehrerschein_module_gueltig_bis`, { headers });
      const mRoh = mNeu.ok ? mNeu : await fetch(`${url}/rest/v1/employees?select=id,first_name,last_name,status,license_expires,fahrerkarte_gueltig_bis`, { headers });
      const [m, p] = await Promise.all([
        mRoh.ok ? mRoh : fetch(`${url}/rest/v1/employees?select=id,first_name,last_name,status,license_expires`, { headers }),
        fetch(`${url}/rest/v1/employee_personal?select=employee_id,ausweisart,ausweis_gueltig_bis,reisepass_gueltig_bis`, { headers }),
      ]);
      if (!m.ok) throw new Error(await m.text());
      if (!p.ok) throw new Error(await p.text());
      return NextResponse.json({ success: true, fristen: sammleStammFristen(await m.json(), await p.json()) });
    }
    if (!id) {
      const res = await mitKonto((f) => `${url}/rest/v1/employees?select=${f}&order=last_name.asc`);
      if (!res.ok) throw new Error(await res.text());
      return NextResponse.json({ success: true, mitarbeiter: await res.json() });
    }
    if (!UUID.test(id)) return fehler('employee_id ungültig');
    const [m, p, sk] = await Promise.all([
      mitKonto((f) => `${url}/rest/v1/employees?id=eq.${filterWert(id)}&select=${f}`),
      fetch(`${url}/rest/v1/employee_personal?employee_id=eq.${filterWert(id)}&select=*`, { headers }),
      fetch(`${url}/rest/v1/employee_skills?employee_id=eq.${filterWert(id)}&select=id,skill_name,level`, { headers }),
    ]);
    if (!m.ok) throw new Error(await m.text());
    if (!p.ok) throw new Error(await p.text());
    const ma = (await m.json())[0];
    if (!ma) return fehler('Mitarbeiter nicht gefunden', 404);
    return NextResponse.json({ success: true, mitarbeiter: ma, personal: (await p.json())[0] || null, skills: sk.ok ? await sk.json() : [] });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-stamm/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }

  const vorname = String(b?.first_name ?? '').trim(), nachname = String(b?.last_name ?? '').trim();
  if (!vorname || !nachname) return fehler('Vor- und Nachname sind Pflicht.');
  const p = pruefePersonalEingabe(b);
  if (!p.ok) return fehler(p.fehler);

  const klassen: string[] = Array.isArray(b.fuehrerschein_klassen) ? b.fuehrerschein_klassen.map(String) : [];
  if (klassen.some(k => !(FUEHRERSCHEIN_KLASSEN as readonly string[]).includes(k))) return fehler('Unbekannte Führerscheinklasse.');
  const ablauf = b.license_expires ? String(b.license_expires) : null;
  if (ablauf && !istIsoDatum(ablauf)) return fehler('Führerschein „gültig bis“ ist kein gültiges Datum.');
  let wochenstunden: number | undefined;
  if (b.weekly_hours !== undefined && b.weekly_hours !== null && String(b.weekly_hours).trim() !== '') {
    const w = Number(String(b.weekly_hours).replace(',', '.'));
    if (!Number.isFinite(w) || w <= 0 || w > 60) return fehler('Wochenstunden: Zahl zwischen 0 und 60.');
    wochenstunden = Math.round(w);
  }

  const rolleMa = b.role ? String(b.role) : undefined;
  if (rolleMa && !ROLLEN.includes(rolleMa)) return fehler('Unbekannte Rolle.');
  const statusMa = b.status ? String(b.status) : undefined;
  if (statusMa && !STATUS.includes(statusMa)) return fehler('Unbekannter Status.');
  // Wohnadresse für die Routenplanung (employees.home_address) aus der Stammadresse mitführen
  const d = p.daten;
  const wohnadresse = d.strasse && d.ort ? `${d.strasse}, ${[d.plz, d.ort].filter(Boolean).join(' ')}` : null;

  const maDaten = {
    ...(rolleMa ? { role: rolleMa } : {}),
    ...(statusMa ? { status: statusMa } : {}),
    ...(wohnadresse ? { home_address: wohnadresse } : {}),
    first_name: vorname, last_name: nachname,
    phone: b.phone ? String(b.phone).trim().slice(0, 40) : null,
    fuehrerschein_klassen: klassen, license_expires: ablauf,
    ...(wochenstunden !== undefined ? { weekly_hours: wochenstunden } : {}),
    updated_by: rolle.userId,
  };

  try {
    let employeeId: string = String(b.employee_id || '');
    if (employeeId) {
      if (!UUID.test(employeeId)) return fehler('employee_id ungültig');
      const upd = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(maDaten) });
      if (!upd.ok) throw new Error(await upd.text());
      if ((await upd.json()).length === 0) return fehler('Mitarbeiter nicht gefunden', 404);
    } else {
      const neu = await fetch(`${url}/rest/v1/employees`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...maDaten, status: 'active', created_by: rolle.userId }) });
      if (!neu.ok) throw new Error(await neu.text());
      employeeId = (await neu.json())[0].id;
    }
    // Arbeitszeitkonto ab: eigener Schritt, damit das Speichern auch ohne die neue Spalte funktioniert
    let kontoHinweis: string | undefined
    if (b.zeitkonto_ab !== undefined) {
      const ka = String(b.zeitkonto_ab || '').trim()
      if (ka && !istIsoDatum(ka)) return fehler('Arbeitszeitkonto ab: kein gültiges Datum.')
      const kr = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ zeitkonto_ab: ka || null }) })
      if (!kr.ok && ka) kontoHinweis = 'Arbeitszeitkonto konnte nicht gespeichert werden (SQL phase-zeitkonto fehlt noch).'
    }
    if (b.personalnummer !== undefined) {
      const pn = pruefePersonalnummer(b.personalnummer);
      if (!pn.ok) return fehler(pn.fehler);
      const pr = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ personalnummer: pn.wert }) });
      if (!pr.ok) {
        const t = await pr.text();
        if (t.includes('employees_personalnummer_eindeutig') || t.includes('duplicate')) return fehler('Diese Personalnummer ist schon an einen anderen Mitarbeiter vergeben.', 409);
        if (pn.wert) kontoHinweis = [kontoHinweis, 'Personalnummer konnte nicht gespeichert werden (SQL phase-158 fehlt noch).'].filter(Boolean).join(' ');
      }
    }
    if (b.fahrerkarte_gueltig_bis !== undefined) {
      const fk = String(b.fahrerkarte_gueltig_bis || '').trim();
      if (fk && !istIsoDatum(fk)) return fehler('Fahrerkarte „gültig bis“ ist kein gültiges Datum.');
      const fr = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ fahrerkarte_gueltig_bis: fk || null }) });
      if (!fr.ok && fk) kontoHinweis = [kontoHinweis, 'Fahrerkarte konnte nicht gespeichert werden (SQL phase-180-fahrerkarte.sql fehlt noch).'].filter(Boolean).join(' ');
    }
    if (b.fuehrerschein_module_gueltig_bis !== undefined) {
      const fm = String(b.fuehrerschein_module_gueltig_bis || '').trim();
      if (fm && !istIsoDatum(fm)) return fehler('LKW-Module „gültig bis“ ist kein gültiges Datum.');
      const mr = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ fuehrerschein_module_gueltig_bis: fm || null }) });
      if (!mr.ok && fm) kontoHinweis = [kontoHinweis, 'LKW-Module konnten nicht gespeichert werden (SQL phase-199-fuehrerschein-module.sql fehlt noch).'].filter(Boolean).join(' ');
    }
    if (b.fahrerkarte_nummer !== undefined) {
      const nr = String(b.fahrerkarte_nummer || '').trim().replace(/\s+/g, ' ');
      if (nr.length > 30) return fehler('Fahrerkarten-Nummer ist zu lang (höchstens 30 Zeichen).');
      const nrr = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ fahrerkarte_nummer: nr || null }) });
      if (!nrr.ok && nr) kontoHinweis = [kontoHinweis, 'Fahrerkarten-Nummer konnte nicht gespeichert werden (SQL phase-181-fahrerkarte-nummer.sql fehlt noch).'].filter(Boolean).join(' ');
    }
    if (b.befaehigte_person !== undefined) {
      const bp = b.befaehigte_person === true || b.befaehigte_person === 'ja'
      const br = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}`, { method: 'PATCH', headers, body: JSON.stringify({ befaehigte_person: bp }) })
      if (!br.ok && bp) kontoHinweis = [kontoHinweis, 'Befähigte Person konnte nicht gespeichert werden (SQL phase-befaehigte-person fehlt noch).'].filter(Boolean).join(' ')
    }
    if (b.kostenstelle !== undefined && String(b.kostenstelle || '').trim() && !KOSTENSTELLEN.some(k => k.value === String(b.kostenstelle).trim())) return fehler('Unbekannte Kostenstelle.');
    const sp = await fetch(`${url}/rest/v1/employee_personal?on_conflict=employee_id`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ employee_id: employeeId, ...p.daten, updated_by: rolle.userId, updated_at: new Date().toISOString() }),
    });
    if (!sp.ok) throw new Error(await sp.text());
    const personal = (await sp.json())[0];
    // Kostenstelle kommt per SQL (phase-201); fehlt die Spalte noch, wird der Rest trotzdem gespeichert und darauf hingewiesen
    if (b.kostenstelle !== undefined) {
      const ks = String(b.kostenstelle || '').trim();
      const kr = await fetch(`${url}/rest/v1/employee_personal?employee_id=eq.${employeeId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ kostenstelle: ks || null }) });
      if (kr.ok) { const z = (await kr.json().catch(() => []))[0]; if (z && personal) personal.kostenstelle = z.kostenstelle ?? null }
      else if (ks) kontoHinweis = [kontoHinweis, 'Kostenstelle konnte nicht gespeichert werden (SQL phase-201-kostenstelle.sql fehlt noch).'].filter(Boolean).join(' ');
    }
    return NextResponse.json({ success: true, employee_id: employeeId, personal, hinweis: kontoHinweis });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-stamm/POST');
  }
}
