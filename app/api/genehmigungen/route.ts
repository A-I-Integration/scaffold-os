import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { genehmigungStatus, pruefeEingabe, VORLAUF_TAGE } from '@/lib/genehmigungen';
import { UUID_MUSTER } from '@/lib/baustellenmappe';
import { gebuehrAnzeige } from '@/lib/abrechnungsposten';

// ============================================================
// SCAFFOLD OS – Genehmigungen der Straßenbehörde je Baustelle
// GET    ?project_id=…   → Genehmigungen der Baustelle
//        ?faellig=1      → alle, die in den nächsten 28 Tagen ablaufen oder abgelaufen sind (Dashboard)
//        ?alle=1         → alle Genehmigungen laufender Baustellen mit Stand der Abrechnung (Gesamtliste)
// POST   {project_id, art, behoerde?, aktenzeichen?, gueltig_von?, gueltig_bis, notiz?}
// PATCH  {id, …Felder}  |  {id, aktion:'erledigt'|'wieder_offen'}  |  {id, aktion:'datei', storage_path, file_name, file_type}
//        {id, aktion:'verlaengern', gueltig_von?, gueltig_bis, aktenzeichen?} → neue Genehmigung, die alte gilt als erledigt
// DELETE ?id=…
// Admin, Disposition und Bauleitung.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const BUCKET_URL = `${url}/storage/v1/object/public/project-media/`;
const FELDER = 'id,project_id,art,behoerde,aktenzeichen,gueltig_von,gueltig_bis,notiz,storage_path,file_name,file_type,erledigt,vorgaenger_id,created_at';
const ALLE_GRENZE = 500;
const MIGRATION = 'Die Tabelle für Genehmigungen fehlt: bitte phase-genehmigungen.sql in Supabase ausführen.';

async function wer(): Promise<{ rolle: string; userId: string } | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    return p?.role && ROLLEN.includes(p.role) ? { rolle: p.role, userId: user.id } : null;
  } catch { return null; }
}
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const tabelleFehlt = (t: string) => /project_genehmigungen/.test(t) && /(does not exist|schema cache|relation|42P01|PGRST2)/i.test(t);
const mitUrl = (g: Record<string, any>) => ({ ...g, url: g.storage_path ? BUCKET_URL + g.storage_path : null });

interface PostenZeile { id: string; genehmigung_id: string; menge: number; einzelpreis: number; status: 'offen' | 'abgerechnet' | 'verworfen'; abgerechnet_invoice_id: string | null; abgerechnet_invoice_number: string | null; created_at: string; rechnung_status?: string | null }
interface ProjektZeile { id: string; name: string | null; adresse: string | null; customer_id: string | null }
type Gebuehr = ReturnType<typeof gebuehrAnzeige>;

/** Gebühr mit Abrechnungs- und Zahlungsstand je Genehmigung (aktuellster Posten). */
async function gebuehrenJe(ids: string[]): Promise<Map<string, Gebuehr>> {
  const gebuehren = new Map<string, Gebuehr>();
  if (!ids.length) return gebuehren;
  try {
    const plist: PostenZeile[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const pr = await fetch(`${url}/rest/v1/abrechnungsposten?genehmigung_id=in.(${ids.slice(i, i + 100).join(',')})&select=id,genehmigung_id,menge,einzelpreis,status,abgerechnet_invoice_id,abgerechnet_invoice_number,created_at`, { headers });
      if (!pr.ok) return gebuehren;
      plist.push(...((await pr.json()) as PostenZeile[]));
    }
    const rids = [...new Set(plist.map((x) => x.abgerechnet_invoice_id).filter((x): x is string => !!x))];
    const stat = new Map<string, string>();
    for (let i = 0; i < rids.length; i += 100) { const ir = await fetch(`${url}/rest/v1/invoices?id=in.(${rids.slice(i, i + 100).join(',')})&select=id,status`, { headers }); if (ir.ok) for (const x of (await ir.json()) as { id: string; status: string }[]) stat.set(x.id, x.status); }
    const je = new Map<string, PostenZeile[]>();
    for (const x of plist) je.set(x.genehmigung_id, [...(je.get(x.genehmigung_id) || []), { ...x, rechnung_status: x.abgerechnet_invoice_id ? stat.get(x.abgerechnet_invoice_id) ?? null : null }]);
    for (const [gid, l] of je) gebuehren.set(gid, gebuehrAnzeige(l));
  } catch { /* Spalte noch nicht vorhanden: ohne Gebühren-Anzeige weiter */ }
  return gebuehren;
}

