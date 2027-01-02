import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { BETRIEB_ROLLEN, UUID, sbHeaders, sbUrl } from '@/lib/regiebericht-server';
import { normFotos } from '@/lib/regiebericht';
import { datumOk } from '@/lib/bautagebuch';
import { erzeugeBautagebuch } from '@/lib/bautagebuch-pdf';

// PDF des Bautagebuchs einer Baustelle (optional von/bis, optional mit Fotos). Höchstens 60 Einträge, mit Fotos höchstens 25.
export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(BETRIEB_ROLLEN);
  if (!rolle.ok) return rolle.response;
  const p = new URL(req.url).searchParams;
  const projectId = p.get('project_id') || '';
  if (!UUID.test(projectId)) return NextResponse.json({ success: false, error: 'Baustelle erforderlich.' }, { status: 400 });
  const von = p.get('von'), bis = p.get('bis');
  if ((von && !datumOk(von)) || (bis && !datumOk(bis))) return NextResponse.json({ success: false, error: 'Ungültiges Datum.' }, { status: 400 });
  const mitFotos = p.get('fotos') === '1';
  const grenze = mitFotos ? 25 : 60;
  try {
    const h = sbHeaders();
    const spalten = mitFotos ? '*' : 'datum,wetter,temperatur,anwesende,taetigkeiten,besonderheiten,behinderungen';
    const bereich = `${von ? `&datum=gte.${von}` : ''}${bis ? `&datum=lte.${bis}` : ''}`;
    const [er, pr, cs] = await Promise.all([
      fetch(`${sbUrl()}/rest/v1/bautagebuch?project_id=eq.${projectId}${bereich}&select=${spalten}&order=datum.desc&limit=${grenze}`, { headers: h }),
      fetch(`${sbUrl()}/rest/v1/projects?id=eq.${projectId}&select=name,adresse,customer_id`, { headers: h }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${sbUrl()}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=company_name,street,zip,city`, { headers: h }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    if (!er.ok) throw new Error(await er.text());
    const zeilen = ((await er.json()) as Record<string, any>[]).reverse(); // neueste N, dann zeitlich aufsteigend
    const cid = pr?.[0]?.customer_id;
    const kunde = cid ? await fetch(`${sbUrl()}/rest/v1/customers?id=eq.${cid}&select=name`, { headers: h }).then((r) => (r.ok ? r.json() : [])).catch(() => []) : [];
    const pdf = await erzeugeBautagebuch({
      projektName: pr?.[0]?.name, baustelle: pr?.[0]?.adresse, kundeName: kunde?.[0]?.name, firma: cs?.[0] ?? null,
      eintraege: zeilen.map((z) => ({ ...z, anwesende: Array.isArray(z.anwesende) ? z.anwesende : [], fotos: mitFotos ? normFotos(z.fotos) : [] })) as any,
    });
    return new NextResponse(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="Bautagebuch.pdf"' } });
  } catch (err) { return serverErrorResponse(err, 'bautagebuch/pdf'); }
}
