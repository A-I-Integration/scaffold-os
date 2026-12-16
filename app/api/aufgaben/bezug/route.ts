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

/** Baustellen in der Phase Anfrage/Angebot (nicht archiviert); fehlen Spalten einer älteren Datenbank, wird schrittweise gelockert. */
async function liesBaustellenAnfragen(): Promise<{ id: string; name: string | null; adresse: string | null }[]> {
  const versuche = [
    'projects?dispo_phase=in.(anfrage,angebot)&archiviert_am=is.null&select=id,name,adresse&order=created_at.desc&limit=1500',
    'projects?dispo_phase=in.(anfrage,angebot)&select=id,name,adresse&order=created_at.desc&limit=1500',
  ];
  for (const pfad of versuche) {
    const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' });
    if (r.ok) return (await r.json()) as { id: string; name: string | null; adresse: string | null }[];
  }
  return [];
}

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
      // „Anfrage“ = die Anfragen aus „Anfragen & Angebote“ (Baustellen in der Phase Anfrage/Angebot) und die Portal-Anfragen.
      // Die Baustellen kommen zuerst und gelten als Bezug „Projekt“ (Link zur Baustelle); Portal-Anfragen bleiben Bezug „Anfrage“.
      const bau = await liesBaustellenAnfragen();
      const portal = await fetch(`${url}/rest/v1/externe_anfragen?select=id,nummer,absender_name,absender_firma&order=created_at.desc&limit=1000`, { headers, cache: 'no-store' });
      const portalListe = portal.ok ? ((await portal.json()) as any[]).map((x) => ({ id: x.id as string, art: 'anfrage', label: `Portal: ${[x.nummer, x.absender_firma || x.absender_name].filter(Boolean).join(' · ') || 'Anfrage'}` })) : [];
      const alle = [...bau.map((x) => ({ id: x.id as string, art: 'projekt', label: [x.name, x.adresse].filter(Boolean).join(' · ') || 'Ohne Namen' })), ...portalListe];
      return NextResponse.json({ success: true, eintraege: alle.filter((x) => !q || x.label.toLowerCase().includes(q)).slice(0, 50) });
    } else return NextResponse.json({ success: false, error: 'Unbekannte Bezugsart.' }, { status: 400 });

    const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' });
    if (!r.ok) throw new Error(await r.text());
    const liste = ((await r.json()) as any[]).map((x) => ({ id: x.id as string, label: zuLabel(x) })).filter((x) => !q || x.label.toLowerCase().includes(q)).slice(0, 50);
    return NextResponse.json({ success: true, eintraege: liste });
  } catch (err) { return serverErrorResponse(err, 'aufgaben bezug'); }
}
