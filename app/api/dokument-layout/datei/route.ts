import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { normalisiereLayout } from '@/lib/dokument-layout';

// ============================================================
// SCAFFOLD OS – Dokumenten-Maker: Logo bzw. AGB-PDF des gespeicherten Layouts ausliefern (gleiche Herkunft wie die App, ohne CORS)
// GET ?art=logo|agb  → die Datei; nur für angemeldete Benutzer
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  const art = req.nextUrl.searchParams.get('art');
  if (art !== 'logo' && art !== 'agb') return NextResponse.json({ success: false, error: 'Art muss logo oder agb sein.' }, { status: 400 });
  const r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=dokument_layout`, { headers, cache: 'no-store' });
  if (!r.ok) return NextResponse.json({ success: false, error: 'Layout nicht lesbar.' }, { status: 404 });
  const layout = normalisiereLayout(((await r.json()) as any[])[0]?.dokument_layout);
  const pfad = art === 'logo' ? layout.logo.pfad : layout.agb.pdfPfad;
  if (!pfad) return NextResponse.json({ success: false, error: 'Keine Datei hinterlegt.' }, { status: 404 });
  const f = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { headers, cache: 'no-store' });
  if (!f.ok) return NextResponse.json({ success: false, error: 'Datei nicht gefunden.' }, { status: 404 });
  return new NextResponse(await f.arrayBuffer(), { headers: { 'Content-Type': f.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } });
}
