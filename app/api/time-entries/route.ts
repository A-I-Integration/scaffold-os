import { NextResponse } from 'next/server';
import { computeNetHours } from '@/lib/worktime';
import { serverErrorResponse, requireOwnEmployeeOrAdmin, forbiddenResponse, pruefeRolle } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { pruefeZeitFelder } from '@/lib/zeit-validierung';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Zeiterfassung API (Stempeln)
//
// NEU (Zeiterfassung-Feinschliff, Nr. 6):
//   • Beim Ausstempeln wird jetzt die automatische Pause
//     abgezogen (30 min bei mehr als 6 h, 45 min bei mehr als 9 h – lib/worktime.ts)
//     und in break_minutes gespeichert.
//   • PUT akzeptiert zusätzlich start_time, work_date und
//     break_minutes (für Korrekturen durch Admin/Dispo).
//   Hinweis: Diese Datei war vorher einzeilig formatiert,
//   inhaltlich wurde nur ergänzt – nichts entfernt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

// GET /api/time-entries?employee_id=...&from=YYYY-MM-DD&to=YYYY-MM-DD
export async function GET(req: Request) {
  const rolle = await pruefeRolle(ROLLEN.ALLE);
  if (!rolle.ok) return rolle.response;
  try {
    const { searchParams } = new URL(req.url);
    let employeeId = searchParams.get('employee_id');
    // Alle Zeiten sehen nur Büro und Bauleiter (Monatsübersicht). Alle anderen sehen nur die eigenen.
    if (!ROLLEN.ADMIN_DISPO_BAULEITER.includes(rolle.role as never)) {
      const eRes = await fetch(`${url}/rest/v1/employees?select=id&user_id=eq.${rolle.userId}&limit=1`, { headers });
      const eRows = eRes.ok ? await eRes.json() : [];
      const eigene = eRows?.[0]?.id as string | undefined;
      if (!eigene) return NextResponse.json({ success: true, entries: [] });
      if (employeeId && employeeId !== eigene) return forbiddenResponse('Du darfst nur deine eigenen Zeiten sehen.');
      employeeId = eigene;
    }
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    let endpoint = `${url}/rest/v1/time_entries?select=*,employee:employee_id(id,first_name,last_name)&order=work_date.desc,start_time.desc`;
    if (employeeId) endpoint += `&employee_id=eq.${filterWert(employeeId)}`;
    if (from) endpoint += `&work_date=gte.${filterWert(from)}`;
    if (to) endpoint += `&work_date=lte.${filterWert(to)}`;

    const res = await fetch(endpoint, { headers });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, entries: await res.json() });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// POST /api/time-entries – Einstempeln oder manuellen Eintrag anlegen
