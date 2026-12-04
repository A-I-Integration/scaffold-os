import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { pruefeAufgabe, aufgabeStatus, sortiereAufgaben, bezugLink } from '@/lib/aufgaben';

// ============================================================
// SCAFFOLD OS – interne Aufgabenlisten
// GET    ?scope=meine (Standard) | alle (nur Admin/Disposition/Bauleitung) | &offen=1 nur offene
//        ?faellig=1 → meine offenen Aufgaben, die heute/in den nächsten 3 Tagen fällig oder überfällig sind (Dashboard)
//        liefert für Verantwortliche außerdem die Personenliste zum Zuweisen
// POST   {titel, beschreibung?, zugewiesen_an?, faellig?, bezug_art?, bezug_id?, bezug_label?}
//        Mitarbeiter dürfen nur Aufgaben für sich selbst anlegen.
// PATCH  {id, aktion:'erledigt'|'wieder_offen'}  – die zugewiesene Person oder Verantwortliche
//        {id, …Felder}                           – nur Verantwortliche (Admin/Disposition/Bauleitung)
// DELETE ?id=…                                   – nur Verantwortliche
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const VERANTWORTLICH = ['admin', 'disponent', 'bauleiter'];
const ALLE_ROLLEN = [...VERANTWORTLICH, 'mitarbeiter'];
const FELDER = 'id,titel,beschreibung,zugewiesen_an,faellig,bezug_art,bezug_id,bezug_label,erledigt,erledigt_am,erledigt_von,created_by,created_at';
const MIGRATION = 'Die Tabelle für Aufgaben fehlt: bitte phase-aufgaben.sql in Supabase ausführen.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function wer(): Promise<{ rolle: string; userId: string } | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    return p?.role && ALLE_ROLLEN.includes(p.role) ? { rolle: p.role, userId: user.id } : null;
  } catch { return null; }
}
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const tabelleFehlt = (t: string) => /aufgaben/.test(t) && /(does not exist|schema cache|relation|42P01|PGRST2)/i.test(t);

async function personen(): Promise<{ id: string; name: string }[]> {
  const r = await fetch(`${url}/rest/v1/profiles?role=in.(${ALLE_ROLLEN.join(',')})&select=id,full_name,email,role&order=full_name.asc&limit=500`, { headers });
  if (!r.ok) return [];
  return ((await r.json()) as any[]).map((p) => ({ id: p.id, name: (p.full_name || '').trim() || p.email || 'Ohne Namen' }));
}

export async function GET(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const p = req.nextUrl.searchParams;
    const verantwortlich = VERANTWORTLICH.includes(u.rolle);
    const heute = heuteIso();
    let filter = '';
    if (p.get('faellig') === '1') {
      const grenze = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      filter = `&zugewiesen_an=eq.${u.userId}&erledigt=eq.false&faellig=lte.${grenze}`;
    } else {
      if (!(p.get('scope') === 'alle' && verantwortlich)) filter = `&zugewiesen_an=eq.${u.userId}`;
      if (p.get('offen') === '1') filter += '&erledigt=eq.false';
    }
    const r = await fetch(`${url}/rest/v1/aufgaben?select=${FELDER}${filter}&order=faellig.asc.nullslast&limit=1000`, { headers });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, aufgaben: [], personen: [], tabelleFehlt: true, warnung: MIGRATION }); throw new Error(t); }
    const leute = await personen();
    const namen = new Map(leute.map((x) => [x.id, x.name]));
    const rows = sortiereAufgaben((await r.json()) as any[]);
    // Projekt/Auftrag/Angebot hängen am Projekt: Link zur Kundenakte der Baustelle, wenn das Projekt einem Kunden zugeordnet ist
    const pids = [...new Set(rows.filter((a) => ['projekt', 'auftrag', 'angebot'].includes(a.bezug_art) && a.bezug_id).map((a) => a.bezug_id as string))];
    const pr = pids.length ? await fetch(`${url}/rest/v1/projects?id=in.(${pids.join(',')})&select=id,customer_id`, { headers }) : null;
    const kundeJeProjekt = new Map<string, string>(pr?.ok ? ((await pr.json()) as any[]).filter((x) => x.customer_id).map((x) => [x.id, x.customer_id]) : []);
    const aufgaben = rows.map((a) => ({
      ...a, status: aufgabeStatus(a, heute), zugewiesen_name: a.zugewiesen_an ? namen.get(a.zugewiesen_an) || null : null,
      bezug_link: ['projekt', 'auftrag', 'angebot'].includes(a.bezug_art) ? (kundeJeProjekt.has(a.bezug_id) ? `/kunden/${kundeJeProjekt.get(a.bezug_id)}?baustelle=${a.bezug_id}` : null) : bezugLink(a.bezug_art, a.bezug_id),
    }));
    return NextResponse.json({ success: true, aufgaben, personen: verantwortlich ? leute : [], ich: u.userId, verantwortlich });
  } catch (err) { return serverErrorResponse(err, 'aufgaben GET'); }
}

