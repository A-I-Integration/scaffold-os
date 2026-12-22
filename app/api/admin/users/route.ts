import { loginKennung, istBenutzernameKennung } from '@/lib/benutzername';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { aktuellerPlan, UPGRADE_HINWEIS } from '@/lib/plan-limits';
import { serverErrorResponse } from '@/lib/auth';

// ============================================================
// SCAFFOLD OS – Admin-API: Mitarbeiter-Logins verwalten
// Phase 6 / Stufe 2
//
// GET  → Liste aller Mitarbeiter inkl. Verknüpfungs-Status
// POST → Neuen Login anlegen (Auth-User + Profil + Mitarbeiter)
//
// SICHERHEIT: Nur admin + disponent dürfen hier rein.
// Der Aufrufer wird über seine Session-Cookies geprüft,
// bevor der Service-Key überhaupt angefasst wird.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const adminHeaders = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

const ALLOWED_CALLERS = ['admin', 'disponent'];
const VALID_ROLES = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager', 'statiker', 'tagesplan'];

// Prüft, ob der Aufrufer admin/disponent ist. Gibt null zurück wenn ok, sonst Response.
/** Rolle des Aufrufers (nach checkCaller gültig); fehlt sie, gilt nichts. */
async function callerRolle(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role ?? null;
}

async function checkCaller(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ success: false, error: 'Nicht eingeloggt' }, { status: 401 });
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (!profile || !ALLOWED_CALLERS.includes(profile.role)) {
    return NextResponse.json({ success: false, error: 'Keine Berechtigung (nur CEO/Dispo)' }, { status: 403 });
  }
  return null;
}

