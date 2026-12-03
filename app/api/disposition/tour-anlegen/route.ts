import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { baueTourBody, type TourEinsatz } from '@/lib/disposition/tour';
import { POST as tourenAnlegen } from '@/app/api/tours/route';

// ============================================================
// SCAFFOLD OS – Disposition → Touren-Verwaltung
// POST { datum, fahrzeug_id }
//   Legt aus den Einsätzen dieses Fahrzeugs am Tag eine Tour an (Baustellen-Anfahrten in Startzeit-Reihenfolge,
//   Fahrer zuerst im Team) über die bestehende Touren-Anlage – inklusive deren Führerschein-Prüfung –
//   und trägt die Tour an den Einsätzen ein. „Meine Touren“ der Fahrer funktioniert damit wie bisher.
//   Materialtransporte werden nicht angelegt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const rest = async (pfad: string, init?: RequestInit) => { const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } }); if (!r.ok) throw new Error(await r.text()); return r; };

export async function POST(req: NextRequest) {
  const auth = await pruefeRolle(['admin', 'disponent']); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const datum = typeof b.datum === 'string' ? b.datum : '', fahrzeugId = typeof b.fahrzeug_id === 'string' ? b.fahrzeug_id : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !UUID.test(fahrzeugId)) return fehler('Tag und Fahrzeug erforderlich.');
  try {
    const [rows, fz] = await Promise.all([
      rest(`dispo_einsaetze?select=id,start_zeit,project_id,tour_id,dispo_einsatz_ressourcen(typ,employee_id,vehicle_id,rolle)&datum=eq.${datum}&status=not.in.(abgesagt,verschoben)`).then((r) => r.json()),
      rest(`vehicles?select=name&id=eq.${fahrzeugId}&limit=1`).then((r) => r.json()),
    ]);
    if (!fz[0]) return fehler('Fahrzeug nicht gefunden.', 404);
    const einsaetze: TourEinsatz[] = (rows as any[]).filter((e) => e.dispo_einsatz_ressourcen.some((r: any) => r.typ === 'fahrzeug' && r.vehicle_id === fahrzeugId)).map((e) => ({
      id: e.id, start_zeit: e.start_zeit, project_id: e.project_id, tour_id: e.tour_id,
      fahrer_ids: e.dispo_einsatz_ressourcen.filter((r: any) => r.typ === 'mitarbeiter' && r.rolle === 'fahrer').map((r: any) => r.employee_id),
      mitarbeiter_ids: e.dispo_einsatz_ressourcen.filter((r: any) => r.typ === 'mitarbeiter').map((r: any) => r.employee_id),
    }));
    const { body, fehler: f } = baueTourBody(einsaetze, datum, fahrzeugId, fz[0].name);
    if (!body) return fehler(f!, f!.includes('schon eine Tour') ? 409 : 400);

    // Anlage über die bestehende Touren-Route (gleiche Rollen- und Führerschein-Prüfung)
    const antwort = await tourenAnlegen(new Request('http://intern/api/tours', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const json = await antwort.json().catch(() => ({}));
    if (!antwort.ok || !json?.success) return fehler(json?.error || 'Die Tour konnte nicht angelegt werden.', antwort.status >= 400 ? antwort.status : 400);

    const tourId = json.tour?.id as string;
    for (const e of einsaetze) await rest(`dispo_einsaetze?id=eq.${e.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ tour_id: tourId, updated_at: new Date().toISOString() }) });
    await rest('dispo_aenderungen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(einsaetze.map((e) => ({ einsatz_id: e.id, aktion: 'tour_angelegt', neu: { tour_id: tourId }, user_id: auth.userId }))) }).catch(() => {});
    return NextResponse.json({ success: true, tour_id: tourId });
  } catch (e) { return serverErrorResponse(e, 'dispo tour-anlegen'); }
}
