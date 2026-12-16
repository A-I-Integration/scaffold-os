import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { POST as rechnungAnlegen } from '@/app/api/invoices/route';
import { angebotWechsel, artVon, darfAbrechnen, type AngebotStand } from '@/lib/herstellerverkauf';
import { naechsteNummerServer } from '@/lib/nummernkreise-server';
import { bereinigeVerkaufPositionen, centZuEuro, faelligAm, istLagerPosition, pruefeVerkauf, verkaufSummen, type VerkaufPosition } from '@/lib/materialverkauf';

// ============================================================
// SCAFFOLD OS – Materialverkauf (Lager, Phase 147)
//
// GET  (optional ?id=)                         → Verkäufe (neueste zuerst) bzw. ein Verkauf
// POST { aktion: 'speichern', id?, … }         → Entwurf anlegen oder ändern (nichts wird gebucht)
//      { aktion: 'verwerfen', id }             → Entwurf löschen
//      { aktion: 'abrechnen', id }             → Material über buche_lager (Bewegungsart MV) aus dem Lager ausbuchen UND Rechnung anlegen
// Ausgebucht wird erst hier, bei der Rechnungsstellung. Schlägt die Rechnung fehl, wird die Ausbuchung per Storno-Beleg sofort rückgängig
// gemacht. Nicht abgeholtes Material wird über das Lager (Foto-Wareneingang bzw. Umbuchen) wieder eingebucht. Nur Admin und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const SPALTEN = 'id,created_at,nummer,status,customer_id,customer_name,customer_address,ansprechpartner,verkaufsdatum,lagerort_id,uebergabe,zahlungsziel_tage,bemerkung,tax_rate,positions,netto,ust,brutto,invoice_id,invoice_number,beleg_id,abgerechnet_am,art,angebot_status,angebot_versendet_am,angenommen_am,lieferzeit,hinweise,ab_nummer';
const SQL_HINWEIS = 'Die Tabelle des Materialverkaufs fehlt noch. Bitte supabase/phase-147-materialverkauf.sql im Supabase SQL-Editor ausführen.';
const SQL_HINWEIS_192 = 'Der Herstellerverkauf braucht noch eine Datenbankerweiterung. Bitte supabase/phase-192-herstellerverkauf.sql und supabase/phase-193-herstellerverkauf-texte.sql im Supabase SQL-Editor ausführen.';
const spalteFehlt = (t: string) => /material_sales/.test(t) && /(art|angebot_status|angebot_versendet_am|angenommen_am|lieferzeit|hinweise|ab_nummer)/.test(t) && /(does not exist|schema cache|PGRST204|42703)/i.test(t);
const tabelleFehlt = (t: string) => /material_sales/.test(t) && /(does not exist|schema cache|PGRST205|42P01)/i.test(t);
const fehler = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ success: false, error, ...extra }, { status });

type Verkauf = {
  id: string; nummer: string; status: string; customer_id: string | null; customer_name: string; customer_address: string | null; ansprechpartner: string | null
  verkaufsdatum: string; lagerort_id: string | null; uebergabe: string; zahlungsziel_tage: number; bemerkung: string | null; tax_rate: number
  positions: VerkaufPosition[]; netto: number; ust: number; brutto: number; invoice_id: string | null; invoice_number: string | null; beleg_id: string | null
  lieferzeit?: string | null; hinweise?: string | null
  art?: string; angebot_status?: string | null; angebot_versendet_am?: string | null; angenommen_am?: string | null; ab_nummer?: string | null
}

async function lade(id: string): Promise<Verkauf | null> {
  const r = await fetch(`${url}/rest/v1/material_sales?id=eq.${id}&select=${SPALTEN}`, { headers });
  if (!r.ok) throw Object.assign(new Error(await r.text()), { roh: true });
  return (await r.json())[0] ?? null;
}
async function patch(id: string, werte: Record<string, unknown>, nurWennStatus?: string): Promise<Verkauf | null> {
  const r = await fetch(`${url}/rest/v1/material_sales?id=eq.${id}${nurWennStatus ? `&status=eq.${nurWennStatus}` : ''}`, {
    method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(werte),
  });
  if (!r.ok) throw new Error(await r.text());
  return (await r.json())[0] ?? null;
}
async function rpc(name: string, args: Record<string, unknown>): Promise<{ ok: boolean; daten?: string; meldung: string }> {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const text = await res.text();
  if (res.ok) { try { return { ok: true, daten: JSON.parse(text), meldung: '' }; } catch { return { ok: true, daten: text, meldung: '' }; } }
  let meldung = text; try { meldung = JSON.parse(text).message || text; } catch { /* kein JSON */ }
  return { ok: false, meldung };
}
const alsFehler = (err: unknown) => (err instanceof Error && spalteFehlt(err.message) ? NextResponse.json({ success: false, code: 'SPALTE_FEHLT', error: SQL_HINWEIS_192 }, { status: 503 }) : null) ?? (err instanceof Error && tabelleFehlt(err.message) ? NextResponse.json({ success: false, code: 'TABELLE_FEHLT', error: SQL_HINWEIS }, { status: 503 }) : null);

