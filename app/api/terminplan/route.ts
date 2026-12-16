import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { rolleFuerTerminplan, darfAendern, fuerBetrachter, istAntwort, istBuero, istLaufendeBaustelle, pruefeTermin, sichtbar, zeitAusText, type Antwort, type AutoEintrag, type KalenderTermin } from '@/lib/terminplan';
import { sendeAntwort, sendeEinladungen, type Empfaenger } from '@/lib/terminplan-mail';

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
const tabelleFehlt = (t: string) => /kalender_/.test(t) && !/antwort/.test(t) && /(does not exist|schema cache|PGRST205|42P01)/i.test(t);
const fehlt = () => NextResponse.json({ success: false, code: 'TABELLE_FEHLT', error: 'Für den Terminplan fehlt noch die Datenbank-Phase 217. Bitte supabase/phase-217-terminplan.sql im Supabase SQL-Editor ausführen.' }, { status: 503 });
const antwortFehlt = () => NextResponse.json({ success: false, code: 'ANTWORT_FEHLT', error: 'Für Zu- und Absagen fehlt noch die Datenbank-Phase 219. Bitte supabase/phase-219-terminplan-privat.sql im Supabase SQL-Editor ausführen.' }, { status: 503 });
const privatFehlt = () => NextResponse.json({ success: false, code: 'PRIVAT_FEHLT', error: 'Für private Termine fehlt noch die Datenbank-Phase 219. Bitte supabase/phase-219-terminplan-privat.sql im Supabase SQL-Editor ausführen.' }, { status: 503 });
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
  const t: { termin_id: string; user_id: string; antwort?: Antwort | null; antwort_text?: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const teil = ids.slice(i, i + 100).join(',');
    // Spalte „antwort“ gibt es erst ab Phase 218; ohne sie läuft der Kalender weiter, nur ohne Zu- und Absagen
    const res = await rest(`kalender_teilnehmer?termin_id=in.(${teil})&select=termin_id,user_id,antwort,antwort_text&limit=5000`).catch(() => rest(`kalender_teilnehmer?termin_id=in.(${teil})&select=termin_id,user_id,antwort&limit=5000`).catch(() => rest(`kalender_teilnehmer?termin_id=in.(${teil})&select=termin_id,user_id&limit=5000`)));
    t.push(...(await res.json()));
  }
  return zeilen.map((z) => {
    const mine = t.filter((x) => x.termin_id === z.id);
    const antworten: Record<string, Antwort> = {};
    const antwortTexte: Record<string, string> = {};
    for (const x of mine) { if (istAntwort(x.antwort)) antworten[x.user_id] = x.antwort; if (x.antwort_text) antwortTexte[x.user_id] = x.antwort_text; }
    return { ...z, privat: z.privat === true, teilnehmer: mine.map((x) => x.user_id), antworten, antwortTexte };
  });
}
const spalteFehlt = (err: unknown, spalte: string) => err instanceof Error && new RegExp(spalte, 'i').test(err.message) && /(column|schema cache|PGRST)/i.test(err.message);
async function personenMitMail(ids: string[]): Promise<Empfaenger[]> {
  const eindeutig = [...new Set(ids)];
  if (!eindeutig.length) return [];
  const p: { id: string; full_name: string | null; email: string | null }[] = await (await rest(`profiles?id=in.(${eindeutig.join(',')})&select=id,full_name,email&limit=200`)).json();
  return p.map((x) => ({ id: x.id, name: x.full_name?.trim() || x.email || 'Unbekannt', email: x.email }));
}
const alsFehler = (err: unknown) => (err instanceof Error && (err as { roh?: boolean }).roh && tabelleFehlt(err.message) ? fehlt() : null);

/** Rolle für den Terminplan: Büro/Geschäftsführer aus dem Personalstamm zählen wie die Disposition. */
async function terminRolle(userId: string, loginRolle: string): Promise<string> {
  if (loginRolle === 'admin' || loginRolle === 'disponent') return loginRolle
  try {
    const z: { role?: string | null }[] = await (await rest(`employees?user_id=eq.${userId}&select=role&limit=1`)).json()
    return rolleFuerTerminplan(loginRolle, Array.isArray(z) ? z[0]?.role : null)
  } catch { return loginRolle }
}

