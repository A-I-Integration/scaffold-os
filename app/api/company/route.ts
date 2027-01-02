import { normalisiereSatz } from '@/lib/belegvorlage-maker';
import { normalisiereBieterprofil } from '@/lib/ausschreibung-vorbelegung';
import { normalisiereBedingungen, waehleBedingung } from '@/lib/zahlungsbedingungen';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { ZUSATZ_FELDER, zusatzSpalteFehlt, ohneZusatz } from '@/lib/firma-zusatz';
import { pruefeHaltefristEingabe } from '@/lib/angebot-haltefrist';
import { normalisiereEigeneGruende } from '@/lib/nicht-beauftragt';
import { normalisiereBranchen } from '@/lib/kunden-zustaendigkeit';
import { normalisiereBonitaetEinstellungen, pruefeBonitaetEinstellungen } from '@/lib/bonitaet-einstellungen';
import { kiCacheLeeren, kiSpalteFehlt } from '@/lib/ki-schalter';
import { externeDiensteSpalteFehlt, normalisiereExterneDienste, pruefeExterneDienste } from '@/lib/externe-dienste';
import { externeDiensteCacheLeeren } from '@/lib/externe-dienste-server';
import { erechnungSpalteFehlt } from '@/lib/e-rechnung-pflicht';
import { BUNDESLAENDER } from '@/lib/feiertage';
import { pruefeZuschlaege, normalisiereZuschlaege, zuschlagSpalteFehlt } from '@/lib/zuschlaege';
import { normalisiereSichtbarkeit, pruefeSichtbarkeit, sichtbarkeitSpalteFehlt } from '@/lib/sichtbarkeit';
import { bereichAusgeblendet, sichtbarkeitCacheLeeren } from '@/lib/sichtbarkeit-server';

// ============================================================
// SCAFFOLD OS – Firmenprofil API (Phase 14)
//
// GET  → Firmenprofil laden (jeder angemeldete Nutzer – die
//        Daten stehen z. B. auf Rechnungen, also kein Geheimnis)
// POST → Firmenprofil speichern (NUR Admin; Singleton-Upsert)
//
// Muster wie /api/projects: Session-Check über createClient,
// Daten über Supabase REST mit SERVICE_ROLE_KEY.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  'apikey': key,
  'Authorization': `Bearer ${key}`,
};

const SINGLETON_ID = '00000000-0000-0000-0000-000000000001';

async function callerRole(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    return profile?.role || null;
  } catch {
    return null;
  }
}