// Einstempeln: { employee_id, tour_id?, project_id?, note? } → start_time = jetzt
// Manuell:     { employee_id, work_date, hours, break_minutes?, note? }
export async function POST(req: Request) {
  const rolle = await pruefeRolle(ROLLEN.ALLE);
  if (!rolle.ok) return rolle.response;
  const buero = ROLLEN.ADMIN_DISPO.includes(rolle.role as never);
  try {
    const body = await req.json();
    const { employee_id, work_date, hours, break_minutes, tour_id, project_id, note } = body;
    // Eigene Zeiten selbst eintragen/ändern dürfen nur Admin und Disposition. Alle anderen können nur einstempeln (Zeit = jetzt).
    if (!buero && (hours !== undefined || break_minutes !== undefined || work_date !== undefined)) {
      return forbiddenResponse('Zeiten nachtragen dürfen nur Admin und Disposition. Du kannst nur ein- und ausstempeln.');
    }

    if (!employee_id) {
      return NextResponse.json({ success: false, error: 'employee_id erforderlich' }, { status: 400 });
    }
    const feldFehler = pruefeZeitFelder({ hours, break_minutes, work_date });
    if (feldFehler) return NextResponse.json({ success: false, error: feldFehler }, { status: 400 });

    // FIX (Mitarbeiter-Bereich-Audit): ohne diese Prüfung konnte jeder
    // eingeloggte Nutzer für eine beliebige employee_id stempeln.
    const auth = await requireOwnEmployeeOrAdmin(employee_id);
    if (!auth.allowed) return forbiddenResponse(auth.error);

    const now = new Date();
    const entry: any = {
      employee_id,
      work_date: work_date || now.toISOString().split('T')[0],
      note: note || null,
      tour_id: tour_id || null,
      project_id: project_id || null,
    };

    if (hours !== undefined && hours !== null) {
      // Manueller Eintrag mit Stundenzahl (Netto)
      entry.hours = hours;
      if (break_minutes !== undefined && break_minutes !== null) {
        entry.break_minutes = break_minutes;
      }
    } else {
      // Einstempeln: Startzeit = jetzt; Stunden + Pause beim Ausstempeln
      entry.start_time = now.toISOString();
    }

    const res = await fetch(`${url}/rest/v1/time_entries`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, entry: (await res.json())[0] });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// PUT /api/time-entries – Ausstempeln oder Eintrag korrigieren
// { id, end_time?, start_time?, work_date?, hours?, break_minutes?, note? }
//
// Auto-Berechnung: Wenn KEINE manuellen Stunden übergeben werden und
// Start + Ende bekannt sind (aus Update oder Bestand), werden Pause
// (30/45-Regel) und Netto-Stunden automatisch gesetzt.
export async function PUT(req: Request) {
  const rolle = await pruefeRolle(ROLLEN.ALLE);
  if (!rolle.ok) return rolle.response;
  const buero = ROLLEN.ADMIN_DISPO.includes(rolle.role as never);
  try {
    const body = await req.json();
    const { id, start_time, end_time, work_date, hours, break_minutes, note } = body;
    // Alle außer Admin/Disposition dürfen nur ausstempeln: nichts anderes ändern (Start, Datum, Stunden, Pause, Notiz).
    if (!buero && (start_time !== undefined || work_date !== undefined || hours !== undefined || break_minutes !== undefined || note !== undefined)) {
      return forbiddenResponse('Zeiten ändern dürfen nur Admin und Disposition. Du kannst nur ausstempeln.');
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }
    const feldFehler = pruefeZeitFelder({ hours, break_minutes, work_date });
    if (feldFehler) return NextResponse.json({ success: false, error: feldFehler }, { status: 400 });

    // FIX (Mitarbeiter-Bereich-Audit): ohne diese Prüfung konnte jeder
    // eingeloggte Nutzer JEDEN Zeiteintrag per id ändern (fremde Stunden,
    // Uhrzeiten, Notizen) – unabhängig davon, wem der Eintrag gehört.
    const owner = await fetch(`${url}/rest/v1/time_entries?id=eq.${id}&select=employee_id`, { headers });
    if (!owner.ok) throw new Error(await owner.text());
    const ownerRows = await owner.json();
    if (!ownerRows?.[0]) {
      return NextResponse.json({ success: false, error: 'Eintrag nicht gefunden.' }, { status: 404 });
    }
    const auth = await requireOwnEmployeeOrAdmin(ownerRows[0].employee_id);
    if (!auth.allowed) return forbiddenResponse(auth.error);
    if (!buero) {
      // Nur ein noch offener Eintrag kann ausgestempelt werden; die Endzeit setzt der Server (jetzt), nicht der Browser.
      const offen = await fetch(`${url}/rest/v1/time_entries?id=eq.${id}&select=end_time`, { headers });
      if (!offen.ok) throw new Error(await offen.text());
      if ((await offen.json())?.[0]?.end_time) return forbiddenResponse('Dieser Eintrag ist schon abgeschlossen. Änderungen nur durch Admin oder Disposition.');
      body.end_time = new Date().toISOString();
    }

    const updates: any = { updated_at: new Date().toISOString() };
    if (note !== undefined) updates.note = note;
    if (work_date) updates.work_date = work_date;
    if (start_time) updates.start_time = start_time;
    if (body.end_time) updates.end_time = body.end_time;

    if (hours !== undefined && hours !== null) {
      // Manuelle (Netto-)Stunden → keine Auto-Berechnung
      updates.hours = hours;
      if (break_minutes !== undefined && break_minutes !== null) {
        updates.break_minutes = break_minutes;
      }
    } else if (start_time || body.end_time) {
      // Start/Ende geändert oder Ausstempeln → Pause + Netto automatisch
      const existing = await fetch(
        `${url}/rest/v1/time_entries?id=eq.${id}&select=start_time,end_time`,
        { headers }
      );
      if (existing.ok) {
        const rows = await existing.json();
        const finalStart = start_time || rows?.[0]?.start_time;
        const finalEnd = body.end_time || rows?.[0]?.end_time;
        if (finalStart && finalEnd) {
          const net = computeNetHours(finalStart, finalEnd);
          if (net) {
            updates.hours = net.hours;
            updates.break_minutes = net.breakMinutes;
          }
        }
      }
    } else if (break_minutes !== undefined && break_minutes !== null) {
      // Nur Pause korrigiert (Stunden bleiben, wie sie sind)
      updates.break_minutes = break_minutes;
    }

    const res = await fetch(`${url}/rest/v1/time_entries?id=eq.${id}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, entry: (await res.json())[0] });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
