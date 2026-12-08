import { NextRequest, NextResponse } from 'next/server';
import { serverErrorResponse } from '@/lib/auth';
import { meldungsText, tonVon, istMeldungsArt } from '@/lib/baustellen-meldungen';
import { STATUS, statusHinweis, istStatus } from '@/lib/geruest-abschnitte';
import { TOKEN_MUSTER, mappeDokumente, mappeLinkStatus, type MediaRow } from '@/lib/baustellenmappe';
import { oeffentlichRateLimitPruefen } from '@/lib/rate-limit';
import { pruefeFreimeldung, MAX_OFFEN } from '@/lib/freimeldung';

// Öffentliche Baustellenmappe (ohne Login): GET ?token=…
// Liefert Baustellenname/-adresse, Firmenkontakt und NUR die als „in Mappe" markierten
// Dokumente dieser einen Baustelle – keine Preise, keine Kunden, keine anderen Projekte.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const nein = () => NextResponse.json({ success: false, error: 'Dieser Link ist ungültig oder wurde widerrufen.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token') || '';
    if (!TOKEN_MUSTER.test(token)) return nein();
    const lRes = await fetch(`${url}/rest/v1/project_mappe_links?token=eq.${token}&select=project_id,expires_at,revoked_at`, { headers });
    if (!lRes.ok) throw new Error(await lRes.text());
    const link = (await lRes.json())?.[0];
    if (!link || mappeLinkStatus(link) !== 'aktiv') return nein();

    const [pRes, mRes, cRes, gRes, abRes] = await Promise.all([
      fetch(`${url}/rest/v1/projects?id=eq.${link.project_id}&select=name,adresse`, { headers }),
      fetch(`${url}/rest/v1/project_media?project_id=eq.${link.project_id}&select=id,project_id,file_name,file_type,created_at,storage_path,metadata&order=created_at.desc&limit=1000`, { headers }),
      fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=company_name,phone,email`, { headers }),
      fetch(`${url}/rest/v1/project_meldungen?project_id=eq.${link.project_id}&aktiv=eq.true&select=id,art,am,zum,zusatz,created_at&order=created_at.desc`, { headers }),
      fetch(`${url}/rest/v1/geruest_abschnitte?project_id=eq.${link.project_id}&status=neq.abgebaut&select=id,bezeichnung,status,freigegeben_von,freigegeben_at,updated_at&order=created_at.asc`, { headers }),
    ]);
    if (!pRes.ok) throw new Error(await pRes.text());
    if (!mRes.ok) throw new Error(await mRes.text());
    const projekt = (await pRes.json())?.[0];
    if (!projekt) return nein();
    const firma = cRes.ok ? (await cRes.json())?.[0] || null : null;
    const dokumente = mappeDokumente((await mRes.json()) as MediaRow[], String(link.project_id));
    // Meldungen zum Gerüststand: fehlt die Tabelle (SQL nicht gelaufen), bleibt die Mappe einfach ohne Meldung
    const meldungen = gRes.ok ? ((await gRes.json()) as any[]).filter((g) => istMeldungsArt(g.art)).map((g) => ({ id: g.id, ton: tonVon(g.art), text: meldungsText(g.art, g.am, g.zum, g.zusatz), seit: g.created_at })).filter((g) => g.text) : [];
    // Abschnitte mit Status (Ampel); fehlt die Tabelle, bleibt die Mappe ohne
    const abschnitte = abRes.ok ? ((await abRes.json()) as any[]).filter((a) => istStatus(a.status)).map((a) => ({ id: a.id, bezeichnung: a.bezeichnung, status: a.status, label: STATUS[a.status as keyof typeof STATUS].label, ton: STATUS[a.status as keyof typeof STATUS].ton, hinweis: statusHinweis(a.status), freigegeben_von: a.status === 'freigegeben' ? a.freigegeben_von : null, freigegeben_at: a.status === 'freigegeben' ? a.freigegeben_at : null })) : [];
    return NextResponse.json(
      { success: true, meldungen, abschnitte, projekt: { name: projekt.name || 'Baustelle', adresse: projekt.adresse || null }, firma: firma ? { name: firma.company_name || null, telefon: firma.phone || null, email: firma.email || null } : null, dokumente },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) { return serverErrorResponse(err, 'public/baustelle GET'); }
}

// Freimeldung über den QR-Code (ohne Login): POST JSON { token, name, frei_ab, bereich?, bemerkung? }
// Der Auftraggeber meldet, ab wann das Gerüst frei ist. Gespeichert wird nur die Meldung; der Betrieb bestätigt sie.
export async function POST(req: NextRequest) {
  try {
    const rl = oeffentlichRateLimitPruefen(req, 'baustelle-freimeldung', { max: 5, fensterMs: 10 * 60_000 });
    if (!rl.ok) return rl.response;
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 }); }
    const token = String(body?.token || '');
    if (!TOKEN_MUSTER.test(token)) return nein();
    const lRes = await fetch(`${url}/rest/v1/project_mappe_links?token=eq.${token}&select=project_id,expires_at,revoked_at`, { headers });
    if (!lRes.ok) throw new Error(await lRes.text());
    const link = (await lRes.json())?.[0];
    if (!link || mappeLinkStatus(link) !== 'aktiv') return nein();
    const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
    const p = pruefeFreimeldung(body, heute);
    if (!p.ok) return NextResponse.json({ success: false, error: p.fehler }, { status: 400 });
    const fehlt = (t: string) => /project_freimeldungen|PGRST205|42P01|does not exist|schema cache/i.test(t);
    const offen = await fetch(`${url}/rest/v1/project_freimeldungen?project_id=eq.${link.project_id}&status=eq.neu&select=id`, { headers });
    if (!offen.ok) { const t = await offen.text(); if (fehlt(t)) return NextResponse.json({ success: false, error: 'Die Freimeldung ist für diese Baustelle noch nicht eingerichtet. Bitte rufen Sie den Gerüstersteller an.' }, { status: 503 }); throw new Error(t); }
    if (((await offen.json()) as unknown[]).length >= MAX_OFFEN) return NextResponse.json({ success: false, error: 'Es liegen schon mehrere Freimeldungen vor. Bitte rufen Sie den Gerüstersteller an.' }, { status: 429 });
    const ins = await fetch(`${url}/rest/v1/project_freimeldungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ project_id: link.project_id, ...p.wert }) });
    if (!ins.ok) throw new Error(await ins.text());
    return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) { return serverErrorResponse(err, 'public/baustelle POST'); }
}
