import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { naechsteNummerServer } from '@/lib/nummernkreise-server';
import { pruefeEinsatz, hatKonflikt, wirksamesEnde, type AndererEinsatz, type RessourceZeile } from '@/lib/disposition/konflikte';
import { planeFahrzeugAbgleich, type QuelleFahrzeug, type DispoFahrzeug } from '@/lib/disposition/fahrzeug-abgleich';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Disposition: Einsätze (Datenmodell Phase 150)
// GET    ?start=YYYY-MM-DD&end=YYYY-MM-DD → Einsätze + Ressourcen, Stammdaten, Abwesenheiten, Sperren, offene Aufgaben
// POST   { project_id, art, datum, start_zeit?, ende_zeit?, notiz?, kolonne_id?, tour_id?,
//          ressourcen:[{typ,id,rolle?}], ausnahme_begruendung? }
//        Konflikt → 409 (nicht übergehbar). Warnung → 409, bis ausnahme_begruendung gesetzt ist (wird protokolliert).
// PATCH  { id, …Felder, ressourcen?, ausnahme_begruendung? }   (prüft erneut; Änderung wird im Verlauf protokolliert)
// DELETE ?id=…   (Einsatz wird abgesagt, nicht gelöscht: Verlauf bleibt erhalten)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const ARTEN = ['aufbau', 'abbau', 'umbau', 'lieferung', 'abholung', 'service', 'aufmass', 'sonstiges'];
const STATUS = ['geplant', 'bestaetigt', 'unterwegs', 'vor_ort', 'erledigt', 'verschoben', 'abgesagt'];
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const ZEIT = /^\d{2}:\d{2}(:\d{2})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (m: string, status = 400, extra: object = {}) => NextResponse.json({ success: false, error: m, ...extra }, { status });
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } });
  if (!r.ok) throw new Error(await r.text());
  return r;
}
const tabelleFehlt = (e: unknown) => /dispo_|relation|schema cache/i.test(e instanceof Error ? e.message : String(e));
const sqlHinweis = () => fehler('Die Datenbank ist für die Disposition noch nicht vorbereitet (Phase 150 fehlt).', 503);

function leseRessourcen(v: unknown): RessourceZeile[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 60) return null;
  const out: RessourceZeile[] = [];
  for (const r of v as Record<string, unknown>[]) {
    const typ = r?.typ;
    if (typ !== 'mitarbeiter' && typ !== 'fahrzeug' && typ !== 'geraet') return null;
    const id = text(r.id, 120);
    if (!id || (typ !== 'geraet' && !UUID.test(id))) return null;
    out.push({ typ, id, rolle: text(r.rolle, 40) || null });
  }
  return out;
}

async function ladePruefDaten(datum: string, projectId: string, eigeneId: string | null) {
  const [proj, ma, fz, abw, sp, einsaetze] = await Promise.all([
    rest(`projects?select=zufahrt_max_hoehe_m,zufahrt_max_breite_m,zufahrt_max_laenge_m,zufahrt_max_gewicht_t,beginn:data->step1->>projektbeginn,ende:data->step1->>projektende,verlaengert:data->>mietVerlaengertBis&id=eq.${projectId}&limit=1`).then((r) => r.json()),
    rest('employees?select=id,first_name,last_name,fuehrerschein_klassen&limit=2000').then((r) => r.json()),
    rest('vehicles?select=id,name,zulaessiges_gesamtgewicht_kg,hoehe_m,breite_m,laenge_m&limit=500').then((r) => r.json()),
    rest(`absences?select=employee_id,start_date,end_date,status&status=neq.rejected&start_date=lte.${datum}&end_date=gte.${datum}`).then((r) => r.json()),
    rest(`dispo_sperren?select=*&von=lte.${datum}&bis=gte.${datum}`).then((r) => r.json()),
    rest(`dispo_einsaetze?select=id,datum,start_zeit,ende_zeit,dispo_einsatz_ressourcen(typ,employee_id,vehicle_id,geraet,rolle)&datum=eq.${datum}&status=not.in.(abgesagt,verschoben)`).then((r) => r.json()),
  ]);
  const andere: AndererEinsatz[] = (einsaetze as any[]).filter((e) => e.id !== eigeneId).map((e) => ({
    id: e.id, datum: e.datum, start_zeit: e.start_zeit, ende_zeit: e.ende_zeit,
    ressourcen: (e.dispo_einsatz_ressourcen || []).map((r: any) => ({ typ: r.typ, id: r.employee_id || r.vehicle_id || r.geraet, rolle: r.rolle })),
  }));
  return {
    zufahrt: (proj as any[])[0] ?? null,
    zeitraum: (proj as any[])[0] ? { beginn: (proj as any[])[0].beginn ?? null, ende: wirksamesEnde((proj as any[])[0].ende, (proj as any[])[0].verlaengert) } : null,
    mitarbeiter: (ma as any[]).map((m) => ({ id: m.id, name: `${m.first_name ?? ''} ${m.last_name ?? ''}`.trim(), fuehrerschein_klassen: m.fuehrerschein_klassen })),
    fahrzeuge: fz as any[], abwesenheiten: abw as any[], sperren: sp as any[], andere,
  };
}