export async function GET(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const p = req.nextUrl.searchParams;
    if (p.get('faellig') === '1') {
      const heute = heuteIso();
      const grenze = new Date(Date.now() + (VORLAUF_TAGE + 1) * 86400000).toISOString().slice(0, 10);
      const r = await fetch(`${url}/rest/v1/project_genehmigungen?erledigt=eq.false&gueltig_bis=lte.${grenze}&select=${FELDER}&order=gueltig_bis.asc&limit=200`, { headers });
      if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, genehmigungen: [], tabelleFehlt: true }); throw new Error(t); }
      const rows = (await r.json()) as Record<string, any>[];
      const pids = [...new Set(rows.map((g) => g.project_id))];
      const pr = pids.length ? await fetch(`${url}/rest/v1/projects?id=in.(${pids.join(',')})&status=eq.active&select=id,name,adresse,customer_id`, { headers }) : null;
      const projekte = new Map<string, any>(pr?.ok ? ((await pr.json()) as any[]).map((x) => [x.id, x]) : []);
      const liste = (rows as any[]).filter((g) => projekte.has(g.project_id)).map((g) => {
        const pj = projekte.get(g.project_id);
        return { ...mitUrl(g), ...genehmigungStatus(g, heute), baustelle: pj.name || '–', adresse: pj.adresse || null, customer_id: pj.customer_id || null };
      }).filter((g) => g.status === 'bald' || g.status === 'abgelaufen');
      return NextResponse.json({ success: true, genehmigungen: liste });
    }
    if (p.get('alle') === '1') {
      // Gesamtliste: alle Genehmigungen laufender Baustellen mit Stand der Abrechnung
      const heute = heuteIso();
      const r = await fetch(`${url}/rest/v1/project_genehmigungen?select=${FELDER}&order=gueltig_bis.desc&limit=${ALLE_GRENZE}`, { headers });
      if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, genehmigungen: [], tabelleFehlt: true }); throw new Error(t); }
      const rows = (await r.json()) as Record<string, any>[];
      const pids = [...new Set(rows.map((g) => g.project_id))];
      const projekte = new Map<string, ProjektZeile>();
      for (let i = 0; i < pids.length; i += 100) {
        const pr = await fetch(`${url}/rest/v1/projects?id=in.(${pids.slice(i, i + 100).join(',')})&status=eq.active&select=id,name,adresse,customer_id`, { headers });
        if (pr.ok) for (const x of (await pr.json()) as ProjektZeile[]) projekte.set(x.id, x);
      }
      const sichtbar = rows.filter((g) => projekte.has(g.project_id));
      const darfAbrechnen = u.rolle === 'admin' || u.rolle === 'disponent';
      const gebuehren = darfAbrechnen ? await gebuehrenJe(sichtbar.map((g) => g.id)) : new Map<string, Gebuehr>();
      return NextResponse.json({ success: true, darfAbrechnen, gekuerzt: rows.length >= ALLE_GRENZE, genehmigungen: sichtbar.map((g) => {
        const pj = projekte.get(g.project_id)!;
        return { ...mitUrl(g), ...genehmigungStatus({ gueltig_von: g.gueltig_von, gueltig_bis: g.gueltig_bis, erledigt: g.erledigt }, heute), baustelle: pj.name || '–', adresse: pj.adresse || null, customer_id: pj.customer_id || null, gebuehr: gebuehren.get(g.id) || null };
      }) });
    }
    const projectId = p.get('project_id') || '';
    if (!UUID_MUSTER.test(projectId)) return nein('project_id fehlt oder ist ungültig.');
    const r = await fetch(`${url}/rest/v1/project_genehmigungen?project_id=eq.${projectId}&select=${FELDER}&order=gueltig_bis.desc`, { headers });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, genehmigungen: [], tabelleFehlt: true, warnung: MIGRATION }); throw new Error(t); }
    const heute = heuteIso();
    const rows = (await r.json()) as any[];
    // Gebühr/Abrechnungsstatus (Beträge nur für Admin und Disposition)
    const darfAbrechnen = u.rolle === 'admin' || u.rolle === 'disponent';
    const gebuehren = darfAbrechnen ? await gebuehrenJe(rows.map((g) => g.id)) : new Map<string, Gebuehr>();
    return NextResponse.json({ success: true, darfAbrechnen, genehmigungen: rows.map((g) => ({ ...mitUrl(g), ...genehmigungStatus(g, heute), gebuehr: gebuehren.get(g.id) || null })) });
  } catch (err) { return serverErrorResponse(err, 'genehmigungen GET'); }
}

