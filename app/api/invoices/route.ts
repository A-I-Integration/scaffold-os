import { bedingungenDerFirma, waehleBedingung } from '@/lib/zahlungsbedingungen';
import { gueltigerStichtag } from '@/lib/monatsabrechnung';
import { bereinigeIds, pruefeRegieAuswahl, ordneRegieZu, gibRegieFrei, uebertrageRegie } from '@/lib/regiebericht-abrechnung';
import { normalisiereZwischenaufmasse, abschnittVon } from '@/lib/zwischenaufmass';
import { vorhaltungZuordnen, vorhaltungFehlerText } from '@/lib/vorhaltung-zuordnung-server';
import { pruefeVorhaltungBezug, istVorhaltungsRechnung } from '@/lib/vorhaltung';
import { aufmassStand, pruefeAufmassBezug, freiePositionenMitAufmassName } from '@/lib/aufmass-integritaet';
import { aufmassZuordnen, reservierungFehlerText } from '@/lib/aufmass-zuordnung-server';
import { gleicheStatusNachGutschriftAb, ladeAlleRechnungen, ListeZuGross } from '@/lib/forderung-server';
import { freigabeNachStorno, freigabeNachGutschrift, gibZuordnungFrei, istVersendet, gutschriftEntfernenPruefen } from '@/lib/zuordnung-freigabe-server';
import { pruefeAbrechnung, grundGueltig, type Abweichung } from '@/lib/abrechnung-pruefung';
import { schreibeHistorie } from '@/lib/abrechnung-historie';
import { angebotNettoAusProjekt } from '@/lib/auftragsstand';
import { normalisiereNachtraege } from '@/lib/nachtrag';
import { ergaenzeProjektnummer } from '@/lib/cad/projektnummer-sperre';
import { ergaenzeKundennummer, kundennummerZu } from '@/lib/kundennummer-server';
import { ergaenzeRechnungskopf } from '@/lib/rechnung-kopf-server';
import { nutzdatenHash } from '@/lib/idempotenz-hash';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { trackImpact } from '@/lib/impact';
import { serverErrorResponse } from '@/lib/auth';
import { bereinigePosition } from '@/lib/rechnung-position';
import { notizMitSteuerHinweis } from '@/lib/ust-hinweis';
import { steuerFall, pruefe13b, pruefeIgLieferung, pruefeLuTva, TVA_LUXEMBURG, type Steuerbehandlung } from '@/lib/rechnung-steuer';
import { abschlagOhneAuftrag, ABSCHLAG_OHNE_AUFTRAG_FEHLER } from '@/lib/rechnung-regeln';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Rechnungen API (Phase 13: Rechnungsmodul)
//
// GET    → alle Rechnungen (neueste zuerst)
// POST   → Rechnung anlegen (Rechnungsnummer automatisch per
//          Datenbank-Funktion next_invoice_number → RE-2026-0001 …)
// PATCH  → Status ändern (offen / bezahlt / ueberfaellig / storniert)
// DELETE → Rechnung löschen (nur wenn noch „offen")
//
// Muster wie /api/projects: Session-/Rollenprüfung über createClient,
// Daten über Supabase REST mit SERVICE_ROLE_KEY.
// ============================================================

function resolvedArtFuerPruefung(t: unknown): string { return ['standard', 'abschlag', 'schluss', 'gutschrift'].includes(String(t)) ? String(t) : 'standard'; }

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  'apikey': key,
  'Authorization': `Bearer ${key}`,
};

const WRITE_ROLES = ['admin', 'disponent'];

async function callerRole(): Promise<{ role: string | null; userId: string | null }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { role: null, userId: null };
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    return { role: profile?.role || null, userId: user.id };
  } catch {
    return { role: null, userId: null };
  }
}

// Phase 27: Pflicht-Verknüpfung Prüfung/Freigabe → Rechnung.
// Prüft, ob für dieses Projekt ein Dokumentationseintrag
// "Prüfung/Freigabe" mit freigegeben = true existiert.
async function hatFreigabe(projectId: string): Promise<boolean> {
  const res = await fetch(
    `${url}/rest/v1/project_events?project_id=eq.${projectId}&type=eq.pruefung_freigabe&select=pruefung_details`,
    { headers }
  );
  if (!res.ok) return false;
  const rows = await res.json();
  return rows.some((r: any) => r.pruefung_details?.freigegeben === true);
}

// Kundendaten für Steuerprüfung und Rechnungskopf: per Verknüpfung, sonst nur bei genau einem Kunden gleichen Namens.
// Fehlen die neuen Spalten (Migration noch nicht ausgeführt), wird mit den Grundspalten weitergemacht.
async function ladeKundeFuerRechnung(customerId: string | null, name: string): Promise<any | null> {
  const filter = customerId ? `id=eq.${customerId}` : `name=ilike.${encodeURIComponent(name.trim())}&limit=2`;
  for (const sel of ['kundentyp,ust_id,leitweg_id,bauleister_nachweis_bis', 'kundentyp,ust_id,leitweg_id']) {
    try {
      const r = await fetch(`${url}/rest/v1/customers?${filter}&select=${sel}`, { headers });
      if (!r.ok) continue;
      const rows = await r.json();
      return customerId ? rows?.[0] || null : (rows?.length === 1 ? rows[0] : null);
    } catch { /* nächster Versuch */ }
  }
  return null;
}

