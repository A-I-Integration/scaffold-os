import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { BETRIEB_ROLLEN, UUID, sbHeaders, sbUrl } from '@/lib/regiebericht-server';
import { normFotos } from '@/lib/regiebericht';
import { firmaBundesland } from '@/lib/feiertage-server';
import { datumOk, normWetter, normTemperatur, normAnwesende, normText, hatInhalt } from '@/lib/bautagebuch';

// ============================================================
// SCAFFOLD OS – Bautagebuch (SQL phase-250). Ein Eintrag je Baustelle und Tag.
// GET    ?project_id=…            Liste (neueste zuerst, ohne Fotos, mit foto_anzahl)
// GET    ?project_id=…&datum=…    ein Eintrag mit Fotos (oder eintrag: null)
// PUT    { project_id, datum, … } legt an oder ändert den Eintrag des Tages
// DELETE ?id=…                    nur Admin, Disposition, Bauleiter
// ============================================================

const fehler = (text: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ success: false, error: text, ...extra }, { status });
const MIGRATION = 'Die Tabelle für das Bautagebuch fehlt: bitte phase-250-bautagebuch.sql in Supabase ausführen.';
const tabelleFehlt = (t: string) => /bautagebuch/.test(t) && /(does not exist|Could not find|PGRST205|42P01)/i.test(t);
const LISTE = 'id,project_id,datum,wetter,temperatur,anwesende,taetigkeiten,besonderheiten,behinderungen,foto_anzahl,erstellt_von,updated_at';
const LOESCHEN = ['admin', 'disponent', 'bauleiter'];

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(BETRIEB_ROLLEN);
  if (!rolle.ok) return rolle.response;
  const p = new URL(req.url).searchParams;
  const projectId = p.get('project_id') || '', datum = p.get('datum');
  if (!UUID.test(projectId)) return fehler('Baustelle erforderlich.');
  try {
    if (datum !== null) {
      if (!datumOk(datum)) return fehler('Ungültiges Datum.');
      const r = await fetch(`${sbUrl()}/rest/v1/bautagebuch?project_id=eq.${projectId}&datum=eq.${datum}&select=*`, { headers: sbHeaders() });
      if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, eintrag: null, tabelleFehlt: true, warnung: MIGRATION }); throw new Error(t); }
      return NextResponse.json({ success: true, eintrag: (await r.json())?.[0] ?? null });
    }
    const r = await fetch(`${sbUrl()}/rest/v1/bautagebuch?project_id=eq.${projectId}&select=${LISTE}&order=datum.desc&limit=400`, { headers: sbHeaders() });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, eintraege: [], tabelleFehlt: true, warnung: MIGRATION }); throw new Error(t); }
    return NextResponse.json({ success: true, eintraege: await r.json(), darfLoeschen: LOESCHEN.includes(rolle.role), bundesland: await firmaBundesland() });
  } catch (err) { return serverErrorResponse(err, 'bautagebuch/GET'); }
}

export async function PUT(req: NextRequest) {
  const rolle = await pruefeRolle(BETRIEB_ROLLEN);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  if (!UUID.test(String(b?.project_id ?? ''))) return fehler('Baustelle erforderlich.');
  const datum = datumOk(b?.datum);
  if (!datum) return fehler('Bitte ein gültiges Datum angeben.');
  const morgen = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (datum > morgen) return fehler('Das Datum liegt in der Zukunft.');
  const eintrag = {
    wetter: normWetter(b.wetter), temperatur: normTemperatur(b.temperatur), anwesende: normAnwesende(b.anwesende),
    taetigkeiten: normText(b.taetigkeiten), besonderheiten: normText(b.besonderheiten), behinderungen: normText(b.behinderungen), fotos: normFotos(b.fotos),
  };
  if (!hatInhalt(eintrag)) return fehler('Bitte mindestens eine Angabe machen (Wetter, Anwesende, Tätigkeiten …).');
  const daten = { ...eintrag, foto_anzahl: eintrag.fotos.length, wetter: eintrag.wetter, taetigkeiten: eintrag.taetigkeiten || null, besonderheiten: eintrag.besonderheiten || null, behinderungen: eintrag.behinderungen || null };
  try {
    const pr = await fetch(`${sbUrl()}/rest/v1/projects?id=eq.${b.project_id}&select=id`, { headers: sbHeaders() });
    if (!pr.ok || !(await pr.json())?.length) return fehler('Baustelle nicht gefunden.', 404);
    const aendern = async () => fetch(`${sbUrl()}/rest/v1/bautagebuch?project_id=eq.${b.project_id}&datum=eq.${datum}`, {
      method: 'PATCH', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify({ ...daten, updated_at: new Date().toISOString(), geaendert_von: rolle.userId }),
    });
    let r = await aendern();
    if (r.ok && (await r.clone().json())?.length) return NextResponse.json({ success: true, eintrag: (await r.json())[0], neu: false });
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503, { tabelleFehlt: true }); throw new Error(t); }
    r = await fetch(`${sbUrl()}/rest/v1/bautagebuch`, {
      method: 'POST', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify({ ...daten, project_id: b.project_id, datum, erstellt_von: rolle.userId }),
    });
    if (r.ok) return NextResponse.json({ success: true, eintrag: (await r.json())[0], neu: true });
    const t = await r.text();
    if (/duplicate|23505|unique/i.test(t)) { // gleichzeitig angelegt: jetzt ändern
      const r2 = await aendern();
      if (r2.ok && (await r2.clone().json())?.length) return NextResponse.json({ success: true, eintrag: (await r2.json())[0], neu: false });
    }
    if (tabelleFehlt(t)) return fehler(MIGRATION, 503, { tabelleFehlt: true });
    throw new Error(t);
  } catch (err) { return serverErrorResponse(err, 'bautagebuch/PUT'); }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(LOESCHEN);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const r = await fetch(`${sbUrl()}/rest/v1/bautagebuch?id=eq.${id}`, { method: 'DELETE', headers: sbHeaders() });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'bautagebuch/DELETE'); }
}
