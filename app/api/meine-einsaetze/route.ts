import { NextRequest, NextResponse } from 'next/server';
import { requireOwnEmployeeOrAdmin, serverErrorResponse } from '@/lib/auth';

// ============================================================
// SCAFFOLD OS – „Meine Einsätze": was die Disposition für einen Mitarbeiter geplant hat
// GET ?employee_id=…&von=YYYY-MM-DD&bis=YYYY-MM-DD
// Liefert Einsätze (Disposition → Plan), in denen der Mitarbeiter eingeteilt ist: Baustelle, Adresse, Art, Zeit,
// Fahrzeuge, Kollegen, Hinweis. Ohne Preise. Erlaubt: der Mitarbeiter selbst sowie Admin und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  try {
    const p = new URL(req.url).searchParams;
    const employeeId = p.get('employee_id') || '';
    const von = p.get('von') || '', bis = p.get('bis') || von;
    if (!UUID.test(employeeId)) return NextResponse.json({ success: false, error: 'Mitarbeiter fehlt.' }, { status: 400 });
    if (!DATUM.test(von) || !DATUM.test(bis) || bis < von) return NextResponse.json({ success: false, error: 'Ungültiger Zeitraum.' }, { status: 400 });
    const erlaubt = await requireOwnEmployeeOrAdmin(employeeId);
    if (!erlaubt.allowed) return NextResponse.json({ success: false, error: erlaubt.error || 'Keine Berechtigung.' }, { status: 403 });

    // 1) Einsätze, in denen ich eingeteilt bin
    const sel = 'id,project_id,art,datum,start_zeit,ende_zeit,status,notiz,hindernis,created_at,tour_id,projects(name,adresse),dispo_einsatz_ressourcen(typ,rolle,geraet,employee_id,vehicle_id)';
    const eigene = await fetch(`${url}/rest/v1/dispo_einsatz_ressourcen?select=einsatz_id&typ=eq.mitarbeiter&employee_id=eq.${employeeId}&limit=2000`, { headers });
    if (!eigene.ok) throw new Error(await eigene.text());
    const ids = [...new Set(((await eigene.json()) as { einsatz_id: string }[]).map((r) => r.einsatz_id))];
    if (ids.length === 0) return NextResponse.json({ success: true, einsaetze: [] });
    const [er, ma, fz, mr] = await Promise.all([
      fetch(`${url}/rest/v1/dispo_einsaetze?select=${sel}&id=in.(${ids.join(',')})&datum=gte.${von}&datum=lte.${bis}&status=not.in.(abgesagt,verschoben)&order=datum.asc,start_zeit.asc.nullslast`, { headers }),
      fetch(`${url}/rest/v1/employees?select=id,first_name,last_name&limit=2000`, { headers }),
      fetch(`${url}/rest/v1/vehicles?select=id,name,license_plate&limit=500`, { headers }),
      // Packliste: Material, das zur Baustelle mitgenommen wird (Disposition → Plan → Material)
      fetch(`${url}/rest/v1/dispo_materialbewegungen?select=einsatz_id,menge,richtung,status,inventory:inventory_id(name)&einsatz_id=in.(${ids.join(',')})&richtung=eq.zur_baustelle&status=neq.storniert&limit=2000`, { headers }),
    ]);
    if (!er.ok) throw new Error(await er.text());
    const rows: any[] = await er.json();
    const maName = new Map<string, string>(((ma.ok ? await ma.json() : []) as any[]).map((m) => [m.id, `${m.first_name ?? ''} ${m.last_name ?? ''}`.trim()]));
    const fzName = new Map<string, string>(((fz.ok ? await fz.json() : []) as any[]).map((f) => [f.id, f.license_plate ? `${f.name} (${f.license_plate})` : f.name]));

    const material = new Map<string, { name: string; menge: number }[]>();
    for (const m of ((mr.ok ? await mr.json() : []) as any[])) {
      const l = material.get(m.einsatz_id) ?? [];
      l.push({ name: m.inventory?.name ?? 'Artikel', menge: m.menge });
      material.set(m.einsatz_id, l);
    }
    // Aufbauplan: neueste Datei der Baustelle in der Kategorie „Aufbauplan“ (Baustellenmappe), öffentlicher Bucket wie dort
    const aufbauplan = new Map<string, { name: string; url: string }>();
    const pids = [...new Set(rows.map((e) => e.project_id).filter((x) => typeof x === 'string' && UUID.test(x)))];
    if (pids.length > 0) {
      const pr = await fetch(`${url}/rest/v1/project_media?select=project_id,file_name,storage_path,created_at&project_id=in.(${pids.join(',')})&metadata->>kategorie=eq.Aufbauplan&order=created_at.desc&limit=200`, { headers });
      for (const m of ((pr.ok ? await pr.json() : []) as any[])) {
        if (!aufbauplan.has(m.project_id)) aufbauplan.set(m.project_id, { name: m.file_name, url: `${url}/storage/v1/object/public/project-media/${m.storage_path}` });
      }
    }
    const einsaetze = rows.map((e) => {
      const r: any[] = e.dispo_einsatz_ressourcen ?? [];
      const ich = r.find((x) => x.typ === 'mitarbeiter' && x.employee_id === employeeId);
      return {
        id: e.id, art: e.art, datum: e.datum, tour_id: e.tour_id ?? null,
        material: material.get(e.id) ?? [],
        aufbauplan: aufbauplan.get(e.project_id) ?? null,
        start_zeit: e.start_zeit ? String(e.start_zeit).slice(0, 5) : null,
        ende_zeit: e.ende_zeit ? String(e.ende_zeit).slice(0, 5) : null,
        status: e.status,
        baustelle: e.projects?.name ?? null,
        adresse: e.projects?.adresse ?? null,
        hinweis: [e.hindernis, e.notiz].filter(Boolean).join(' · ') || null,
        meine_rolle: ich?.rolle ?? null,
        fahrzeuge: r.filter((x) => x.typ === 'fahrzeug').map((x) => fzName.get(x.vehicle_id) ?? 'Fahrzeug'),
        geraete: r.filter((x) => x.typ === 'geraet').map((x) => x.geraet).filter(Boolean),
        kollegen: r.filter((x) => x.typ === 'mitarbeiter' && x.employee_id !== employeeId).map((x) => maName.get(x.employee_id) ?? 'Mitarbeiter'),
      };
    });
    return NextResponse.json({ success: true, einsaetze });
  } catch (err) {
    return serverErrorResponse(err, 'meine-einsaetze GET');
  }
}