export async function POST(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const body = await req.json();
    const e = pruefeAufgabe(body || {});
    if ('fehler' in e) return nein(e.fehler);
    const wert = { ...e.wert };
    if (!VERANTWORTLICH.includes(u.rolle)) wert.zugewiesen_an = u.userId;
    else if (!wert.zugewiesen_an) wert.zugewiesen_an = u.userId;
    const r = await fetch(`${url}/rest/v1/aufgaben`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...wert, created_by: u.userId }) });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return nein(MIGRATION, 503); throw new Error(t); }
    return NextResponse.json({ success: true, aufgabe: ((await r.json()) as any[])[0] });
  } catch (err) { return serverErrorResponse(err, 'aufgaben POST'); }
}

export async function PATCH(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const body = await req.json();
    const id = String(body?.id || '');
    if (!UUID.test(id)) return nein('id fehlt oder ist ungültig.');
    const verantwortlich = VERANTWORTLICH.includes(u.rolle);
    const gr = await fetch(`${url}/rest/v1/aufgaben?id=eq.${id}&select=id,zugewiesen_an`, { headers });
    if (!gr.ok) { const t = await gr.text(); if (tabelleFehlt(t)) return nein(MIGRATION, 503); throw new Error(t); }
    const alt = ((await gr.json()) as any[])[0];
    if (!alt) return nein('Aufgabe nicht gefunden.', 404);
    let patch: Record<string, unknown>;
    if (body.aktion === 'erledigt' || body.aktion === 'wieder_offen') {
      if (!verantwortlich && alt.zugewiesen_an !== u.userId) return nein('Keine Berechtigung.', 403);
      const fertig = body.aktion === 'erledigt';
      patch = { erledigt: fertig, erledigt_am: fertig ? new Date().toISOString() : null, erledigt_von: fertig ? u.userId : null };
    } else {
      if (!verantwortlich) return nein('Keine Berechtigung.', 403);
      const e = pruefeAufgabe(body || {});
      if ('fehler' in e) return nein(e.fehler);
      patch = { ...e.wert };
    }
    const r = await fetch(`${url}/rest/v1/aufgaben?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true, aufgabe: ((await r.json()) as any[])[0] });
  } catch (err) { return serverErrorResponse(err, 'aufgaben PATCH'); }
}

export async function DELETE(req: NextRequest) {
  const u = await wer();
  if (!u || !VERANTWORTLICH.includes(u.rolle)) return nein('Keine Berechtigung.', 403);
  try {
    const id = req.nextUrl.searchParams.get('id') || '';
    if (!UUID.test(id)) return nein('id fehlt oder ist ungültig.');
    const r = await fetch(`${url}/rest/v1/aufgaben?id=eq.${id}`, { method: 'DELETE', headers });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'aufgaben DELETE'); }
}
