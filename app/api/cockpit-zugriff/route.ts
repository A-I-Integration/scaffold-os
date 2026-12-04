import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { ladeCockpitFreigaben, darfCockpitVerwalten } from '@/lib/cockpit-zugriff-server';

// ============================================================
// SCAFFOLD OS – Zugriff auf das Umsatz-Cockpit verwalten
// GET  → { darfVerwalten, personen? }  (Personenliste nur für Verwaltende)
// POST {user_id, aktiv:boolean}        → Freigabe setzen oder entziehen; die letzte Freigabe lässt sich nicht entziehen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const HINWEIS = 'Die Tabelle für den Cockpit-Zugriff fehlt: bitte phase-cockpit-zugriff.sql in Supabase ausführen.';

async function wer(): Promise<{ rolle: string; userId: string } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return p?.role ? { rolle: p.role, userId: user.id } : null;
}

export async function GET() {
  try {
    const u = await wer();
    if (!u || u.rolle !== 'admin') return nein('Keine Berechtigung.', 403);
    const frei = await ladeCockpitFreigaben({ url, headers });
    if (!frei) return NextResponse.json({ success: true, darfVerwalten: false, tabelleFehlt: true, warnung: HINWEIS });
    const darf = darfCockpitVerwalten(u.rolle, u.userId, frei);
    if (!darf) return NextResponse.json({ success: true, darfVerwalten: false });
    const r = await fetch(`${url}/rest/v1/profiles?role=in.(admin,disponent)&select=id,full_name,email,role&order=full_name.asc&limit=200`, { headers });
    if (!r.ok) throw new Error(await r.text());
    const personen = ((await r.json()) as any[]).map((p) => ({ id: p.id, name: (p.full_name || '').trim() || p.email || 'Ohne Namen', rolle: p.role, aktiv: frei.has(p.id) }));
    return NextResponse.json({ success: true, darfVerwalten: true, personen, ersteinrichtung: frei.size === 0 });
  } catch (err) { return serverErrorResponse(err, 'cockpit-zugriff GET'); }
}

export async function POST(req: NextRequest) {
  try {
    const u = await wer();
    if (!u || u.rolle !== 'admin') return nein('Keine Berechtigung.', 403);
    const frei = await ladeCockpitFreigaben({ url, headers });
    if (!frei) return nein(HINWEIS, 503);
    if (!darfCockpitVerwalten(u.rolle, u.userId, frei)) return nein('Keine Berechtigung.', 403);
    const body = await req.json().catch(() => ({}));
    const id = String(body?.user_id || '');
    if (!UUID.test(id) || typeof body?.aktiv !== 'boolean') return nein('Eingabe ungültig.');
    if (body.aktiv) {
      // Nur Benutzer, die Büro-Seiten sehen dürfen (Admin oder Disposition)
      const pr = await fetch(`${url}/rest/v1/profiles?id=eq.${id}&role=in.(admin,disponent)&select=id`, { headers });
      if (!pr.ok || ((await pr.json()) as unknown[]).length === 0) return nein('Diese Person kann das Cockpit nicht sehen (nur Admin oder Disposition).');
      const r = await fetch(`${url}/rest/v1/cockpit_zugriff`, { method: 'POST', headers: { ...headers, Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ user_id: id, freigegeben_von: u.userId }) });
      if (!r.ok) throw new Error(await r.text());
    } else {
      if (frei.has(id) && frei.size <= 1) return nein('Mindestens eine Person muss das Cockpit sehen können.');
      const r = await fetch(`${url}/rest/v1/cockpit_zugriff?user_id=eq.${id}`, { method: 'DELETE', headers });
      if (!r.ok) throw new Error(await r.text());
    }
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'cockpit-zugriff POST'); }
}