export async function GET(req: NextRequest) {
  const r0 = await pruefeRolle(ROLLEN.ALLE);
  if (!r0.ok) return r0.response;
  const r = { ...r0, role: await terminRolle(r0.userId, r0.role) };
  try {
    if (req.nextUrl.searchParams.get('anzahl') === '1') {
      // Offene Einladungen (ohne Antwort, Termin nicht vorbei) für den Menü-Hinweis
      const heute = new Date().toISOString().slice(0, 10);
      const meine: { termin_id: string; antwort?: string | null }[] = await (await rest(`kalender_teilnehmer?user_id=eq.${r.userId}&select=termin_id,antwort&limit=2000`).catch(() => rest(`kalender_teilnehmer?user_id=eq.${r.userId}&select=termin_id&limit=2000`))).json();
      const offenIds = meine.filter((x) => !x.antwort).map((x) => x.termin_id);
      let offen = 0;
      for (let i = 0; i < offenIds.length; i += 100) {
        const z: { id: string }[] = await (await rest(`kalender_termine?id=in.(${offenIds.slice(i, i + 100).join(',')})&bis=gte.${heute}&select=id&limit=1000`)).json();
        offen += z.length;
      }
      return NextResponse.json({ success: true, offen });
    }
    const von = req.nextUrl.searchParams.get('von') || '', bis = req.nextUrl.searchParams.get('bis') || '';
    if (!DATUM.test(von) || !DATUM.test(bis) || bis < von) return nein('Zeitraum ungültig.');
    const buero = istBuero(r.role);
    const zeilen: Zeile[] = await (await rest(`kalender_termine?select=*&bis=gte.${von}&von=lte.${bis}&order=von.asc,von_zeit.asc.nullsfirst&limit=3000`)).json();
    const alle = await mitTeilnehmern(zeilen);
    const termine = alle.filter((t) => sichtbar(t, r.userId, r.role)).map((t) => fuerBetrachter(t, r.userId));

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
    const zeitraum = new Map<string, { von: string; bis: string }>();
    if (bau) {
      const projekte: { id: string; name: string | null; adresse: string | null; status: string | null; dispo_phase: string | null }[] = await (await rest('projects?select=id,name,adresse,status,dispo_phase&limit=5000')).json();
      const laufend = projekte.filter(istLaufendeBaustelle);
      laufend.forEach((p) => namen.set(p.id, p.name || 'Baustelle'));
      const heute = new Date().toISOString().slice(0, 10);
      const alleEinsaetze: { project_id: string; datum: string }[] = await (await rest('dispo_einsaetze?select=project_id,datum&status=not.in.(abgesagt,verschoben)&order=datum.asc&limit=20000')).json();
      const erster = new Map<string, string>();
      for (const e of alleEinsaetze) {
        if (e.datum >= heute && !erster.has(e.project_id)) erster.set(e.project_id, e.datum);
        const z = zeitraum.get(e.project_id);
        if (!z) zeitraum.set(e.project_id, { von: e.datum, bis: e.datum });
        else { if (e.datum < z.von) z.von = e.datum; if (e.datum > z.bis) z.bis = e.datum; }
      }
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
    // 1b. Baustellen-Zeitraum: von der ersten bis zur letzten geplanten Einsatzzeit einer laufenden Baustelle (nur Büro und Bauleitung)
    if (bau) for (const b of baustellen) {
      const z = zeitraum.get(b.id);
      if (z && z.von <= bis && z.bis >= von) automatisch.push({ id: b.id, quelle: 'baustelle', titel: `Baustelle ${b.name}`, von: z.von, bis: z.bis, von_zeit: null, bis_zeit: null, ort: b.adresse, link: '/disposition?bereich=baustellen' });
    }
    // 1c. RWE-Termine (nur Büro; ohne RWE-Modul gibt es die Tabelle nicht, dann bleibt es leer)
    if (buero) {
      const rwe = await sicher(async () => (await (await rest(`rwe_termine?select=id,aufbau_start,aufbau_ende,kraftwerk,massnahme,bezeichnung&aufbau_start=lte.${bis}&order=aufbau_start.asc&limit=3000`)).json()) as { id: string; aufbau_start: string | null; aufbau_ende: string | null; kraftwerk: string | null; massnahme: string | null; bezeichnung: string | null }[]);
      for (const t of rwe) {
        if (!t.aufbau_start) continue;
        const ende = t.aufbau_ende && t.aufbau_ende >= t.aufbau_start ? t.aufbau_ende : t.aufbau_start;
        if (ende < von) continue;
        const was = [t.kraftwerk, t.massnahme || t.bezeichnung].filter(Boolean).join(' · ');
        automatisch.push({ id: t.id, quelle: 'rwe', titel: `RWE: ${was || 'Termin'}`, von: t.aufbau_start, bis: ende, von_zeit: null, bis_zeit: null, ort: t.kraftwerk, link: '/rwe' });
      }
    }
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
  const r0 = await pruefeRolle(ROLLEN.ALLE);
  if (!r0.ok) return r0.response;
  const r = { ...r0, role: await terminRolle(r0.userId, r0.role) };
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
    if (body?.aktion === 'antworten') {
      if (!UUID.test(String(body.id ?? ''))) return nein('Termin fehlt.');
      if (!istAntwort(body.antwort)) return nein('Antwort ungültig.');
      const eigene: { user_id: string }[] = await (await rest(`kalender_teilnehmer?termin_id=eq.${body.id}&user_id=eq.${r.userId}&select=user_id&limit=1`)).json();
      if (!eigene.length) return nein('Du bist zu diesem Termin nicht eingeladen.', 403);
      const bemerkung = typeof body.text === 'string' && body.text.trim() ? body.text.trim().slice(0, 1000) : null;
      if (body.antwort === 'andere_zeit' && !bemerkung) return nein('Bitte die gewünschte andere Zeit eintragen.');
      try {
        await rest(`kalender_teilnehmer?termin_id=eq.${body.id}&user_id=eq.${r.userId}`, { method: 'PATCH', body: JSON.stringify({ antwort: body.antwort, antwort_text: bemerkung, antwort_am: new Date().toISOString() }) });
      } catch (err) {
        if (err instanceof Error && /antwort/i.test(err.message) && /(column|schema cache|PGRST)/i.test(err.message)) return antwortFehlt();
        throw err;
      }
      // Rückmeldung an die Person, die den Termin angelegt hat (Mail darf nie das Antworten verhindern)
      try {
        const [t] = await mitTeilnehmern(await (await rest(`kalender_termine?id=eq.${body.id}&select=*`)).json());
        if (t && t.erstellt_von !== r.userId) {
          const leute = await personenMitMail([t.erstellt_von, r.userId]);
          const wer = leute.find((p) => p.id === r.userId)?.name || 'Jemand';
          await sendeAntwort(t, leute.find((p) => p.id === t.erstellt_von) ?? null, wer, body.antwort, bemerkung);
        }
      } catch (e) { console.error('Terminplan-Rückmeldung:', (e as Error)?.message); }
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
        try {
          await rest(`kalender_termine?id=eq.${body.id}`, { method: 'PATCH', body: JSON.stringify({ ...feld, updated_at: new Date().toISOString() }) });
        } catch (err) { if (feld.privat && spalteFehlt(err, 'privat')) return privatFehlt(); if (!spalteFehlt(err, 'privat')) throw err; const { privat: _p, ...ohne } = feld; void _p; await rest(`kalender_termine?id=eq.${body.id}`, { method: 'PATCH', body: JSON.stringify({ ...ohne, updated_at: new Date().toISOString() }) }); }
        id = String(body.id);
      } else {
        let neu: Zeile[];
        try {
          neu = await (await rest('kalender_termine', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...feld, erstellt_von: r.userId }) })).json();
        } catch (err) { if (feld.privat && spalteFehlt(err, 'privat')) return privatFehlt(); if (!spalteFehlt(err, 'privat')) throw err; const { privat: _p, ...ohne } = feld; void _p; neu = await (await rest('kalender_termine', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...ohne, erstellt_von: r.userId }) })).json(); }
        id = neu[0].id;
      }
      // Bisherige Teilnehmer (samt Zu-/Absage) bleiben, nur Entfernte werden gelöscht und Neue eingetragen
      const vorher: { user_id: string }[] = await (await rest(`kalender_teilnehmer?termin_id=eq.${id}&select=user_id&limit=500`)).json();
      for (const v of vorher) if (!teilnehmer.includes(v.user_id)) await rest(`kalender_teilnehmer?termin_id=eq.${id}&user_id=eq.${v.user_id}`, { method: 'DELETE' });
      const neue = teilnehmer.filter((u) => !vorher.some((v) => v.user_id === u));
      if (neue.length) await rest('kalender_teilnehmer', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(neue.map((u) => ({ termin_id: id, user_id: u }))) });
      // Einladung per Mail an die neu Eingeladenen (nie blockierend)
      if (neue.length) {
        try {
          const leute = await personenMitMail([r.userId, ...neue]);
          const von = leute.find((p) => p.id === r.userId)?.name || 'Jemand';
          await sendeEinladungen({ ...feld, id, erstellt_von: r.userId, teilnehmer }, von, leute.filter((p) => neue.includes(p.id)));
        } catch (e) { console.error('Terminplan-Einladung:', (e as Error)?.message); }
      }
      return NextResponse.json({ success: true, id });
    }
    return nein('Unbekannte Aktion.');
  } catch (err) {
    return alsFehler(err) ?? serverErrorResponse(err);
  }
}