// Ein Baukunde, an den Material verkauft wird, ist ab dann „Beides“ (erscheint in beiden Kundenreitern). Fehlt die Spalte noch, passiert nichts.
async function kundenartAufwerten(customerId: string | null | undefined) {
  if (!customerId || !UUID.test(customerId)) return;
  try {
    await fetch(`${url}/rest/v1/customers?id=eq.${customerId}&kundenart=eq.bau`, { method: 'PATCH', headers, body: JSON.stringify({ kundenart: 'beides' }) });
  } catch { /* Kundenart ist Komfort, die Abrechnung darf daran nicht scheitern */ }
}

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!r.ok) return r.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      if (!UUID.test(id)) return fehler('Verkauf ungültig.');
      const v = await lade(id);
      return v ? NextResponse.json({ success: true, verkauf: v }) : fehler('Verkauf nicht gefunden.', 404);
    }
    const kunde = req.nextUrl.searchParams.get('kunde');
    if (kunde && !UUID.test(kunde)) return fehler('Kunde ungültig.');
    const art = req.nextUrl.searchParams.get('art');
    const filter = (kunde ? `&customer_id=eq.${kunde}` : '') + (art === 'hersteller' ? '&art=eq.hersteller' : '');
    const res = await fetch(`${url}/rest/v1/material_sales?select=${SPALTEN}${filter}&order=created_at.desc&limit=200`, { headers });
    if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
    return NextResponse.json({ success: true, verkaeufe: await res.json() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) { return alsFehler(err) ?? serverErrorResponse(err, 'materialverkauf GET'); }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!r.ok) return r.response;
  try {
    const body = await req.json();
    const aktion = String(body?.aktion || '');

    if (aktion === 'speichern') {
      const positions = bereinigeVerkaufPositionen(body.positions);
      const taxRate = body.tax_rate === undefined ? 19 : Number(body.tax_rate);
      const lagerort = body.lagerort_id ? String(body.lagerort_id) : null
      const kunde = String(body.customer_name ?? '').trim().slice(0, 200);
      const f = pruefeVerkauf({ customer_name: kunde, lagerort_id: lagerort, tax_rate: taxRate, positions }, false);
      if (lagerort && !UUID.test(lagerort)) f.push('Lagerort ungültig.');
      if (body.customer_id && !UUID.test(String(body.customer_id))) f.push('Kunde ungültig.');
      const datum = body.verkaufsdatum === undefined ? new Date().toISOString().slice(0, 10) : String(body.verkaufsdatum);
      if (!DATUM.test(datum)) f.push('Verkaufsdatum ungültig.');
      const ziel = body.zahlungsziel_tage === undefined ? 14 : Number(body.zahlungsziel_tage);
      if (!Number.isInteger(ziel) || ziel < 0 || ziel > 120) f.push('Das Zahlungsziel muss zwischen 0 und 120 Tagen liegen.');
      if (f.length) return fehler(f[0], 400, { fehler: f });
      const s = verkaufSummen(positions, taxRate);
      const werte = {
        customer_id: body.customer_id || null, customer_name: kunde, customer_address: String(body.customer_address ?? '').trim().slice(0, 400) || null,
        ansprechpartner: String(body.ansprechpartner ?? '').trim().slice(0, 120) || null, verkaufsdatum: datum, lagerort_id: lagerort,
        uebergabe: body.uebergabe === 'lieferung' ? 'lieferung' : 'abholung', zahlungsziel_tage: ziel, bemerkung: String(body.bemerkung ?? '').trim().slice(0, 500) || null,
        lieferzeit: String(body.lieferzeit ?? '').replace(/\u0000/g, '').trim().slice(0, 200) || null, hinweise: String(body.hinweise ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, 2000) || null,
        tax_rate: taxRate, positions, netto: centZuEuro(s.nettoCent), ust: centZuEuro(s.ustCent), brutto: centZuEuro(s.bruttoCent),
      };
      const NUR_HERSTELLER = 'Im Herstellerverkauf gibt es nur Material direkt vom Hersteller (Positionen ohne Lager).';
      if (!body.id && body.art === 'hersteller' && positions.some(istLagerPosition)) return fehler(NUR_HERSTELLER, 400);
      if (body.id) {
        if (!UUID.test(String(body.id))) return fehler('Verkauf ungültig.');
        // Herstellerverkauf: Ändern sich Positionen oder Beträge nach dem Versand, gilt das versendete Angebot nicht mehr (neu versenden, neu annehmen)
        let zurueck = false;
        const vorher = await lade(String(body.id));
        if (vorher && artVon(vorher.art) === 'hersteller' && positions.some(istLagerPosition)) return fehler(NUR_HERSTELLER, 400);
        const werteUpdate: Record<string, unknown> = { ...werte };
        if (vorher && artVon(vorher.art) === 'hersteller' && vorher.angebot_status && (JSON.stringify(vorher.positions) !== JSON.stringify(positions) || Math.abs(Number(vorher.brutto) - centZuEuro(s.bruttoCent)) > 0.004)) {
          werteUpdate.angebot_status = null; werteUpdate.angenommen_am = null; zurueck = true;
        }
        const neu = await patch(String(body.id), werteUpdate, 'entwurf');
        return neu ? NextResponse.json({ success: true, verkauf: neu, ...(zurueck ? { angebotZurueckgesetzt: true } : {}) }) : fehler('Dieser Verkauf ist kein Entwurf mehr und kann nicht geändert werden.', 409);
      }
      const res = await fetch(`${url}/rest/v1/material_sales`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...werte, ...(body.art === 'hersteller' ? { art: 'hersteller' } : {}), created_by: r.userId }) });
      if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
      return NextResponse.json({ success: true, verkauf: (await res.json())[0] });
    }

    if (aktion === 'angebot_status') {
      const id = String(body.id || '');
      if (!UUID.test(id)) return fehler('Verkauf ungültig.');
      const ziel = String(body.status || '');
      if (!['versendet', 'angenommen', 'abgelehnt', 'offen'].includes(ziel)) return fehler('Status ungültig.');
      const v = await lade(id);
      if (!v) return fehler('Verkauf nicht gefunden.', 404);
      if (artVon(v.art) !== 'hersteller') return fehler('Einen Angebotsstand gibt es nur im Herstellerverkauf.', 400);
      if (v.status !== 'entwurf') return fehler('Dieser Verkauf ist schon abgerechnet.', 409);
      const w = angebotWechsel((v.angebot_status ?? null) as AngebotStand, ziel as 'versendet' | 'angenommen' | 'abgelehnt' | 'offen');
      if (!w.ok) return fehler(w.fehler, 409);
      const jetzt = new Date().toISOString();
      const neu = await patch(id, {
        angebot_status: w.neu,
        ...(w.neu === 'versendet' && ziel === 'versendet' ? { angebot_versendet_am: jetzt } : {}),
        angenommen_am: w.neu === 'angenommen' ? jetzt : null,
      }, 'entwurf');
      return neu ? NextResponse.json({ success: true, verkauf: neu }) : fehler('Der Stand konnte nicht gespeichert werden.', 409);
    }

    // Auftragsbestätigung (Herstellerverkauf, nach „angenommen“): vergibt die Nummer aus dem Nummernkreis einmalig und liefert sie zurück
    if (aktion === 'ab_nummer') {
      const id = String(body.id || '');
      if (!UUID.test(id)) return fehler('Verkauf ungültig.');
      const v = await lade(id);
      if (!v) return fehler('Verkauf nicht gefunden.', 404);
      if (artVon(v.art) !== 'hersteller' || v.angebot_status !== 'angenommen') return fehler('Die Auftragsbestätigung gibt es erst, wenn das Angebot angenommen ist.', 409);
      if (v.ab_nummer) return NextResponse.json({ success: true, ab_nummer: v.ab_nummer });
      const nr = await naechsteNummerServer('order_confirm');
      if (!nr) return fehler('Für die Auftragsbestätigung ist keine Nummer vergeben. Bitte den Nummernkreis für Auftragsbestätigungen in den Einstellungen prüfen.', 422);
      const neu = await patch(id, { ab_nummer: nr });
      return neu ? NextResponse.json({ success: true, ab_nummer: nr }) : fehler('Die Nummer konnte nicht gespeichert werden.', 409);
    }

    if (aktion === 'verwerfen') {
      const id = String(body.id || '');
      if (!UUID.test(id)) return fehler('Verkauf ungültig.');
      const res = await fetch(`${url}/rest/v1/material_sales?id=eq.${id}&status=eq.entwurf`, { method: 'DELETE', headers: { ...headers, Prefer: 'return=representation' } });
      if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true });
      return (await res.json()).length ? NextResponse.json({ success: true }) : fehler('Nur Entwürfe können verworfen werden.', 409);
    }

    if (aktion === 'abrechnen') {
      const id = String(body.id || '');
      if (!UUID.test(id)) return fehler('Verkauf ungültig.');
      const v = await lade(id);
      if (!v) return fehler('Verkauf nicht gefunden.', 404);
      if (v.status !== 'entwurf') return fehler(v.status === 'abgerechnet' ? `Dieser Verkauf ist schon abgerechnet (Rechnung ${v.invoice_number ?? ''}).` : 'Dieser Verkauf wird gerade abgerechnet.', 409);
      const freigabe = darfAbrechnen(artVon(v.art), (v.angebot_status ?? null) as AngebotStand);
      if (!freigabe.ok) return fehler(freigabe.grund, 409);
      const positions = bereinigeVerkaufPositionen(v.positions);
      const f = pruefeVerkauf({ customer_name: v.customer_name, lagerort_id: v.lagerort_id, tax_rate: Number(v.tax_rate), positions }, true);
      if (f.length) return fehler(f[0], 400, { fehler: f });
      const s = verkaufSummen(positions, Number(v.tax_rate));
      if (Math.abs(centZuEuro(s.bruttoCent) - Number(v.brutto)) > 0.005) return fehler('Die gespeicherten Beträge stimmen nicht mit den Positionen überein. Bitte den Entwurf speichern und erneut versuchen.', 409);

      // Sperre gegen Doppelklick: nur ein Aufruf kann den Entwurf in „abrechnung" überführen
      const gesperrt = await patch(id, { status: 'abrechnung' }, 'entwurf');
      if (!gesperrt) return fehler('Dieser Verkauf wird gerade abgerechnet oder ist schon abgerechnet.', 409);
      const entsperren = () => patch(id, { status: 'entwurf' }, 'abrechnung').catch(() => null);

      // 1. Material ausbuchen (Belegprinzip: eine Transaktion, kein negativer Bestand). Positionen ohne Lager (direkt vom Hersteller) werden nicht gebucht;
      //    gibt es nur solche, entfällt die Lagerbuchung ganz und es entsteht kein Beleg.
      const lagerPositionen = positions.filter(istLagerPosition);
      const bu = lagerPositionen.length === 0 ? { ok: true, daten: undefined as string | undefined, meldung: '' } : await rpc('buche_lager', {
        p_bewegungsart: 'MV',
        p_positionen: lagerPositionen.map((p) => ({ inventory_id: p.inventory_id, menge: p.menge, von_lagerort: v.lagerort_id, von_zustand: 'frei' })),
        p_user: r.userId, p_project: null, p_bemerkung: `Materialverkauf ${v.nummer} an ${v.customer_name}`, p_referenz_typ: 'materialverkauf', p_referenz_id: v.id,
      });
      if (!bu.ok) {
        await entsperren();
        const fachlich = /^(Nicht genug Bestand|Position \d+:|Unbekannte Bewegungsart|Ein Beleg braucht)/.test(bu.meldung);
        return fachlich ? fehler(bu.meldung, 422) : serverErrorResponse(new Error(bu.meldung), 'materialverkauf buche_lager');
      }
      const belegId = bu.daten ? String(bu.daten) : null;

      // 2. Rechnung über die bestehende Rechnungsanlage (Nummernkreis, Steuer, Prüfungen); Idempotenzschlüssel verhindert eine zweite Rechnung
      const rechnungBody = {
        customer_id: v.customer_id, customer_name: v.customer_name, customer_address: v.customer_address ?? undefined,
        positions: positions.filter((p) => !p.alternativ).map((p) => ({ bezeichnung: `${p.sku ? p.sku + ' ' : ''}${p.bezeichnung}`.trim(), menge: p.menge, einheit: p.einheit, einzelpreis: p.einzelpreis })),
        tax_rate: Number(v.tax_rate), invoice_date: v.verkaufsdatum, due_date: faelligAm(v.verkaufsdatum, v.zahlungsziel_tage), leistungsdatum: v.verkaufsdatum,
        notes: `Materialverkauf ${v.nummer}${v.bemerkung ? ` – ${v.bemerkung}` : ''}`, invoice_type: 'standard', grundstuecksbezug: false, steuerfall: 'regel',
      };
      const rq = new NextRequest(new URL('/api/invoices', req.url), {
        method: 'POST', body: JSON.stringify(rechnungBody),
        headers: { 'content-type': 'application/json', 'idempotency-key': `materialverkauf-${v.id}`, cookie: req.headers.get('cookie') ?? '' },
      });
      let rechnung: { success?: boolean; error?: string; invoice?: { id: string; invoice_number: string; gross_amount?: number } } = {};
      let status = 500;
      try { const res = await rechnungAnlegen(rq); status = res.status; rechnung = await res.json(); } catch { rechnung = {}; }
      if (!rechnung.success || !rechnung.invoice?.id) {
        // Ausbuchung sofort per Storno-Beleg zurücknehmen, damit kein Material ohne Rechnung fehlt
        const st = belegId ? await rpc('storniere_lager', { p_beleg: belegId, p_user: r.userId, p_grund: `Materialverkauf ${v.nummer}: Rechnung nicht erstellt` }) : { ok: true, meldung: '' };
        await entsperren();
        return fehler(`Die Rechnung konnte nicht erstellt werden${rechnung.error ? `: ${rechnung.error}` : ''}. ${!belegId ? 'Es wurde nichts aus dem Lager gebucht.' : st.ok ? 'Die Lagerbuchung wurde zurückgenommen, es fehlt kein Material.' : 'ACHTUNG: Die Lagerbuchung konnte nicht zurückgenommen werden – bitte im Lager unter „Bewegungen" den Beleg prüfen und stornieren.'}`, status >= 400 && status < 600 ? status : 500, { lager_zurueck: st.ok });
      }
      await kundenartAufwerten(v.customer_id);
      if (Math.abs(Number(rechnung.invoice.gross_amount ?? v.brutto) - Number(v.brutto)) > 0.005) {
        // Rechnung existiert, der Betrag weicht ab (z. B. Steuerregel): nicht stillschweigend weitermachen
        await patch(id, { status: 'abgerechnet', invoice_id: rechnung.invoice.id, invoice_number: rechnung.invoice.invoice_number, beleg_id: belegId, abgerechnet_am: new Date().toISOString() }).catch(() => null);
        return NextResponse.json({ success: true, warnung: `Rechnung ${rechnung.invoice.invoice_number} erstellt, aber der Rechnungsbetrag (${Number(rechnung.invoice.gross_amount).toFixed(2)} €) weicht vom Verkauf (${Number(v.brutto).toFixed(2)} €) ab. Bitte die Rechnung prüfen.`, rechnung: rechnung.invoice });
      }
      // 3. Verkauf abschließen
      const fertig = await patch(id, { status: 'abgerechnet', invoice_id: rechnung.invoice.id, invoice_number: rechnung.invoice.invoice_number, beleg_id: belegId, abgerechnet_am: new Date().toISOString() }).catch(() => null);
      return NextResponse.json({ success: true, verkauf: fertig, rechnung: rechnung.invoice, ...(fertig ? {} : { warnung: `Rechnung ${rechnung.invoice.invoice_number} ist erstellt${belegId ? ' und das Material ausgebucht' : ''}, aber der Verkauf konnte nicht als abgerechnet markiert werden. Bitte nicht noch einmal abrechnen.` }) });
    }
    return fehler('Unbekannte Aktion.');
  } catch (err) { return alsFehler(err) ?? serverErrorResponse(err, 'materialverkauf POST'); }
}
