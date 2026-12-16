import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { darfAendern, istBuero, istLaufendeBaustelle, pruefeTermin, sichtbar, zeitAusText, type AutoEintrag, type KalenderTermin } from '@/lib/terminplan';

// ============================================================
// SCAFFOLD OS – Terminplan (Phase 217)
//
// GET  ?von=JJJJ-MM-TT&bis=JJJJ-MM-TT   → sichtbare Termine, Personen, laufende Baustellen und automatische Einträge
//      (Einsätze laufender Baustellen, Aufgaben, Fahrzeugtermine: Büro/Bauleitung alle, sonst nur die eigenen)
// POST { aktion: 'speichern', id?, titel, von, bis, ganztaegig, von_zeit, bis_zeit, art, ort, beschreibung, project_id, teilnehmer[] }
//      { aktion: 'loeschen', id }
// Alle eingeloggten Betriebsrollen dürfen eigene Termine pflegen; Admin und Disposition sehen und pflegen alles.
// Sichtbarkeitsregeln: lib/terminplan.ts
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const tabelleFehlt = (t: string) => /kalender_/.test(t) && /(does not exist|schema cache|PGRST205|42P01)/i.test(t);
const fehlt = () => NextResponse.json({ success: false, code: 'TABELLE_FEHLT', error: 'Für den Terminplan fehlt noch die Datenbank-Phase 217. Bitte supabase/phase-217-terminplan.sql im Supabase SQL-Editor ausführen.' }, { status: 503 });
const nein = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

