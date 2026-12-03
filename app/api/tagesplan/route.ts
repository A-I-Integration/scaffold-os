import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { istTagesplan, tagesplanSortieren } from '@/lib/tagesplan';

// ============================================================
// SCAFFOLD OS – Tagesplan (Monitor): Einsätze eines Tages aus Disposition → Plan
// GET ?datum=YYYY-MM-DD (optional, Standard: heute) → { einsaetze: [...] } in Reihenfolge.
// Nur lesend, ohne Preise und Kundendaten: Baustelle, Adresse, Fahrzeuge, Mitarbeiter, Hinweis.
// Erlaubt: der Tagesplan-Login sowie Admin und Disposition (zum Prüfen).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
    if (!istTagesplan(user)) {
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      if (!['admin', 'disponent'].includes(profile?.role ?? '')) {
        return NextResponse.json({ success: false, error: 'Keine Berechtigung.' }, { status: 403 });
      }
    }
    const p = req.nextUrl.searchParams.get('datum') || heuteBerlin();
    if (!DATUM.test(p)) return NextResponse.json({ success: false, error: 'Ungültiges Datum.' }, { status: 400 });

    const sel = 'id,art,datum,start_zeit,ende_zeit,status,notiz,hindernis,created_at,projects(name,adresse),dispo_einsatz_ressourcen(typ,rolle,geraet,employee_id,vehicle_id)';
    const [er, ma, fz] = await Promise.all([
      fetch(`${url}/rest/v1/dispo_einsaetze?select=${sel}&datum=eq.${p}&status=not.in.(abgesagt,verschoben)`, { headers }),
      fetch(`${url}/rest/v1/employees?select=id,first_name,last_name&limit=2000`, { headers }),
      fetch(`${url}/rest/v1/vehicles?select=id,name,license_plate&limit=500`, { headers }),
    ]);
    if (!er.ok) throw new Error(await er.text());
    const rows: any[] = await er.json();
    const maName = new Map<string, string>(((ma.ok ? await ma.json() : []) as any[]).map((m) => [m.id, `${m.first_name ?? ''} ${m.last_name ?? ''}`.trim()]));
    const fzName = new Map<string, string>(((fz.ok ? await fz.json() : []) as any[]).map((f) => [f.id, f.license_plate ? `${f.name} (${f.license_plate})` : f.name]));

    const einsaetze = tagesplanSortieren(rows).map((e) => {
      const r: any[] = e.dispo_einsatz_ressourcen ?? [];
      return {
        id: e.id,
        art: e.art,
        start_zeit: e.start_zeit ? String(e.start_zeit).slice(0, 5) : null,
        ende_zeit: e.ende_zeit ? String(e.ende_zeit).slice(0, 5) : null,
        status: e.status,
        baustelle: e.projects?.name ?? null,
        adresse: e.projects?.adresse ?? null,
        hinweis: [e.hindernis, e.notiz].filter(Boolean).join(' · ') || null,
        fahrzeuge: r.filter((x) => x.typ === 'fahrzeug').map((x) => fzName.get(x.vehicle_id) ?? 'Fahrzeug'),
        geraete: r.filter((x) => x.typ === 'geraet').map((x) => x.geraet).filter(Boolean),
        mitarbeiter: r.filter((x) => x.typ === 'mitarbeiter').map((x) => ({ name: maName.get(x.employee_id) ?? 'Mitarbeiter', rolle: x.rolle ?? null })),
      };
    });
    return NextResponse.json({ success: true, datum: p, einsaetze });
  } catch (err) {
    return serverErrorResponse(err, 'tagesplan GET');
  }
}
