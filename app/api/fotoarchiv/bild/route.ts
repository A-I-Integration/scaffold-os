import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { dekodiereBild, MAX_BAUTAGEBUCH_FOTOS } from '@/lib/fotoarchiv';

// ============================================================
// SCAFFOLD OS – ein Bautagebuch-Foto als Bilddatei: GET ?id=<Eintrag>&i=<Nummer ab 0>
// Die Fotos stehen als eingebettete Bilder im Bautagebuch-Eintrag; hier wird genau eines ausgeliefert. Rollen wie das Bautagebuch.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter', 'mitarbeiter']);
  if (!rolle.ok) return rolle.response;
  const p = new URL(req.url).searchParams;
  const id = p.get('id') || '', i = Number(p.get('i'));
  if (!UUID.test(id) || !Number.isInteger(i) || i < 0 || i >= MAX_BAUTAGEBUCH_FOTOS) return NextResponse.json({ success: false, error: 'Ungültige Angabe.' }, { status: 400 });
  try {
    const r = await fetch(`${url}/rest/v1/bautagebuch?id=eq.${id}&select=fotos&limit=1`, { headers, cache: 'no-store' });
    if (!r.ok) return NextResponse.json({ success: false, error: 'Nicht gefunden.' }, { status: 404 });
    const fotos = (await r.json())?.[0]?.fotos;
    const bild = Array.isArray(fotos) ? dekodiereBild(fotos[i]) : null;
    if (!bild) return NextResponse.json({ success: false, error: 'Nicht gefunden.' }, { status: 404 });
    return new NextResponse(new Uint8Array(bild.bytes), { headers: { 'Content-Type': bild.typ, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch (err) { return serverErrorResponse(err, 'fotoarchiv/bild'); }
}