type Zeile = Omit<KalenderTermin, 'teilnehmer'>;
async function rest(pfad: string, init?: RequestInit) {
  const res = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) } });
  if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
  return res;
}
async function mitTeilnehmern(zeilen: Zeile[]): Promise<KalenderTermin[]> {
  if (!zeilen.length) return [];
  const ids = zeilen.map((z) => z.id);
  const t: { termin_id: string; user_id: string }[] = [];
  for (let i = 0; i < ids.length; i += 100) t.push(...(await (await rest(`kalender_teilnehmer?termin_id=in.(${ids.slice(i, i + 100).join(',')})&select=termin_id,user_id&limit=5000`)).json()));
  return zeilen.map((z) => ({ ...z, teilnehmer: t.filter((x) => x.termin_id === z.id).map((x) => x.user_id) }));
}
const alsFehler = (err: unknown) => (err instanceof Error && (err as { roh?: boolean }).roh && tabelleFehlt(err.message) ? fehlt() : null);

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ALLE);
  if (!r.ok) return r.response;
  try {
    const von = req.nextUrl.searchParams.get('von') || '', bis = req.nextUrl.searchParams.get('bis') || '';
    if (!DATUM.test(von) || !DATUM.test(bis) || bis < von) return nein('Zeitraum ungültig.');
    const buero = istBuero(r.role);
    const zeilen: Zeile[] = await (await rest(`kalender_termine?select=*&bis=gte.${von}&von=lte.${bis}&order=von.asc,von_zeit.asc.nullsfirst&limit=3000`)).json();
    const alle = await mitTeilnehmern(zeilen);
    const termine = alle.filter((t) => sichtbar(t, r.userId, r.role));

    // Personen: alle Betriebsnutzer (zum Einladen); die E-Mail-Adresse dient nur dem Büro als Ersatzname
    const profile: { id: string; full_name: string | null; email: string; role: string }[] = await (await rest('profiles?select=id,full_name,email,role&limit=2000')).json();
    const personen = profile
      .filter((p) => (ROLLEN.ALLE as readonly string[]).includes(p.role))
      .map((p) => ({ id: p.id, name: p.full_name?.trim() || (buero ? p.email : 'Unbekannt'), rolle: p.role }));
    const nameVon = new Map(personen.map((p) => [p.id, p.name]));

    const bau = (ROLLEN.ADMIN_DISPO_BAULEITER as readonly string[]).includes(r.role);
    const ichEmployee: string | null = (await (await rest(`employees?user_id=eq.${r.userId}&select=id&limit=1`)).json().catch(() => []))[0]?.id ?? null;
    const sicher = async <T,>(f: () => Promise<T[]>): Promise<T[]> => { try { return await f(); } catch { return []; } };

    let baustellen: { id: string; name: string; adresse: string | null; phase: string | null; naechster: string | null }[] = [];
    const namen = new Map<string, string>();
    if (bau) {
      const projekte: { id: string; name: string | null; adresse: string | null; status: string | null; dispo_phase: string | null }[] = await (await rest('projects?select=id,name,adresse,status,dispo_phase&limit=5000')).json();
      const laufend = projekte.filter(istLaufendeBaustelle);
      laufend.forEach((p) => namen.set(p.id, p.name || 'Baustelle'));
      const heute = new Date().toISOString().slice(0, 10);
      const kommende: { project_id: string; datum: string }[] = await (await rest(`dispo_einsaetze?select=project_id,datum&datum=gte.${heute}&status=not.in.(abgesagt,erledigt,verschoben)&order=datum.asc&limit=5000`)).json();
      const erster = new Map<string, string>();
      for (const e of kommende) if (!erster.has(e.project_id)) erster.set(e.project_id, e.datum);
      baustellen = laufend.map((p) => ({ id: p.id, name: p.name || 'Ohne Namen', adresse: p.adresse, phase: p.dispo_phase, naechster: erster.get(p.id) ?? null })).sort((a, b) => (a.naechster ?? '9999').localeCompare(b.naechster ?? '9999') || a.name.localeCompare(b.name, 'de'));
    }

    const automatisch: AutoEintrag[] = [];
    // 1. Einsätze laufender Baustellen (Bauleitung/Büro alle; Mitarbeiter nur Einsätze, in denen sie eingeteilt sind)
    const einsaetze = await sicher(async () => {
      const liste: { id: string; project_id: string; datum: string; art: string; start_zeit: string | null; ende_zeit: string | null; dispo_einsatz_ressourcen?: { employee_id: string | null }[] }[] =
        await (await rest(`dispo_einsaetze?select=id,project_id,datum,art,start_zeit,ende_zeit,dispo_einsatz_ressourcen(employee_id)&datum=gte.${von}&datum=lte.${bis}&status=not.in.(abgesagt,verschoben)&order=datum.asc&limit=3000`)).json();
      if (!bau) {
        const projekte: { id: string; name: string | null; status: string | null; dispo_phase: string | null }[] = await (await rest('projects?select=id,name,status,dispo_phase&limit=5000')).json();
        projekte.filter(istLaufendeBaustelle).forEach((p) => namen.set(p.id, p.name || 'Baustelle'));
      }
      return liste.filter((e) => namen.has(e.project_id) && (bau || (ichEmployee && (e.dispo_einsatz_ressourcen || []).some((x) => x.employee_id === ichEmployee))));
    });
    for (const e of einsaetze) automatisch.push({ id: e.id, quelle: 'einsatz', titel: `${namen.get(e.project_id)} · ${e.art}`, von: e.datum, bis: e.datum, von_zeit: e.start_zeit, bis_zeit: e.ende_zeit, ort: null, link: '/disposition?bereich=plan' });
    // 2. Aufgaben (offen, mit Fälligkeit): Büro alle, sonst die eigenen
    const aufgaben = await sicher(async () => (await (await rest(`aufgaben?select=id,titel,zugewiesen_an,faellig&erledigt=eq.false&faellig=gte.${von}&faellig=lte.${bis}${buero ? '' : `&zugewiesen_an=eq.${r.userId}`}&order=faellig.asc&limit=3000`)).json()) as { id: string; titel: string; zugewiesen_an: string | null; faellig: string }[]);
    for (const a of aufgaben) automatisch.push({ id: a.id, quelle: 'aufgabe', titel: `Aufgabe: ${a.titel}${buero && a.zugewiesen_an ? ` (${nameVon.get(a.zugewiesen_an) ?? ''})` : ''}`, von: a.faellig, bis: a.faellig, von_zeit: null, bis_zeit: null, ort: null, link: '/aufgaben' });
    // 3. Fahrzeugtermine (Werkstatt, TÜV …): Büro alle, sonst nur als Fahrer
    const fahrzeuge = await sicher(async () => {
      const t: { id: string; fahrzeug_id: string; art: string; bezeichnung: string; termin_datum: string; termin_uhrzeit: string | null; termin_ort: string | null; termin_fahrer_id: string | null }[] =
        await (await rest(`fahrzeug_fristen?select=id,fahrzeug_id,art,bezeichnung,termin_datum,termin_uhrzeit,termin_ort,termin_fahrer_id&termin_datum=gte.${von}&termin_datum=lte.${bis}&order=termin_datum.asc&limit=2000`)).json();
      const sicht = t.filter((x) => buero || (ichEmployee && x.termin_fahrer_id === ichEmployee));
      if (!sicht.length) return [];
      const f: { id: string; kennzeichen: string; bezeichnung: string }[] = await (await rest('fahrzeuge?select=id,kennzeichen,bezeichnung&limit=2000')).json();
      const fm = new Map(f.map((x) => [x.id, x.kennzeichen || x.bezeichnung]));
      return sicht.map((x) => ({ ...x, kennz: fm.get(x.fahrzeug_id) || 'Fahrzeug' }));
    });
    for (const x of fahrzeuge) { const z = zeitAusText(x.termin_uhrzeit); automatisch.push({ id: x.id, quelle: 'fahrzeug', titel: `${x.kennz}: ${x.bezeichnung || x.art}`, von: x.termin_datum, bis: x.termin_datum, von_zeit: z?.von ?? null, bis_zeit: z?.bis ?? null, ort: x.termin_ort, link: '/fahrzeuge' }); }
    return NextResponse.json({ success: true, ich: { userId: r.userId, rolle: r.role }, termine, personen, baustellen, automatisch });
  } catch (err) {
    return alsFehler(err) ?? serverErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ALLE);
  if (!r.ok) return r.response;
  try {
    const body = await req.json();
    if (body?.aktion === 'loeschen') {
      if (!UUID.test(String(body.id ?? ''))) return nein('Termin fehlt.');
      const [alt] = await mitTeilnehmern(await (await rest(`kalender_termine?id=eq.${body.id}&select=*`)).json());
      if (!alt) return nein('Der Termin wurde nicht gefunden.', 404);
      if (!darfAendern(alt, r.userId, r.role)) return nein('Diesen Termin darfst du nicht löschen.', 403);
      await rest(`kalender_termine?id=eq.${body.id}`, { method: 'DELETE' });
      return NextResponse.json({ success: true });
    }
    if (body?.aktion === 'speichern') {
      const p = pruefeTermin(body, r.role, r.userId);
      if (!p.ok) return nein(p.fehler);
      const { teilnehmer, ...feld } = p.wert;
      let id: string;
      if (body.id !== undefined && body.id !== null && body.id !== '') {
        if (!UUID.test(String(body.id))) return nein('Termin ungültig.');
        const [alt] = await mitTeilnehmern(await (await rest(`kalender_termine?id=eq.${body.id}&select=*`)).json());
        if (!alt) return nein('Der Termin wurde nicht gefunden.', 404);
        if (!darfAendern(alt, r.userId, r.role)) return nein('Diesen Termin darfst du nicht ändern.', 403);
        await rest(`kalender_termine?id=eq.${body.id}`, { method: 'PATCH', body: JSON.stringify({ ...feld, updated_at: new Date().toISOString() }) });
        id = String(body.id);
      } else {
        const neu: Zeile[] = await (await rest('kalender_termine', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...feld, erstellt_von: r.userId }) })).json();
        id = neu[0].id;
      }
      await rest(`kalender_teilnehmer?termin_id=eq.${id}`, { method: 'DELETE' });
      if (teilnehmer.length) await rest('kalender_teilnehmer', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(teilnehmer.map((u) => ({ termin_id: id, user_id: u }))) });
      return NextResponse.json({ success: true, id });
    }
    return nein('Unbekannte Aktion.');
  } catch (err) {
    return alsFehler(err) ?? serverErrorResponse(err);
  }
}
