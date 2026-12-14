'use server';

// ============================================================
// SCAFFOLD OS – Mitarbeiter-Planung Server Actions
// ============================================================

import { NICHT_PLANBARE_ROLLEN } from '@/lib/personal-planung';
import { istAbsenceType, istKrankArt, planeNachGenehmigungUm } from '@/lib/abwesenheit';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
// NEU (E-Mail-Benachrichtigungen): Versand Fehler brechen die Aktionen nie
import { notifyAbsenceCreated, notifyAbsenceDecision } from '@/lib/notify';
import { planeEinsaetzeUm } from '@/lib/einsatz-umplanen';
import {
  Employee,
  EmployeeWithSkills,
  EmployeeSkill,
  Absence,
  TourPlan,
  TourAssignment,
  EmployeeStats,
  EmployeeRecommendation,
} from '@/types/employees';

// ═══════════════════════════════════════════════════════════
// HILFSFUNKTIONEN
// ═══════════════════════════════════════════════════════════

async function checkAdminOrDisponent(supabase: any): Promise<{ allowed: boolean; userId?: string; error?: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { allowed: false, error: 'Nicht authentifiziert' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || !['admin', 'disponent'].includes(profile.role)) {
    return { allowed: false, error: 'Keine Berechtigung' };
  }

  return { allowed: true, userId: user.id };
}

// NEU (Mitarbeiter-Bereich-Audit): ohne diese Prüfung konnte jeder
// eingeloggte Nutzer eine Abwesenheit für eine BELIEBIGE employee_id
// beantragen (Urlaub/Krank im Namen eines Kollegen). Erlaubt: admin/
// disponent (dürfen für andere handeln) ODER die employee_id gehört
// zum eigenen Login (employees.user_id = eigene User-ID).
async function checkOwnEmployeeOrAdmin(supabase: any, employeeId: string): Promise<{ allowed: boolean; userId?: string; error?: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { allowed: false, error: 'Nicht authentifiziert' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile && ['admin', 'disponent'].includes(profile.role)) {
    return { allowed: true, userId: user.id };
  }

  const { data: ownEmployee } = await supabase
    .from('employees')
    .select('id')
    .eq('id', employeeId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (ownEmployee) return { allowed: true, userId: user.id };

  return { allowed: false, error: 'Du darfst nur für dich selbst eine Abwesenheit beantragen.' };
}

function getTodayDate(): string {
  return new Date().toISOString().split('T')[0];
}

// ═══════════════════════════════════════════════════════════
// EMPLOYEES
// ═══════════════════════════════════════════════════════════

// ohneBuero: Büro/kaufm. Angestellte werden nicht auf Baustellen oder Touren eingeteilt (Disposition, Teamauswahl)
export async function getEmployees(opts?: { ohneBuero?: boolean }): Promise<EmployeeWithSkills[]> {
  const supabase = await createClient();

  let abfrage = supabase
    .from('employees')
    .select('*');
  if (opts?.ohneBuero) abfrage = abfrage.not('role', 'in', `(${NICHT_PLANBARE_ROLLEN.join(',')})`);
  const { data: employees, error } = await abfrage.order('last_name');

  if (error) throw new Error(`Fehler beim Laden: ${error.message}`);

  const today = getTodayDate();

  // Zwei gebündelte Abfragen statt zwei Abfragen je Mitarbeiter (vorher sequentiell, bremste Disposition-Tabs)
  const ids = (employees || []).map((e) => e.id);
  const [skillsRes, absRes] = ids.length === 0
    ? [{ data: [] as any[] }, { data: [] as any[] }]
    : await Promise.all([
        supabase.from('employee_skills').select('*').in('employee_id', ids),
        supabase.from('absences').select('employee_id').in('employee_id', ids)
          .lte('start_date', today).gte('end_date', today).eq('status', 'approved'),
      ]);
  const skillsByEmp = new Map<string, any[]>();
  for (const sk of (skillsRes.data || [])) {
    const l = skillsByEmp.get(sk.employee_id) || [];
    l.push(sk);
    skillsByEmp.set(sk.employee_id, l);
  }
  const abwesend = new Set((absRes.data || []).map((a: any) => a.employee_id));

  const result: EmployeeWithSkills[] = (employees || []).map((emp) => ({
    ...emp,
    skills: skillsByEmp.get(emp.id) || [],
    full_name: `${emp.first_name} ${emp.last_name}`,
    is_available_today: !abwesend.has(emp.id),
  }));

  return result;
}

export async function getEmployee(id: string): Promise<EmployeeWithSkills | null> {
  const supabase = await createClient();

  const { data: emp, error } = await supabase
    .from('employees')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !emp) return null;

  const { data: skills } = await supabase
    .from('employee_skills')
    .select('*')
    .eq('employee_id', id);

  const today = getTodayDate();
  const { data: absences } = await supabase
    .from('absences')
    .select('*')
    .eq('employee_id', id)
    .lte('start_date', today)
    .gte('end_date', today)
    .eq('status', 'approved');

  return {
    ...emp,
    skills: skills || [],
    full_name: `${emp.first_name} ${emp.last_name}`,
    is_available_today: !(absences && absences.length > 0),
  };
}

