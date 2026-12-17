import { REST_FILTER_PLANBAR } from '@/lib/personal-planung';
import { istKrankArt } from '@/lib/abwesenheit'
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { validiere, wochenplanungEinsatzSchema } from '@/lib/validation';
import { wirksamesMietende } from '@/lib/miete';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Wochenplanung (Phase 54)
//
// GET ?start=YYYY-MM-DD&end=YYYY-MM-DD
//   → Mitarbeiter, Einsätze (Drag & Drop) UND Abwesenheiten im
//     Zeitraum zusammen – die Wochenplan-Seite braucht beides, um
//     die Zellen korrekt darzustellen (Urlaub/Krankheit gesperrt,
//     sonst per Drag & Drop änderbar).
// POST { employee_id, einsatz_datum, project_id } → setzt/ändert den
//   Einsatz eines Tages (Upsert über den UNIQUE-Index)
// DELETE ?employee_id=...&einsatz_datum=... → Einsatz entfernen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };

const SCHREIB_ROLLEN = ['admin', 'disponent', 'bauleiter'];

async function callerRole(): Promise<{ role: string | null; employeeId: string | null }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { role: null, employeeId: null };
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    const empRes = await fetch(`${url}/rest/v1/employees?select=id&user_id=eq.${user.id}&limit=1`, { headers });
    const empRows = empRes.ok ? await empRes.json() : [];
    return { role: profile?.role || null, employeeId: empRows?.[0]?.id || null };
  } catch { return { role: null, employeeId: null }; }
}