// Spiegel für „Meine Touren“: Das Tagesprojekt des Mitarbeiters (taeglicher_einsatz) folgt der Disposition.
// Je Mitarbeiter und Tag gilt das Projekt des frühesten aktiven Einsatzes. Nur selbst geschriebene Zeilen (notiz = 'Disposition')
// werden wieder entfernt, von Hand gesetzte Einträge bleiben unangetastet. Fehler hier stoppen das Speichern nicht.
async function spiegleTagesprojekt(datum: string, employeeIds: string[]) {
  const ids = [...new Set(employeeIds.filter((i) => UUID.test(i)))];
  if (ids.length === 0 || !DATUM.test(datum)) return;
  try {
    const tag = (await rest(`dispo_einsaetze?select=project_id,start_zeit,dispo_einsatz_ressourcen(typ,employee_id)&datum=eq.${datum}&status=not.in.(abgesagt,verschoben)&order=start_zeit.asc.nullslast`).then((r) => r.json())) as { project_id: string; dispo_einsatz_ressourcen: { typ: string; employee_id: string | null }[] }[];
    for (const emp of ids) {
      const erster = tag.find((e) => e.dispo_einsatz_ressourcen.some((r) => r.typ === 'mitarbeiter' && r.employee_id === emp));
      if (erster) {
        await rest('taeglicher_einsatz?on_conflict=employee_id,einsatz_datum', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ employee_id: emp, einsatz_datum: datum, project_id: erster.project_id, notiz: 'Disposition' }) });
      } else {
        await rest(`taeglicher_einsatz?employee_id=eq.${emp}&einsatz_datum=eq.${datum}&notiz=eq.Disposition`, { method: 'DELETE' });
      }
    }
  } catch (e) { console.error('dispo Spiegel taeglicher_einsatz:', e); }
}
const mitarbeiterIds = (res: RessourceZeile[]) => res.filter((r) => r.typ === 'mitarbeiter').map((r) => r.id);