export async function POST(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const b = await req.json().catch(() => ({}));
    if (!UUID_MUSTER.test(String(b?.project_id || ''))) return nein('Baustelle fehlt.');
    const e = pruefeEingabe(b);
    if (!e.ok) return nein(e.fehler);
    const res = await fetch(`${url}/rest/v1/project_genehmigungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ project_id: b.project_id, ...e.werte, created_by: u.userId }) });
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return nein(MIGRATION, 503); throw new Error(t); }
    return NextResponse.json({ success: true, genehmigung: mitUrl((await res.json())[0]) });
  } catch (err) { return serverErrorResponse(err, 'genehmigungen POST'); }
}

export async function PATCH(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id || '');
    if (!UUID_MUSTER.test(id)) return nein('id fehlt oder ist ungültig.');
    const gr = await fetch(`${url}/rest/v1/project_genehmigungen?id=eq.${id}&select=*`, { headers });
    if (!gr.ok) throw new Error(await gr.text());
    const alt = (await gr.json())?.[0];
    if (!alt) return nein('Genehmigung nicht gefunden.', 404);
    const aktion = String(b.aktion || 'speichern');
    const patchen = async (patch: Record<string, unknown>) => {
      const r = await fetch(`${url}/rest/v1/project_genehmigungen?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) });
      if (!r.ok) throw new Error(await r.text());
      return mitUrl((await r.json())[0]);
    };

    if (aktion === 'erledigt' || aktion === 'wieder_offen') return NextResponse.json({ success: true, genehmigung: await patchen({ erledigt: aktion === 'erledigt' }) });

    if (aktion === 'datei') {
      const sp = String(b.storage_path || '');
      if (!sp.startsWith(`projects/${alt.project_id}/`) || sp.includes('..') || !b.file_name) return nein('Ungültige Datei-Angaben.');
      return NextResponse.json({ success: true, genehmigung: await patchen({ storage_path: sp, file_name: String(b.file_name).slice(0, 200), file_type: String(b.file_type || 'application/octet-stream').slice(0, 100) }) });
    }

    if (aktion === 'verlaengern') {
      const e = pruefeEingabe({ ...alt, ...b, art: alt.art });
      if (!e.ok) return nein(e.fehler);
      if (e.werte.gueltig_bis <= alt.gueltig_bis) return nein('Die Verlängerung muss über das bisherige Ende hinausgehen.');
      const ins = await fetch(`${url}/rest/v1/project_genehmigungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ project_id: alt.project_id, ...e.werte, notiz: alt.notiz, vorgaenger_id: id, created_by: u.userId }) });
      if (!ins.ok) throw new Error(await ins.text());
      await patchen({ erledigt: true });
      return NextResponse.json({ success: true, genehmigung: mitUrl((await ins.json())[0]) });
    }

    // Felder ändern: ändert sich das Ende, beginnen die Erinnerungen von vorn
    const e = pruefeEingabe({ ...alt, ...b });
    if (!e.ok) return nein(e.fehler);
    const patch: Record<string, unknown> = { ...e.werte };
    if (e.werte.gueltig_bis !== alt.gueltig_bis) patch.erinnerungen = {};
    return NextResponse.json({ success: true, genehmigung: await patchen(patch) });
  } catch (err) { return serverErrorResponse(err, 'genehmigungen PATCH'); }
}

export async function DELETE(req: NextRequest) {
  const u = await wer();
  if (!u) return nein('Keine Berechtigung.', 403);
  try {
    const id = req.nextUrl.searchParams.get('id') || '';
    if (!UUID_MUSTER.test(id)) return nein('id fehlt oder ist ungültig.');
    const r = await fetch(`${url}/rest/v1/project_genehmigungen?id=eq.${id}`, { method: 'DELETE', headers });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'genehmigungen DELETE'); }
}