export async function createEmployee(formData: FormData): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const employee = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: (formData.get('email') as string) || null,
    phone: (formData.get('phone') as string) || null,
    role: (formData.get('role') as string) || 'monteur',
    status: 'active',
    weekly_hours: parseInt(formData.get('weekly_hours') as string) || 40,
    hourly_rate: parseFloat(formData.get('hourly_rate') as string) || 0,
    drivers_license: (formData.get('drivers_license') as string) || null,
    license_expires: (formData.get('license_expires') as string) || null,
    fuehrerschein_klassen: formData.getAll('fuehrerschein_klassen') as string[],
    home_address: (formData.get('home_address') as string) || null,
    notes: (formData.get('notes') as string) || null,
    created_by: auth.userId,
    updated_by: auth.userId,
  };

  const { error } = await supabase.from('employees').insert(employee);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

export async function updateEmployee(id: string, formData: FormData): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const employee = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: (formData.get('email') as string) || null,
    phone: (formData.get('phone') as string) || null,
    role: (formData.get('role') as string) || 'monteur',
    status: (formData.get('status') as string) || 'active',
    weekly_hours: parseInt(formData.get('weekly_hours') as string) || 40,
    hourly_rate: parseFloat(formData.get('hourly_rate') as string) || 0,
    drivers_license: (formData.get('drivers_license') as string) || null,
    license_expires: (formData.get('license_expires') as string) || null,
    fuehrerschein_klassen: formData.getAll('fuehrerschein_klassen') as string[],
    home_address: (formData.get('home_address') as string) || null,
    notes: (formData.get('notes') as string) || null,
    updated_by: auth.userId,
  };

  const { error } = await supabase.from('employees').update(employee).eq('id', id);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

export async function deleteEmployee(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Nicht authentifiziert' };

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || profile.role !== 'admin') return { success: false, error: 'Nur Admin' };

  const { error } = await supabase.from('employees').update({ status: 'inactive', updated_by: user.id }).eq('id', id);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

// ═══════════════════════════════════════════════════════════
// SKILLS
// ═══════════════════════════════════════════════════════════

export async function addEmployeeSkill(employeeId: string, formData: FormData): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const skill = {
    employee_id: employeeId,
    skill_name: formData.get('skill_name') as string,
    level: (formData.get('level') as string) || 'basic',
    certified_until: (formData.get('certified_until') as string) || null,
    certificate_number: (formData.get('certificate_number') as string) || null,
  };

  const { error } = await supabase.from('employee_skills').insert(skill);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

