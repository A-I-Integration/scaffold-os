import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { hatKonflikt } from '@/lib/disposition/konflikte';
import { schlageMaterialVor } from '@/lib/disposition/material-vorschlag';
import { pruefeMaterial, uebergangErlaubt, type MatZeile, type Richtung } from '@/lib/disposition/material';

// ============================================================
// SCAFFOLD OS – Disposition: Material je Einsatz
// GET  ?suche=text                  → Lagerartikel zum Auswählen (Name/Artikelnummer, Bestand, Gewicht)
// GET  ?einsatz_id=…                → Materialzeilen des Einsatzes
// GET  ?vorschlag=EINSATZ_ID        → Vorschlag: Aufbau/Lieferung aus der Aufmaß-Materialliste, Abbau aus dem Baustellenbestand
// PUT  { einsatz_id, zeilen:[{inventory_id,menge,richtung}], ausnahme_begruendung? }
//      ersetzt die noch GEPLANTEN Zeilen (bereits verladene bleiben). Prüft Lager, Rückführung, Nutzlast.
//      Konflikt → 409; Warnung → 409, bis eine Begründung da ist (wird protokolliert).
// PATCH { id, status }              → geplant → verladen → unterwegs → geliefert | zurueck_bestaetigt
//      Die Rückbuchung (zurueck_bestaetigt) gibt es nur für Rückführungen nach „unterwegs“.
// Es wird KEIN Lagerbestand gebucht; das bleibt im Lager-Modul.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const ROLLEN = ['admin', 'disponent', 'bauleiter'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RICHTUNGEN: Richtung[] = ['zur_baustelle', 'von_baustelle', 'umlagerung'];
const fehler = (m: string, status = 400, extra: object = {}) => NextResponse.json({ success: false, error: m, ...extra }, { status });
const rest = async (pfad: string, init?: RequestInit) => { const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } }); if (!r.ok) throw new Error(await r.text()); return r; };
const tabelleFehlt = (e: unknown) => /dispo_|relation|schema cache/i.test(e instanceof Error ? e.message : String(e));
const sqlHinweis = () => fehler('Die Datenbank ist für die Disposition noch nicht vorbereitet (Phase 150 fehlt).', 503);