// ─── GET: Mitarbeiter-Liste mit Verknüpfungs-Status ───
export async function GET() {
  const denied = await checkCaller();
  if (denied) return denied;

  try {
    const res = await fetch(
      `${url}/rest/v1/employees?select=id,first_name,last_name,email,status,user_id,home_address&order=last_name.asc`,
      { headers: adminHeaders }
    );
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, employees: await res.json() });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST: Neuen Login anlegen ───
export async function POST(req: NextRequest) {
  const denied = await checkCaller();
  if (denied) return denied;

  try {
    const body = await req.json();
    const { first_name, last_name, password, role } = body;
    // E-Mail oder Benutzername: ein Benutzername wird zur internen Login-Kennung ohne Postfach
    const email = loginKennung(String(body.email ?? ''));
    const mitBenutzername = istBenutzernameKennung(email);
    // Statiker sind externe Ingenieurbüros: nie mit einem Mitarbeiter verknüpft und
    // ohne Mitarbeiter-Datensatz (kein Stempeln, keine Touren, keine Löhne).
    const istStatikerLogin = role === 'statiker';
    // Tagesplan = Bildschirm-Login ohne Person: auch kein Mitarbeiter-Datensatz.
    const istTagesplanLogin = role === 'tagesplan';
    const ohneMitarbeiter = istStatikerLogin || istTagesplanLogin;
    const employee_id = ohneMitarbeiter ? undefined : body.employee_id;

    // ─── Eingaben prüfen ───
    if (!email || !password || !role) {
      return NextResponse.json({ success: false, error: 'E-Mail, Passwort und Rolle sind Pflicht' }, { status: 400 });
    }
    if (!VALID_ROLES.includes(role)) {
      return NextResponse.json({ success: false, error: 'Ungültige Rolle' }, { status: 400 });
    }
    // Rechte-Ausweitung verhindern: nur ein Admin darf weitere Admin-Zugänge anlegen.
    if (role === 'admin' && (await callerRolle()) !== 'admin') {
      return NextResponse.json({ success: false, error: 'Nur ein Admin darf einen Admin-Zugang anlegen.' }, { status: 403 });
    }
    if (String(password).length < 6) {
      return NextResponse.json({ success: false, error: 'Passwort muss mindestens 6 Zeichen haben' }, { status: 400 });
    }
    if (!employee_id && !istTagesplanLogin && (!first_name || !last_name)) {
      return NextResponse.json({ success: false, error: 'Vor- und Nachname fehlen (oder bestehenden Mitarbeiter wählen)' }, { status: 400 });
    }

    // ─── Paket-Grenzen prüfen (nur wenn TENANT_PLAN gesetzt ist) ───
    const plan = aktuellerPlan();
    if (plan) {
      const g = plan.grenzen;
      const label = g.label;

      // 1) Rolle im Paket enthalten?
      if (g.erlaubteRollen && !g.erlaubteRollen.includes(role)) {
        return NextResponse.json({
          success: false,
          error: `Die Rolle „${role}" ist im ${label}-Paket nicht enthalten. ${UPGRADE_HINWEIS}`,
        }, { status: 403 });
      }

      // 2) Gesamtzahl + Rollen-Quoten gegen die aktuelle Belegung prüfen
      const profRes = await fetch(`${url}/rest/v1/profiles?select=role`, { headers: adminHeaders });
      if (profRes.ok) {
        const profile: { role: string }[] = await profRes.json();
        if (g.maxLogins !== null && profile.length >= g.maxLogins) {
          return NextResponse.json({
            success: false,
            error: `${label}-Paket: maximal ${g.maxLogins} Logins – bereits ${profile.length} angelegt. ${UPGRADE_HINWEIS}`,
          }, { status: 403 });
        }
        const quote = g.rollenQuoten?.[role];
        if (quote !== undefined) {
          const inRolle = profile.filter((p) => p.role === role).length;
          if (inRolle >= quote) {
            return NextResponse.json({
              success: false,
              error: `${label}-Paket: maximal ${quote} Login(s) mit der Rolle „${role}" – bereits belegt. ${UPGRADE_HINWEIS}`,
            }, { status: 403 });
          }
        }
      }
      // Ist die Zählung nicht lesbar, wird nicht blockiert (fail-open),
      // damit kein Kunde durch einen technischen Fehler ausgesperrt wird.
    }

    const fullName = istTagesplanLogin ? 'Tagesplan' : employee_id ? '' : `${first_name} ${last_name}`.trim();

    // ─── 1) Auth-User anlegen (Supabase Admin API) ───
    const authRes = await fetch(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers: adminHeaders,
      // app_metadata.statiker kennzeichnet den Login für die Sperren in proxy.ts und
      // lässt sich nur hier (Service-Schlüssel) setzen, nie durch den Nutzer selbst.
      body: JSON.stringify({ email, password, email_confirm: true, ...(istStatikerLogin ? { app_metadata: { statiker: true } } : istTagesplanLogin ? { app_metadata: { tagesplan: true } } : {}) }),
    });
    const authJson = await authRes.json();
    if (!authRes.ok) {
      const msg = authJson.msg || authJson.message || authJson.error_description || JSON.stringify(authJson);
      return NextResponse.json({ success: false, error: 'Login konnte nicht angelegt werden: ' + msg }, { status: 400 });
    }
    const newUserId = authJson.id;
    if (!newUserId) {
      return NextResponse.json({ success: false, error: 'Login angelegt, aber keine User-ID erhalten' }, { status: 500 });
    }

    // ─── 2) Profil anlegen/aktualisieren (falls ein Trigger schon eins erstellt hat) ───
    const profileRes = await fetch(`${url}/rest/v1/profiles`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        id: newUserId,
        full_name: fullName,
        email,
        role,
        created_at: new Date().toISOString(),
      }),
    });
    if (!profileRes.ok) {
      const t = await profileRes.text();
      return NextResponse.json({
        success: false,
        error: `Login wurde angelegt, aber das Profil nicht: ${t}`,
      }, { status: 500 });
    }

    // ─── 3) Mitarbeiter verknüpfen ODER neu anlegen (nicht bei Statikern) ───
    let employeeResult: any = null;
    if (ohneMitarbeiter) {
      // bewusst nichts anlegen
    } else if (employee_id) {
      const patchRes = await fetch(`${url}/rest/v1/employees?id=eq.${employee_id}`, {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({ user_id: newUserId }),
      });
      if (!patchRes.ok) throw new Error('Mitarbeiter-Verknüpfung fehlgeschlagen: ' + await patchRes.text());
      employeeResult = (await patchRes.json())?.[0] || null;
    } else {
      const empRes = await fetch(`${url}/rest/v1/employees`, {
        method: 'POST',
        headers: { ...adminHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({
          first_name,
          last_name,
          // bei Benutzername-Konten keine Kennung als E-Mail-Adresse des Mitarbeiters speichern (Mails gingen ins Leere)
          email: mitBenutzername ? null : email,
          status: 'active',
          user_id: newUserId,
        }),
      });
      if (!empRes.ok) throw new Error('Mitarbeiter konnte nicht angelegt werden: ' + await empRes.text());
      employeeResult = (await empRes.json())?.[0] || null;
    }

    return NextResponse.json({
      success: true,
      user_id: newUserId,
      employee: employeeResult,
    });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
