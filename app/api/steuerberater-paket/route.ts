import { leseMitPersonalnummer } from '@/lib/personalnummer';
import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { baueMonatspaket } from '@/lib/steuerberater-paket';
import { neuesToken, hashToken, GUELTIG_TAGE } from '@/lib/steuerberater-token';
import { SONDERZAHLUNG_LABEL } from '@/lib/konditionen';
import { sachbezuegeImMonat } from '@/lib/sachbezuege';
import { fahrtgeldFuerMonat } from '@/lib/fahrtgeld-server';
import { satzAm, auszahlungsMonat } from '@/lib/spesen';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Monatspaket für den Steuerberater (nur Chef)
// GET                       → die letzten Pakete (Protokoll: wer, wann, abgerufen)
// POST { monat, empfaenger } → Paket aus den Daten des Monats bauen, speichern, Link per E-Mail senden
// DELETE ?id=…              → Link widerrufen
// Der Link führt auf eine Seite ohne Login (Token, 7 Tage gültig). Lohndaten verlassen SCAFFOLD OS nur über diesen Weg und nur auf Klick.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const fehler = (t: string, status = 400) => NextResponse.json({ success: false, error: t }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

async function lesen(pfad: string, pflicht = true): Promise<any[]> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' });
  if (!r.ok) { if (pflicht) throw new Error(await r.text()); return []; }
  return r.json();
}

export async function GET() {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  try {
    const z = await lesen('steuerberater_pakete?select=id,monat,empfaenger,gueltig_bis,widerrufen_am,mail_gesendet_am,erstellt_am,abgerufen_am,abrufe,dateien&order=erstellt_am.desc&limit=15', false);
    const pakete = z.map((p) => ({ ...p, dateien: (p.dateien || []).map((d: any) => ({ name: d.name, zeilen: d.zeilen })) }));
    return NextResponse.json({ success: true, pakete }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) { return serverErrorResponse(err, 'steuerberater-paket/GET'); }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const monat = String(b?.monat ?? ''), empfaenger = String(b?.empfaenger ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monat)) return fehler('Bitte einen Monat wählen.');
  if (!MAIL.test(empfaenger)) return fehler('Bitte eine gültige E-Mail-Adresse des Steuerberaters eintragen.');
  try {
    const [y, m] = monat.split('-').map(Number);
    const bis = `${monat}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const [employees, eintraege, spesenTage, saetze, sonderRoh, sachRoh, abwesenheiten, rechnungen] = await Promise.all([
      leseMitPersonalnummer('employees?select=id,first_name,last_name&order=last_name.asc,first_name.asc', (e) => lesen(e)),
      lesen(`time_entries?select=employee_id,work_date,hours,note,spesen_euro&work_date=gte.${monat}-01&work_date=lte.${bis}&order=work_date.asc`),
      lesen(`spesen_tage?select=*&work_date=gte.${monat}-01&work_date=lte.${bis}&order=work_date.asc`, false),
      lesen('spesen_saetze?select=regelwerk,schluessel,wert,gueltig_ab,bemerkung,id', false),
      lesen(`employee_sonderzahlungen?monat=eq.${monat}&select=employee_id,art,bezeichnung,betrag,monat,notiz,menge,satz`, false),
      lesen('employee_sachbezuege?select=employee_id,bezeichnung,betrag,ab_monat,bis_monat,notiz', false),
      lesen(`absences?end_date=gte.${monat}-01&start_date=lte.${bis}&select=employee_id,start_date,end_date,type,status,reason&order=start_date.asc`, false),
      lesen(`invoices?invoice_date=gte.${monat}-01&invoice_date=lte.${bis}&select=invoice_number,invoice_date,invoice_type,customer_name,net_amount,tax_rate,tax_amount,gross_amount,status,reference_invoice_number&order=invoice_date.asc`, false),
    ]);
    const fahrt = await fahrtgeldFuerMonat({ url, headers, monat, buchungen: eintraege as any });
    // Abzüge sind nur für das Büro gedacht und gehen nicht ins Paket an den Steuerberater
    const sonder = [...((sonderRoh as any[]) || []).filter((s) => s.art !== 'abzug'), ...sachbezuegeImMonat(sachRoh as any, monat), ...fahrt.zeilen];
    const versatz = satzAm(saetze, 'betrieb', 'auszahlung_monate_versatz', `${monat}-01`) ?? 1;
    const paket = baueMonatspaket({ monat, employees, eintraege, spesenTage, auszahlung: auszahlungsMonat(monat, versatz), sonder, sonderLabel: SONDERZAHLUNG_LABEL as Record<string, string>, abwesenheiten, rechnungen });
    if (paket.dateien.length === 0) return fehler(`Für ${m}/${y} gibt es keine Daten zum Senden (keine Rechnungen, Stunden, Spesen, Zulagen oder Abwesenheiten).`);

    const token = neuesToken();
    const gueltigBis = new Date(Date.now() + GUELTIG_TAGE * 86400000).toISOString();
    const ins = await fetch(`${url}/rest/v1/steuerberater_pakete`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ monat, empfaenger, token_hash: hashToken(token), gueltig_bis: gueltigBis, dateien: paket.dateien, leer: paket.leer, erstellt_von: rolle.userId }) });
    if (!ins.ok) throw new Error(await ins.text());
    const zeile = (await ins.json())[0];
    const link = `${new URL(req.url).origin}/steuerberater-paket/${token}`;

    let mail = false, mailHinweis: string | null = null;
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) mailHinweis = 'E-Mail-Versand ist für diese Instanz nicht konfiguriert. Bitte den Link selbst weitergeben.';
    else {
      try {
        const { Resend } = await import('resend');
        const { error } = await new Resend(apiKey).emails.send({
          from: 'SCAFFOLD OS <onboarding@resend.dev>', to: [empfaenger], subject: `Unterlagen ${String(m).padStart(2, '0')}/${y}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><h2 style="color:#e8590c">Unterlagen ${String(m).padStart(2, '0')}/${y}</h2><p>Die Unterlagen für den Monat ${String(m).padStart(2, '0')}/${y} stehen zum Abruf bereit (${paket.dateien.map((d) => esc(d.name)).join(', ')}).</p><p><a href="${link}" style="background:#e8590c;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Unterlagen abrufen</a></p><p style="color:#666;font-size:13px">Der Link ist ${GUELTIG_TAGE} Tage gültig und enthält personenbezogene Daten. Bitte nicht weiterleiten.</p></div>`,
        });
        if (error) throw new Error(error.message);
        mail = true;
        await fetch(`${url}/rest/v1/steuerberater_pakete?id=eq.${zeile.id}`, { method: 'PATCH', headers, body: JSON.stringify({ mail_gesendet_am: new Date().toISOString() }) }).catch(() => {});
      } catch (e: any) { mailHinweis = `Die E-Mail konnte nicht gesendet werden (${String(e?.message || e).slice(0, 120)}). Bitte den Link selbst weitergeben.`; }
    }
    return NextResponse.json({ success: true, mail, mailHinweis, link, gueltigBis, dateien: paket.dateien.map((d) => ({ name: d.name, zeilen: d.zeilen })), leer: paket.leer });
  } catch (err) { return serverErrorResponse(err, 'steuerberater-paket/POST'); }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/steuerberater_pakete?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ widerrufen_am: new Date().toISOString() }) });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'steuerberater-paket/DELETE'); }
}