// ─── GET: alle Rechnungen laden ───
export async function GET(req: NextRequest) {
  const { role } = await callerRole();
  if (!role) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  // Rechnungen (Beträge, Kunden) sieht nur das Büro – wie die Seiten /rechnungen und /kunden.
  if (!['admin', 'disponent'].includes(role)) {
    return NextResponse.json({ success: false, error: 'Dafür hast du keine Berechtigung.' }, { status: 403 });
  }
  try {
    // Einzelne Rechnung (Rechnungsakte): ?id=<uuid>
    const einzelId = req.nextUrl.searchParams.get('id');
    if (einzelId) {
      if (!/^[0-9a-f-]{36}$/i.test(einzelId)) return NextResponse.json({ success: false, error: 'id ungültig' }, { status: 400 });
      const r1 = await fetch(`${url}/rest/v1/invoices?id=eq.${einzelId}&select=*`, { headers });
      if (!r1.ok) throw new Error(await r1.text());
      const eine = await r1.json();
      if (!eine?.length) return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 });
      return NextResponse.json({ success: true, invoice: (await ergaenzeRechnungskopf(await ergaenzeKundennummer(await ergaenzeProjektnummer([eine[0]]))))[0] });
    }
    // Nur die Rechnungen eines Projekts: ?project_id=<uuid>
    const projektId = req.nextUrl.searchParams.get('project_id');
    if (projektId && !/^[0-9a-f-]{36}$/i.test(projektId)) return NextResponse.json({ success: false, error: 'project_id ungültig' }, { status: 400 });
    // Vollständig, seitenweise (Phase 129): keine feste Obergrenze mehr; Gutschriften zu den gelieferten Rechnungen werden unabhängig vom Filter ergänzt
    let rows: Record<string, any>[];
    try { rows = await ladeAlleRechnungen({ url, headers }, projektId ? `&project_id=eq.${projektId}` : ''); }
    catch (e) { if (e instanceof ListeZuGross) return NextResponse.json({ success: false, code: 'LISTE_ZU_GROSS', error: e.message }, { status: 413 }); throw e; }
    return NextResponse.json({ success: true, invoices: await ergaenzeRechnungskopf(await ergaenzeKundennummer((await ergaenzeProjektnummer(rows)) as { id?: string; customer_id?: string | null; project_id?: string | null }[])) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST: Rechnung anlegen ───
async function anlegen(req: NextRequest, idem?: { key: string; hash: string }) {
  const { role, userId } = await callerRole();
  if (!role || !WRITE_ROLES.includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Nur Admin und Disposition dürfen Rechnungen anlegen.' },
      { status: 403 }
    );
  }
  try {
    const body = await req.json();
    const { project_id, customer_name, customer_address, positions, tax_rate, invoice_date, due_date, notes, invoice_type, reference_invoice_number, override_grund, customer_id: customerIdBody, replace_invoice_id } = body;
    // Strukturierte Kopfangaben: Gerüstnummer (frei, z. B. "G-2026-014") und Leistungsdatum
    const gerüstNr = typeof body.geruest_nr === 'string' && body.geruest_nr.trim() ? body.geruest_nr.trim().slice(0, 60) : null;
    const leistungsdatum = typeof body.leistungsdatum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.leistungsdatum) ? body.leistungsdatum : null;
    // Beginn des Leistungszeitraums (optional): nur zusammen mit einem Ende (leistungsdatum), davor liegend
    const leistungVon = typeof body.leistung_von === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.leistung_von) ? body.leistung_von : null;
    if (leistungVon && (!leistungsdatum || leistungVon >= leistungsdatum)) {
      return NextResponse.json({ success: false, code: 'LEISTUNGSZEITRAUM', error: 'Der Leistungszeitraum braucht ein Ende (Leistungsdatum), und der Beginn muss davor liegen.' }, { status: 400 });
    }

    const grundstuecksbezug = body.grundstuecksbezug !== false; // Gerüste stehen in der Regel an einem Grundstück
    let steuerbehandlung: Steuerbehandlung = ['13b', 'kleinunternehmer', 'lu_tva', 'ig_lieferung'].includes(body.steuerfall) ? body.steuerfall : 'regel';
    // Gutschrift/Ersatzrechnung ohne eigene Angabe: Steuerbehandlung der Bezugsrechnung übernehmen
    if (body.steuerfall === undefined && reference_invoice_number && (Number(tax_rate) === 0 || Number(tax_rate) === TVA_LUXEMBURG)) {
      try {
        const rr = await fetch(`${url}/rest/v1/invoices?invoice_number=eq.${encodeURIComponent(String(reference_invoice_number))}&select=steuerfall,notes&limit=1`, { headers });
        const ref = rr.ok ? (await rr.json())?.[0] : null;
        if (ref && ref.steuerfall === 'lu_tva' && Number(tax_rate) === TVA_LUXEMBURG) steuerbehandlung = 'lu_tva';
        else if (ref && Number(tax_rate) === 0) {
          const bf = steuerFall({ tax_rate: 0, notes: ref.notes, steuerfall: ref.steuerfall });
          steuerbehandlung = bf.kategorie === 'AE' ? '13b' : bf.kategorie === 'K' ? 'ig_lieferung' : bf.grund ? 'kleinunternehmer' : 'regel';
        }
      } catch { /* ohne Bezug bleibt es bei der Regel */ }
    }
    if (steuerbehandlung === 'lu_tva') {
      if (tax_rate != null && Number(tax_rate) !== TVA_LUXEMBURG) return NextResponse.json({ success: false, error: `Für Luxemburg gilt der Satz ${TVA_LUXEMBURG} % TVA.` }, { status: 400 });
    } else if (steuerbehandlung !== 'regel' && tax_rate != null && Number(tax_rate) !== 0) {
      return NextResponse.json({ success: false, error: 'Bei § 13b, Kleinunternehmer (§ 19) und steuerfreier innergemeinschaftlicher Lieferung wird keine Umsatzsteuer ausgewiesen (Satz 0 %).' }, { status: 400 });
    }

    if (!customer_name) {
      return NextResponse.json({ success: false, error: 'Kundenname erforderlich.' }, { status: 400 });
    }
    if (!Array.isArray(positions) || positions.length === 0) {
      return NextResponse.json({ success: false, error: 'Mindestens eine Position erforderlich.' }, { status: 400 });
    }
    // Nur bekannte Positionsfelder mit gültigen Werten werden gespeichert (Art, Maße, Faktor, Stundenlohn-Angaben)
    const positionen = positions.map(bereinigePosition);

    // Regieberichte, die in diese Rechnung übernommen werden: müssen zur Baustelle gehören und noch frei sein
    const regieIds = bereinigeIds(body.regiebericht_ids);
    let regieHinweis: string | null = null;
    if (regieIds.length) {
      const rp = await pruefeRegieAuswahl({ url, headers }, regieIds, project_id, positionen);
      if (!rp.ok) return NextResponse.json({ success: false, code: rp.code, error: rp.fehler, ...(rp.ids ? { regie_ids: rp.ids } : {}) }, { status: rp.status });
      if (rp.ungezeichnet.length) regieHinweis = `Noch ohne Unterschrift übernommen: ${rp.ungezeichnet.join(', ')}.`;
    }

    // Abschlagsrechnungen nur mit Auftrag: sonst würde die Pflicht-Freigabe unten
    // (nur bei project_id) komplett umgangen. Ersatz-Rechnungen (Ändern) ausgenommen.
    if (abschlagOhneAuftrag(invoice_type, project_id, replace_invoice_id)) {
      return NextResponse.json({ success: false, error: ABSCHLAG_OHNE_AUFTRAG_FEHLER, code: 'ABSCHLAG_OHNE_AUFTRAG' }, { status: 409 });
    }

    // Phase 27: Pflicht-Verknüpfung Prüfung/Freigabe → Rechnung. Gilt für JEDE
    // Rechnung zu einem Projekt (auch Zusatzrechnung, Mahnung-Auslöser, Gutschrift),
    // ausnahmslos – außer Admin ODER Disponent überschreibt es bewusst mit Begründung.
    const OVERRIDE_ROLES = ['admin', 'disponent'];
    let overrideVerwendet = false;
    if (project_id) {
      const freigegeben = await hatFreigabe(project_id);
      if (!freigegeben) {
        if (role && OVERRIDE_ROLES.includes(role) && override_grund && String(override_grund).trim()) {
          overrideVerwendet = true;
        } else if (role && OVERRIDE_ROLES.includes(role)) {
          return NextResponse.json({
            success: false,
            error: 'Für dieses Projekt liegt keine freigegebene Prüfung/Freigabe vor. Du kannst das mit Begründung überschreiben (override_grund).',
            code: 'FREIGABE_FEHLT_OVERRIDE_MOEGLICH',
          }, { status: 409 });
        } else {
          return NextResponse.json({
            success: false,
            error: 'Für dieses Projekt liegt keine freigegebene Prüfung/Freigabe vor. Bitte zuerst im Dokumentation-Modul dokumentieren, oder Admin/Disposition um eine begründete Überschreibung bitten.',
            code: 'FREIGABE_FEHLT',
          }, { status: 409 });
        }
      }
    }

    const istGutschrift = invoice_type === 'gutschrift';

    // Beträge serverseitig rechnen (Vertrauen ist gut, § 14 ist besser)
    // Bei Gutschriften: Positionen werden positiv erfasst (z.B. "Rabatt 200€"),
    // aber als Beleg mit negativem Betrag gebucht – so wirkt sie korrekt auf
    // die offene Summe und ist als Korrektur erkennbar (§14 UStG).
    const vorzeichen = istGutschrift ? -1 : 1;
    const net = vorzeichen * positionen.reduce(
      (s: number, p: any) => s + (Number(p.menge) || 0) * (Number(p.einzelpreis) || 0),
      0
    );
    const rate = steuerbehandlung === 'lu_tva' ? TVA_LUXEMBURG : steuerbehandlung !== 'regel' ? 0 : (tax_rate != null ? Number(tax_rate) : 19);
    // Steuer immer vom Betrag ohne Vorzeichen runden, damit eine Gutschrift genau das Spiegelbild der Rechnung ist
    // (Math.round rundet -0,5 sonst anders als +0,5).
    const tax = vorzeichen * (Math.round(Math.abs(net) * rate) / 100);
    const gross = Math.round((net + tax) * 100) / 100;
    const netRounded = Math.round(net * 100) / 100;

    // Faktura F7-Sicherung: Abrechnung eines Zwischenaufmaßes wird SERVERSEITIG geprüft und atomar reserviert.
    // body.aufmass = { za_id, stand }: die Rechnungspositionen müssen genau der noch offenen Differenz entsprechen.
    // Freie Positionen ohne Bezug, die wie aufgemessene Positionen heißen, brauchen eine dokumentierte Begründung (siehe Abweichungen).
    let aufmassPlan: { zaId: string; roh: unknown } | null = null;
    // Bauabschnitt kommt NUR aus dem Zwischenaufmaß (nie aus dem Browser): so kann keine Rechnung einem fremden Abschnitt zugeordnet werden
    let bauabschnitt = '';
    let aufmassRes: { zaId: string; token: string } | null = null;
    let aufmassNr: string | null = null;
    let projektZaRoh: unknown = undefined;
    let projektDatenRoh: any = undefined;
    let vorhaltungPlan: { von: string; bis: string; intervalle: number; netto: number; erwartetBis: string | null } | null = null;
    if (project_id && !istGutschrift) {
      try {
        const pz = await fetch(`${url}/rest/v1/projects?id=eq.${project_id}&select=data`, { headers });
        if (pz.ok) { projektDatenRoh = (await pz.json())?.[0]?.data ?? {}; projektZaRoh = projektDatenRoh?.zwischenaufmasse; }
      } catch { /* Prüfung unten meldet, wenn nötig */ }
    }
    if (body.aufmass && typeof body.aufmass === 'object' && body.vorhaltung && typeof body.vorhaltung === 'object') {
      return NextResponse.json({ success: false, code: 'ABRECHNUNG_ART_MEHRFACH', error: 'Aufmaß und Vorhaltung werden in getrennten Rechnungen abgerechnet.' }, { status: 400 });
    }
    if (body.aufmass && typeof body.aufmass === 'object') {
      const zaId = String(body.aufmass.za_id || '');
      const stand = String(body.aufmass.stand || '');
      if (!project_id || !zaId) return NextResponse.json({ success: false, code: 'AUFMASS_NICHT_GEFUNDEN', error: 'Für die Abrechnung nach Zwischenaufmaß fehlen Auftrag oder Zwischenaufmaß.' }, { status: 400 });
      if (replace_invoice_id) return NextResponse.json({ success: false, code: 'AUFMASS_NUR_ABSCHLAG', error: 'Eine Aufmaß-Abrechnung kann nicht als neue Version angelegt werden.' }, { status: 400 });
      if (projektZaRoh === undefined) return NextResponse.json({ success: false, code: 'AUFMASS_SPERRE_NICHT_MOEGLICH', error: 'Das Zwischenaufmaß konnte nicht geprüft werden. Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
      const pr = pruefeAufmassBezug({ rohListe: projektZaRoh, zaId, stand, positionen: positionen as any, rechnungsart: String(invoice_type), kumuliert: body.aufmass.kumuliert === true });
      if (!pr.ok) return NextResponse.json({ success: false, code: pr.fehler.code, error: pr.fehler.text }, { status: 409 });
      aufmassPlan = { zaId, roh: pr.roh };
      if (pr.kumuliert) {
        // Kumulierte Darstellung: die Abzüge müssen genau den gespeicherten früheren Abschlagsrechnungen entsprechen (nichts davon kommt ungeprüft aus dem Browser)
        const ids = pr.kumuliert.vorherRechnungIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x));
        let vorher: { id: string; net_amount: number | string; status: string }[] | null = null;
        if (ids.length) {
          try {
            const vr = await fetch(`${url}/rest/v1/invoices?id=in.(${ids.join(',')})&select=id,net_amount,status`, { headers });
            if (vr.ok) vorher = await vr.json();
          } catch { vorher = null; }
          if (!vorher) return NextResponse.json({ success: false, code: 'AUFMASS_SPERRE_NICHT_MOEGLICH', error: 'Die früheren Abschlagsrechnungen konnten nicht geprüft werden. Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
        } else vorher = [];
        const zaehlt = vorher.filter((v) => v.status !== 'storniert');
        const soll = Math.round(zaehlt.reduce((sum, v) => sum + (Number(v.net_amount) || 0), 0) * 100) / 100;
        if (zaehlt.length !== pr.kumuliert.anzahlAbzuege || Math.abs(soll - pr.kumuliert.abzugNetto) > 0.01) {
          return NextResponse.json({ success: false, code: 'AUFMASS_KUMULIERT_ABWEICHUNG', error: 'Der Abzug der früheren Abschlagsrechnungen stimmt nicht mit den gespeicherten Rechnungen überein. Bitte den Dialog neu öffnen.' }, { status: 409 });
        }
      }
      bauabschnitt = abschnittVon(pr.za);
      if (bauabschnitt) {
        // Ohne die Datenbank-Spalte würde die Teilschlussrechnung wie eine Schlussrechnung für den ganzen Auftrag zählen: lieber nichts anlegen
        let spalteDa = false;
        try { spalteDa = (await fetch(`${url}/rest/v1/invoices?select=bauabschnitt&limit=1`, { headers })).ok; } catch { spalteDa = false; }
        if (!spalteDa) return NextResponse.json({ success: false, code: 'BAUABSCHNITT_MIGRATION', error: 'Für Bauabschnitte fehlt eine Datenbank-Migration (supabase/phase-bauabschnitt-rechnung.sql). Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
      }
      aufmassNr = 'ZA-' + String(pr.za.nr).padStart(2, '0');
    }

    // Faktura F8: Vorhalteabrechnung nur nach Vertragsbedingungen. body.vorhaltung = { von, bis, stand }.
    if (body.vorhaltung && typeof body.vorhaltung === 'object') {
      if (!project_id || istGutschrift || replace_invoice_id || String(invoice_type || 'standard') !== 'standard') return NextResponse.json({ success: false, code: 'VORHALTUNG_NUR_STANDARD', error: 'Die Vorhaltung wird als normale Rechnung zu einem Auftrag abgerechnet.' }, { status: 400 });
      if (projektDatenRoh === undefined) return NextResponse.json({ success: false, code: 'VORHALTUNG_SPERRE_NICHT_MOEGLICH', error: 'Die Vorhaltung konnte nicht geprüft werden. Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
      const vp = pruefeVorhaltungBezug({
        vereinbarungRoh: projektDatenRoh?.vorhaltung, periodenRoh: projektDatenRoh?.vorhaltePerioden,
        von: String(body.vorhaltung.von || ''), bis: String(body.vorhaltung.bis || ''), stand: String(body.vorhaltung.stand || ''),
        positionen: positionen as any, heute: gueltigerStichtag(body.vorhaltung.stichtag, new Date().toISOString().slice(0, 10)),
      });
      if (!vp.ok) return NextResponse.json({ success: false, code: vp.code, error: vp.text }, { status: 409 });
      const bisherBis = (Array.isArray(projektDatenRoh?.vorhaltePerioden) ? projektDatenRoh.vorhaltePerioden : []).reduce((m: string | null, p: any) => (p?.bis && (!m || p.bis > m) ? p.bis : m), null);
      vorhaltungPlan = { von: vp.faellig.von, bis: vp.faellig.bis, intervalle: vp.faellig.intervalle.length, netto: vp.faellig.netto, erwartetBis: bisherBis };
    }

    // Faktura F6: Abrechnungsprüfung. Nichts wird still geändert: bei Abweichung kommt eine Meldung, und die Rechnung geht nur mit
    // dokumentierter Begründung (abrechnung_grund) durch. Die Freigabe steht im Änderungsverlauf.
    let abweichungen: Abweichung[] = [];
    const abrechnungGrund = typeof body.abrechnung_grund === 'string' ? body.abrechnung_grund.trim() : '';
    if (project_id && !istGutschrift) {
      try {
        const [pRes, iRes, cRes2] = await Promise.all([
          fetch(`${url}/rest/v1/projects?id=eq.${project_id}&select=data`, { headers }),
          fetch(`${url}/rest/v1/invoices?project_id=eq.${project_id}&select=*`, { headers }),
          fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=calc_crane_day`, { headers }),
        ]);
        if (pRes.ok && iRes.ok) {
          const projektData = (await pRes.json())?.[0]?.data;
          const bestehende = ((await iRes.json()) as any[]).filter((r) => !istVorhaltungsRechnung(r));
          const kran = cRes2.ok ? Number((await cRes2.json())?.[0]?.calc_crane_day) || 850 : 850;
          const nachtraege = normalisiereNachtraege(projektData?.nachtraege);
          const bestaetigt = nachtraege.filter((n) => n.status === 'bestaetigt').reduce((x, n) => x + Number(n.betrag || 0), 0);
          const offen = nachtraege.filter((n) => n.status === 'offen').reduce((x, n) => x + Number(n.betrag || 0), 0);
          const angebot = angebotNettoAusProjekt(projektData, kran);
          abweichungen = pruefeAbrechnung({
            art: resolvedArtFuerPruefung(invoice_type), netto: netRounded, auftragswert: positionen.length > 0 && positionen.every((p: any) => p.art === 'miete') ? 0 : angebot > 0 || bestaetigt > 0 ? Math.round((angebot + bestaetigt) * 100) / 100 : 0,
            nachtraegeOffen: offen, bestehende, ersetzteId: replace_invoice_id || null, rechnungsdatum: invoice_date || new Date().toISOString().slice(0, 10),
            bauabschnitt,
          });
        }
        if (!body.vorhaltung && projektDatenRoh?.vorhaltung?.aktiv === true && positionen.some((p: any) => p?.art === 'miete')) {
          abweichungen = [...abweichungen, { code: 'VORHALTUNG_FREIE_MIETE', text: 'Für diesen Auftrag gilt eine Vorhalte-Vereinbarung. Eine freie Mietposition wird nicht mit den berechneten Vorhaltezeiträumen abgeglichen und kann doppelt berechnen. Bitte über „Vorhaltung“ abrechnen.' }];
        }
        if (!body.aufmass && projektZaRoh !== undefined) {
          const namen = freiePositionenMitAufmassName(projektZaRoh, positionen);
          if (namen.length) abweichungen = [...abweichungen, { code: 'AUFMASS_POSITION_OHNE_BEZUG', text: `Die Position ${namen.map((n) => `„${n}“`).join(', ')} heißt wie eine aufgemessene Position, ist aber nicht mit dem Zwischenaufmaß verknüpft. Bitte über „nach Zwischenaufmaß“ abrechnen, sonst wird die Menge nicht mitgezählt.` }];
        }
      } catch { /* Prüfung nicht möglich: Rechnung nicht blockieren, sonst steht die Abrechnung wegen eines Lesefehlers still */ }
      if (abweichungen.length > 0 && !grundGueltig(abrechnungGrund)) {
        return NextResponse.json({
          success: false, code: 'ABRECHNUNG_ABWEICHUNG', abweichungen,
          error: 'Abweichung in der Abrechnung:\n• ' + abweichungen.map((a) => a.text).join('\n• ') + '\n\nDie Rechnung wird nicht automatisch angepasst. Sie kann mit dokumentierter Begründung trotzdem angelegt werden.',
        }, { status: 409 });
      }
    }

    // Phase 14: Firmen-Snapshot für die Rechnung (GoBD – die Rechnung
    // muss die zum Ausstellungszeitpunkt gültigen Firmendaten zeigen)
    let companySnapshot: any = null;
    try {
      const cRes = await fetch(
        `${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=*`,
        { headers }
      );
      if (cRes.ok) {
        const cRows = await cRes.json();
        companySnapshot = cRows?.[0] || null;
      }
    } catch { /* Snapshot optional – Rechnung geht auch ohne */ }

    // NEU (Phase 34): echte Kunde-Verknüpfung statt reinem Namensvergleich.
    // Direkt übergebene customer_id hat Vorrang; sonst vom verknüpften
    // Projekt übernehmen, falls dort eine hinterlegt ist.
    let customerId = customerIdBody || null;
    if (!customerId && project_id) {
      try {
        const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${project_id}&select=customer_id`, { headers });
        if (pRes.ok) customerId = (await pRes.json())?.[0]?.customer_id || null;
      } catch { /* optional */ }
    }

    // Kunde einmal laden (Rechnungskopf) und bei § 13b prüfen: Privatpersonen sind ausgeschlossen,
    // fehlende Bescheinigung (USt 1 TG) oder USt-IdNr. werden als Warnung zurückgemeldet.
    const kundeRow = await ladeKundeFuerRechnung(customerId, String(customer_name));
    let steuerWarnungen: string[] = [];
    if (steuerbehandlung === '13b') {
      const p13 = pruefe13b(kundeRow, new Date().toISOString().slice(0, 10));
      if (p13.fehler) return NextResponse.json({ success: false, error: p13.fehler, code: 'STEUER_13B_PRIVAT' }, { status: 400 });
      steuerWarnungen = p13.warnungen;
    }
    if (steuerbehandlung === 'ig_lieferung') {
      const pig = pruefeIgLieferung(kundeRow);
      if (pig.fehler) return NextResponse.json({ success: false, error: pig.fehler, code: 'STEUER_IG' }, { status: 400 });
      steuerWarnungen = pig.warnungen;
    }
    if (steuerbehandlung === 'lu_tva') steuerWarnungen = pruefeLuTva(kundeRow);

    // FIX (Bug-Report, Phase 93): Nummernvergabe UND Insert liefen bisher
    // als zwei getrennte Requests (erst next_invoice_number, dann POST
    // /invoices) - schlug der Insert fehl, war die Nummer schon vergeben:
    // Lücke im GoBD-Nummernkreis. Jetzt EIN einziger RPC-Aufruf
    // (create_invoice, supabase/phase-93-rechnung-atomar.sql), der
    // Nummernvergabe + Insert in derselben Transaktion macht - schlägt
    // der Insert fehl, wird die Nummer mit zurückgerollt statt zu
    // verbrennen.
    const resolvedInvoiceType = ['standard', 'abschlag', 'schluss', 'gutschrift'].includes(invoice_type)
      ? invoice_type
      : 'standard';
    // FIX (Bug-Report): due_date wurde bisher, wenn nicht explizit mitgeschickt
    // (z.B. beim automatischen "Rechnung erstellen" in Aufmaß-Schritt 6, das
    // nie ein due_date sendet), als null gespeichert. fmtDate() zeigt für
    // null nur "–" an – die Rechnung (PDF und Versand-E-Mail) hatte dann gar
    // kein Zahlungsziel. Gleicher Standard wie im manuellen Rechnungsformular
    // (/rechnungen, dort clientseitig vorbelegt): Rechnungsdatum + 14 Tage,
    // wenn kein due_date übergeben wurde.
    const resolvedInvoiceDate = invoice_date || new Date().toISOString().slice(0, 10);
    // Zahlungsziel: zuerst was der Client sendet, sonst das zentrale Firmen-Default
    // (Einstellungen → Zahlungsbedingungen, phase-167), Fallback 14 Tage.
    // Zahlungsbedingung (phase-170): ausdrücklich gewählte, sonst die des Kunden, sonst der Standard der Firma.
    // Ziel und Text der gewählten Bedingung gehen in den Firmen-Snapshot dieser Rechnung, damit PDF und Fälligkeit dazu passen.
    let kundenBedingungId: string | null = null;
    if (customerId && !body.zahlungsbedingung_id) {
      try { const zr = await fetch(`${url}/rest/v1/customers?id=eq.${customerId}&select=zahlungsbedingung_id`, { headers }); if (zr.ok) kundenBedingungId = (await zr.json())?.[0]?.zahlungsbedingung_id || null; } catch { /* Spalte fehlt noch: Standard gilt */ }
    }
    const bedingung = waehleBedingung(bedingungenDerFirma(companySnapshot), typeof body.zahlungsbedingung_id === 'string' ? body.zahlungsbedingung_id : kundenBedingungId);
    if (bedingung && companySnapshot) {
      companySnapshot = { ...companySnapshot, default_zahlungsziel_tage: bedingung.zielTage, default_zahlungstext: bedingung.text || null, default_skonto_prozent: bedingung.skontoProzent, default_skonto_tage: bedingung.skontoTage, zahlungsbedingung_name: bedingung.name };
      delete companySnapshot.zahlungsbedingungen; delete companySnapshot.belegvorlagen;
    }
    const defaultZielTage = bedingung ? bedingung.zielTage : 14;
    const resolvedDueDate = due_date || (() => {
      const d = new Date(resolvedInvoiceDate + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + defaultZielTage);
      return d.toISOString().slice(0, 10);
    })();

    // FIX (Bug-Report, Phase 94, "Punkt 4"): "Neue Version anlegen" (Storno
    // + Ersatz-Rechnung, app/kunden/[id]/page.tsx saveAlsNeueVersion) lief
    // bisher als ZWEI getrennte Requests (erst diese POST hier, danach ein
    // eigener PATCH, der die alte Rechnung auf 'storniert' setzt) - der
    // PATCH wurde nie auf Erfolg geprüft. Schlug er fehl, blieb die alte
    // Rechnung "offen", obwohl schon eine neue, inhaltsgleiche existierte
    // (doppelte Buchung, GoBD-Inkonsistenz). Jetzt: wird replace_invoice_id
    // mitgeschickt, läuft alles über EINEN atomaren RPC-Aufruf
    // (create_invoice_as_new_version, supabase/phase-94-storno-neue-version-
    // atomar.sql), der die neue Rechnung anlegt UND die alte in derselben
    // Transaktion storniert - schlägt ein Teil fehl, wird beides zurück-
    // gerollt, nie nur die Hälfte.
    const istNeueVersion = !!replace_invoice_id;
    if (istNeueVersion) {
      const ge = await gutschriftEntfernenPruefen({ url, headers }, String(replace_invoice_id));
      if (!ge.erlaubt) return NextResponse.json({ success: false, code: ge.code, error: ge.text }, { status: 409 });
    }
    const rpcName = istNeueVersion ? 'create_invoice_as_new_version' : 'create_invoice';
    const rpcParams: Record<string, any> = {
      p_prefix: istGutschrift ? 'GS' : 'RE',
      p_project_id: project_id || null,
      p_customer_id: customerId,
      p_customer_name: customer_name,
      p_customer_address: customer_address || null,
      p_positions: positionen,
      p_net_amount: netRounded,
      p_tax_rate: rate,
      p_tax_amount: tax,
      p_gross_amount: gross,
      p_invoice_date: resolvedInvoiceDate,
      p_due_date: resolvedDueDate,
      p_notes: notizMitSteuerHinweis(notes, rate, steuerbehandlung),
      p_company_snapshot: companySnapshot,
      // Phase 15-Fix: Rechnungstyp wirklich speichern (wurde bisher
      // zwar aus dem Request gelesen, aber nicht in die Datenbank
      // geschrieben – jede Rechnung landete als 'standard')
      // Phase 22: 'gutschrift' als vierter, eigener Typ.
      p_invoice_type: resolvedInvoiceType,
      // Phase 35: reference_invoice_number jetzt auch für normale Rechnungen
      // erlaubt – für "Neue Version ersetzt alte Rechnung" (siehe unten),
      // nicht mehr nur für Gutschriften.
      p_reference_invoice_number: reference_invoice_number || null,
    };
    if (istNeueVersion) {
      rpcParams.p_old_invoice_id = replace_invoice_id;
    }

    // Zwischenaufmaß atomar reservieren (Projektzeile gesperrt): ein zweiter, gleichzeitiger Versuch scheitert hier.
    if (aufmassPlan) {
      const token = crypto.randomUUID();
      const erg = await aufmassZuordnen({ projectId: project_id, zaId: aufmassPlan.zaId, aktion: 'reservieren', erwartet: aufmassPlan.roh, token });
      if (erg !== 'ok') { const f = reservierungFehlerText(erg); return NextResponse.json({ success: false, code: f.code, error: f.text }, { status: f.status }); }
      aufmassRes = { zaId: aufmassPlan.zaId, token };
    }
    let vorhaltungRes: { token: string } | null = null;
    if (vorhaltungPlan) {
      const token = crypto.randomUUID();
      const erg = await vorhaltungZuordnen({ projectId: project_id, aktion: 'reservieren', token, erwartetBis: vorhaltungPlan.erwartetBis, periode: { von: vorhaltungPlan.von, bis: vorhaltungPlan.bis, intervalle: vorhaltungPlan.intervalle, netto: vorhaltungPlan.netto } });
      if (erg !== 'ok') { const f = vorhaltungFehlerText(erg); return NextResponse.json({ success: false, code: f.code, error: f.text }, { status: f.status }); }
      vorhaltungRes = { token };
    }
    const freigebenBeiFehler = async () => { if (vorhaltungRes) await vorhaltungZuordnen({ projectId: project_id, aktion: 'freigeben', token: vorhaltungRes.token }); if (aufmassRes) await aufmassZuordnen({ projectId: project_id, zaId: aufmassRes.zaId, aktion: 'freigeben', token: aufmassRes.token }); };

    // Mit Reservierung: Rechnung anlegen UND zuordnen in EINER Datenbank-Transaktion (rechnung_anlegen_zugeordnet, phase-128).
    // Scheitert die Zuordnung, wird auch die Rechnung zurückgerollt – es entsteht keine Rechnung ohne Zuordnung.
    const zugeordnet = !!(aufmassRes || vorhaltungRes);
    const ziel = zugeordnet ? 'rechnung_anlegen_zugeordnet' : rpcName;
    const zielArgs: Record<string, any> = zugeordnet
      ? { p_art: aufmassRes ? 'aufmass' : 'vorhaltung', p_za_id: aufmassRes?.zaId ?? null, p_token: (aufmassRes?.token ?? vorhaltungRes?.token) as string, p_params: rpcParams }
      : rpcParams;
    // Mit Idempotenzschlüssel: Rechnung anlegen UND Schlüssel festschreiben in EINER Transaktion (faktura_anlegen_idempotent, phase-130).
    let res: Response;
    try {
      res = await fetch(`${url}/rest/v1/rpc/${idem ? 'faktura_anlegen_idempotent' : ziel}`, {
        method: 'POST',
        headers: { ...headers, 'Prefer': 'return=representation' },
        body: JSON.stringify(idem ? { p_schluessel: idem.key, p_hash: idem.hash, p_ziel: ziel, p_args: zielArgs } : zielArgs),
      });
    } catch (e) { await freigebenBeiFehler(); throw e; }
    if (!res.ok) {
      const fehlerText = await res.text();
      await freigebenBeiFehler();
      if (idem && /PGRST202/.test(fehlerText)) {
        return NextResponse.json({ success: false, code: 'IDEMPOTENZ_MIGRATION_FEHLT', error: 'Die Datenbank-Migration phase-130 fehlt. Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
      }
      if (zugeordnet && /PGRST202|rechnung_anlegen_zugeordnet/.test(fehlerText) && /not find|does not exist|Could not/i.test(fehlerText)) {
        return NextResponse.json({ success: false, code: 'ZUORDNUNG_MIGRATION_FEHLT', error: 'Die Datenbank-Migration phase-128 fehlt. Die Rechnung wurde NICHT angelegt.' }, { status: 503 });
      }
      throw new Error(fehlerText);
    }

    // create_invoice gibt eine einzelne invoices-Zeile zurück. PostgREST
    // liefert das Ergebnis einer RPC, die eine einzelne Tabellenzeile
    // zurückgibt, je nach Konfiguration entweder als Array mit einem
    // Element oder als einzelnes Objekt - beide Formen werden hier
    // akzeptiert, statt eine davon zu erraten.
    const rpcResult = await res.json();
    let invoiceRow = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
    if (idem) {
      // Antwort von faktura_anlegen_idempotent: { ok, neu, invoice } | { ok: false, code }
      if (!invoiceRow?.ok) {
        await freigebenBeiFehler();
        if (invoiceRow?.code === 'ALTER_SCHLUESSEL') return NextResponse.json({ success: false, code: 'ALTER_SCHLUESSEL', error: 'Diese Anfrage wurde bereits früher verarbeitet. Es wurde nichts neu angelegt. Bitte die Rechnungsliste prüfen.' }, { status: 409 });
        if (invoiceRow?.code === 'HASH_FEHLT') return NextResponse.json({ success: false, code: 'HASH_FEHLT', error: 'Die Anfrage konnte nicht gelesen werden.' }, { status: 400 });
        if (invoiceRow?.code === 'KEY_KONFLIKT') return NextResponse.json({ success: false, code: 'KEY_KONFLIKT', error: 'Dieser Idempotenzschlüssel wurde bereits mit anderen Angaben verwendet.' }, { status: 422 });
        return NextResponse.json({ success: false, code: invoiceRow?.code || 'UNBEKANNT', error: 'Die zum Schlüssel gehörende Rechnung existiert nicht mehr.' }, { status: 409 });
      }
      if (invoiceRow.neu === false) {
        // Die Rechnung gibt es bereits (Wiederholung): die neu gemachte Reservierung freigeben, nichts erneut anlegen
        await freigebenBeiFehler();
        return NextResponse.json({ success: true, invoice: invoiceRow.invoice }, { headers: { 'Idempotent-Replay': 'true' } });
      }
      invoiceRow = invoiceRow.invoice;
    }
    if (!invoiceRow?.id) { await freigebenBeiFehler(); throw new Error('Rechnung wurde angelegt, aber die Antwort der Datenbank hatte ein unerwartetes Format.'); }
    const rows = [invoiceRow]; // ab hier wie zuvor: rows[0] = angelegte Rechnung
    const invoiceNumber = invoiceRow.invoice_number;

    // Regieberichte der Rechnung zuordnen (ab jetzt „abgerechnet“); schlägt das fehl, bleibt die Rechnung gültig und die Antwort meldet es
    let regieWarnung: string | null = null;
    if (regieIds.length) {
      try {
        const n = await ordneRegieZu({ url, headers }, regieIds, { id: invoiceRow.id, invoice_number: invoiceNumber });
        if (n !== regieIds.length) regieWarnung = 'Nicht alle Regieberichte konnten zugeordnet werden (sie wurden gleichzeitig anderweitig abgerechnet). Bitte die Berichte prüfen.';
      } catch { regieWarnung = 'Die Regieberichte konnten der Rechnung nicht zugeordnet werden. Bitte im Regiebericht prüfen, ob sie als abgerechnet markiert sind.'; }
    }
    if (replace_invoice_id) await uebertrageRegie({ url, headers }, String(replace_invoice_id), { id: invoiceRow.id, invoice_number: invoiceNumber });

    // Kopfangaben zur angelegten Rechnung speichern: Gerüstnummer, Leistungsdatum, Steuerbehandlung sowie Kundentyp,
    // USt-IdNr. und Leitweg-ID des Kunden zum Ausstellungszeitpunkt (aus dem Kundenstamm, nicht vom Browser).
    // Schlägt das fehl, bleibt die Rechnung gültig; die Antwort meldet es, damit die Angaben nachgetragen werden können.
    let kopfWarnung: string | null = null;
    if (rows[0]?.id) {
      const kopf: Record<string, any> = { geruest_nr: gerüstNr, leistungsdatum, steuerfall: steuerbehandlung, grundstuecksbezug };
      if (kundeRow) { kopf.customer_privat = kundeRow.kundentyp === 'privat'; kopf.customer_ust_id = kundeRow.ust_id || null; kopf.leitweg_id = kundeRow.leitweg_id || null; }
      try {
        const kr = await fetch(`${url}/rest/v1/invoices?id=eq.${rows[0].id}`, {
          method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify(kopf),
        });
        if (kr.ok) { const kj = await kr.json(); if (kj?.[0]) rows[0] = kj[0]; }
        else {
          // Neue Spalten fehlen (Migration noch nicht ausgeführt): wenigstens Gerüstnummer und Leistungsdatum sichern
          kopfWarnung = 'Steuerangaben konnten nicht gespeichert werden (Datenbank-Migration ausführen).';
          if (gerüstNr || leistungsdatum) {
            const kr2 = await fetch(`${url}/rest/v1/invoices?id=eq.${rows[0].id}`, {
              method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
              body: JSON.stringify({ geruest_nr: gerüstNr, leistungsdatum }),
            });
            if (kr2.ok) { const kj2 = await kr2.json(); if (kj2?.[0]) rows[0] = kj2[0]; }
          }
        }
      } catch { kopfWarnung = 'Gerüstnummer, Leistungsdatum oder Steuerangaben konnten nicht gespeichert werden.'; }
    }

    // Beginn des Leistungszeitraums getrennt speichern: fehlt die Spalte noch (Migration), gehen die übrigen Kopfangaben nicht verloren
    if (leistungVon && rows[0]?.id) {
      try {
        const lr = await fetch(`${url}/rest/v1/invoices?id=eq.${rows[0].id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ leistung_von: leistungVon }) });
        if (lr.ok) { const lj = await lr.json(); if (lj?.[0]) rows[0] = lj[0]; }
        else kopfWarnung = (kopfWarnung ? kopfWarnung + ' ' : '') + 'Der Beginn des Leistungszeitraums konnte nicht gespeichert werden (Datenbank-Migration phase-rechnung-leistungszeitraum.sql ausführen). Es gilt das Leistungsdatum.';
      } catch { kopfWarnung = (kopfWarnung ? kopfWarnung + ' ' : '') + 'Der Beginn des Leistungszeitraums konnte nicht gespeichert werden.'; }
    }

    // Bauabschnitt an der Rechnung vermerken (Teilschlussrechnung bzw. Abschlag je Abschnitt). Ohne den Vermerk würde die Prüfung sie falsch einordnen.
    if (bauabschnitt && rows[0]?.id) {
      try {
        const br = await fetch(`${url}/rest/v1/invoices?id=eq.${rows[0].id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ bauabschnitt }) });
        if (br.ok) { const bj = await br.json(); if (bj?.[0]) rows[0] = bj[0]; } else kopfWarnung = (kopfWarnung ? kopfWarnung + ' ' : '') + `Der Bauabschnitt „${bauabschnitt}“ konnte an der Rechnung nicht vermerkt werden. Bitte beim Support melden, bevor weitere Rechnungen zu diesem Auftrag erstellt werden.`;
      } catch { kopfWarnung = (kopfWarnung ? kopfWarnung + ' ' : '') + `Der Bauabschnitt „${bauabschnitt}“ konnte an der Rechnung nicht vermerkt werden.`; }
    }

    // Die Zuordnung ist bereits atomar mit der Rechnung erfolgt (siehe oben); hier nur noch der Verlauf.
    let aufmassWarnung: string | null = null;
    if (aufmassRes && rows[0]?.id) {
      const za = normalisiereZwischenaufmasse(projektZaRoh).find((x) => x.id === aufmassRes!.zaId);
      await schreibeHistorie({ aktion: 'aufmass_abgerechnet', invoiceId: rows[0].id, invoiceNumber: rows[0].invoice_number, projectId: project_id, userId, details: { aufmass: aufmassNr, stichtag: za?.stichtag, flaecheM2: { von: null, auf: za?.flaecheM2 ?? null }, positionen: (za?.positionen || []).map((p) => ({ bezeichnung: p.bezeichnung, einheit: p.einheit, von: null, auf: p.menge })) } });
    }
    let vorhaltungWarnung: string | null = null;
    if (vorhaltungRes && vorhaltungPlan && rows[0]?.id) {
      await schreibeHistorie({ aktion: 'vorhaltung_abgerechnet', invoiceId: rows[0].id, invoiceNumber: rows[0].invoice_number, projectId: project_id, userId, details: { von: vorhaltungPlan.von, bis: vorhaltungPlan.bis, intervalle: vorhaltungPlan.intervalle, netto: vorhaltungPlan.netto } });
    }

    // Neue Version einer Rechnung: das Zwischenaufmaß zeigt künftig auf die neue Rechnung (die alte ist storniert)
    if (replace_invoice_id && rows[0]?.id && project_id) {
      await aufmassZuordnen({ projectId: project_id, aktion: 'ersetzen', invoiceId: String(replace_invoice_id), neuInvoiceId: rows[0].id, invoiceNumber: rows[0].invoice_number });
      await vorhaltungZuordnen({ projectId: project_id, aktion: 'ersetzen', invoiceId: String(replace_invoice_id), neuInvoiceId: rows[0].id, invoiceNumber: rows[0].invoice_number });
    }

    // Faktura F6: Änderungsverlauf (jede neue Rechnung, mit Freigabegrund bei Abweichung)
    if (rows[0]?.id) {
      await schreibeHistorie({
        aktion: replace_invoice_id ? 'neue_version' : istGutschrift ? 'gutschrift_angelegt' : 'rechnung_angelegt',
        invoiceId: rows[0].id, invoiceNumber: rows[0].invoice_number, projectId: project_id || null, userId,
        grund: abweichungen.length ? abrechnungGrund : null,
        details: { aufmass: aufmassNr, typ: rows[0].invoice_type || 'standard', netto: netRounded, brutto: gross, ersetzt: replace_invoice_id || null, abweichungen: abweichungen.map((a) => ({ code: a.code, text: a.text })) },
      });
    }

    // Eine volle Gutschrift zu einer Rechnung macht deren Aufmaß bzw. Vorhaltezeitraum wieder abrechenbar (dokumentiert im Verlauf)
    if (istGutschrift && rows[0]?.id && project_id && reference_invoice_number) {
      await freigabeNachGutschrift({ url, headers }, { projectId: project_id, referenzNr: String(reference_invoice_number), gutschriftNr: rows[0].invoice_number, userId });
    }

    // Status der Bezugsrechnung abgleichen (gebuchte Zahlung + Gutschrift gleichen sie aus → „bezahlt“); gilt auch ohne Baustelle
    if (istGutschrift && rows[0]?.id && reference_invoice_number) {
      await gleicheStatusNachGutschriftAb({ url, headers }, String(reference_invoice_number), { userId });
    }

    // Phase 27: Admin-Überschreibung protokollieren
    if (overrideVerwendet && rows[0]?.id) {
      try {
        await fetch(`${url}/rest/v1/invoice_freigabe_override`, {
          method: 'POST', headers,
          body: JSON.stringify({
            invoice_id: rows[0].id, project_id, admin_id: userId, grund: String(override_grund).trim(),
          }),
        });
      } catch { /* Protokoll-Fehler darf die erfolgreiche Rechnung nicht rückgängig machen */ }
    }

    // Phase 17: Impact-Tracking (blockiert nie, Fehler nur geloggt)
    await trackImpact('rechnung', gross, 'eur', {
      invoice_number: invoiceNumber,
      invoice_type: rows[0]?.invoice_type || 'standard',
    });

    return NextResponse.json({ success: true, invoice: (await ergaenzeRechnungskopf([{ ...rows[0], customer_number: await kundennummerZu(rows[0]?.customer_id) }]))[0], override_verwendet: overrideVerwendet, ...(kopfWarnung ? { warnung: kopfWarnung } : {}), ...(aufmassWarnung ? { aufmass_warnung: aufmassWarnung } : {}), ...(vorhaltungWarnung ? { vorhaltung_warnung: vorhaltungWarnung } : {}), ...(steuerWarnungen.length ? { steuer_warnungen: steuerWarnungen } : {}), ...(regieWarnung ? { regie_warnung: regieWarnung } : {}), ...(regieHinweis ? { regie_hinweis: regieHinweis } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST mit Wiederholungsschutz ───
// Idempotency-Key (Header): dieselbe Anfrage liefert das ursprüngliche Ergebnis und legt nichts doppelt an.
// Zustände (Datenbank): neu | laeuft (409) | wiederaufnahme (Frist abgelaufen, noch nichts angelegt) | angelegt (Rechnung existiert, Antwort wird rekonstruiert) | fertig (gespeicherte Antwort) | konflikt (andere Nutzdaten, 422).
// Ohne Schlüssel (ältere Aufrufer) unverändert.
export async function POST(req: NextRequest) {
  const schluessel = (req.headers.get('idempotency-key') || '').trim().slice(0, 100);
  if (!schluessel) return anlegen(req);
  const key = `rechnung:${schluessel}`;
  let hash = '';
  try { hash = nutzdatenHash(await req.clone().json()); } catch { hash = ''; }
  if (!hash) return NextResponse.json({ success: false, code: 'HASH_FEHLT', error: 'Die Anfrage konnte nicht gelesen werden.' }, { status: 400 });
  let start: { zustand?: string; antwort?: unknown; http_status?: number; invoice_id?: string } | null = null;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/faktura_idempotenz_start`, { method: 'POST', headers, body: JSON.stringify({ p_schluessel: key, p_art: 'rechnung_anlegen', p_hash: hash || null }) });
    start = r.ok ? await r.json() : null;
  } catch { start = null; }
  if (!start) return NextResponse.json({ success: false, code: 'IDEMPOTENZ_MIGRATION_FEHLT', error: 'Die Datenbank-Migration phase-130 fehlt oder die Schlüsseltabelle ist nicht erreichbar. Es wurde nichts angelegt.' }, { status: 503 });
  if (start.zustand === 'hash_fehlt') return NextResponse.json({ success: false, code: 'HASH_FEHLT', error: 'Die Anfrage konnte nicht gelesen werden.' }, { status: 400 });
  if (start.zustand === 'alt_fertig' || start.zustand === 'alt_unklar') {
    // Schlüssel aus einer älteren Version (ohne Nutzdaten-Prüfung): nie als Wiederholung für beliebige neue Angaben akzeptieren, nie automatisch neu ausführen
    let nummer = '';
    if (start.invoice_id) { try { const r = await fetch(`${url}/rest/v1/invoices?id=eq.${encodeURIComponent(String(start.invoice_id))}&select=invoice_number`, { headers }); nummer = r.ok ? ((await r.json())?.[0]?.invoice_number || '') : ''; } catch { /* Nummer ist nur ein Hinweis */ } }
    return NextResponse.json(start.zustand === 'alt_fertig'
      ? { success: false, code: 'ALTER_SCHLUESSEL', error: `Diese Anfrage wurde bereits früher verarbeitet${nummer ? ` (Rechnung ${nummer})` : ''}. Es wurde nichts neu angelegt. Bitte die Rechnungsliste prüfen.` }
      : { success: false, code: 'ALTER_SCHLUESSEL_UNKLAR', error: 'Eine frühere Anfrage mit diesem Schlüssel wurde nicht abgeschlossen. Es wurde nichts neu angelegt. Bitte die Rechnungsliste prüfen, bevor die Rechnung erneut angelegt wird.' },
      { status: 409 });
  }
  if (start.zustand === 'konflikt') return NextResponse.json({ success: false, code: 'KEY_KONFLIKT', error: 'Dieser Idempotenzschlüssel wurde bereits mit anderen Angaben verwendet.' }, { status: 422 });
  if (start.zustand === 'fertig') return NextResponse.json(start.antwort ?? { success: true }, { status: start.http_status || 200, headers: { 'Idempotent-Replay': 'true' } });
  if (start.zustand === 'laeuft') return NextResponse.json({ success: false, code: 'IN_BEARBEITUNG', error: 'Dieselbe Anfrage wird gerade verarbeitet.' }, { status: 409 });
  if (start.zustand === 'angelegt') {
    // Rechnung existiert (Antwort ging verloren oder der Vorgang brach danach ab): Ergebnis aus der Datenbank rekonstruieren
    const r = await fetch(`${url}/rest/v1/invoices?id=eq.${encodeURIComponent(String(start.invoice_id))}&select=*`, { headers });
    const rows = r.ok ? await r.json() : [];
    if (!rows?.[0]) return NextResponse.json({ success: false, code: 'GELOESCHT', error: 'Die zum Schlüssel gehörende Rechnung existiert nicht mehr.' }, { status: 409 });
    const antwort = { success: true, invoice: (await ergaenzeRechnungskopf([{ ...rows[0], customer_number: await kundennummerZu(rows[0]?.customer_id) }]))[0] };
    await fetch(`${url}/rest/v1/rpc/faktura_idempotenz_ende`, { method: 'POST', headers, body: JSON.stringify({ p_schluessel: key, p_antwort: antwort, p_http_status: 200 }) }).catch(() => {});
    return NextResponse.json(antwort, { headers: { 'Idempotent-Replay': 'true' } });
  }
  const res = await anlegen(req, { key, hash });
  let antwort: unknown = null;
  try { antwort = await res.clone().json(); } catch { /* keine JSON-Antwort */ }
  await fetch(`${url}/rest/v1/rpc/faktura_idempotenz_ende`, { method: 'POST', headers, body: JSON.stringify({ p_schluessel: key, p_antwort: antwort, p_http_status: res.status }) }).catch(() => {});
  return res;
}

// ─── PATCH: Status ändern ───
export async function PATCH(req: NextRequest) {
  const { role, userId } = await callerRole();
  if (!role || !WRITE_ROLES.includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Nur Admin und Disposition dürfen Rechnungen ändern.' },
      { status: 403 }
    );
  }
  try {
    const body = await req.json();
    const { id, status, reminder_level, notes, paid_amount, grund } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }
    if (status && !['offen', 'bezahlt', 'ueberfaellig', 'storniert'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'Ungültiger Status.' },
        { status: 400 }
      );
    }

    // NEU (Phase 15): Mahnstufe 0–2 neben Status änderbar
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (status) patch.status = status;
    if (reminder_level != null) {
      const rl = Number(reminder_level);
      if (![0, 1, 2].includes(rl)) {
        return NextResponse.json({ success: false, error: 'Mahnstufe muss 0, 1 oder 2 sein.' }, { status: 400 });
      }
      patch.reminder_level = rl;
    }
    if (notes !== undefined) patch.notes = notes;
    // Phase 130: paid_amount wird NICHT mehr direkt geschrieben. Zahlungen laufen über /api/invoice-payments (Zahlungszeile + Zeilensperre);
    // „Als bezahlt“/„Zurück auf offen“ über die Datenbankfunktion faktura_status_setzen. Ein mitgesendeter Betrag neben status bezahlt/offen
    // (ältere Oberflächen) wird ignoriert: gebucht wird immer der zentral berechnete offene Rest.
    const ueberDb = status === 'bezahlt' || status === 'offen';
    if (paid_amount != null && !ueberDb) {
      return NextResponse.json({ success: false, code: 'PAID_AMOUNT_NICHT_ERLAUBT', error: 'Der bezahlte Betrag wird nicht direkt gesetzt. Zahlungen bitte über „Zahlung buchen“ erfassen.' }, { status: 400 });
    }
    if (!status && reminder_level == null && notes === undefined && paid_amount == null) {
      return NextResponse.json({ success: false, error: 'Nichts zu ändern.' }, { status: 400 });
    }
    // Phase 35 (GoBD): Positionen/Beträge einer bereits ausgestellten Rechnung
    // werden absichtlich NICHT mehr per PATCH änderbar gemacht – eine Rechnung
    // muss nach Erstellung unveränderbar bleiben. Änderungen laufen jetzt über
    // "Neue Version anlegen" (POST einer neuen Rechnung mit Bezug + diese hier
    // auf "storniert" setzen), siehe Kunden-Detail.

    // Manuelles „Als bezahlt“/„Zurück auf offen“: atomar in der Datenbank (Zeilensperre, zentrale Berechnung, echte Zahlungszeile, Verlauf mit Benutzer und Grund)
    if (ueberDb) {
      const r = await fetch(`${url}/rest/v1/rpc/faktura_status_setzen`, { method: 'POST', headers, body: JSON.stringify({ p_invoice_id: id, p_ziel: status, p_user: userId || null, p_grund: typeof grund === 'string' && grund.trim() ? grund.trim().slice(0, 300) : null }) });
      if (!r.ok) {
        const t = await r.text();
        if (/PGRST202/.test(t)) return NextResponse.json({ success: false, code: 'STATUS_MIGRATION_FEHLT', error: 'Die Datenbank-Migration phase-130 fehlt. Es wurde nichts geändert.' }, { status: 503 });
        throw new Error(t);
      }
      const erg = await r.json();
      if (!erg?.ok) {
        const texte: Record<string, [number, string]> = {
          NICHT_GEFUNDEN: [404, 'Rechnung nicht gefunden.'],
          ZAHLUNG_AUF_STORNIERT: [409, 'Auf eine stornierte Rechnung kann keine Zahlung gebucht werden. Bereits gebuchte Zahlungen bleiben im Verlauf erhalten.'],
          STORNIERT_FINAL: [409, 'Eine stornierte Rechnung kann nicht wieder geöffnet werden. Bitte eine neue Rechnung anlegen.'],
          GUTSCHRIFT_KEINE_ZAHLUNG: [409, 'Eine Gutschrift ist keine Zahlung und kann nicht als bezahlt markiert werden.'],
          ZAHLUNG_ABWEICHUNG: [409, 'Der bezahlte Betrag lässt sich nicht durch gebuchte Zahlungen erklären (ältere Buchung ohne Zahlungszeile). Es wurde nichts geändert. Bitte die Zahlung gezielt erfassen oder korrigieren.'],
          ZAHLUNGEN_VORHANDEN: [409, 'Es sind Zahlungen gebucht. Bitte die jeweilige Zahlung gezielt korrigieren oder löschen, statt die Rechnung auf offen zu setzen.'],
        };
        const [st, tx] = texte[erg?.code] || [400, 'Status konnte nicht geändert werden.'];
        return NextResponse.json({ success: false, code: erg?.code || 'FEHLER', error: tx }, { status: st });
      }
      delete patch.status;
      if (Object.keys(patch).length <= 1) {
        const ir = await fetch(`${url}/rest/v1/invoices?id=eq.${filterWert(id)}&select=*`, { headers });
        const zeile = ir.ok ? (await ir.json())?.[0] : null;
        return NextResponse.json({ success: true, invoice: zeile, status_ergebnis: erg });
      }
    }

    // Faktura F6: Stand vor der Änderung merken, damit der Verlauf „von → auf“ zeigen kann
    let vorher: { invoice_number?: string; project_id?: string | null; status?: string; paid_amount?: number | null } | null = null;
    try {
      const vr = await fetch(`${url}/rest/v1/invoices?id=eq.${filterWert(id)}&select=invoice_number,project_id,status,paid_amount`, { headers });
      if (vr.ok) vorher = (await vr.json())?.[0] || null;
    } catch { /* Verlauf ist best effort */ }

    // Eine stornierte Rechnung wird nicht wieder geöffnet (GoBD; ihre Aufmaßmenge kann inzwischen neu abgerechnet sein)
    if (status && vorher?.status === 'storniert' && status !== 'storniert') {
      return NextResponse.json({ success: false, code: 'STORNIERT_FINAL', error: 'Eine stornierte Rechnung kann nicht wieder geöffnet werden. Bitte eine neue Rechnung anlegen.' }, { status: 409 });
    }

    // Eine Gutschrift, die eine Leistung freigegeben hat, wird nicht storniert (sonst doppelt abrechenbar; Protokoll mit Benutzer/Zeit/Grund)
    if (status === 'storniert' && vorher?.status !== 'storniert') {
      const ge = await gutschriftEntfernenPruefen({ url, headers }, String(id));
      if (!ge.erlaubt) {
        await schreibeHistorie({ aktion: 'status_geaendert', invoiceId: id, invoiceNumber: vorher?.invoice_number, projectId: vorher?.project_id, userId, grund: 'Storno der Gutschrift abgelehnt', details: { abgelehnt: ge.code, bezug: ge.bezugNr ?? null } });
        return NextResponse.json({ success: false, code: ge.code, error: ge.text }, { status: 409 });
      }
    }

    const res = await fetch(`${url}/rest/v1/invoices?id=eq.${filterWert(id)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error(await res.text());

    const rows = await res.json();
    if (!rows?.length) {
      return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 });
    }
    let zuordnungHinweis: string | null = null;
    if (rows[0].invoice_type === 'gutschrift' && rows[0].status === 'storniert' && vorher?.status !== 'storniert') {
      await gleicheStatusNachGutschriftAb({ url, headers }, rows[0].reference_invoice_number, { userId });
    }
    if (vorher && rows[0].status === 'storniert' && vorher.status !== 'storniert' && vorher.project_id) {
      // Nicht versendet: Menge/Zeitraum sofort wieder frei. Versendet: erst mit voller Gutschrift (sonst wäre die Leistung doppelt abrechenbar).
      const erg = await freigabeNachStorno({ url, headers }, { projectId: vorher.project_id, invoiceId: String(id), invoiceNumber: vorher.invoice_number, nettoBetrag: Number(rows[0].net_amount), userId });
      if (erg === 'frei') await gibRegieFrei({ url, headers }, String(id));
      if (erg === 'bleibt_bis_gutschrift') zuordnungHinweis = 'Die Rechnung wurde bereits versendet. Aufmaß bzw. Vorhaltezeitraum bleiben berechnet, bis eine Gutschrift den Betrag voll gutschreibt.';
    }
    if (vorher) {
      const statusNeu = rows[0].status, zahlungNeu = Number(rows[0].paid_amount || 0), zahlungAlt = Number(vorher.paid_amount || 0);
      if (statusNeu !== vorher.status || zahlungNeu !== zahlungAlt) {
        await schreibeHistorie({
          aktion: statusNeu === 'storniert' && vorher.status !== 'storniert' ? 'storniert' : zahlungNeu !== zahlungAlt ? 'zahlung_geaendert' : 'status_geaendert',
          invoiceId: id, invoiceNumber: vorher.invoice_number, projectId: vorher.project_id, userId,
          details: { status: { von: vorher.status, auf: statusNeu }, bezahlt: { von: zahlungAlt, auf: zahlungNeu }, ...(zuordnungHinweis ? { zuordnung: 'bleibt bis Gutschrift' } : {}) },
        });
      }
    }
    return NextResponse.json({ success: true, invoice: rows[0], ...(zuordnungHinweis ? { hinweis: zuordnungHinweis } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── DELETE: Rechnung löschen (nur solange „offen") ───
export async function DELETE(req: NextRequest) {
  const { role, userId } = await callerRole();
  if (!role || !WRITE_ROLES.includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Nur Admin und Disposition dürfen Rechnungen löschen.' },
      { status: 403 }
    );
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }

    // Stornieren statt Löschen, sobald gebucht/versendet (GoBD!)
    const check = await fetch(`${url}/rest/v1/invoices?id=eq.${filterWert(id)}&select=status,invoice_number,project_id,invoice_type,reference_invoice_number`, { headers });
    if (!check.ok) throw new Error(await check.text());
    const rows = await check.json();
    if (!rows?.length) {
      return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 });
    }
    if (rows[0].status !== 'offen') {
      return NextResponse.json(
        { success: false, error: 'Nur offene Rechnungen können gelöscht werden. Bereits versendete oder bezahlte Rechnungen bitte stornieren (GoBD).' },
        { status: 409 }
      );
    }

    // Eine bereits versendete Rechnung darf nicht gelöscht werden, auch wenn sie noch „offen“ ist (GoBD) – nur stornieren.
    // Maßgeblich ist jeder Versandnachweis (Versandprotokoll nach ID und Nummer sowie der ältere Mailverlauf email_log).
    if (await istVersendet({ url, headers }, String(id), rows[0].invoice_number)) {
      return NextResponse.json({ success: false, code: 'BEREITS_VERSENDET', error: 'Diese Rechnung wurde schon versendet (oder der Versand lässt sich nicht ausschließen) und kann nicht mehr gelöscht werden. Bitte stornieren (und bei Bedarf eine neue Version oder Gutschrift anlegen).' }, { status: 409 });
    }

    {
      const ge = await gutschriftEntfernenPruefen({ url, headers }, String(id));
      if (!ge.erlaubt) {
        await schreibeHistorie({ aktion: 'status_geaendert', invoiceId: id, invoiceNumber: rows[0].invoice_number, projectId: rows[0].project_id, userId, grund: 'Löschen der Gutschrift abgelehnt', details: { abgelehnt: ge.code, bezug: ge.bezugNr ?? null } });
        return NextResponse.json({ success: false, code: ge.code, error: ge.text }, { status: 409 });
      }
    }

    const res = await fetch(`${url}/rest/v1/invoices?id=eq.${filterWert(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (!res.ok) throw new Error(await res.text());
    if (rows[0].project_id) {
      // Nur eine nicht versendete, offene Rechnung kommt bis hierher (siehe Prüfungen oben): ihre Zuordnung wird frei und im Verlauf vermerkt
      await gibZuordnungFrei({ projectId: rows[0].project_id, invoiceId: String(id), invoiceNumber: rows[0].invoice_number, userId, grund: 'Rechnung gelöscht (nicht versendet)' });
    }
    if (rows[0].invoice_type === 'gutschrift') await gleicheStatusNachGutschriftAb({ url, headers }, rows[0].reference_invoice_number, { userId });
    await schreibeHistorie({ aktion: 'geloescht', invoiceId: id, invoiceNumber: rows[0].invoice_number, projectId: rows[0].project_id, userId });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
