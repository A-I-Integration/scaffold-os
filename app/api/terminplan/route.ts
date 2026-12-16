import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { darfAendern, istBuero, istLaufendeBaustelle, pruefeTermin, sichtbar, type KalenderTermin } from '@/lib/terminplan';

// ============================================================
// SCAFFOLD OS – Terminplan (Phase 217)
//
// GET  ?von=JJJJ-MM-TT&bis=JJJJ-MM-TT   → sichtbare Termine, Personen, laufende Baustellen, (Büro) Einsätze aus der Disposition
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

    // Personen: Büro bekommt alle Betriebsnutzer (zum Hinzufügen), andere nur die in ihren Terminen vorkommenden
    const profile: { id: string; full_name: string | null; email: string; role: string }[] = await (await rest('profiles?select=id,full_name,email,role&limit=2000')).json();
    const vorkommend = new Set(termine.flatMap((t) => [t.erstellt_von, ...t.teilnehmer]));
    const personen = profile
      .filter((p) => (ROLLEN.ALLE as readonly string[]).includes(p.role) && (buero || vorkommend.has(p.id) || p.id === r.userId))
      .map((p) => ({ id: p.id, name: p.full_name?.trim() || p.email, rolle: p.role }));

    let baustellen: { id: string; name: string; adresse: string | null; phase: string | null; naechster: string | null }[] = [];
    let einsaetze: { id: string; project_id: string; datum: string; art: string; start_zeit: string | null; ende_zeit: string | null; status: string }[] = [];
    if (ROLLEN.ADMIN_DISPO_BAULEITER.includes(r.role as never)) {
      const projekte: { id: string; name: string | null; adresse: string | null; status: string | null; dispo_phase: string | null }[] = await (await rest('projects?select=id,name,adresse,status,dispo_phase&limit=5000')).json();
      const laufend = projekte.filter(istLaufendeBaustelle);
      const heute = new Date().toISOString().slice(0, 10);
      const kommende: { project_id: string; datum: string }[] = await (await rest(`dispo_einsaetze?select=project_id,datum&datum=gte.${heute}&status=not.in.(abgesagt,erledigt,verschoben)&order=datum.asc&limit=5000`)).json();
      const erster = new Map<string, string>();
      for (const e of kommende) if (!erster.has(e.project_id)) erster.set(e.project_id, e.datum);
      baustellen = laufend.map((p) => ({ id: p.id, name: p.name || 'Ohne Namen', adresse: p.adresse, phase: p.dispo_phase, naechster: erster.get(p.id) ?? null })).sort((a, b) => (a.naechster ?? '9999').localeCompare(b.naechster ?? '9999') || a.name.localeCompare(b.name, 'de'));
      if (buero) {
        einsaetze = await (await rest(`dispo_einsaetze?select=id,project_id,datum,art,start_zeit,ende_zeit,status&datum=gte.${von}&datum=lte.${bis}&status=not.in.(abgesagt,verschoben)&order=datum.asc&limit=3000`)).json();
        const namen = new Map(projekte.map((p) => [p.id, p.name || 'Baustelle']));
        einsaetze = einsaetze.map((e) => ({ ...e, titel: namen.get(e.project_id) || 'Baustelle' })) as typeof einsaetze;
      }
    }
    return NextResponse.json({ success: true, ich: { userId: r.userId, rolle: r.role }, termine, personen, baustellen, einsaetze });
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