// ─── GET: Firmenprofil laden ───
export async function GET() {
  const role = await callerRole();
  if (!role) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  try {
    const res = await fetch(
      `${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=*`,
      { headers }
    );
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();
    const firma = rows?.[0] || null;
    // Kostensätze (Fahrzeug je Stunde, Gemeinkosten) sehen nur Admin und Disposition, und nur wenn "Löhne und Kosten" für die Rolle nicht ausgeblendet ist
    if (firma && role !== 'admin' && (role !== 'disponent' || (await bereichAusgeblendet('loehne_kosten', role)))) delete firma.kostensaetze;
    return NextResponse.json({ success: true, company: firma });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST: Firmenprofil speichern (nur Admin) ───
export async function POST(req: NextRequest) {
  const role = await callerRole();
  if (role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Nur Admin darf das Firmenprofil ändern.' },
      { status: 403 }
    );
  }
  try {
    const body = await req.json();
    const allowed = [
      'company_name', 'street', 'zip', 'city', 'phone', 'email', 'website', 'ansprechpartner',
      'steuer_nr', 'ust_id', 'bank_name', 'iban', 'bic', 'depot_address',
      // zweite Bankverbindung und weitere Steuernummer (z. B. Luxemburg), SQL phase-155
      ...ZUSATZ_FELDER,
      'onboarding_done',
      // Kalkulations-Grundlagen (Einstellungen → Angebots-Kalkulation)
      'calc_hourly_rate', 'calc_hours_per_sqm', 'calc_transport_per_kg',
      'calc_transport_min', 'calc_trip_flat', 'calc_permit_low',
      'calc_permit_high', 'calc_crane_day', 'calc_festpreis_pro_m2', 'calc_km_satz',
      'mahnung_pauschale', 'mahnung_verzugszinssatz', 'mahnung_erinnerung_tage',
      // NEU: Preisliste je Gerüst-Typ (Arbeitsgerüst, Hängegerüst, Fahrgerüst,
      // Traggerüst usw.) – für den schnellen Festpreis-Modus im Aufmaß.
      'preisliste_geruesttypen',
      // Welche Gerüsttypen der Betrieb anbietet (Aufmaß Schritt 3 zeigt nur diese)
      'angebotene_geruesttypen',
      // Standort bei Touren erfassen (an/aus) – Datenschutz-Schalter
      'tour_standort_erfassen',
      // Tourenplanung: Fahrtdauer (Minuten) und späteste Abfahrt (Minuten seit 00:00)
      'tour_fahrt_dauer_min', 'tour_letzter_start_min',
      // Leistungsverzeichnis: Firmenwerte und Standardpreise (gelten auf allen Geräten)
      'lv_firmenwerte', 'lv_standardpreise',
      // Zahlungsbedingungen (phase-167): zentraler Standard für Rechnungen, Angebote, Mietangebote
      'default_zahlungsziel_tage', 'default_zahlungstext',
      'default_skonto_prozent', 'default_skonto_tage',
      // Belegvorlagen (phase-168): Textbausteine für Angebot (gewerblich/privat), AB und Lieferschein
      'angebotstext_gewerblich', 'angebotstext_privat',
      'ab_begleittext', 'ab_hinweis_diebstahl', 'ab_hinweis_parabolspiegel', 'ab_grussformel',
      'lieferschein_begleittext',
      // Belegvorlagen-Maker (phase-169): Vorlagen je Dokumentart als JSON
      'belegvorlagen',
      // mehrere Zahlungsbedingungen (phase-170)
      'zahlungsbedingungen',
      // Bieterprofil für Ausschreibungen (phase-172)
      'bieterprofil',
      // Angebotshaltefrist, Erinnerung und eigene Absagegründe (phase-226)
      'angebot_haltefrist_tage', 'angebot_erinnerung_tage', 'absagegruende',
      // Branchenliste des Betriebs (phase-227)
      'branchen',
      // KI-Schalter des Betriebs (phase-228)
      'ki_aktiv',
      // einstellbare Bewertungsstufen und Score-Schwellen (phase-242)
      'bonitaet_einstellungen',
      // externe Dienste je Betrieb abschaltbar (phase-243)
      'externe_dienste',
      // Sichtbarkeit je Betrieb: welche Rolle welchen Bereich nicht sieht (phase-244)
      'sichtbarkeit',
      // E-Rechnung: Gesamtumsatz 2026 über 800.000 €? (phase-245)
      'erechnung_ueber_grenze',
      // Bundesland des Betriebs für die Feiertage (phase-251)
      'bundesland',
      // Zuschläge und Lohnausgleich für die Brutto-Vorschau (phase-252)
      'zuschlaege',
    ];
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    for (const f of allowed) {
      if (f in body) patch[f] = body[f] === '' ? null : body[f];
    }
    if ('angebot_haltefrist_tage' in patch) { const e = pruefeHaltefristEingabe(patch.angebot_haltefrist_tage, 'haltefrist'); if (!e.ok) return NextResponse.json({ success: false, error: e.fehler }, { status: 400 }); patch.angebot_haltefrist_tage = e.wert; }
    if ('angebot_erinnerung_tage' in patch) { const e = pruefeHaltefristEingabe(patch.angebot_erinnerung_tage, 'erinnerung'); if (!e.ok) return NextResponse.json({ success: false, error: e.fehler }, { status: 400 }); patch.angebot_erinnerung_tage = e.wert; }
    if ('absagegruende' in patch) patch.absagegruende = patch.absagegruende === null ? null : normalisiereEigeneGruende(patch.absagegruende);
    if ('ki_aktiv' in patch && patch.ki_aktiv !== null && typeof patch.ki_aktiv !== 'boolean') return NextResponse.json({ success: false, error: 'KI-Schalter: erlaubt sind an oder aus.' }, { status: 400 });
    if ('bonitaet_einstellungen' in patch && patch.bonitaet_einstellungen !== null) {
      const fehler = pruefeBonitaetEinstellungen(patch.bonitaet_einstellungen);
      if (fehler) return NextResponse.json({ success: false, error: fehler }, { status: 400 });
      patch.bonitaet_einstellungen = normalisiereBonitaetEinstellungen(patch.bonitaet_einstellungen);
    }
    if ('externe_dienste' in patch && patch.externe_dienste !== null) {
      const fehler = pruefeExterneDienste(patch.externe_dienste);
      if (fehler) return NextResponse.json({ success: false, error: fehler }, { status: 400 });
      patch.externe_dienste = normalisiereExterneDienste(patch.externe_dienste);
    }
    if ('zuschlaege' in patch && patch.zuschlaege !== null) {
      const fehler = pruefeZuschlaege(patch.zuschlaege);
      if (fehler) return NextResponse.json({ success: false, error: fehler }, { status: 400 });
      patch.zuschlaege = normalisiereZuschlaege(patch.zuschlaege);
    }
    if ('bundesland' in patch && patch.bundesland !== null && !BUNDESLAENDER.some((b) => b.code === patch.bundesland)) return NextResponse.json({ success: false, error: 'Bundesland unbekannt.' }, { status: 400 });
    if ('erechnung_ueber_grenze' in patch && patch.erechnung_ueber_grenze !== null && typeof patch.erechnung_ueber_grenze !== 'boolean') return NextResponse.json({ success: false, error: 'E-Rechnung: erlaubt sind ja, nein oder nicht festgelegt.' }, { status: 400 });
    if ('sichtbarkeit' in patch && patch.sichtbarkeit !== null) {
      const fehler = pruefeSichtbarkeit(patch.sichtbarkeit);
      if (fehler) return NextResponse.json({ success: false, error: fehler }, { status: 400 });
      patch.sichtbarkeit = normalisiereSichtbarkeit(patch.sichtbarkeit);
    }
    if ('branchen' in patch) patch.branchen = patch.branchen === null ? null : normalisiereBranchen(patch.branchen);
    if ('belegvorlagen' in patch && patch.belegvorlagen !== null) patch.belegvorlagen = normalisiereSatz(patch.belegvorlagen);
    if ('bieterprofil' in patch && patch.bieterprofil !== null) patch.bieterprofil = normalisiereBieterprofil(patch.bieterprofil);
    if ('zahlungsbedingungen' in patch && patch.zahlungsbedingungen !== null) {
      const liste = normalisiereBedingungen(patch.zahlungsbedingungen);
      patch.zahlungsbedingungen = liste;
      // Der Standard steht zusätzlich in den Feldern aus Phase 167, damit alle bisherigen Stellen weiter stimmen
      const std = waehleBedingung(liste, null);
      if (std) { patch.default_zahlungsziel_tage = std.zielTage; patch.default_zahlungstext = std.text || null; patch.default_skonto_prozent = std.skontoProzent; patch.default_skonto_tage = std.skontoTage; }
    }

    // Speichern: vorhandene Zeile ändern; gibt es sie noch nicht (frisch eingerichteter Betrieb), wird sie angelegt.
    // Früher lief nur das Ändern – ohne Zeile wurde dann nichts gespeichert, aber „Erfolg“ gemeldet.
    const schreibe = async (werte: Record<string, unknown>): Promise<{ ok: true; zeile: Record<string, unknown> } | { ok: false; text: string }> => {
      const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(werte) });
      if (!res.ok) return { ok: false, text: await res.text() };
      const rows = await res.json();
      if (rows?.[0]) return { ok: true, zeile: rows[0] };
      const ins = await fetch(`${url}/rest/v1/company_settings`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation,resolution=merge-duplicates' }, body: JSON.stringify({ id: SINGLETON_ID, ...werte }) });
      if (!ins.ok) return { ok: false, text: await ins.text() };
      const neu = await ins.json();
      return neu?.[0] ? { ok: true, zeile: neu[0] } : { ok: false, text: 'Das Firmenprofil konnte nicht angelegt werden.' };
    };
    let erg = await schreibe(patch);
    let hinweis: string | undefined;
    if (!erg.ok && /angebot_haltefrist_tage|angebot_erinnerung_tage|absagegruende/.test(erg.text) && /(column|schema cache|PGRST204|42703)/i.test(erg.text)) {
      return NextResponse.json({ success: false, error: 'Haltefrist, Erinnerung und Absagegründe konnten nicht gespeichert werden: bitte phase-226-angebot-haltefrist.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && kiSpalteFehlt(erg.text)) {
      return NextResponse.json({ success: false, error: 'Der KI-Schalter konnte nicht gespeichert werden: bitte phase-228-ki-schalter.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && externeDiensteSpalteFehlt(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die Einstellung für externe Dienste konnte nicht gespeichert werden: bitte phase-243-externe-dienste.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && /\bbundesland\b/.test(erg.text) && /(column|schema cache|PGRST204|42703)/i.test(erg.text)) {
      return NextResponse.json({ success: false, error: 'Das Bundesland konnte nicht gespeichert werden: bitte phase-251-firma-bundesland.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && zuschlagSpalteFehlt(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die Zuschläge konnten nicht gespeichert werden: bitte phase-252-zuschlaege.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && erechnungSpalteFehlt(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die E-Rechnung-Einstellung konnte nicht gespeichert werden: bitte phase-245-e-rechnung.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && sichtbarkeitSpalteFehlt(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die Sichtbarkeits-Einstellung konnte nicht gespeichert werden: bitte phase-244-sichtbarkeit.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && /\bbonitaet_einstellungen\b/.test(erg.text) && /(column|schema cache|PGRST204|42703)/i.test(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die Bewertungseinstellungen konnten nicht gespeichert werden: bitte phase-242-bonitaet-einstellungen.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && /\bbranchen\b/.test(erg.text) && /(column|schema cache|PGRST204|42703)/i.test(erg.text)) {
      return NextResponse.json({ success: false, error: 'Die Branchenliste konnte nicht gespeichert werden: bitte phase-227-branchen-zustaendigkeit.sql in Supabase ausführen.' }, { status: 409 });
    }
    if (!erg.ok && zusatzSpalteFehlt(erg.text)) {
      // Die neuen Spalten fehlen noch: das übrige Profil trotzdem speichern und sagen, was fehlt
      erg = await schreibe(ohneZusatz(patch));
      if (erg.ok && ZUSATZ_FELDER.some((f) => f in body && body[f] !== '' && body[f] != null)) hinweis = 'Zweite Bank, weitere Steuernummer, Fax, Handelsregister und Geschäftsführer wurden noch nicht gespeichert: bitte zuerst die SQL phase-155-firma-zweite-bank-steuer.sql und phase-198-firma-fussangaben.sql in Supabase ausführen.';
    }
    if (!erg.ok) throw new Error(erg.text);
    if ('ki_aktiv' in patch) kiCacheLeeren();
    if ('externe_dienste' in patch) externeDiensteCacheLeeren();
    if ('sichtbarkeit' in patch) sichtbarkeitCacheLeeren();
    return NextResponse.json({ success: true, company: erg.zeile, ...(hinweis ? { hinweis } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
