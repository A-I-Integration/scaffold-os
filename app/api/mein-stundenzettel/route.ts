import { NextRequest, NextResponse } from 'next/server';
import { requireOwnEmployeeOrAdmin, serverErrorResponse } from '@/lib/auth';
import { monatsGrenzen } from '@/lib/stundenzettel';
import { berechneZeitkonto } from '@/lib/zeitkonto';
import { firmaBundesland } from '@/lib/feiertage-server';

// ============================================================
// SCAFFOLD OS – Stundenzettel des Mitarbeiters (Reiter „Stundenzettel“ unter Meine Touren)
// GET ?employee_id=…&monat=YYYY-MM → je Tag: gebuchte Zeiten und Abschnitte, Ist/Soll/Plus-Minus; Monatssumme, Übertrag, Saldo.
// Erlaubt: der Mitarbeiter selbst, Admin und Disposition. Ohne Lohn- und Preisangaben.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const uhr = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Berlin' }).format(new Date(iso)) : null);

export async function GET(req: NextRequest) {
  try {
    const p = new URL(req.url).searchParams;
    const employeeId = p.get('employee_id') || '';
    const monat = p.get('monat') || heuteBerlin().slice(0, 7);
    const g = monatsGrenzen(monat);
    if (!UUID.test(employeeId)) return NextResponse.json({ success: false, error: 'Mitarbeiter fehlt.' }, { status: 400 });
    if (!g) return NextResponse.json({ success: false, error: 'Ungültiger Monat.' }, { status: 400 });
    const erlaubt = await requireOwnEmployeeOrAdmin(employeeId);
    if (!erlaubt.allowed) return NextResponse.json({ success: false, error: erlaubt.error || 'Keine Berechtigung.' }, { status: 403 });

    const [er, tr, ar, abr, pr] = await Promise.all([
      fetch(`${url}/rest/v1/employees?select=weekly_hours,zeitkonto_ab&id=eq.${employeeId}&limit=1`, { headers }),
      fetch(`${url}/rest/v1/time_entries?select=id,work_date,start_time,end_time,hours,break_minutes,fahrzeit_minuten,note,project_id&employee_id=eq.${employeeId}&work_date=lte.${g.bis}&order=work_date.asc,start_time.asc&limit=5000`, { headers }),
      fetch(`${url}/rest/v1/zeit_abschnitte?select=id,work_date,art,start_time,end_time,project_id,note&employee_id=eq.${employeeId}&work_date=gte.${g.von}&work_date=lte.${g.bis}&order=start_time.asc`, { headers }),
      fetch(`${url}/rest/v1/absences?select=start_date,end_date,type,status&employee_id=eq.${employeeId}&status=neq.rejected&start_date=lte.${g.bis}&limit=2000`, { headers }),
      fetch(`${url}/rest/v1/projects?select=id,name&limit=3000`, { headers }),
    ]);
    if (!tr.ok) throw new Error(await tr.text());
    // Fehlt die Spalte zeitkonto_ab noch (SQL nicht gelaufen), wird ohne sie gelesen: dann gibt es kein Konto
    let emp: any = null
    if (er.ok) emp = ((await er.json()) as any[])[0]
    else {
      const er2 = await fetch(`${url}/rest/v1/employees?select=weekly_hours&id=eq.${employeeId}&limit=1`, { headers })
      emp = er2.ok ? ((await er2.json()) as any[])[0] : null
    }
    const wochenstunden = Number(emp?.weekly_hours ?? 40) || 40;
    const kontoAb: string | null = emp?.zeitkonto_ab ?? null
    const buchungen: any[] = await tr.json();
    const abschnitte: any[] = ar.ok ? await ar.json() : []; // Tabelle kann fehlen (Migration): dann einfach leer
    const abw: any[] = abr.ok ? await abr.json() : [];
    const projekte = new Map<string, string>(((pr.ok ? await pr.json() : []) as any[]).map((x) => [x.id, x.name]));

    const konto = berechneZeitkonto({ buchungen, abwesenheiten: abw, wochenstunden, von: g.von, bis: g.bis, heute: heuteBerlin(), kontoAb, land: (await firmaBundesland())?.code });
    const tage = konto.tage
      .map((t) => ({
        ...t,
        buchungen: buchungen.filter((b) => b.work_date === t.datum).map((b) => ({
          id: b.id, von: uhr(b.start_time), bis: uhr(b.end_time), netto_h: Number(b.hours) || 0, pause_min: b.break_minutes ?? 0,
          fahrzeit_min: b.fahrzeit_minuten ?? 0, baustelle: b.project_id ? projekte.get(b.project_id) ?? null : null, notiz: b.note ?? null,
        })),
        abschnitte: abschnitte.filter((a) => a.work_date === t.datum).map((a) => ({
          id: a.id, art: a.art, von: uhr(a.start_time), bis: uhr(a.end_time), baustelle: a.project_id ? projekte.get(a.project_id) ?? null : null, notiz: a.note ?? null,
        })),
      }))
      // Nur Tage mit Inhalt oder Soll zeigen (Wochenenden ohne Buchung bleiben weg)
      .filter((t) => t.buchungen.length > 0 || t.abschnitte.length > 0 || t.soll_min > 0 || t.abwesenheit || t.laeuft);
    return NextResponse.json({ success: true, monat, wochenstunden, tage, uebertrag_min: konto.uebertrag_min, summe: konto.monat, gesamt_min: konto.gesamt_min, konto_start: konto.konto_start, aktiv: konto.aktiv, ausgleich_bis: konto.ausgleich_bis, schuld_ueber_grenze: konto.schuld_ueber_grenze, guthaben_ueber_grenze: konto.guthaben_ueber_grenze });
  } catch (err) {
    return serverErrorResponse(err, 'mein-stundenzettel GET');
  }
}