export async function GET(req: NextRequest) {
  const caller = await callerRole();
  if (!caller.role) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const start = searchParams.get('start');
    const end = searchParams.get('end');
    if (!start || !end) return NextResponse.json({ success: false, error: 'start und end erforderlich' }, { status: 400 });

    // NEU (Phase 55): Bauleiter sieht/plant NUR seine eigene Kolonne (bei
    // 15-20 Kolonnen sonst unübersichtlich und nicht seine Zuständigkeit) –
    // Admin/Disposition sehen weiterhin alle Mitarbeiter.
    let mitarbeiterFilter = '';
    if (caller.role === 'bauleiter' && caller.employeeId) {
      const kRes = await fetch(`${url}/rest/v1/kolonnen?bauleiter_id=eq.${caller.employeeId}&select=id`, { headers });
      const kRows = kRes.ok ? await kRes.json() : [];
      const kolonneIds = kRows.map((k: any) => k.id);
      if (kolonneIds.length > 0) {
        mitarbeiterFilter = `&or=(kolonne_id.in.(${kolonneIds.join(',')}),id.eq.${caller.employeeId})`;
      } else {
        mitarbeiterFilter = `&id=eq.${caller.employeeId}`;
      }
    }

    const [empRes, einsatzRes, absenceRes, projRes] = await Promise.all([
      fetch(`${url}/rest/v1/employees?select=id,first_name,last_name,status,kolonne_id&status=eq.active&${REST_FILTER_PLANBAR}&order=last_name.asc,first_name.asc${mitarbeiterFilter}`, { headers }),
      fetch(`${url}/rest/v1/taeglicher_einsatz?einsatz_datum=gte.${filterWert(start)}&einsatz_datum=lte.${filterWert(end)}&select=*,project:project_id(id,name)`, { headers }),
      fetch(`${url}/rest/v1/absences?or=(status.eq.approved,type.eq.sick)&start_date=lte.${filterWert(end)}&end_date=gte.${filterWert(start)}&select=*`, { headers }),
      fetch(`${url}/rest/v1/projects?status=eq.active&select=id,name,data`, { headers }),
    ]);
    if (!empRes.ok) throw new Error(await empRes.text());
    if (!einsatzRes.ok) throw new Error(await einsatzRes.text());
    if (!absenceRes.ok) throw new Error(await absenceRes.text());
    if (!projRes.ok) throw new Error(await projRes.text());

    return NextResponse.json({
      success: true,
      employees: await empRes.json(),
      einsaetze: await einsatzRes.json(),
      absences: await absenceRes.json(),
      projects: await projRes.json(),
    });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  const caller = await callerRole();
  if (!caller.role || !SCHREIB_ROLLEN.includes(caller.role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin, Disposition und Bauleiter dürfen die Wochenplanung ändern.' }, { status: 403 });
  }
  try {
    const parsed = validiere(wochenplanungEinsatzSchema, await req.json());
    if (!parsed.ok) return parsed.response;
    const { employee_id, einsatz_datum, project_id, notiz } = parsed.data;
    // NEU (Phase 55): Bauleiter darf nur Mitarbeiter seiner eigenen Kolonne
    // (oder sich selbst) einplanen – verhindert versehentliches/absichtliches
    // Einteilen fremder Kolonnen.
    if (caller.role === 'bauleiter' && caller.employeeId && employee_id !== caller.employeeId) {
      const kRes = await fetch(`${url}/rest/v1/employees?id=eq.${employee_id}&select=kolonne_id`, { headers });
      const kRows = kRes.ok ? await kRes.json() : [];
      const zielKolonne = kRows?.[0]?.kolonne_id;
      const eigeneKolonnenRes = await fetch(`${url}/rest/v1/kolonnen?bauleiter_id=eq.${caller.employeeId}&select=id`, { headers });
      const eigeneKolonnen = eigeneKolonnenRes.ok ? await eigeneKolonnenRes.json() : [];
      const istEigeneKolonne = eigeneKolonnen.some((k: any) => k.id === zielKolonne);
      if (!istEigeneKolonne) {
        return NextResponse.json({ success: false, error: 'Dieser Mitarbeiter gehört nicht zu deiner Kolonne.' }, { status: 403 });
      }
    }
    // Abwesenheiten des Mitarbeiters laden (genehmigter Urlaub/Abwesenheit und Krankmeldungen, wie in der Wochenplan-Ansicht).
    const absRes = await fetch(`${url}/rest/v1/absences?employee_id=eq.${employee_id}&select=type,status,start_date,end_date`, { headers });
    const absenzen: { type: string; status: string; start_date: string; end_date: string }[] = absRes.ok ? await absRes.json() : [];
    const abwesend = (tag: string) => absenzen.some((a) => (a.status === 'approved' || istKrankArt(a.type)) && a.start_date <= tag && tag <= a.end_date);

    // Der gezogene Tag selbst: an einem Abwesenheitstag wird nicht eingeplant (die Oberfläche sperrt das schon, der Server auch).
    if (project_id && abwesend(einsatz_datum)) {
      return NextResponse.json({ success: false, error: 'Der Mitarbeiter ist an diesem Tag abwesend (Urlaub oder Krankheit).' }, { status: 409 });
    }

    // Läuft der Auftrag über mehrere Tage/Wochen, wird der Mitarbeiter für die gesamte Dauer eingetragen (Mo–Fr),
    // ausgehend vom gezogenen Tag. Regeln:
    //  - Projektende ist der letzte Tag (eingeschlossen), gezählt werden nur Werktage Mo–Fr.
    //  - "dauer" (Wochen) ergibt Wochen × 5 Werktage.
    //  - Abwesenheitstage werden übersprungen (zählen aber zur Dauer), ebenso Tage, an denen der Mitarbeiter schon auf
    //    einer ANDEREN Baustelle eingeplant ist (nur der gezogene Tag selbst wird bewusst überschrieben).
    const erstellteTage: string[] = [einsatz_datum];
    const uebersprungeneTage: { datum: string; grund: 'abwesend' | 'andere_baustelle' }[] = [];
    if (project_id) {
      const projRes = await fetch(`${url}/rest/v1/projects?id=eq.${project_id}&select=data`, { headers });
      const projRows = projRes.ok ? await projRes.json() : [];
      const step1 = projRows?.[0]?.data?.step1;
      const MAX_TAGE = 120;
      const tagPlus = (start: string, n: number) => {
        const d = new Date(`${start}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + n);
        return d;
      };
      // Folgetage (ohne den Starttag), die zu bearbeiten sind
      const folgetage: string[] = [];
      // Ende = eingetragenes Projektende, nur eine Verlängerung schiebt es nach hinten
      const wirkEnde = wirksamesMietende(step1?.projektende, projRows?.[0]?.data?.mietVerlaengertBis);
      if (wirkEnde) {
        const ende = wirkEnde.slice(0, 10);
        for (let i = 1; i < MAX_TAGE; i++) {
          const d = tagPlus(einsatz_datum, i);
          const iso = d.toISOString().slice(0, 10);
          if (iso > ende) break;
          if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
          folgetage.push(iso);
        }
      } else if (step1?.dauer) {
        // "dauer" ist bei Aufmaß-Projekten in WOCHEN hinterlegt. Bei CAD/GAEB/Brücken-Angeboten ist der Wert weniger
        // einheitlich gepflegt – bewusst als grobe Näherung behandelt.
        const wochen = parseFloat(step1.dauer);
        const anzahlWerktage = !isNaN(wochen) && wochen > 0 ? Math.round(wochen * 5) : 0;
        for (let i = 1; folgetage.length < anzahlWerktage - 1 && i < MAX_TAGE; i++) {
          const d = tagPlus(einsatz_datum, i);
          if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
          folgetage.push(d.toISOString().slice(0, 10));
        }
      }
      for (const iso of folgetage) {
        if (abwesend(iso)) { uebersprungeneTage.push({ datum: iso, grund: 'abwesend' }); continue; }
        const belegtRes = await fetch(`${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${employee_id}&einsatz_datum=eq.${iso}&select=project_id`, { headers });
        const belegt = belegtRes.ok ? await belegtRes.json() : [];
        if (belegt.length > 0 && belegt[0].project_id && belegt[0].project_id !== project_id) {
          uebersprungeneTage.push({ datum: iso, grund: 'andere_baustelle' });
          continue;
        }
        // "resolution=merge-duplicates" wirkt bei PostgREST nur mit explizitem on_conflict-Parameter (UNIQUE-Index).
        await fetch(`${url}/rest/v1/taeglicher_einsatz?on_conflict=employee_id,einsatz_datum`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ employee_id, einsatz_datum: iso, project_id, notiz: notiz || null, updated_at: new Date().toISOString() }),
        }).catch(() => { /* einzelnen Tag überspringen, Rest weiterlaufen lassen */ });
        erstellteTage.push(iso);
      }
    }

    // FIX (Team-Chaos): bevor der Einsatz des Tages überschrieben wird,
    // merken, welches Projekt an diesem Tag bisher eingetragen war – damit
    // danach geprüft werden kann, ob der Mitarbeiter dort noch gebraucht
    // wird (siehe unten "verwaiste Team-Zuweisung entfernen").
    const altRes = await fetch(
      `${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${employee_id}&einsatz_datum=eq.${einsatz_datum}&select=project_id`,
      { headers }
    );
    const altRows = altRes.ok ? await altRes.json() : [];
    const altesProjectId: string | null = altRows?.[0]?.project_id || null;

    // FIX (Bug aus den Logs, 23505 unique_violation): "resolution=merge-
    // duplicates" braucht bei PostgREST den on_conflict-Parameter, sonst
    // schlägt der Upsert fehl, sobald für diesen Mitarbeiter/Tag schon ein
    // Eintrag existiert (z.B. beim Verschieben auf einen Tag, der schon
    // belegt war) - der Nutzer sah dann nur "Da ist leider etwas
    // schiefgelaufen" ohne erkennbaren Grund.
    const res = await fetch(`${url}/rest/v1/taeglicher_einsatz?on_conflict=employee_id,einsatz_datum`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ employee_id, einsatz_datum, project_id: project_id || null, notiz: notiz || null, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();

    // NEU: Wochenplanung und Team-Zuweisung (project_assignments) waren
    // bisher zwei komplett getrennte Systeme – beim täglichen Einsatz
    // automatisch auch die Team-Zuweisung anlegen (falls noch nicht
    // vorhanden), damit "wer ist im Team" und "wer ist wann eingeteilt"
    // zusammenpassen. Nur bei tatsächlicher Projekt-Zuordnung (nicht beim
    // Entfernen/Freistellen).
    if (project_id) {
      const vorhandenRes = await fetch(`${url}/rest/v1/project_assignments?project_id=eq.${project_id}&employee_id=eq.${employee_id}&select=id`, { headers });
      const vorhanden = vorhandenRes.ok ? await vorhandenRes.json() : [];
      if (vorhanden.length === 0) {
        await fetch(`${url}/rest/v1/project_assignments`, {
          method: 'POST', headers,
          body: JSON.stringify({ project_id, employee_id, rolle: 'helfer' }),
        }).catch(() => { /* nicht kritisch – Tageseinsatz bleibt trotzdem gespeichert */ });
      }
    }

    // FIX (Team-Chaos): wechselt der Mitarbeiter an diesem Tag von einem
    // Projekt zu einem anderen (oder wird freigestellt), und ist er auf dem
    // ALTEN Projekt an KEINEM anderen Tag mehr eingeplant, dann die
    // automatisch angelegte Team-Zuweisung (project_assignments) dort
    // wieder entfernen – sonst bleibt die "Team"-Liste auf der
    // Baustellenseite stehen, obwohl in der Wochenplanung längst jemand
    // anders eingetragen ist ("nicht änderbar"-Chaos).
    // WICHTIG: es wird NUR eine automatisch (von diesem Sync) angelegte
    // Zuweisung entfernt (created_by ist dabei immer NULL, siehe oben) –
    // manuell im Team-Bereich hinzugefügte Mitarbeiter (created_by gesetzt)
    // werden nie automatisch entfernt.
    if (altesProjectId && altesProjectId !== (project_id || null)) {
      const nochEingeplantRes = await fetch(
        `${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${employee_id}&project_id=eq.${altesProjectId}&select=einsatz_datum&limit=1`,
        { headers }
      );
      const nochEingeplant = nochEingeplantRes.ok ? await nochEingeplantRes.json() : [];
      if (nochEingeplant.length === 0) {
        await fetch(
          `${url}/rest/v1/project_assignments?project_id=eq.${altesProjectId}&employee_id=eq.${employee_id}&created_by=is.null`,
          { method: 'DELETE', headers }
        ).catch(() => { /* nicht kritisch – Wochenplanung bleibt trotzdem korrekt */ });
      }
    }

    return NextResponse.json({ success: true, einsatz: rows[0], erstellteTage, uebersprungeneTage });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  const caller = await callerRole();
  if (!caller.role || !SCHREIB_ROLLEN.includes(caller.role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin, Disposition und Bauleiter dürfen die Wochenplanung ändern.' }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get('employee_id');
    const datum = searchParams.get('einsatz_datum');
    if (!employeeId || !datum) return NextResponse.json({ success: false, error: 'employee_id und einsatz_datum erforderlich' }, { status: 400 });

    // FIX (Team-Chaos): wie bei POST – vor dem Löschen merken, welches
    // Projekt betroffen war, damit danach eine verwaiste automatische
    // Team-Zuweisung entfernt werden kann.
    const altRes = await fetch(
      `${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${filterWert(employeeId)}&einsatz_datum=eq.${filterWert(datum)}&select=project_id`,
      { headers }
    );
    const altRows = altRes.ok ? await altRes.json() : [];
    const altesProjectId: string | null = altRows?.[0]?.project_id || null;

    const res = await fetch(`${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${filterWert(employeeId)}&einsatz_datum=eq.${filterWert(datum)}`, { method: 'DELETE', headers });
    if (!res.ok) throw new Error(await res.text());

    if (altesProjectId) {
      const nochEingeplantRes = await fetch(
        `${url}/rest/v1/taeglicher_einsatz?employee_id=eq.${filterWert(employeeId)}&project_id=eq.${altesProjectId}&select=einsatz_datum&limit=1`,
        { headers }
      );
      const nochEingeplant = nochEingeplantRes.ok ? await nochEingeplantRes.json() : [];
      if (nochEingeplant.length === 0) {
        await fetch(
          `${url}/rest/v1/project_assignments?project_id=eq.${altesProjectId}&employee_id=eq.${filterWert(employeeId)}&created_by=is.null`,
          { method: 'DELETE', headers }
        ).catch(() => { /* nicht kritisch */ });
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
