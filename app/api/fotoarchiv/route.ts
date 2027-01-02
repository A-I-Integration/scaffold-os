import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { baueFotoliste, quelleOk, type FotoQuelle } from '@/lib/fotoarchiv';

// ============================================================
// SCAFFOLD OS – Fotoarchiv über alle Baustellen
// GET ?project_id=&von=JJJJ-MM-TT&bis=JJJJ-MM-TT&quelle=dokumentation|ereignis|bautagebuch&plaene=1 (Pläne/Grundrisse mitzeigen, sonst ausgeblendet) → { fotos, gesamt }
// Rollen wie das Bautagebuch: Admin, Disposition, Bauleiter, Mitarbeiter. Nur Lesen. Die Bautagebuch-Bilder werden nicht mitgeschickt,
// sondern über /api/fotoarchiv/bild einzeln geladen.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const ROLLEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter'];
const ZEILEN = 400;

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN);
  if (!rolle.ok) return rolle.response;
  const p = new URL(req.url).searchParams;
  const mitPlaenen = p.get('plaene') === '1';
  const projectId = p.get('project_id') || '', von = p.get('von') || '', bis = p.get('bis') || '', quelle = p.get('quelle') || '';
  if (projectId && !UUID.test(projectId)) return NextResponse.json({ success: false, error: 'Baustelle ungültig.' }, { status: 400 });
  if ((von && !DATUM.test(von)) || (bis && !DATUM.test(bis))) return NextResponse.json({ success: false, error: 'Datum bitte als JJJJ-MM-TT.' }, { status: 400 });
  if (quelle && !quelleOk(quelle)) return NextResponse.json({ success: false, error: 'Quelle unbekannt.' }, { status: 400 });
  const quellen: FotoQuelle[] | undefined = quelle ? [quelle as FotoQuelle] : undefined;

  const lies = async (pfad: string) => {
    const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' });
    return r.ok ? ((await r.json()) as any[]) : []; // fehlt eine Tabelle, bleibt die Quelle leer
  };
  const proj = projectId ? `&project_id=eq.${projectId}` : '';
  const zeitTs = `${von ? `&created_at=gte.${von}T00:00:00` : ''}${bis ? `&created_at=lte.${bis}T23:59:59.999` : ''}`;
  const zeitDatum = `${von ? `&datum=gte.${von}` : ''}${bis ? `&datum=lte.${bis}` : ''}`;
  try {
    const [media, ereignisse, bautagebuch] = await Promise.all([
      !quellen || quellen.includes('dokumentation') ? lies(`project_media?select=id,project_id,file_name,file_type,storage_path,created_at,metadata&file_type=like.image/*${proj}${zeitTs}&order=created_at.desc&limit=${ZEILEN}`) : [],
      !quellen || quellen.includes('ereignis') ? lies(`project_events?select=id,project_id,type,photos,created_at&photos=neq.[]${proj}${zeitTs}&order=created_at.desc&limit=${ZEILEN}`) : [],
      !quellen || quellen.includes('bautagebuch') ? lies(`bautagebuch?select=id,project_id,datum,foto_anzahl&foto_anzahl=gt.0${proj}${zeitDatum}&order=datum.desc&limit=${ZEILEN}`) : [],
    ]);
    const ids = [...new Set([...media, ...ereignisse, ...bautagebuch].map((z: any) => z.project_id).filter((x: unknown): x is string => typeof x === 'string' && UUID.test(x)))];
    const projekte: Record<string, string> = {};
    if (ids.length) for (const z of await lies(`projects?select=id,name,adresse&id=in.(${ids.join(',')})`)) projekte[z.id] = [z.name, z.adresse].filter(Boolean).join(' · ') || 'Unbenannt';
    const erg = baueFotoliste({ media, ereignisse, bautagebuch, projekte, bucketUrl: `${url}/storage/v1/object/public/project-media/`, quellen, mitPlaenen });
    return NextResponse.json({ success: true, ...erg }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) { return serverErrorResponse(err, 'fotoarchiv/GET'); }
}
