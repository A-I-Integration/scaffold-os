import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { geocodeAddress, buildTable } from '@/lib/routing';
import { baueFahrten, strecke, mautSchaetzung, type FahrtEinsatz } from '@/lib/disposition/fahrten';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Disposition: Fahrtenplan eines Tages
// GET ?datum=YYYY-MM-DD → je Fahrzeug: Stopps in Reihenfolge, Zufahrts-Prüfung, Strecke/Fahrzeit (Hof → Baustellen → Hof), Maut-Schätzung
// Routing: OpenStreetMap/OSRM mit Pkw-Profil. KEINE Lkw-Sperren, keine amtliche Maut – wird in der Antwort so ausgewiesen.
// Koordinaten der Baustellen werden einmalig ermittelt und in projects.lat/lng gemerkt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const MAX_NEU_GEOCODIEREN = 6;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rest = async (pfad: string) => { const r = await fetch(`${url}/rest/v1/${pfad}`, { headers }); if (!r.ok) throw new Error(await r.text()); return r.json(); };

export async function GET(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  const datum = new URL(req.url).searchParams.get('datum') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return NextResponse.json({ success: false, error: 'datum (JJJJ-MM-TT) erforderlich' }, { status: 400 });
  try {
    const [rows, fahrzeuge, firma] = await Promise.all([
      rest(`dispo_einsaetze?select=id,art,start_zeit,ende_zeit,project_id,tour_id,projects(name,adresse,lat,lng,zufahrt_max_hoehe_m,zufahrt_max_breite_m,zufahrt_max_laenge_m,zufahrt_max_gewicht_t),dispo_einsatz_ressourcen(typ,employee_id,vehicle_id,rolle)&datum=eq.${filterWert(datum)}&status=not.in.(abgesagt,verschoben)`),
      rest('vehicles?select=id,name,license_plate,zulaessiges_gesamtgewicht_kg,hoehe_m,breite_m,laenge_m,achslast_kg,maut_pro_km_cent&limit=500'),
      rest('company_settings?select=street,zip,city&limit=1').catch(() => []),
    ]);
    const einsaetze: FahrtEinsatz[] = rows.map((e: any) => ({
      id: e.id, art: e.art, start_zeit: e.start_zeit, ende_zeit: e.ende_zeit, project_id: e.project_id, tour_id: e.tour_id ?? null,
      projekt_name: e.projects?.name ?? null, adresse: e.projects?.adresse ?? null, zufahrt: e.projects ?? null,
      fahrzeug_ids: (e.dispo_einsatz_ressourcen || []).filter((r: any) => r.typ === 'fahrzeug').map((r: any) => r.vehicle_id),
      fahrer_ids: (e.dispo_einsatz_ressourcen || []).filter((r: any) => r.typ === 'mitarbeiter' && r.rolle === 'fahrer').map((r: any) => r.employee_id),
    }));
    const fahrten = baueFahrten(einsaetze, fahrzeuge);
    if (fahrten.length === 0) return NextResponse.json({ success: true, fahrten: [], hinweis: HINWEIS });

    // Koordinaten: Hof aus dem Firmenprofil, Baustellen aus dem Merker oder frisch ermittelt
    const hofAdresse = firma[0]?.street && firma[0]?.city ? `${firma[0].street}, ${firma[0].zip ?? ''} ${firma[0].city}`.trim() : null;
    const koord = new Map<string, { lat: number; lng: number }>();
    let neu = 0;
    const projekte = new Map<string, any>(rows.map((e: any) => [e.project_id, e.projects]));
    for (const [pid, p] of projekte) {
      if (p?.lat != null && p?.lng != null) { koord.set(pid, { lat: p.lat, lng: p.lng }); continue; }
      if (!p?.adresse || neu >= MAX_NEU_GEOCODIEREN) continue;
      if (neu > 0) await sleep(1100);
      neu++;
      const c = await geocodeAddress(p.adresse);
      if (c) {
        koord.set(pid, c);
        await fetch(`${url}/rest/v1/projects?id=eq.${pid}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ lat: c.lat, lng: c.lng }) }).catch(() => {});
      }
    }
    if (hofAdresse && neu > 0) await sleep(1100);
    const hof = hofAdresse ? await geocodeAddress(hofAdresse) : null;

    const ergebnis = [];
    for (const f of fahrten) {
      const stopps = f.stopps;
      const ohneKoord = stopps.filter((s) => !koord.has(s.project_id)).map((s) => s.projekt_name || 'Baustelle');
      const punkte: { lat: number; lng: number; label: string }[] = [];
      if (hof) punkte.push({ ...hof, label: 'Hof' });
      for (const s of stopps) { const c = koord.get(s.project_id); if (c) punkte.push({ ...c, label: s.projekt_name || 'Baustelle', address: s.adresse || '' } as any); }
      let km: number | null = null, minuten: number | null = null;
      if (punkte.length >= 2 && ohneKoord.length === 0) {
        const tab = await buildTable(punkte.map((p) => ({ label: p.label, address: '', lat: p.lat, lng: p.lng })));
        const weg = punkte.map((_, i) => i); if (hof) weg.push(0);
        const m = strecke(tab.distances, weg), s = strecke(tab.durations, weg);
        km = m != null ? Math.round(m / 100) / 10 : null; minuten = s != null ? Math.round(s / 60) : null;
      }
      ergebnis.push({
        fahrzeug: { id: f.fahrzeug.id, name: f.fahrzeug.name, maut_pro_km_cent: f.fahrzeug.maut_pro_km_cent ?? null },
        stopps: stopps.map((s) => ({ einsatz_id: s.id, art: s.art, start_zeit: s.start_zeit, ende_zeit: s.ende_zeit, projekt: s.projekt_name, adresse: s.adresse })),
        fahrer_ids: f.fahrer_ids, befunde: f.befunde, tour_id: stopps.find((s) => s.tour_id)?.tour_id ?? null,
        km, minuten, maut_schaetzung_eur: mautSchaetzung(km, f.fahrzeug.maut_pro_km_cent),
        hinweise: [
          ...(hof ? [] : ['Kein Hof-Standort im Firmenprofil: Strecke ohne Hin- und Rückfahrt zum Hof.']),
          ...(ohneKoord.length ? [`Adresse nicht auffindbar: ${ohneKoord.join(', ')} – Strecke nicht berechnet.`] : []),
        ],
      });
    }
    return NextResponse.json({ success: true, fahrten: ergebnis, hinweis: HINWEIS });
  } catch (e) { return serverErrorResponse(e, 'dispo fahrten GET'); }
}

const HINWEIS = 'Strecke und Fahrzeit sind eine Schätzung mit Pkw-Routing (OpenStreetMap). Lkw-Durchfahrtsverbote und amtliche Maut werden nicht berücksichtigt; die Maut ist der am Fahrzeug hinterlegte Satz mal Kilometer.';
