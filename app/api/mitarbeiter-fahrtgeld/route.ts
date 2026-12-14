import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe';
import { berechneFahrtgeld, gestempelteTage, kmSatzFuerMonat, behandlungFuerMonat, trenneLohnSaetze, FAHRTGELD_BEHANDLUNG_SCHLUESSEL, type KmSatzZeile } from '@/lib/fahrtgeld';
import { berechneStreckeKm } from '@/lib/fahrtgeld-strecke';
import { leseAlleZeilen } from '@/lib/zeit-validierung';

// ============================================================
// SCAFFOLD OS – Fahrtgeld je Mitarbeiter (nur Chef)
// GET  ?employee_id=…&monat=JJJJ-MM  → Einstellung, Wohn- und Firmenadresse, Kilometersatz, Vorschau für den Monat
// POST { employee_id, aktiv?, hin_rueck?, entfernung_km? (von Hand), berechnen? (true = aus den Adressen) }
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const TABELLE_FEHLT = /employee_fahrtgeld|42P01|PGRST205|schema cache/i;
const MELDUNG_TABELLE = 'Die Datenbank-Erweiterung für das Fahrtgeld fehlt noch (SQL phase-195-fahrtgeld.sql im Supabase SQL Editor ausführen).';

interface Zeit { employee_id: string; work_date: string; hours: number | string | null }
const heuteMonat = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

