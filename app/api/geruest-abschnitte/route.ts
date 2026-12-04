import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { UUID_MUSTER, bereinigeText, mappeUrl } from '@/lib/baustellenmappe';
import { STATUS, bereinigeName, istStatus, statusHinweis, uebergangErlaubt, type AbschnittStatus } from '@/lib/geruest-abschnitte';
import { erzeugeAushangPdf } from '@/lib/export/aushang-pdf';
import { kundennummerZu } from '@/lib/kundennummer-server';

// ============================================================
// SCAFFOLD OS – Gerüstabschnitte einer Baustelle (Status, Freigabe, Aushang-Historie)
// GET  ?project_id=…                         → Abschnitte mit Verlauf (neueste zuerst) und Aushang-Downloads
// POST {action:'anlegen', project_id, bezeichnung, flaechen?, verwendungszweck?, geplante_arbeiten?}
//      {action:'bearbeiten', id, bezeichnung?, flaechen?, verwendungszweck?, geplante_arbeiten?}
//      {action:'status', id, nach, befaehigte_person?, notiz?}   → „freigegeben“ braucht den Namen der befähigten Person
//                                                                    und erzeugt ein neues Aushang-PDF (alte bleiben im Verlauf)
// Admin, Disposition und Bauleitung. Der Verlauf wird nie geändert oder gelöscht.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const BUCKET_URL = `${url}/storage/v1/object/public/project-media/`;
const nein = (m: string, s = 400) => NextResponse.json({ success: false, error: m }, { status: s });
const berlin = (d: Date) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).replace(',', ',') + ' Uhr';

async function nutzer(): Promise<{ rolle: string; name: string } | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: p } = await supabase.from('profiles').select('role,full_name,email').eq('id', user.id).single();
    if (!p?.role) return null;
    return { rolle: p.role, name: p.full_name || p.email || 'Unbekannt' };
  } catch { return null; }
}

