import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { STATUS, warnungen, type AbschnittStatus } from '@/lib/geruest-abschnitte';
import { wirksamesEnde } from '@/lib/disposition/konflikte';

// Übersicht (Dashboard): Warnungen und Statusänderungen der letzten 7 Tage über alle Baustellen. Nur Lesen.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: p } = user ? await supabase.from('profiles').select('role').eq('id', user.id).single() : { data: null };
    if (!p?.role || !ROLLEN.includes(p.role)) return NextResponse.json({ success: false, error: 'Keine Berechtigung.' }, { status: 403 });

    const seit = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [aRes, eRes] = await Promise.all([
      fetch(`${url}/rest/v1/geruest_abschnitte?status=neq.abgebaut&select=id,project_id,bezeichnung,status,updated_at&limit=3000`, { headers }),
      fetch(`${url}/rest/v1/geruest_abschnitt_ereignisse?created_at=gte.${seit}&select=id,abschnitt_id,project_id,nach_status,durch_name,befaehigte_person,created_at&order=created_at.desc&limit=200`, { headers }),
    ]);
    if (!aRes.ok) return NextResponse.json({ success: true, tabelleFehlt: true, warnungen: [], aenderungen: [] });
    const offene: any[] = await aRes.json();
    const ereignisse: any[] = eRes.ok ? await eRes.json() : [];
    const pids = [...new Set([...offene.map((a) => a.project_id), ...ereignisse.map((e) => e.project_id)])];
    const projekte = new Map<string, { id: string; name: string; ende: string | null; customer_id: string | null }>();
    if (pids.length > 0) {
      const pr = await fetch(`${url}/rest/v1/projects?id=in.(${pids.join(',')})&select=id,name,customer_id,ende:data->step1->>projektende,verl:data->>mietVerlaengertBis&limit=3000`, { headers });
      for (const x of pr.ok ? ((await pr.json()) as any[]) : []) projekte.set(x.id, { id: x.id, name: x.name || 'Baustelle', ende: wirksamesEnde(x.ende, x.verl), customer_id: x.customer_id ?? null });
    }
    // Namen der Abschnitte auch für abgebaute (Verlauf)
    const namen = new Map<string, string>(offene.map((a) => [a.id, a.bezeichnung]));
    const fehlend = [...new Set(ereignisse.map((e) => e.abschnitt_id).filter((i) => !namen.has(i)))];
    if (fehlend.length > 0) {
      const nr = await fetch(`${url}/rest/v1/geruest_abschnitte?id=in.(${fehlend.join(',')})&select=id,bezeichnung`, { headers });
      for (const x of nr.ok ? ((await nr.json()) as any[]) : []) namen.set(x.id, x.bezeichnung);
    }
    return NextResponse.json({
      success: true, tabelleFehlt: false,
      warnungen: warnungen(offene, [...projekte.values()], heuteBerlin()).map((w) => ({ ...w, customer_id: projekte.get(w.project_id)?.customer_id ?? null })),
      aenderungen: ereignisse.filter((e) => e.nach_status in STATUS).map((e) => ({
        id: e.id, project_id: e.project_id, baustelle: projekte.get(e.project_id)?.name ?? 'Baustelle', abschnitt: namen.get(e.abschnitt_id) ?? 'Abschnitt',
        status: e.nach_status, label: STATUS[e.nach_status as AbschnittStatus].label, ton: STATUS[e.nach_status as AbschnittStatus].ton,
        durch: e.nach_status === 'freigegeben' ? e.befaehigte_person : e.durch_name, zeit: e.created_at,
      })),
    });
  } catch (err) { return serverErrorResponse(err, 'geruest-status GET'); }
}