// Fahrzeugverwaltung → Dispo-Fuhrpark (best effort, nie löschen); fehlt die Tabelle oder schlägt etwas fehl, läuft die Disposition wie bisher
async function gleicheFuhrparkAb() {
  try {
    const q = await rest('fahrzeuge?select=id,kennzeichen,bezeichnung,art,aktiv,kategorie&limit=1000');
    if (!q.ok) return;
    const quelle = (await q.json()) as QuelleFahrzeug[];
    const d = await rest('vehicles?select=id,name,license_plate,is_active&limit=2000').then((r) => r.json()) as DispoFahrzeug[];
    const plan = planeFahrzeugAbgleich(quelle, d);
    for (const n of plan.neu) await rest('vehicles', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(n) });
    for (const a of plan.aendern) await rest(`vehicles?id=eq.${a.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(a.felder) });
  } catch (e) { console.error('dispo Fuhrpark-Abgleich:', e); }
}

export async function GET(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  const p = new URL(req.url).searchParams;
  const start = p.get('start') || '', end = p.get('end') || '';
  if (!DATUM.test(start) || !DATUM.test(end)) return fehler('start und end (JJJJ-MM-TT) erforderlich');
  try {
    await gleicheFuhrparkAb();
    const [einsaetze, mitarbeiter, fahrzeuge, abwesenheiten, sperren, aufgaben, kolonnen] = await Promise.all([
      rest(`dispo_einsaetze?select=*,projects(name,adresse),dispo_einsatz_ressourcen(*),dispo_materialbewegungen(id,menge,richtung,status,inventory(name))&datum=gte.${start}&datum=lte.${end}&order=datum.asc,start_zeit.asc`).then((r) => r.json()),
      rest('employees?select=id,first_name,last_name,kolonne_id,fuehrerschein_klassen&order=last_name.asc&limit=2000').then((r) => r.json()),
      rest('vehicles?select=id,name,license_plate,typ,zulaessiges_gesamtgewicht_kg,hoehe_m,breite_m,laenge_m,achslast_kg,achsen,schadstoffklasse,maut_pro_km_cent,is_active&order=name.asc&limit=500').then((r) => r.json()),
      rest(`absences?select=employee_id,start_date,end_date,type,status&status=neq.rejected&start_date=lte.${end}&end_date=gte.${start}`).then((r) => r.json()),
      rest(`dispo_sperren?select=*&von=lte.${end}&bis=gte.${start}`).then((r) => r.json()),
      rest('dispo_aufgaben?select=*,projects(name)&status=neq.erledigt&order=created_at.desc&limit=100').then((r) => r.json()),
      rest('kolonnen?select=id,name,bauleiter_id&order=name.asc&limit=200').then((r) => r.json()),
    ]);
    return NextResponse.json({ success: true, einsaetze, mitarbeiter, fahrzeuge, abwesenheiten, sperren, aufgaben, kolonnen });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo einsaetze GET'); }
}

async function protokoll(zeilen: object[]) {
  try { await rest('dispo_aenderungen', { method: 'POST', body: JSON.stringify(zeilen), headers: { Prefer: 'return=minimal' } }); } catch (e) { console.error('dispo Verlauf:', e); }
}

async function setzeRessourcen(einsatzId: string, res: RessourceZeile[]) {
  await rest(`dispo_einsatz_ressourcen?einsatz_id=eq.${einsatzId}`, { method: 'DELETE' });
  if (res.length === 0) return;
  await rest('dispo_einsatz_ressourcen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(res.map((r) => ({
    einsatz_id: einsatzId, typ: r.typ, rolle: r.rolle ?? null,
    employee_id: r.typ === 'mitarbeiter' ? r.id : null, vehicle_id: r.typ === 'fahrzeug' ? r.id : null, geraet: r.typ === 'geraet' ? r.id : null,
  }))) });
}

// Prüfung vor Speichern; liefert eine fertige Antwort, wenn nicht gespeichert werden darf
async function pruefeVorSpeichern(datum: string, start: string | null, ende: string | null, projectId: string, eigeneId: string | null, ressourcen: RessourceZeile[], begruendung: string) {
  const d = await ladePruefDaten(datum, projectId, eigeneId);
  const befunde = pruefeEinsatz({ einsatz: { id: eigeneId ?? 'neu', datum, start_zeit: start, ende_zeit: ende }, ressourcen, ...d });
  if (hatKonflikt(befunde)) return { antwort: fehler('Konflikt: Der Einsatz kann so nicht gespeichert werden.', 409, { befunde }), befunde };
  const warnungen = befunde.filter((b) => b.schwere === 'warnung');
  if (warnungen.length > 0 && !begruendung) return { antwort: fehler('Bitte Warnungen bestätigen und eine Begründung angeben.', 409, { befunde, begruendung_noetig: true }), befunde };
  return { antwort: null, befunde: warnungen };
}

export async function POST(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const projectId = text(b.project_id, 60);
  const art = text(b.art, 20) || 'aufbau';
  const datum = text(b.datum, 10);
  const start = b.start_zeit ? text(b.start_zeit, 8) : null, ende = b.ende_zeit ? text(b.ende_zeit, 8) : null;
  if (!UUID.test(projectId)) return fehler('Bitte eine Baustelle wählen.');
  if (!ARTEN.includes(art)) return fehler('Unbekannte Einsatzart.');
  if (!DATUM.test(datum)) return fehler('Bitte ein gültiges Datum angeben.');
  if ((start && !ZEIT.test(start)) || (ende && !ZEIT.test(ende)) || (start && ende && ende <= start)) return fehler('Die Uhrzeiten sind ungültig (Ende muss nach dem Start liegen).');
  const ressourcen = leseRessourcen(b.ressourcen); if (!ressourcen) return fehler('Die Ressourcen sind ungültig.');
  const begruendung = text(b.ausnahme_begruendung, 500);
  try {
    const pr = await pruefeVorSpeichern(datum, start, ende, projectId, null, ressourcen, begruendung);
    if (pr.antwort) return pr.antwort;
    const arNr = await naechsteNummerServer('work_order')
    const neu = await rest('dispo_einsaetze', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
      project_id: projectId, art, datum, start_zeit: start, ende_zeit: ende, notiz: text(b.notiz, 1000) || null,
      kolonne_id: UUID.test(text(b.kolonne_id, 60)) ? text(b.kolonne_id, 60) : null, tour_id: UUID.test(text(b.tour_id, 60)) ? text(b.tour_id, 60) : null, created_by: auth.userId,
      ...(arNr ? { arbeitsauftrags_nr: arNr } : {}),
    }) }).then((r) => r.json());
    const id = neu[0].id as string;
    await setzeRessourcen(id, ressourcen);
    if (pr.befunde.length > 0) await rest('dispo_ausnahmen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(pr.befunde.map((w) => ({ einsatz_id: id, regel: w.regel, begruendung, user_id: auth.userId }))) });
    await spiegleTagesprojekt(datum, mitarbeiterIds(ressourcen));
    await protokoll([{ einsatz_id: id, project_id: projectId, aktion: 'angelegt', neu: { art, datum, start, ende, ressourcen }, user_id: auth.userId }]);
    return NextResponse.json({ success: true, id, befunde: pr.befunde });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo einsaetze POST'); }
}

export async function PATCH(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = text(b.id, 60); if (!UUID.test(id)) return fehler('Einsatz fehlt.');
  try {
    const alt = (await rest(`dispo_einsaetze?select=*,dispo_einsatz_ressourcen(*)&id=eq.${filterWert(id)}&limit=1`).then((r) => r.json()))[0];
    if (!alt) return fehler('Einsatz nicht gefunden.', 404);
    const felder: Record<string, unknown> = {};
    if (b.art !== undefined) { if (!ARTEN.includes(text(b.art, 20))) return fehler('Unbekannte Einsatzart.'); felder.art = text(b.art, 20); }
    if (b.status !== undefined) { if (!STATUS.includes(text(b.status, 20))) return fehler('Unbekannter Status.'); felder.status = text(b.status, 20); }
    if (b.datum !== undefined) { if (!DATUM.test(text(b.datum, 10))) return fehler('Ungültiges Datum.'); felder.datum = text(b.datum, 10); }
    if (b.start_zeit !== undefined) { const s = b.start_zeit ? text(b.start_zeit, 8) : null; if (s && !ZEIT.test(s)) return fehler('Ungültige Startzeit.'); felder.start_zeit = s; }
    if (b.ende_zeit !== undefined) { const s = b.ende_zeit ? text(b.ende_zeit, 8) : null; if (s && !ZEIT.test(s)) return fehler('Ungültige Endzeit.'); felder.ende_zeit = s; }
    if (b.notiz !== undefined) felder.notiz = text(b.notiz, 1000) || null;
    if (b.kolonne_id !== undefined) felder.kolonne_id = UUID.test(text(b.kolonne_id, 60)) ? text(b.kolonne_id, 60) : null;
    if (b.hindernis !== undefined) felder.hindernis = text(b.hindernis, 500) || null;
    const neuStart = (felder.start_zeit !== undefined ? felder.start_zeit : alt.start_zeit) as string | null;
    const neuEnde = (felder.ende_zeit !== undefined ? felder.ende_zeit : alt.ende_zeit) as string | null;
    if (neuStart && neuEnde && neuEnde <= neuStart) return fehler('Das Ende muss nach dem Start liegen.');
    const ressourcen = b.ressourcen !== undefined
      ? leseRessourcen(b.ressourcen)
      : (alt.dispo_einsatz_ressourcen as any[]).map((r) => ({ typ: r.typ, id: r.employee_id || r.vehicle_id || r.geraet, rolle: r.rolle }) as RessourceZeile);
    if (!ressourcen) return fehler('Die Ressourcen sind ungültig.');
    const aktiv = (felder.status ?? alt.status) !== 'abgesagt' && (felder.status ?? alt.status) !== 'verschoben';
    const begruendung = text(b.ausnahme_begruendung, 500);
    let warn: { regel: string }[] = [];
    if (aktiv && (b.ressourcen !== undefined || felder.datum || felder.start_zeit !== undefined || felder.ende_zeit !== undefined)) {
      const pr = await pruefeVorSpeichern((felder.datum as string) ?? alt.datum, neuStart, neuEnde, alt.project_id, id, ressourcen, begruendung);
      if (pr.antwort) return pr.antwort;
      warn = pr.befunde;
    }
    if (Object.keys(felder).length > 0) await rest(`dispo_einsaetze?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...felder, updated_at: new Date().toISOString() }) });
    if (b.ressourcen !== undefined) await setzeRessourcen(id, ressourcen);
    if (warn.length > 0) await rest('dispo_ausnahmen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(warn.map((w) => ({ einsatz_id: id, regel: w.regel, begruendung, user_id: auth.userId }))) });
    const altMa = (alt.dispo_einsatz_ressourcen as { typ: string; employee_id: string | null }[]).filter((r) => r.typ === 'mitarbeiter' && r.employee_id).map((r) => r.employee_id as string);
    await spiegleTagesprojekt(alt.datum, [...altMa, ...mitarbeiterIds(ressourcen)]);
    if (felder.datum && felder.datum !== alt.datum) await spiegleTagesprojekt(felder.datum as string, [...altMa, ...mitarbeiterIds(ressourcen)]);
    await protokoll([{ einsatz_id: id, project_id: alt.project_id, aktion: felder.status === 'abgesagt' ? 'abgesagt' : 'geaendert', alt: { datum: alt.datum, start_zeit: alt.start_zeit, ende_zeit: alt.ende_zeit, status: alt.status }, neu: { ...felder, ressourcen: b.ressourcen !== undefined ? ressourcen : undefined }, grund: text(b.grund, 500) || null, user_id: auth.userId }]);
    return NextResponse.json({ success: true });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo einsaetze PATCH'); }
}

export async function DELETE(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('Einsatz fehlt.');
  try {
    const vorher = (await rest(`dispo_einsaetze?select=datum,dispo_einsatz_ressourcen(typ,employee_id)&id=eq.${filterWert(id)}&limit=1`).then((r) => r.json()))[0];
    await rest(`dispo_einsaetze?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'abgesagt', updated_at: new Date().toISOString() }) });
    if (vorher) await spiegleTagesprojekt(vorher.datum, (vorher.dispo_einsatz_ressourcen as { typ: string; employee_id: string | null }[]).filter((r) => r.typ === 'mitarbeiter' && r.employee_id).map((r) => r.employee_id as string));
    await protokoll([{ einsatz_id: id, aktion: 'abgesagt', user_id: auth.userId }]);
    return NextResponse.json({ success: true });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo einsaetze DELETE'); }
}