export async function GET(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  const p = new URL(req.url).searchParams;
  try {
    const vorschlag = p.get('vorschlag');
    if (vorschlag) {
      if (!UUID.test(vorschlag)) return fehler('Einsatz fehlt.');
      const e = (await rest(`dispo_einsaetze?select=id,art,project_id&id=eq.${vorschlag}&limit=1`).then((r) => r.json()))[0];
      if (!e) return fehler('Einsatz nicht gefunden.', 404);
      const [proj, lager, bestand, geplant] = await Promise.all([
        rest(`projects?select=ml:data->kiResult->materialList&id=eq.${e.project_id}&limit=1`).then((r) => r.json()),
        rest('inventory?select=id,name,sku,unit,quantity&is_active=eq.true&limit=5000').then((r) => r.json()),
        rest(`site_stock?select=inventory_id,quantity&project_id=eq.${e.project_id}`).then((r) => r.json()),
        rest(`dispo_materialbewegungen?select=inventory_id,menge,richtung,status,einsatz_id,dispo_einsaetze!inner(project_id,status)&dispo_einsaetze.project_id=eq.${e.project_id}&status=neq.storniert`).then((r) => r.json()),
      ]);
      const baustellenbestand: Record<string, number> = {}, geplantZur: Record<string, number> = {}, geplantVon: Record<string, number> = {};
      for (const s of bestand as { inventory_id: string; quantity: number }[]) baustellenbestand[s.inventory_id] = Number(s.quantity) || 0;
      for (const g of geplant as { inventory_id: string; menge: number; richtung: string; einsatz_id: string; dispo_einsaetze?: { status: string } | null }[]) {
        if (g.einsatz_id === e.id || g.dispo_einsaetze?.status === 'abgesagt') continue; // eigene, noch offene Zeilen werden ersetzt
        if (g.richtung === 'zur_baustelle') geplantZur[g.inventory_id] = (geplantZur[g.inventory_id] ?? 0) + g.menge;
        else if (g.richtung === 'von_baustelle') geplantVon[g.inventory_id] = (geplantVon[g.inventory_id] ?? 0) + g.menge;
      }
      const ml = Array.isArray(proj[0]?.ml) ? proj[0].ml : [];
      const v = schlageMaterialVor({ art: e.art, materialList: ml, lager, baustellenbestand, geplantZur, geplantVon });
      return NextResponse.json({ success: true, ...v, hatMaterialliste: ml.length > 0 });
    }
    const einsatz = p.get('einsatz_id');
    if (einsatz) {
      if (!UUID.test(einsatz)) return fehler('Einsatz fehlt.');
      const zeilen = await rest(`dispo_materialbewegungen?select=*,inventory(name,sku,unit,quantity,weight_kg)&einsatz_id=eq.${einsatz}&order=created_at.asc`).then((r) => r.json());
      return NextResponse.json({ success: true, zeilen });
    }
    const suche = (p.get('suche') || '').trim().replace(/[^\p{L}\p{N} .\-_/]/gu, '').slice(0, 60);
    const filter = suche ? `&or=(name.ilike.*${encodeURIComponent(suche)}*,sku.ilike.*${encodeURIComponent(suche)}*)` : '';
    const artikel = await rest(`inventory?select=id,name,sku,unit,quantity,weight_kg&is_active=eq.true${filter}&order=name.asc&limit=25`).then((r) => r.json());
    return NextResponse.json({ success: true, artikel });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo material GET'); }
}

export async function PUT(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const einsatzId = typeof b.einsatz_id === 'string' ? b.einsatz_id : '';
  if (!UUID.test(einsatzId)) return fehler('Einsatz fehlt.');
  if (!Array.isArray(b.zeilen) || b.zeilen.length > 100) return fehler('Die Materialliste ist ungültig.');
  const neu: MatZeile[] = [];
  for (const z of b.zeilen as Record<string, unknown>[]) {
    const menge = Number(z?.menge);
    if (typeof z?.inventory_id !== 'string' || !UUID.test(z.inventory_id) || !Number.isInteger(menge) || menge < 1 || menge > 100000 || !RICHTUNGEN.includes(z.richtung as Richtung)) return fehler('Eine Materialzeile ist ungültig (Artikel, ganze Menge ab 1, Richtung).');
    neu.push({ inventory_id: z.inventory_id, menge, richtung: z.richtung as Richtung });
  }
  const begruendung = typeof b.ausnahme_begruendung === 'string' ? b.ausnahme_begruendung.trim().slice(0, 500) : '';
  try {
    const einsatz = (await rest(`dispo_einsaetze?select=id,project_id,status,dispo_einsatz_ressourcen(typ,vehicle_id)&id=eq.${einsatzId}&limit=1`).then((r) => r.json()))[0];
    if (!einsatz) return fehler('Einsatz nicht gefunden.', 404);
    if (einsatz.status === 'abgesagt') return fehler('Der Einsatz ist abgesagt.');
    // bereits verladene/unterwegs befindliche Zeilen bleiben bestehen und zählen mit
    const behalten = (await rest(`dispo_materialbewegungen?select=inventory_id,menge,richtung&einsatz_id=eq.${einsatzId}&status=not.in.(geplant,storniert)`).then((r) => r.json())) as MatZeile[];
    const alle = [...behalten, ...neu];
    const ids = [...new Set(alle.map((z) => z.inventory_id))];
    const fzIds = (einsatz.dispo_einsatz_ressourcen as { typ: string; vehicle_id: string | null }[]).filter((r) => r.typ === 'fahrzeug' && r.vehicle_id).map((r) => r.vehicle_id as string);
    const [artikel, andere, bestand, fz] = await Promise.all([
      ids.length ? rest(`inventory?select=id,name,quantity,weight_kg&id=in.(${ids.join(',')})`).then((r) => r.json()) : [],
      ids.length ? rest(`dispo_materialbewegungen?select=inventory_id,menge,einsatz_id,dispo_einsaetze(status)&richtung=eq.zur_baustelle&status=in.(geplant,verladen)&inventory_id=in.(${ids.join(',')})&einsatz_id=neq.${einsatzId}`).then((r) => r.json()) : [],
      ids.length ? rest(`site_stock?select=inventory_id,quantity&project_id=eq.${einsatz.project_id}&inventory_id=in.(${ids.join(',')})`).then((r) => r.json()) : [],
      fzIds.length ? rest(`vehicles?select=id,nutzlast_kg&id=in.(${fzIds.join(',')})`).then((r) => r.json()) : [],
    ]);
    const reserviert: Record<string, number> = {};
    for (const a of andere as { inventory_id: string; menge: number; dispo_einsaetze?: { status: string } | null }[])
      if (a.dispo_einsaetze?.status !== 'abgesagt') reserviert[a.inventory_id] = (reserviert[a.inventory_id] ?? 0) + a.menge;
    const baustellenbestand: Record<string, number> = {};
    for (const s of bestand as { inventory_id: string; quantity: number }[]) baustellenbestand[s.inventory_id] = Number(s.quantity) || 0;
    const nutzlasten = (fz as { nutzlast_kg: number | null }[]).map((f) => (f.nutzlast_kg == null ? null : Number(f.nutzlast_kg)));
    const nutzlastKg = nutzlasten.length > 0 && nutzlasten.every((n) => n != null) ? (nutzlasten as number[]).reduce((s, n) => s + n, 0) : null;

    const befunde = pruefeMaterial({ zeilen: alle, artikel, reserviert, baustellenbestand, nutzlastKg, hatFahrzeug: fzIds.length > 0 });
    if (hatKonflikt(befunde)) return fehler('Konflikt: So kann das Material nicht geplant werden.', 409, { befunde });
    if (befunde.length > 0 && !begruendung) return fehler('Bitte Warnungen bestätigen und eine Begründung angeben.', 409, { befunde, begruendung_noetig: true });

    await rest(`dispo_materialbewegungen?einsatz_id=eq.${einsatzId}&status=eq.geplant`, { method: 'DELETE' });
    if (neu.length > 0) await rest('dispo_materialbewegungen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(neu.map((z) => ({ einsatz_id: einsatzId, ...z }))) });
    if (befunde.length > 0) await rest('dispo_ausnahmen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(befunde.map((w) => ({ einsatz_id: einsatzId, regel: w.regel, begruendung, user_id: auth.userId }))) });
    await rest('dispo_aenderungen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ einsatz_id: einsatzId, project_id: einsatz.project_id, aktion: 'material_geplant', neu: { zeilen: neu }, user_id: auth.userId }) }).catch(() => {});
    return NextResponse.json({ success: true, befunde });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo material PUT'); }
}

export async function PATCH(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = typeof b.id === 'string' ? b.id : '', status = typeof b.status === 'string' ? b.status : '';
  if (!UUID.test(id) || !status) return fehler('Angaben unvollständig.');
  try {
    const z = (await rest(`dispo_materialbewegungen?select=id,einsatz_id,richtung,status&id=eq.${id}&limit=1`).then((r) => r.json()))[0];
    if (!z) return fehler('Materialzeile nicht gefunden.', 404);
    if (!uebergangErlaubt(z.richtung, z.status, status)) return fehler(`Der Status „${status}“ ist von „${z.status}“ aus nicht möglich.`);
    const bestaetigt = status === 'geliefert' || status === 'zurueck_bestaetigt';
    await rest(`dispo_materialbewegungen?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status, bestaetigt_am: bestaetigt ? new Date().toISOString() : null, bestaetigt_von: bestaetigt ? auth.userId : null }) });
    await rest('dispo_aenderungen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ einsatz_id: z.einsatz_id, aktion: 'material_status', alt: { status: z.status }, neu: { status }, user_id: auth.userId }) }).catch(() => {});
    return NextResponse.json({ success: true });
  } catch (e) { return tabelleFehlt(e) ? sqlHinweis() : serverErrorResponse(e, 'dispo material PATCH'); }
}
