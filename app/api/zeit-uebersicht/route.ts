import { REST_FILTER_ZEITERFASSUNG } from '@/lib/personal-planung';
import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { leseAlleZeilen } from '@/lib/zeit-validierung';
import { firmaBundesland } from '@/lib/feiertage-server';

// ============================================================
// SCAFFOLD OS – Daten für die Tagesübersicht der Zeiterfassung (je Mitarbeiter und Tag)
// GET ?month=JJJJ-MM: Chef, Dispo, Bauleiter (nur lesen)
// Liefert Mitarbeiter (mit Soll je Wochentag, falls hinterlegt), Stempelzeiten, Abschnitte Fortbildung/Schlechtwetter und Abwesenheiten.
// Berechnet wird im Browser (lib/zeit-uebersicht.ts).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter']);
  if (!rolle.ok) return rolle.response;
  const month = new URL(req.url).searchParams.get('month') || '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fehler('month=JJJJ-MM erforderlich');
  const [y, m] = month.split('-').map(Number);
  const von = `${month}-01`;
  const bis = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  try {
    // Mit Soll je Wochentag (Spalte employees.tages_soll, SQL phase-202); fehlt sie noch, läuft die Abfrage ohne.
    const empMit = `${url}/rest/v1/employees?select=id,first_name,last_name,weekly_hours,status,tages_soll&${REST_FILTER_ZEITERFASSUNG}&order=last_name.asc,first_name.asc,id.asc`;
    const empOhne = `${url}/rest/v1/employees?select=id,first_name,last_name,weekly_hours,status&${REST_FILTER_ZEITERFASSUNG}&order=last_name.asc,first_name.asc,id.asc`;
    let spalteFehlt = false;
    const mitarbeiterLesen = async () => {
      try { return await leseAlleZeilen<any>(empMit, headers); }
      catch { spalteFehlt = true; return leseAlleZeilen<any>(empOhne, headers); }
    };
    const [mitarbeiter, eintraege] = await Promise.all([
      mitarbeiterLesen(),
      leseAlleZeilen<any>(`${url}/rest/v1/time_entries?select=employee_id,work_date,hours&work_date=gte.${von}&work_date=lte.${bis}&order=work_date.asc,id.asc`, headers),
    ]);
    // Abschnitte und Abwesenheiten: fehlt die Tabelle, bleibt die Übersicht ohne sie nutzbar.
    const abschnitte = await leseAlleZeilen<any>(`${url}/rest/v1/zeit_abschnitte?select=employee_id,work_date,art,start_time,end_time&work_date=gte.${von}&work_date=lte.${bis}&art=in.(fortbildung,schlechtwetter)&order=work_date.asc,id.asc`, headers).catch(() => []);
    const abwesenheiten = await leseAlleZeilen<any>(`${url}/rest/v1/absences?select=employee_id,start_date,end_date,type,status&start_date=lte.${bis}&end_date=gte.${von}&order=start_date.asc,id.asc`, headers).catch(() => []);
    return NextResponse.json({ success: true, von, bis, mitarbeiter, eintraege, abschnitte, abwesenheiten, spalteFehlt, bundesland: (await firmaBundesland())?.code ?? null });
  } catch (err) {
    return serverErrorResponse(err, 'zeit-uebersicht/GET');
  }
}