export async function deleteSkill(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('employee_skills').delete().eq('id', id);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

// ═══════════════════════════════════════════════════════════
// ABSENCES (FIXED: approved_by Join entfernt)
// ═══════════════════════════════════════════════════════════

export async function getAbsences(employeeId?: string): Promise<Absence[]> {
  const supabase = await createClient();

  let query = supabase
    .from('absences')
    .select(`
      *,
      employee:employee_id(id, first_name, last_name)
    `)
    .order('start_date', { ascending: false });

  if (employeeId) {
    query = query.eq('employee_id', employeeId);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Fehler: ${error.message}`);
  return data || [];
}

export async function createAbsence(formData: FormData): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Nicht authentifiziert' };

  const employeeId = formData.get('employee_id') as string;
  const auth = await checkOwnEmployeeOrAdmin(supabase, employeeId);
  if (!auth.allowed) return { success: false, error: auth.error };

  const typ = formData.get('type');
  if (!istAbsenceType(typ)) return { success: false, error: 'Ungültige Art der Abwesenheit.' };
  const von = formData.get('start_date') as string;
  const bis = formData.get('end_date') as string;
  if (!von || !bis) return { success: false, error: 'Von und Bis sind erforderlich.' };
  if (bis < von) return { success: false, error: '„Bis" darf nicht vor „Von" liegen.' };

  const absence = {
    employee_id: employeeId,
    start_date: formData.get('start_date') as string,
    end_date: formData.get('end_date') as string,
    type: formData.get('type') as string,
    status: 'pending',
    reason: (formData.get('reason') as string) || null,
    created_by: user.id,
  };

  // NEU: .select('id') → wir brauchen die ID für die Mail an Chef/Dispo
  const { data: inserted, error } = await supabase.from('absences').insert(absence).select('id').single();
  if (error) return { success: false, error: error.message };

  // Krankmeldung wirkt sofort: Einsätze im Zeitraum automatisch auf freie Kollegen umplanen (Urlaub erst nach Genehmigung)
  if (istKrankArt(absence.type)) {
    try { await planeEinsaetzeUm(employeeId, absence.start_date, absence.end_date); } catch (e) { console.error('Umplanung Krankmeldung:', e); }
  }

  // NEU (E-Mail): Chef/Dispo über den neuen Antrag informieren
  if (inserted?.id) {
    try { await notifyAbsenceCreated(inserted.id); } catch (e) { console.error('Mail Antrag:', e); }
  }

  revalidatePath('/planung');
  return { success: true };
}

export async function approveAbsence(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase
    .from('absences')
    .update({
      status: 'approved',
      approved_by: auth.userId,
      approved_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) return { success: false, error: error.message };

  // Genehmigter Urlaub: Einsätze im Zeitraum automatisch umplanen
  try {
    const { data: a } = await supabase.from('absences').select('employee_id, start_date, end_date, type').eq('id', id).single();
    if (a && planeNachGenehmigungUm(a.type)) await planeEinsaetzeUm(a.employee_id, a.start_date, a.end_date);
  } catch (e) { console.error('Umplanung Genehmigung:', e); }

  // NEU (E-Mail): Mitarbeiter über die Genehmigung informieren
  try { await notifyAbsenceDecision(id, 'approved'); } catch (e) { console.error('Mail Genehmigung:', e); }

  revalidatePath('/planung');
  return { success: true };
}

export async function rejectAbsence(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('absences').update({ status: 'rejected' }).eq('id', id);
  if (error) return { success: false, error: error.message };

  // NEU (E-Mail): Mitarbeiter über die Ablehnung informieren
  try { await notifyAbsenceDecision(id, 'rejected'); } catch (e) { console.error('Mail Ablehnung:', e); }

  revalidatePath('/planung');
  return { success: true };
}

// ═══ NEU: Abwesenheit BEARBEITEN (Admin/Dispo, nicht nur genehmigen) ═══
// Bei Status-Wechsel auf approved/rejected geht wie gewohnt eine
// E-Mail an den Mitarbeiter (lib/notify.ts).
export async function updateAbsence(id: string, formData: FormData): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const start = formData.get('start_date') as string;
  const end = formData.get('end_date') as string;
  const type = formData.get('type') as string;
  const status = formData.get('status') as string;
  const reason = (formData.get('reason') as string) || null;

  if (!start || !end || !type || !status) {
    return { success: false, error: 'Von, Bis, Typ und Status sind erforderlich.' };
  }
  if (end < start) {
    return { success: false, error: '„Bis" darf nicht vor „Von" liegen.' };
  }
  if (!istAbsenceType(type)) {
    return { success: false, error: 'Ungültiger Typ.' };
  }
  if (!['pending', 'approved', 'rejected'].includes(status)) {
    return { success: false, error: 'Ungültiger Status.' };
  }

  const updates: any = {
    start_date: start,
    end_date: end,
    type,
    status,
    reason,
    updated_at: new Date().toISOString(),
  };
  if (status === 'approved') {
    updates.approved_by = auth.userId;
    updates.approved_at = new Date().toISOString();
  }

  // alten Status holen → Mail nur bei tatsächlichem Wechsel
  const { data: before } = await supabase.from('absences').select('status').eq('id', id).single();

  const { error } = await supabase.from('absences').update(updates).eq('id', id);
  if (error) return { success: false, error: error.message };

  if (status === 'approved') {
    try {
      const { data: a } = await supabase.from('absences').select('employee_id, start_date, end_date').eq('id', id).single();
      if (a) await planeEinsaetzeUm(a.employee_id, a.start_date, a.end_date);
    } catch (e) { console.error('Umplanung Änderung:', e); }
  }

  if (before?.status !== status && (status === 'approved' || status === 'rejected')) {
    try { await notifyAbsenceDecision(id, status); } catch (e) { console.error('Mail Entscheidung:', e); }
  }

  revalidatePath('/planung');
  return { success: true };
}

// ═══ NEU: Abwesenheit LÖSCHEN (Admin/Dispo) ═══
export async function deleteAbsence(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('absences').delete().eq('id', id);
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true };
}

// ═══════════════════════════════════════════════════════════
// TOUR PLANS
// ═══════════════════════════════════════════════════════════

export async function getTourPlans(date?: string): Promise<TourPlan[]> {
  const supabase = await createClient();

  let query = supabase
    .from('tour_plans')
    .select(`
      *,
      project:project_id(id, name),
      transport_order:transport_order_id(id, status)
    `)
    .order('planned_date', { ascending: true });

  if (date) {
    query = query.eq('planned_date', date);
  }

  const { data: tours, error } = await query;
  if (error) throw new Error(`Fehler: ${error.message}`);

  const result: TourPlan[] = [];
  for (const tour of (tours || [])) {
    const { data: assignments } = await supabase
      .from('tour_assignments')
      .select(`
        *,
        employee:employee_id(*)
      `)
      .eq('tour_id', tour.id);

    result.push({
      ...tour,
      assignments: assignments || [],
      employee_count: assignments?.length || 0,
    });
  }

  return result;
}

export async function createTourPlan(formData: FormData): Promise<{ success: boolean; error?: string; data?: any }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const tour = {
    project_id: (formData.get('project_id') as string) || null,
    transport_order_id: (formData.get('transport_order_id') as string) || null,
    planned_date: formData.get('planned_date') as string,
    start_time: (formData.get('start_time') as string) || null,
    end_time: (formData.get('end_time') as string) || null,
    status: 'planned',
    vehicle_id: (formData.get('vehicle_id') as string) || null,
    created_by: auth.userId,
    updated_by: auth.userId,
  };

  const { data, error } = await supabase.from('tour_plans').insert(tour).select().single();
  if (error) return { success: false, error: error.message };

  revalidatePath('/planung');
  return { success: true, data };
}

export async function updateTourStatus(id: string, status: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('tour_plans').update({ status, updated_by: auth.userId }).eq('id', id);
  if (error) return { success: false, error: error.message };
  revalidatePath('/planung');
  return { success: true };
}

export async function assignEmployeeToTour(tourId: string, employeeId: string, roleInTour: string = 'worker'): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('tour_assignments').insert({
    tour_id: tourId,
    employee_id: employeeId,
    role_in_tour: roleInTour,
  });

  if (error) return { success: false, error: error.message };
  revalidatePath('/planung');
  return { success: true };
}

export async function removeEmployeeFromTour(assignmentId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const auth = await checkAdminOrDisponent(supabase);
  if (!auth.allowed) return { success: false, error: auth.error };

  const { error } = await supabase.from('tour_assignments').delete().eq('id', assignmentId);
  if (error) return { success: false, error: error.message };
  revalidatePath('/planung');
  return { success: true };
}

// ═══════════════════════════════════════════════════════════
// KI-EMPFEHLUNG
// ═══════════════════════════════════════════════════════════

export async function getRecommendedEmployees(
  tourDate: string,
  requiredSkills: string[] = [],
  needDriver: boolean = false
): Promise<EmployeeRecommendation[]> {
  const supabase = await createClient();

  const { data: employees } = await supabase
    .from('employees')
    .select('*')
    .eq('status', 'active');

  if (!employees) return [];

  // NEU (Touren <-> Planung verbinden): Bisher sah die Verfügbarkeits-
  // Prüfung nur die separate Vorplanung (tour_assignments/tour_plans),
  // NICHT aber eine Zuteilung in einer ECHTEN Tour (/touren, Tabelle
  // tours + drivers) – dadurch konnte jemand für denselben Tag doppelt
  // eingeteilt werden, einmal real in /touren, einmal von hier aus
  // empfohlen. Einmalig (nicht pro Mitarbeiter) laden und auflösen:
  // team_ids auf tours enthält drivers.id (nicht employees.id, siehe
  // api/tours POST: team_ids = fDrivers), daher der Umweg über drivers.
  const { data: echteTourenHeute } = await supabase
    .from('tours')
    .select('driver_id, team_ids, driver:driver_id(employee_id)')
    .eq('planned_date', tourDate)
    .neq('status', 'cancelled');
  const { data: alleFahrer } = await supabase.from('drivers').select('id, employee_id');
  const fahrerZuMitarbeiter = new Map((alleFahrer || []).map((d: any) => [d.id, d.employee_id]));
  const mitarbeiterInEchterTourHeute = new Set<string>();
  (echteTourenHeute || []).forEach((t: any) => {
    if (t.driver?.employee_id) mitarbeiterInEchterTourHeute.add(t.driver.employee_id);
    (t.team_ids || []).forEach((driverId: string) => {
      const empId = fahrerZuMitarbeiter.get(driverId);
      if (empId) mitarbeiterInEchterTourHeute.add(empId);
    });
  });

  // PERFORMANCE-FIX: Vorher wurden absences/tour_assignments/skills PRO
  // MITARBEITER einzeln abgefragt (3 Requests × N Mitarbeiter in einer
  // Schleife) – bei z.B. 150 aktiven Mitarbeitern >400 Anfragen für EINEN
  // Empfehlungs-Klick. Jetzt: für alle betroffenen Mitarbeiter auf einmal
  // laden (3 Anfragen insgesamt) und in der Schleife nur noch aus den
  // bereits geladenen Maps lesen – exakt dieselbe Logik/Ergebnis, nur ohne
  // die Anfragen pro Mitarbeiter zu wiederholen.
  const empIds = employees.map((e: any) => e.id);

  const { data: alleAbsencesRoh } = empIds.length
    ? await supabase
        .from('absences')
        .select('employee_id, type')
        .in('employee_id', empIds)
        .lte('start_date', tourDate)
        .gte('end_date', tourDate)
        .eq('status', 'approved')
    : { data: [] as any[] };
  const absencesNachMitarbeiter = new Map<string, any[]>();
  (alleAbsencesRoh || []).forEach((a: any) => {
    const liste = absencesNachMitarbeiter.get(a.employee_id) || [];
    liste.push(a);
    absencesNachMitarbeiter.set(a.employee_id, liste);
  });

  const { data: alleZuweisungenRoh } = empIds.length
    ? await supabase
        .from('tour_assignments')
        .select('employee_id, tour_id, tour:tour_id(planned_date)')
        .in('employee_id', empIds)
    : { data: [] as any[] };
  const vorplanungTourHeuteNachMitarbeiter = new Set<string>(
    (alleZuweisungenRoh || [])
      .filter((a: any) => a.tour?.planned_date === tourDate)
      .map((a: any) => a.employee_id)
  );

  const { data: alleSkillsRoh } = empIds.length
    ? await supabase.from('employee_skills').select('*').in('employee_id', empIds)
    : { data: [] as any[] };
  const skillsNachMitarbeiter = new Map<string, any[]>();
  (alleSkillsRoh || []).forEach((s: any) => {
    const liste = skillsNachMitarbeiter.get(s.employee_id) || [];
    liste.push(s);
    skillsNachMitarbeiter.set(s.employee_id, liste);
  });

  const recommendations: EmployeeRecommendation[] = [];

  for (const emp of employees) {
    let score = 50;
    const conflicts: string[] = [];

    const absences = absencesNachMitarbeiter.get(emp.id) || [];
    if (absences.length > 0) {
      conflicts.push(`Abwesend: ${absences[0].type}`);
      score -= 100;
    }

    const hasTour = vorplanungTourHeuteNachMitarbeiter.has(emp.id);
    if (hasTour) {
      conflicts.push('Bereits in anderer Tour (Vorplanung)');
      score -= 80;
    }
    // NEU: zusätzlich gegen ECHTE, bereits gefahrene/geplante Touren prüfen
    // (siehe Ladeschritt oben) – vorher hier unsichtbar.
    if (mitarbeiterInEchterTourHeute.has(emp.id)) {
      conflicts.push('Bereits einer Tour zugeteilt (/touren)');
      score -= 80;
    }

    const skills = skillsNachMitarbeiter.get(emp.id) || [];

    const skillNames = skills.map((s: any) => s.skill_name.toLowerCase());
    const required = requiredSkills.map(s => s.toLowerCase());

    for (const req of required) {
      if (skillNames.includes(req)) {
        score += 20;
      } else {
        score -= 10;
        conflicts.push(`Fehlend: ${req}`);
      }
    }

    if (needDriver) {
      if (emp.drivers_license && ['C', 'CE'].some(l => emp.drivers_license?.includes(l))) {
        score += 30;
      } else {
        score -= 20;
        conflicts.push('Kein LKW-Führerschein');
      }
    }

    const expiredCerts = (skills || []).filter((s: any) => {
      if (!s.certified_until) return false;
      return new Date(s.certified_until) < new Date();
    });

    if (expiredCerts.length > 0) {
      score -= 15;
      conflicts.push(`${expiredCerts.length} abgelaufen`);
    }

    recommendations.push({
      employee_id: emp.id,
      employee_name: `${emp.first_name} ${emp.last_name}`,
      reason: score > 70 ? 'Sehr gut' : score > 40 ? 'Gut' : 'Eingeschränkt',
      match_score: Math.max(0, Math.min(100, score)),
      conflicts,
    });
  }

  return recommendations.sort((a, b) => b.match_score - a.match_score);
}

// ═══════════════════════════════════════════════════════════
// STATS
// ═══════════════════════════════════════════════════════════

export async function getEmployeeStats(): Promise<EmployeeStats> {
  const supabase = await createClient();
  const today = getTodayDate();

  const [
    { data: allEmployees }, { data: active }, { data: onLeave },
    { data: pendingVacations }, { data: sickToday }, { data: plannedTours },
  ] = await Promise.all([
    supabase.from('employees').select('status'),
    supabase.from('employees').select('id').eq('status', 'active'),
    supabase.from('employees').select('id').eq('status', 'on_leave'),
    supabase.from('absences').select('id').eq('type', 'vacation').eq('status', 'pending'),
    supabase.from('absences').select('id').eq('type', 'sick').lte('start_date', today).gte('end_date', today).eq('status', 'approved'),
    supabase.from('tour_plans').select('id').eq('status', 'planned'),
  ]);

  return {
    totalEmployees: allEmployees?.length || 0,
    activeEmployees: active?.length || 0,
    onLeaveEmployees: onLeave?.length || 0,
    pendingVacations: pendingVacations?.length || 0,
    sickToday: sickToday?.length || 0,
    plannedTours: plannedTours?.length || 0,
  };
}