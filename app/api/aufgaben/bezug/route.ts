import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';

// ============================================================
// SCAFFOLD OS – Auswahlliste für den Bezug einer Aufgabe
// GET ?art=projekt|auftrag|angebot|kunde|anfrage&q=Suchtext → [{id, label}]  (Projekt, Auftrag und Angebot hängen am Projekt)
// Nur Admin, Disposition und Bauleitung.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
    const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!p?.role || !ROLLEN.includes(p.role)) return NextResponse.json({ success: false, error: 'Keine Berechtigung.' }, { status: 403 });

    const art = req.nextUrl.searchParams.get('art') || '';
    const q = (req.nextUrl.searchParams.get('q') || '').toLowerCase().trim().slice(0, 60);
    let pfad: string, zuLabel: (r: any) => string;
    if (art === 'projekt' || art === 'auftrag' || art === 'angebot') {
      pfad = 'projects?status=eq.active&select=id,name,adresse&order=created_at.desc&limit=1500';
      zuLabel = (r) => [r.name, r.adresse].filter(Boolean).join(' · ') || 'Ohne Namen';
    } else if (art === 'kunde') {
      pfad = 'customers?select=id,name&order=name.asc&limit=3000';
      zuLabel = (r) => r.name || 'Ohne Namen';
    } else if (art === 'anfrage') {
      pfad = 'externe_anfragen?select=id,nummer,absender_name,absender_firma&order=created_at.desc&limit=1000';
      zuLabel = (r) => [r.nummer, r.absender_firma || r.absender_name].filter(Boolean).join(' · ') || 'Anfrage';
    } else return NextResponse.json({ success: false, error: 'Unbekannte Bezugsart.' }, { status: 400 });

    const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' });
    if (!r.ok) throw new Error(await r.text());
    const liste = ((await r.json()) as any[]).map((x) => ({ id: x.id as string, label: zuLabel(x) })).filter((x) => !q || x.label.toLowerCase().includes(q)).slice(0, 50);
    return NextResponse.json({ success: true, eintraege: liste });
  } catch (err) { return serverErrorResponse(err, 'aufgaben bezug'); }
}
