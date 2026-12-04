import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { normalisiereLayout, dateiArt, LIMITS, type DokumentLayout } from '@/lib/dokument-layout';

// ============================================================
// SCAFFOLD OS – Dokumenten-Maker: Layout laden und speichern, Logo und AGB-PDF hochladen
// GET   → { layout: DokumentLayout|null, firma }  für alle angemeldeten Büro-/Bau-Rollen (die Dokumente erzeugen)
// PUT   {layout}                                   → nur Admin; wird geprüft/bereinigt gespeichert
// POST  {art:'logo'|'agb', dateiname, daten(base64)} → nur Admin; legt die Datei unter firma/ ab und liefert den Pfad
// DELETE ?art=logo|agb                             → nur Admin; entfernt die Verknüpfung (Datei bleibt im Speicher, ist aber nicht mehr eingebunden)
// Dateien: Logo PNG/JPEG bis 1 MB, AGB PDF bis 3 MB; Inhalt wird am Dateikopf geprüft, nicht nur an der Endung.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001';
const LESEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'];
const MIGRATION = 'Die Spalte für das Dokumenten-Layout fehlt: bitte phase-dokument-layout.sql in Supabase ausführen.';
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status });
const spalteFehlt = (t: string) => /dokument_layout/.test(t) && /(does not exist|schema cache|PGRST|42703)/i.test(t);

async function rolle(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return p?.role ?? null;
}

async function layoutLaden(): Promise<{ layout: DokumentLayout | null; firma: Record<string, any> | null; fehlt?: boolean }> {
  const r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=*`, { headers, cache: 'no-store' });
  if (!r.ok) throw new Error(await r.text());
  const row = ((await r.json()) as any[])[0] || null;
  if (!row) return { layout: null, firma: null };
  const { dokument_layout, ...firma } = row;
  return { layout: dokument_layout ? normalisiereLayout(dokument_layout) : null, firma, fehlt: !('dokument_layout' in row) };
}

export async function GET() {
  try {
    const rl = await rolle();
    if (!rl || !LESEN.includes(rl)) return nein('Nicht angemeldet.', 401);
    const d = await layoutLaden();
    return NextResponse.json({ success: true, layout: d.layout, tabelleFehlt: !!d.fehlt, ...(d.fehlt ? { warnung: MIGRATION } : {}) });
  } catch (err) { return serverErrorResponse(err, 'dokument-layout GET'); }
}

export async function PUT(req: NextRequest) {
  try {
    if ((await rolle()) !== 'admin') return nein('Nur Admin darf das Layout ändern.', 403);
    const body = await req.json().catch(() => ({}));
    const layout = normalisiereLayout(body?.layout);
    const r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ dokument_layout: layout, updated_at: new Date().toISOString() }) });
    if (!r.ok) { const t = await r.text(); if (spalteFehlt(t)) return nein(MIGRATION, 503); throw new Error(t); }
    if (((await r.json()) as unknown[]).length === 0) return nein('Das Firmenprofil fehlt: bitte zuerst unter Einstellungen die Firmendaten speichern.', 409);
    return NextResponse.json({ success: true, layout });
  } catch (err) { return serverErrorResponse(err, 'dokument-layout PUT'); }
}

export async function POST(req: NextRequest) {
  try {
    if ((await rolle()) !== 'admin') return nein('Nur Admin darf Dateien hochladen.', 403);
    const body = await req.json().catch(() => ({}));
    const art = body?.art === 'logo' ? 'logo' : body?.art === 'agb' ? 'agb' : null;
    if (!art) return nein('Art muss logo oder agb sein.');
    const b64 = typeof body?.daten === 'string' ? body.daten.replace(/^data:[^,]*,/, '') : '';
    const bytes = b64 ? new Uint8Array(Buffer.from(b64, 'base64')) : new Uint8Array(0);
    const max = art === 'logo' ? LIMITS.logoBytes : LIMITS.agbPdfBytes;
    if (bytes.length === 0) return nein('Die Datei ist leer.');
    if (bytes.length > max) return nein(`Die Datei ist zu groß (höchstens ${Math.round(max / 1_000_000)} MB).`);
    const dt = dateiArt(bytes);
    if (art === 'logo' && dt !== 'png' && dt !== 'jpg') return nein('Das Logo muss eine PNG- oder JPEG-Datei sein.');
    if (art === 'agb' && dt !== 'pdf') return nein('Die AGB müssen eine PDF-Datei sein.');
    const pfad = `firma/${art}-${Date.now()}.${dt}`;
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': dt === 'png' ? 'image/png' : dt === 'jpg' ? 'image/jpeg' : 'application/pdf', 'x-upsert': 'true' }, body: bytes as unknown as BodyInit });
    if (!up.ok) throw new Error(await up.text());
    return NextResponse.json({ success: true, pfad, url: `${url}/storage/v1/object/public/project-media/${pfad}` });
  } catch (err) { return serverErrorResponse(err, 'dokument-layout POST'); }
}