export async function GET(req: NextRequest) {
  const u = await nutzer();
  if (!u || !ROLLEN.includes(u.rolle)) return nein('Keine Berechtigung.', 403);
  try {
    const projectId = req.nextUrl.searchParams.get('project_id') || '';
    if (!UUID_MUSTER.test(projectId)) return nein('project_id fehlt oder ist ungültig.');
    // Befähigte Personen (Mitarbeiter mit Merkmal); fehlt die Spalte, bleibt die Liste leer und die Freigabe nimmt einen eingetragenen Namen
    const bRes = await fetch(`${url}/rest/v1/employees?befaehigte_person=eq.true&status=neq.inactive&select=id,first_name,last_name&order=last_name.asc&limit=200`, { headers });
    const befaehigte = bRes.ok ? ((await bRes.json()) as any[]).map((e) => ({ id: e.id, name: `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim() })).filter((e) => e.name) : [];
    const [aRes, eRes] = await Promise.all([
      fetch(`${url}/rest/v1/geruest_abschnitte?project_id=eq.${projectId}&select=*&order=created_at.asc`, { headers }),
      fetch(`${url}/rest/v1/geruest_abschnitt_ereignisse?project_id=eq.${projectId}&select=*&order=created_at.desc&limit=2000`, { headers }),
    ]);
    if (!aRes.ok) return NextResponse.json({ success: true, tabelleFehlt: true, abschnitte: [], befaehigte });
    const ereignisse: any[] = eRes.ok ? await eRes.json() : [];
    const abschnitte = ((await aRes.json()) as any[]).map((a) => ({
      ...a,
      label: STATUS[a.status as AbschnittStatus]?.label ?? a.status,
      hinweis: istStatus(a.status) ? statusHinweis(a.status) : '',
      verlauf: ereignisse.filter((e) => e.abschnitt_id === a.id).map((e) => ({ ...e, aushang_url: e.aushang_path ? BUCKET_URL + e.aushang_path : null })),
    }));
    return NextResponse.json({ success: true, tabelleFehlt: false, abschnitte, befaehigte });
  } catch (err) { return serverErrorResponse(err, 'geruest-abschnitte GET'); }
}

export async function POST(req: NextRequest) {
  const u = await nutzer();
  if (!u || !ROLLEN.includes(u.rolle)) return nein('Keine Berechtigung.', 403);
  try {
    const b = await req.json().catch(() => ({}));
    const aktion = String(b?.action || '');
    const felder = () => ({
      ...('flaechen' in b ? { eingeruestete_flaechen: bereinigeText(b.flaechen, 200) ?? null } : {}),
      ...('verwendungszweck' in b ? { verwendungszweck: bereinigeText(b.verwendungszweck, 200) ?? null } : {}),
      ...('geplante_arbeiten' in b ? { geplante_arbeiten: bereinigeText(b.geplante_arbeiten, 300) ?? null } : {}),
    });

    if (aktion === 'anlegen') {
      const projectId = String(b?.project_id || '');
      const bez = bereinigeText(b?.bezeichnung, 100);
      if (!UUID_MUSTER.test(projectId)) return nein('project_id fehlt oder ist ungültig.');
      if (!bez) return nein('Bitte eine Bezeichnung eintragen, z. B. „Nordseite“.');
      const ins = await fetch(`${url}/rest/v1/geruest_abschnitte`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ project_id: projectId, bezeichnung: bez, ...felder() }) });
      if (!ins.ok) throw new Error(await ins.text());
      const a = (await ins.json())[0];
      await fetch(`${url}/rest/v1/geruest_abschnitt_ereignisse`, { method: 'POST', headers, body: JSON.stringify({ abschnitt_id: a.id, project_id: projectId, von_status: null, nach_status: 'in_aufbau', durch_name: u.name }) });
      return NextResponse.json({ success: true, id: a.id });
    }

    const id = String(b?.id || '');
    if (!UUID_MUSTER.test(id)) return nein('id fehlt oder ist ungültig.');
    const aRes = await fetch(`${url}/rest/v1/geruest_abschnitte?id=eq.${id}&select=*`, { headers });
    if (!aRes.ok) throw new Error(await aRes.text());
    const a = (await aRes.json())?.[0];
    if (!a) return nein('Abschnitt nicht gefunden.', 404);

    if (aktion === 'bearbeiten') {
      const patch: Record<string, unknown> = { ...felder(), updated_at: new Date().toISOString() };
      if ('bezeichnung' in b) { const bez = bereinigeText(b.bezeichnung, 100); if (!bez) return nein('Bezeichnung darf nicht leer sein.'); patch.bezeichnung = bez; }
      const up = await fetch(`${url}/rest/v1/geruest_abschnitte?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify(patch) });
      if (!up.ok) throw new Error(await up.text());
      return NextResponse.json({ success: true });
    }

    if (aktion === 'status') {
      const nach = b?.nach;
      if (!istStatus(nach)) return nein('Unbekannter Status.');
      if (!uebergangErlaubt(a.status, nach)) return nein(`Von „${STATUS[a.status as AbschnittStatus]?.label}“ geht es nicht direkt zu „${STATUS[nach].label}“.`);
      const jetzt = new Date();
      let befaehigte: string | null = null, aushangPath: string | null = null, aushangName: string | null = null;

      if (nach === 'freigegeben') {
        // Gibt es Mitarbeiter mit dem Merkmal „Befähigte Person“, darf nur einer von ihnen freigeben; sonst gilt der eingetragene Name
        const bRes = await fetch(`${url}/rest/v1/employees?befaehigte_person=eq.true&select=id,first_name,last_name,status&limit=200`, { headers });
        const liste: any[] = bRes.ok ? await bRes.json() : [];
        if (liste.length > 0) {
          const wahl = liste.find((e) => e.id === String(b?.befaehigte_employee_id || ''));
          if (!wahl) return nein('Bitte eine befähigte Person aus der Liste wählen.');
          befaehigte = bereinigeName(`${wahl.first_name ?? ''} ${wahl.last_name ?? ''}`);
        } else befaehigte = bereinigeName(b?.befaehigte_person);
        if (!befaehigte) return nein('Für die Freigabe bitte den Namen der befähigten Person eintragen.');
      }

      // Aushang für jeden Status außer „abgebaut“: grün bei Freigabe, sonst Verbotsaushang (Sperre, Umbau, Abbau)
      if (nach !== 'abgebaut') {
        const [pRes, cRes, lRes] = await Promise.all([
          fetch(`${url}/rest/v1/projects?id=eq.${a.project_id}&select=name,adresse,customer_id`, { headers }),
          fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=company_name,phone`, { headers }),
          fetch(`${url}/rest/v1/project_mappe_links?project_id=eq.${a.project_id}&revoked_at=is.null&select=token&order=created_at.desc&limit=1`, { headers }),
        ]);
        const pr = pRes.ok ? (await pRes.json())?.[0] : null;
        const firma = cRes.ok ? (await cRes.json())?.[0] : null;
        const token = lRes.ok ? (await lRes.json())?.[0]?.token : null;
        const qrUrl = token ? mappeUrl(req.nextUrl.origin, token) : null;
        const pdf = erzeugeAushangPdf({
          baustelle: pr?.name || 'Baustelle', adresse: pr?.adresse, kundennummer: await kundennummerZu(pr?.customer_id), abschnitt: a.bezeichnung,
          flaechen: a.eingeruestete_flaechen, verwendungszweck: a.verwendungszweck, geplanteArbeiten: a.geplante_arbeiten,
          status: nach, befaehigtePerson: befaehigte ?? u.name, freigegebenAm: berlin(jetzt), firma: firma?.company_name, telefon: firma?.phone,
          qrDataUrl: qrUrl ? await QRCode.toDataURL(qrUrl, { width: 400, margin: 1 }) : null, qrText: qrUrl ? 'Unterlagen der Baustelle' : null,
        });
        const sauber = String(a.bezeichnung).replace(/[^\w\-]+/g, '_').slice(0, 40);
        aushangPath = `projects/${a.project_id}/aushang/${id}_${jetzt.getTime()}.pdf`;
        aushangName = `Aushang_${sauber}_${jetzt.toISOString().slice(0, 10)}.pdf`;
        const upl = await fetch(`${url}/storage/v1/object/project-media/${aushangPath}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' }, body: Buffer.from(pdf) });
        if (!upl.ok) throw new Error(`Aushang-Upload fehlgeschlagen: ${upl.status}`);
        // Ältere Aushänge dieses Abschnitts verlassen die Mappe (bleiben im Verlauf abrufbar), der neue ersetzt sie
        const alt = await fetch(`${url}/rest/v1/project_media?project_id=eq.${a.project_id}&metadata->>aushang_abschnitt=eq.${id}&select=id,metadata`, { headers });
        for (const m of alt.ok ? ((await alt.json()) as any[]) : []) {
          await fetch(`${url}/rest/v1/project_media?id=eq.${m.id}`, { method: 'PATCH', headers, body: JSON.stringify({ metadata: { ...(m.metadata || {}), mappe: false } }) });
        }
        const media = await fetch(`${url}/rest/v1/project_media`, { method: 'POST', headers, body: JSON.stringify({ project_id: a.project_id, storage_path: aushangPath, file_name: aushangName, file_type: 'application/pdf', metadata: { kind: 'dokument', mappe: true, kategorie: 'Sonstiges', bezeichnung: `Aushang ${a.bezeichnung} (${STATUS[nach].label}) vom ${berlin(jetzt)}`, aushang_abschnitt: id } }) });
        if (!media.ok) throw new Error(await media.text());
      }

      const patch: Record<string, unknown> = { status: nach, updated_at: jetzt.toISOString() };
      if (nach === 'freigegeben') { patch.freigegeben_von = befaehigte; patch.freigegeben_at = jetzt.toISOString(); }
      const up = await fetch(`${url}/rest/v1/geruest_abschnitte?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify(patch) });
      if (!up.ok) throw new Error(await up.text());
      const ev = await fetch(`${url}/rest/v1/geruest_abschnitt_ereignisse`, { method: 'POST', headers, body: JSON.stringify({ abschnitt_id: id, project_id: a.project_id, von_status: a.status, nach_status: nach, durch_name: u.name, befaehigte_person: befaehigte, notiz: bereinigeText(b?.notiz, 300) ?? null, aushang_path: aushangPath, aushang_name: aushangName, created_at: jetzt.toISOString() }) });
      if (!ev.ok) throw new Error(await ev.text());
      return NextResponse.json({ success: true, aushang_url: aushangPath ? BUCKET_URL + aushangPath : null });
    }
    return nein('Unbekannte Aktion.');
  } catch (err) { return serverErrorResponse(err, 'geruest-abschnitte POST'); }
}