async function firmenadresse(): Promise<string> {
  const r = await fetch(`${url}/rest/v1/company_settings?select=street,zip,city&limit=1`, { headers });
  if (!r.ok) return '';
  const c = ((await r.json()) as { street?: string | null; zip?: string | null; city?: string | null }[])[0];
  if (!c?.street || !c?.city) return '';
  return `${String(c.street).trim()}, ${[c.zip, c.city].filter(Boolean).join(' ')}`;
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const q = new URL(req.url).searchParams;
  const id = q.get('employee_id') || '';
  const monat = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.get('monat') || '') ? (q.get('monat') as string) : heuteMonat();
  if (!UUID.test(id)) return fehler('employee_id erforderlich');
  try {
    const fr = await fetch(`${url}/rest/v1/employee_fahrtgeld?employee_id=eq.${id}&select=aktiv,hin_rueck,entfernung_km,entfernung_manuell,berechnet_aus,berechnet_am`, { headers });
    if (!fr.ok) {
      const t = await fr.text();
      if (TABELLE_FEHLT.test(t)) return fehler(MELDUNG_TABELLE, 503);
      throw new Error(t);
    }
    const einst = ((await fr.json()) as { aktiv: boolean; hin_rueck: boolean | null; entfernung_km: number | string | null; entfernung_manuell: boolean | null; berechnet_aus: string | null; berechnet_am: string | null }[])[0] ?? null;
    const [mr, sr, firma] = await Promise.all([
      fetch(`${url}/rest/v1/employees?id=eq.${id}&select=home_address`, { headers }),
      fetch(`${url}/rest/v1/lohn_saetze?schluessel=in.(kilometergeld,${FAHRTGELD_BEHANDLUNG_SCHLUESSEL})&select=schluessel,wert,gueltig_ab`, { headers }),
      firmenadresse(),
    ]);
    const wohn = mr.ok ? (((await mr.json()) as { home_address: string | null }[])[0]?.home_address ?? '') : '';
    const { kmSaetze: saetze, behandlungen } = trenneLohnSaetze(sr.ok ? ((await sr.json()) as (KmSatzZeile & { schluessel?: string })[]) : []);
    const satz = kmSatzFuerMonat(saetze, monat);
    const behandlung = behandlungFuerMonat(behandlungen, monat);
    const [j, m] = monat.split('-').map(Number);
    const bis = `${monat}-${String(new Date(j, m, 0).getDate()).padStart(2, '0')}`;
    const buchungen = await leseAlleZeilen<Zeit>(`${url}/rest/v1/time_entries?employee_id=eq.${id}&select=employee_id,work_date,hours&work_date=gte.${monat}-01&work_date=lte.${bis}&order=work_date.asc`, headers);
    const tage = gestempelteTage(buchungen, id, monat);
    const km = einst?.entfernung_km == null ? null : Number(einst.entfernung_km);
    const vorschau = km && satz ? { monat, ...berechneFahrtgeld({ entfernungKm: km, hinRueck: einst?.hin_rueck !== false, satz, tage }) } : { monat, tage, kmProTag: null, kmGesamt: null, betrag: null };
    return NextResponse.json({
      success: true,
      einstellung: { aktiv: !!einst?.aktiv, hin_rueck: einst ? einst.hin_rueck !== false : true, entfernung_km: km, entfernung_manuell: !!einst?.entfernung_manuell, berechnet_aus: einst?.berechnet_aus ?? null, berechnet_am: einst?.berechnet_am ?? null },
      wohnadresse: wohn || '', firmenadresse: firma, kmSatz: satz, behandlung: behandlung?.label ?? null, vorschau,
    });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-fahrtgeld/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: Record<string, unknown>;
  try { const x = await req.json(); if (!x || typeof x !== 'object') return fehler('Ungültige Anfrage'); b = x; } catch { return fehler('Ungültige Anfrage'); }
  const id = String(b.employee_id ?? '');
  if (!UUID.test(id)) return fehler('employee_id erforderlich');
  try {
    const werte: Record<string, unknown> = { employee_id: id, updated_by: rolle.userId, updated_at: new Date().toISOString() };
    if (typeof b.aktiv === 'boolean') werte.aktiv = b.aktiv;
    if (typeof b.hin_rueck === 'boolean') werte.hin_rueck = b.hin_rueck;
    if (b.entfernung_km !== undefined && b.entfernung_km !== null && String(b.entfernung_km).trim() !== '') {
      const n = zahlAusEingabeStreng(b.entfernung_km);
      if (!Number.isFinite(n) || n <= 0 || n > 1000) return fehler('Die Entfernung muss eine Zahl zwischen 0,1 und 1000 km sein (z. B. 23 oder 23,5).');
      werte.entfernung_km = Math.round(n * 10) / 10;
      werte.entfernung_manuell = true;
      werte.berechnet_aus = null;
      werte.berechnet_am = null;
    }
    if (b.berechnen === true) {
      const mr = await fetch(`${url}/rest/v1/employees?id=eq.${id}&select=home_address`, { headers });
      const wohn = mr.ok ? String((((await mr.json()) as { home_address: string | null }[])[0]?.home_address) ?? '') : '';
      const firma = await firmenadresse();
      const s = await berechneStreckeKm(wohn, firma);
      if (!s.ok) return fehler(s.fehler, 422);
      werte.entfernung_km = s.km;
      werte.entfernung_manuell = false;
      werte.berechnet_aus = `${wohn} → ${firma}`.slice(0, 400);
      werte.berechnet_am = new Date().toISOString();
    }
    if (werte.aktiv === true && werte.entfernung_km === undefined) {
      const vr = await fetch(`${url}/rest/v1/employee_fahrtgeld?employee_id=eq.${id}&select=entfernung_km`, { headers });
      const vorhanden = vr.ok ? (((await vr.json()) as { entfernung_km: number | null }[])[0]?.entfernung_km ?? null) : null;
      if (vorhanden === null) return fehler('Zum Einschalten zuerst die Entfernung berechnen lassen oder von Hand eintragen.');
    }
    const r = await fetch(`${url}/rest/v1/employee_fahrtgeld?on_conflict=employee_id`, { method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(werte) });
    if (!r.ok) {
      const t = await r.text();
      if (TABELLE_FEHLT.test(t)) return fehler(MELDUNG_TABELLE, 503);
      throw new Error(t);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-fahrtgeld/POST');
  }
}
