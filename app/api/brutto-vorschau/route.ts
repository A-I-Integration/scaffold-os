import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { leseAlleZeilen } from '@/lib/zeit-validierung';
import { monatsGrenzen, type ZeitBuchung } from '@/lib/stundenzettel';
import { wirksameLoehne, type Stundenlohn, type LohnEintrag } from '@/lib/stundenlohn';
import { verteileSpesen } from '@/lib/spesen-zentral';
import { ladeSpesenTage } from '@/lib/spesen-server';
import { SONDERZAHLUNG_LABEL } from '@/lib/konditionen';
import { sachbezuegeImMonat } from '@/lib/sachbezuege';
import { fahrtgeldFuerMonat } from '@/lib/fahrtgeld-server';
import { bruttoVorschau } from '@/lib/brutto-vorschau';
import { firmaBundesland } from '@/lib/feiertage-server';
import { normalisiereZuschlaege } from '@/lib/zuschlaege';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Brutto-Vorschau (nur Chef): GET ?monat=JJJJ-MM
// Keine Lohnabrechnung. Siehe lib/brutto-vorschau.ts.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

// Zuschläge des Betriebs (company_settings.zuschlaege, SQL phase-252); fehlt die Spalte oder ist nichts eingestellt: alles aus.
async function ladeZuschlaege() {
  try {
    const r = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=zuschlaege`, { headers });
    if (!r.ok) return normalisiereZuschlaege(null);
    return normalisiereZuschlaege((await r.json())?.[0]?.zuschlaege);
  } catch { return normalisiereZuschlaege(null); }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const monat = new URL(req.url).searchParams.get('monat') || '';
  const g = monatsGrenzen(monat);
  if (!g) return NextResponse.json({ success: false, error: 'monat im Format JJJJ-MM erforderlich' }, { status: 400 });
  try {
    const lies = async (pfad: string, pflicht = true) => {
      const r = await fetch(`${url}/rest/v1/${pfad}`, { headers });
      if (!r.ok) { if (pflicht) throw new Error(await r.text()); return null; }
      return r.json();
    };
    const buchungsUrl = (sp: string) => `${url}/rest/v1/time_entries?select=${sp}&work_date=gte.${g.von}&work_date=lte.${g.bis}&order=work_date.asc`;
    let buchungen: ZeitBuchung[];
    try { buchungen = await leseAlleZeilen<ZeitBuchung>(buchungsUrl('id,employee_id,project_id,work_date,hours,start_time,end_time,spesen_euro'), headers); }
    catch { buchungen = await leseAlleZeilen<ZeitBuchung>(buchungsUrl('id,employee_id,project_id,work_date,hours,start_time,end_time'), headers); }

    const [emp, wages, sonderRoh, sachRoh, abw] = await Promise.all([
      (async () => (await lies('employees?select=id,first_name,last_name,weekly_hours,tages_soll&order=last_name.asc,first_name.asc', false)) ?? lies('employees?select=id,first_name,last_name,weekly_hours&order=last_name.asc,first_name.asc'))(), // tages_soll: SQL phase-202
      (async () => (await lies('employee_wages?select=employee_id,lohnart,stundenlohn,monatsgehalt,gueltig_ab', false)) ?? lies('employee_wages?select=employee_id,stundenlohn,gueltig_ab'))(), // ältere Datenbank ohne Gehaltsspalten
      lies(`employee_sonderzahlungen?monat=eq.${filterWert(monat)}&select=employee_id,art,bezeichnung,betrag`, false),
      lies('employee_sachbezuege?select=employee_id,bezeichnung,betrag,ab_monat,bis_monat', false),
      lies(`absences?end_date=gte.${g.von}&start_date=lte.${g.bis}&select=employee_id,start_date,end_date,type,status`, false),
    ]);
    const fahrt = await fahrtgeldFuerMonat({ url, headers, monat, buchungen: buchungen as any });
    const sonder = [...((sonderRoh || []) as any[]), ...sachbezuegeImMonat(sachRoh as any, monat), ...fahrt.zeilen];
    const loehne: Record<string, Pick<Stundenlohn, 'stundenlohn' | 'gueltig_ab'>[]> = {};
    const wochen: Record<string, unknown> = {};
    for (const m of emp as { id: string; weekly_hours?: unknown }[]) wochen[m.id] = m.weekly_hours;
    const rohLoehne: Record<string, LohnEintrag[]> = {};
    for (const l of wages as any[]) (rohLoehne[l.employee_id] ??= []).push(l);
    for (const [id, eintraege] of Object.entries(rohLoehne)) loehne[id] = wirksameLoehne(eintraege, wochen[id]);

    const { tage: spesenTage } = await ladeSpesenTage(g.von, g.bis);
    const sv = verteileSpesen(buchungen, spesenTage);
    const spesenJe: Record<string, number> = {};
    buchungen.forEach((b, i) => { const t = sv.jeBuchung[i]; if (t > 0) spesenJe[b.employee_id] = (spesenJe[b.employee_id] || 0) + t; });

    // Für die Mehrarbeit zählen ganze Kalenderwochen: Buchungen 6 Tage vor und nach dem Monat dazu (nur wenn Mehrarbeit eingestellt ist)
    const zuschlaege = await ladeZuschlaege();
    let buchungenUmfeld: ZeitBuchung[] | undefined;
    if (zuschlaege.mehrarbeit.aktiv) {
      const tag = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
      try { buchungenUmfeld = await leseAlleZeilen<ZeitBuchung>(`${url}/rest/v1/time_entries?select=employee_id,work_date,hours&work_date=gte.${tag(g.von, -6)}&work_date=lte.${tag(g.bis, 6)}&order=work_date.asc`, headers); }
      catch { buchungenUmfeld = undefined; }
    }

    const erg = bruttoVorschau({
      monat,
      mitarbeiter: (emp as any[]).map((m) => ({ id: m.id, name: `${m.last_name}, ${m.first_name}`.trim(), weekly_hours: m.weekly_hours, tages_soll: m.tages_soll })),
      buchungen, loehne,
      sonder: ((sonder || []) as any[]).map((s) => ({ employee_id: s.employee_id, art: s.art, art_label: SONDERZAHLUNG_LABEL[s.art] || s.art, bezeichnung: s.bezeichnung, betrag: s.betrag == null ? null : Number(s.betrag) })),
      spesenJeMitarbeiter: spesenJe,
      abwesenheiten: (abw || []) as any[],
      land: (await firmaBundesland())?.code,
      zuschlaege,
      buchungenUmfeld,
    });
    return NextResponse.json({ success: true, monat, ...erg });
  } catch (err) {
    return serverErrorResponse(err, 'brutto-vorschau/GET');
  }
}
