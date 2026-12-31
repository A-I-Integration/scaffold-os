import { pruefeLand } from '@/lib/land';
import { pruefeKundenPreis } from '@/lib/kunden-preis';
import { NextRequest, NextResponse } from 'next/server';
import { aehnlicheKunden, istAuftraggeberart, kundentypFuer, type KundeKurz } from '@/lib/kunden-dubletten';
import { BUNDESLAENDER } from '@/lib/kunden-stammdaten';
import { KONTAKT_FELDER, ohneKontaktfelder } from '@/lib/sichtbarkeit';
import { bereichAusgeblendet } from '@/lib/sichtbarkeit-server';
import { BONITAET_FELDER, ohneBonitaetFuerNichtAdmin, pruefeBonitaet } from '@/lib/kunden-bonitaet';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { naechsteNummer } from '@/lib/kundennummer';
import { filterWert } from '@/lib/filter-wert'
import { adresseWurdeGeaendert, anschriftGeaendert, schreibeAdresseFort } from '@/lib/adress-fortschreibung'

// ============================================================
// SCAFFOLD OS – Kunden-API (Kundenstamm, Phase 18-Tabelle)
//
// GET    → alle Kunden (alphabetisch)
// POST   → Kunde anlegen (Pflicht: name)
// PATCH  → Kunde bearbeiten (nur erlaubte Felder, Whitelist)
//
// Für admin UND disponent – darum eigene Route:
// /api/admin/data ist bewusst admin-only.
// Muster wie /api/invoices: Session-/Rollenprüfung über
// createClient, Daten über Supabase REST mit SERVICE_ROLE_KEY.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  'apikey': key,
  'Authorization': `Bearer ${key}`,
};

const ROLES = ['admin', 'disponent'];

// Felder, die angelegt / geändert werden dürfen (Whitelist)
const FELDER = ['name', 'contact_person', 'email', 'phone', 'street', 'zip', 'city', 'notes', 'is_active', 'datev_konto', 'kundentyp', 'ust_id', 'leitweg_id', 'bauleister_nachweis_bis', 'preis_modus', 'festpreis_m2', 'festpreis_pauschale', 'fahrt_nach_km', 'fahrt_satz_pro_km', 'land', 'kundenart', 'kundennummer', 'zahlungsbedingung_id', 'mobil', 'webseite', 'branche', 'anrede', 'auftraggeberart', 'hausnummer', 'adresszusatz', 'bundesland', 'rechnungs_email', 'kundenkategorie', 'bewertung', 'kreditlimit', 'vorkasse'];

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

// Kundentyp, USt-IdNr. und Leitweg-ID prüfen und normalisieren (ändert `clean` direkt); Rückgabe = Fehlertext oder null
function steuerFelderPruefen(clean: Record<string, any>): string | null {
  if (clean.kundentyp !== undefined && !['gewerblich', 'privat'].includes(clean.kundentyp)) return 'Kundentyp muss „gewerblich“ oder „privat“ sein.';
  if (clean.kundenart !== undefined && !['bau', 'material', 'beides'].includes(clean.kundenart)) return 'Kundenart muss „bau“, „material“ oder „beides“ sein.';
  if (clean.ust_id !== undefined) {
    const u = String(clean.ust_id || '').replace(/\s+/g, '').toUpperCase();
    if (u && !/^[A-Z]{2}[A-Z0-9]{2,12}$/.test(u)) return 'USt-IdNr. ungültig (Beispiel: DE123456789).';
    clean.ust_id = u || null;
  }
  if (clean.bauleister_nachweis_bis !== undefined) {
    const d = String(clean.bauleister_nachweis_bis || '').trim();
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'Datum der Bescheinigung ungültig.';
    clean.bauleister_nachweis_bis = d || null;
  }
  if (clean.land !== undefined) {
    const l = pruefeLand(clean.land);
    if (!l.ok) return l.fehler;
    clean.land = l.land;
  }
  if (clean.leitweg_id !== undefined) {
    const l = String(clean.leitweg_id || '').trim();
    if (l.length > 46) return 'Leitweg-ID ist zu lang (höchstens 46 Zeichen).';
    clean.leitweg_id = l || null;
  }
  return null;
}

// Kundennummer normalisieren; Rückgabe = Fehlertext oder null
function nummerPruefen(clean: Record<string, any>): string | null {
  if (clean.kundennummer === undefined) return null;
  const n = String(clean.kundennummer ?? '').replace(/[\u0000-\u001f]/g, ' ').trim();
  if (n.length > 40) return 'Kundennummer ist zu lang (höchstens 40 Zeichen).';
  clean.kundennummer = n || null;
  return null;
}

/** Nächste freie Kundennummer nach dem Schema der vorhandenen; null, wenn die Spalte noch fehlt (SQL phase-kundennummer). */
async function naechsteFreieNummer(): Promise<string | null> {
  const r = await fetch(`${url}/rest/v1/customers?select=kundennummer&kundennummer=not.is.null&limit=100000`, { headers });
  if (!r.ok) return null;
  return naechsteNummer(((await r.json()) as { kundennummer: string }[]).map((x) => x.kundennummer));
}
const nummerBelegt = (t: string) => /kundennummer/i.test(t) && /duplicate|unique|23505/i.test(t);

function emailOk(email: any): boolean {
  if (email == null || email === '') return true; // leer ist erlaubt
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email));
}

// Zusatzfelder (SQL phase-203): Mobil, Webseite, Branche, Anrede; (SQL phase-221): Auftraggeberart
const ZUSATZ_FELDER = ['mobil', 'webseite', 'branche', 'anrede', 'auftraggeberart'] as const;
const ZUSATZ_MAX: Record<string, number> = { mobil: 50, webseite: 200, branche: 100, anrede: 60, auftraggeberart: 30 };
const ZUSATZ_SPALTEN_203 = 'mobil,webseite,branche,anrede';
const ZUSATZ_SPALTEN = ZUSATZ_FELDER.join(',');
const ZUSATZ_FEHLT = 'Mobil, Webseite, Branche, Anrede und Auftraggeberart konnten nicht gespeichert werden: bitte phase-203-kunden-zusatzfelder.sql und phase-221-kunden-auftraggeberart.sql in Supabase ausführen.';
const ART_FEHLT = 'Die Auftraggeberart konnte nicht gespeichert werden: bitte phase-221-kunden-auftraggeberart.sql in Supabase ausführen.';
// Stammdaten-Erweiterung (SQL phase-222): Hausnummer, Adresszusatz, Bundesland, Rechnungs-E-Mail, Kundenkategorie
const STAMM_FELDER = ['hausnummer', 'adresszusatz', 'bundesland', 'rechnungs_email', 'kundenkategorie'] as const;
const STAMM_MAX: Record<string, number> = { hausnummer: 20, adresszusatz: 100, bundesland: 40, rechnungs_email: 200, kundenkategorie: 60 };
const STAMM_SPALTEN = STAMM_FELDER.join(',');
const STAMM_FEHLT = 'Hausnummer, Adresszusatz, Bundesland, Rechnungs-E-Mail und Kundenkategorie konnten nicht gespeichert werden: bitte phase-222-kunden-stammdaten.sql in Supabase ausführen.';
const hatStamm = (clean: Record<string, unknown>) => STAMM_FELDER.some((f) => f in clean);
const stammSpalteFehlt = (t: string) => /hausnummer|adresszusatz|bundesland|rechnungs_email|kundenkategorie/i.test(t);
// Bewertung, Kreditlimit, Vorkasse (SQL phase-224); fehlen die Spalten noch, wird ohne sie gespeichert bzw. gelesen
const BONITAET_SPALTEN = BONITAET_FELDER.join(',');
const BONITAET_FEHLT = 'Bewertung, Kreditlimit und Vorkasse konnten nicht gespeichert werden: bitte phase-224-kunden-bonitaet.sql in Supabase ausführen.';
const hatBonitaet = (clean: Record<string, unknown>) => BONITAET_FELDER.some((f) => f in clean);
const bonitaetSpalteFehlt = (t: string) => /bewertung|kreditlimit|vorkasse/i.test(t);
function stammPruefen(clean: Record<string, unknown>): string | null {
  for (const f of STAMM_FELDER) {
    if (clean[f] === undefined) continue;
    const t = String(clean[f] ?? '').replace(/\s+/g, ' ').trim();
    if (t.length > STAMM_MAX[f]) return `${f === 'rechnungs_email' ? 'Rechnungs-E-Mail' : f === 'kundenkategorie' ? 'Kundenkategorie' : f.charAt(0).toUpperCase() + f.slice(1)} ist zu lang (höchstens ${STAMM_MAX[f]} Zeichen).`;
    if (/[<>]/.test(t)) return 'Stammdaten dürfen keine spitzen Klammern enthalten.';
    if (f === 'bundesland' && t && !(BUNDESLAENDER as readonly string[]).includes(t)) return 'Bundesland unbekannt.';
    if (f === 'rechnungs_email' && t && !emailOk(t)) return 'Rechnungs-E-Mail-Adresse ungültig.';
    clean[f] = t || null;
  }
  return null;
}
/** Bereinigt die Zusatzfelder (leer = null, Länge, keine spitzen Klammern); Rückgabe = Fehlertext oder null */
function zusatzPruefen(clean: Record<string, any>): string | null {
  for (const f of ZUSATZ_FELDER) {
    if (clean[f] === undefined) continue;
    if (f === 'auftraggeberart') {
      if (clean[f] === null || clean[f] === '') { clean[f] = null; continue; }
      if (!istAuftraggeberart(clean[f])) return 'Auftraggeberart ungültig.';
      // Kundentyp folgt der Auftraggeberart, damit Rechnung, Widerruf und § 13b weiter stimmen
      clean.kundentyp = kundentypFuer(clean[f]);
      continue;
    }
    const t = String(clean[f] ?? '').replace(/\s+/g, ' ').trim();
    if (t.length > ZUSATZ_MAX[f]) return `${f === 'mobil' ? 'Mobil' : f === 'webseite' ? 'Webseite' : f === 'branche' ? 'Branche' : 'Anrede'} ist zu lang (höchstens ${ZUSATZ_MAX[f]} Zeichen).`;
    if (/[<>]/.test(t)) return 'Mobil, Webseite, Branche und Anrede dürfen keine spitzen Klammern enthalten.';
    clean[f] = t || null;
  }
  return null;
}
const hatZusatz = (clean: Record<string, any>) => ZUSATZ_FELDER.some((f) => f in clean);
const ohneZusatz = (clean: Record<string, any>) => { const k = { ...clean }; for (const f of ZUSATZ_FELDER) delete k[f]; return k; };
const zusatzSpalteFehlt = (t: string) => /mobil|webseite|branche|anrede|auftraggeberart/i.test(t);
const artSpalteFehlt = (t: string) => /auftraggeberart/i.test(t);

/** Kunden für die Dublettenprüfung laden (mit Mobil, falls die Spalte da ist). */
async function kundenKurz(): Promise<KundeKurz[]> {
  let r = await fetch(`${url}/rest/v1/customers?select=id,name,email,phone,mobil,street,zip,city,kundennummer&limit=100000`, { headers });
  if (!r.ok) r = await fetch(`${url}/rest/v1/customers?select=id,name,email,phone,street,zip,city&limit=100000`, { headers });
  if (!r.ok) return [];
  return (await r.json()) as KundeKurz[];
}

// ─── GET: alle Kunden laden ───
export async function GET(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const sortiert = searchParams.get('sort') === 'neueste' ? 'created_at.desc' : 'name';
    const query = id
      ? `id=eq.${filterWert(id)}&select=id,name,contact_person,email,phone,street,zip,city,notes,is_active,datev_konto,kundentyp,ust_id,leitweg_id,bauleister_nachweis_bis,preis_modus,festpreis_m2,festpreis_pauschale,fahrt_nach_km,fahrt_satz_pro_km,created_at`
      : `select=id,name,contact_person,email,phone,street,zip,city,notes,is_active,datev_konto,kundentyp,ust_id,leitweg_id,bauleister_nachweis_bis,preis_modus,festpreis_m2,festpreis_pauschale,fahrt_nach_km,fahrt_satz_pro_km,created_at&order=${sortiert}`;
    // Mit Land (SQL phase-142); fehlt die Spalte noch, läuft die Abfrage ohne Land.
    // Mit Kundenart (SQL phase-148) und Land; fehlen Spalten noch, läuft die Abfrage ohne sie (Kundenart dann überall 'bau').
    // Mit Zahlungsbedingung (SQL phase-170); fehlt die Spalte noch, läuft die Abfrage ohne sie.
    // Mit den Zusatzfeldern (SQL phase-203); fehlen sie noch, läuft die Abfrage wie bisher ohne sie.
    let res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', `,${BONITAET_SPALTEN},${STAMM_SPALTEN},${ZUSATZ_SPALTEN},land,kundenart,kundennummer,zahlungsbedingung_id,created_at`)}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', `,${STAMM_SPALTEN},${ZUSATZ_SPALTEN},land,kundenart,kundennummer,zahlungsbedingung_id,created_at`)}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', `,${ZUSATZ_SPALTEN},land,kundenart,kundennummer,zahlungsbedingung_id,created_at`)}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', `,${ZUSATZ_SPALTEN_203},land,kundenart,kundennummer,zahlungsbedingung_id,created_at`)}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', ',land,kundenart,kundennummer,zahlungsbedingung_id,created_at')}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', ',land,kundenart,kundennummer,created_at')}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', ',land,kundenart,created_at')}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query.replace(',created_at', ',land,created_at')}`, { headers });
    if (!res.ok) res = await fetch(`${url}/rest/v1/customers?${query}`, { headers });
    if (!res.ok) {
      const t = await res.text();
      // Tabelle fehlt (ältere Instanz ohne Phase-18-Migration)?
      if (res.status === 404 || t.includes('customers')) {
        return NextResponse.json(
          { success: false, error: 'KUNDENSTAMM_MIGRATION_FEHLT', detail: t },
          { status: 409 }
        );
      }
      throw new Error(t);
    }
    // Bewertung, Kreditlimit und Vorkasse nur für Admin (Disposition sieht die Kunden ohne diese Felder)
    const kontaktAus = await bereichAusgeblendet('kundendaten', role); // Einstellung des Betriebs: Telefon, Mobil, E-Mail für diese Rolle ausgeblendet
    const rows = (await res.json()).map((k: any) => { const z = ohneBonitaetFuerNichtAdmin({ ...k, kundenart: k.kundenart || 'bau' }, role); return kontaktAus ? ohneKontaktfelder(z) : z; });
    return NextResponse.json({ success: true, kunden: rows });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST: Kunde anlegen ───
export async function POST(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const clean: Record<string, any> = {};
    for (const f of FELDER) {
      if (body[f] !== undefined && f !== 'is_active') clean[f] = body[f];
    }
    if (role !== 'admin') for (const f of BONITAET_FELDER) delete clean[f]; // Bewertung/Limit/Vorkasse setzt nur der Admin
    const kontaktAus = await bereichAusgeblendet('kundendaten', role);
    if (kontaktAus) for (const f of KONTAKT_FELDER) delete clean[f]; // ausgeblendete Felder weder lesen noch überschreiben
    if (!clean.name || !String(clean.name).trim()) {
      return NextResponse.json({ success: false, error: 'Name ist Pflicht.' }, { status: 400 });
    }
    clean.name = String(clean.name).trim();
    const steuerFehler = steuerFelderPruefen(clean);
    if (steuerFehler) return NextResponse.json({ success: false, error: steuerFehler }, { status: 400 });
    const preisFehler = pruefeKundenPreis(clean);
    if (preisFehler) return NextResponse.json({ success: false, error: preisFehler }, { status: 400 });
    if (!emailOk(clean.email)) {
      return NextResponse.json({ success: false, error: 'E-Mail-Adresse ungültig.' }, { status: 400 });
    }
    const nrFehler = nummerPruefen(clean);
    if (nrFehler) return NextResponse.json({ success: false, error: nrFehler }, { status: 400 });
    const zusatzFehler = zusatzPruefen(clean);
    if (zusatzFehler) return NextResponse.json({ success: false, error: zusatzFehler }, { status: 400 });
    const stammFehler = stammPruefen(clean);
    if (stammFehler) return NextResponse.json({ success: false, error: stammFehler }, { status: 400 });
    const bonitaetFehler = pruefeBonitaet(clean);
    if (bonitaetFehler) return NextResponse.json({ success: false, error: bonitaetFehler }, { status: 400 });
    // Nur gefüllte Zusatzfelder mitschicken: so bleibt das Anlegen ohne die SQL unverändert möglich
    for (const f of ZUSATZ_FELDER) if (clean[f] === null) delete clean[f];
    for (const f of STAMM_FELDER) if (clean[f] === null) delete clean[f];
    for (const f of BONITAET_FELDER) if (clean[f] === null || clean[f] === false) delete clean[f];

    // Dublettenprüfung (Kundenformular): gleicher oder ähnlicher Name, gleiche E-Mail, Telefonnummer oder Anschrift.
    // Nur wenn das Formular sie anfordert, damit automatische Anlagen (CAD, Aufmaß) wie bisher laufen.
    // Rückgabe 409 mit Liste; das Formular kann mit trotzdem=true dennoch anlegen.
    if (body.dublettenPruefung === true && body.trotzdem !== true) {
      const dubletten = aehnlicheKunden(clean, await kundenKurz()).map((d) => (kontaktAus ? ohneKontaktfelder(d as unknown as Record<string, unknown>) : d));
      if (dubletten.length) {
        return NextResponse.json({ success: false, error: 'Ein ähnlicher Kunde ist schon vorhanden.', dubletten }, { status: 409 });
      }
    }

    // FIX: Dopplungs-Sperre. Mehrere Stellen im Frontend (CAD, Aufmaß-
    // Wizard) rufen dieses Endpoint auf, um bei Bedarf automatisch einen
    // neuen Kunden anzulegen - bei Frontend-Fehlern (z.B. Kundenliste
    // nicht geladen, ID nicht gemerkt) konnte das zu mehreren identisch
    // benannten Duplikaten führen. Vor dem Anlegen: existiert schon ein
    // Kunde mit exakt diesem Namen (Groß-/Kleinschreibung egal), wird
    // dieser zurückgegeben statt ein neuer Datensatz angelegt.
    const dupCheck = await fetch(
      `${url}/rest/v1/customers?name=ilike.${encodeURIComponent(clean.name)}&select=id,name,contact_person,email,phone,street,zip,city,notes,is_active,datev_konto,kundentyp,ust_id,leitweg_id,bauleister_nachweis_bis,preis_modus,festpreis_m2,festpreis_pauschale,fahrt_nach_km,fahrt_satz_pro_km,created_at&limit=1`,
      { headers }
    );
    if (dupCheck.ok) {
      const dupRows = await dupCheck.json();
      if (dupRows?.[0]) {
        return NextResponse.json({ success: true, kunde: kontaktAus ? ohneKontaktfelder(dupRows[0]) : dupRows[0], bereitsVorhanden: true });
      }
    }

    // Ohne gesetztes Land (= Deutschland) bleibt die Spalte außen vor; fehlt sie in der Datenbank, wird ohne Land gespeichert und gewarnt.
    if (!clean.land) delete clean.land;
    // Kundennummer: angegeben oder automatisch die nächste nach dem Schema der vorhandenen (bei gleichzeitigem Anlegen neu versuchen)
    const nummerVorgegeben = !!clean.kundennummer;
    if (!clean.kundennummer) { const nr = await naechsteFreieNummer(); if (nr) clean.kundennummer = nr; else delete clean.kundennummer; }
    let res = await fetch(`${url}/rest/v1/customers`, {
      method: 'POST',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(clean),
    });
    for (let versuch = 0; versuch < 3 && !res.ok && clean.kundennummer; versuch++) {
      const t = await res.text();
      if (nummerBelegt(t)) {
        if (nummerVorgegeben) return NextResponse.json({ success: false, error: `Die Kundennummer ${clean.kundennummer} ist schon vergeben.` }, { status: 409 });
        const nr = await naechsteFreieNummer(); if (!nr) { res = new Response(t, { status: 400 }); break; } clean.kundennummer = nr;
      } else if (/kundennummer/i.test(t)) { delete clean.kundennummer; }   // Spalte fehlt noch: ohne Nummer speichern
      else { res = new Response(t, { status: 400 }); break; }   // anderer Fehler (z. B. Spalte Land): weiter unten behandelt
      res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
    }
    let landWarnung: string | undefined;
    if (!res.ok && hatBonitaet(clean)) {
      const t = await res.text();
      if (bonitaetSpalteFehlt(t)) {
        for (const f of BONITAET_FELDER) delete clean[f];
        res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = BONITAET_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && hatStamm(clean)) {
      const t = await res.text();
      if (stammSpalteFehlt(t)) {
        for (const f of STAMM_FELDER) delete clean[f];
        res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = STAMM_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && clean.auftraggeberart !== undefined) {
      const t = await res.text();
      if (artSpalteFehlt(t)) {
        delete clean.auftraggeberart;
        res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = ART_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && hatZusatz(clean)) {
      const t = await res.text();
      if (zusatzSpalteFehlt(t)) {
        const ohne = ohneZusatz(clean);
        for (const f of ZUSATZ_FELDER) delete clean[f];
        res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
        landWarnung = ZUSATZ_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && clean.kundenart) {
      const t = await res.text();
      if (!t.includes('kundenart')) throw new Error(t);
      const { kundenart: _k, ...ohne } = clean;
      delete clean.kundenart;
      res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
      landWarnung = 'Die Kundenart konnte nicht gespeichert werden: bitte phase-148-kundenart.sql in Supabase ausführen.';
    }
    if (!res.ok && clean.land) {
      const t = await res.text();
      if (!t.includes('land')) throw new Error(t);
      const { land: _l, kundenart: _k2, ...ohne } = clean;
      res = await fetch(`${url}/rest/v1/customers`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
      landWarnung = 'Das Land konnte nicht gespeichert werden: bitte phase-142-land.sql in Supabase ausführen.';
    }
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();
    return NextResponse.json({ success: true, kunde: kontaktAus ? ohneKontaktfelder(rows[0]) : rows[0], ...(landWarnung ? { warnung: landWarnung } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── PATCH: Kunde bearbeiten ───
export async function PATCH(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  }
  try {
    const { id, updates } = await req.json();
    if (!id) {
      return NextResponse.json({ success: false, error: 'id fehlt' }, { status: 400 });
    }
    const clean: Record<string, any> = {};
    for (const f of FELDER) {
      if (updates && updates[f] !== undefined) clean[f] = updates[f];
    }
    if (role !== 'admin') for (const f of BONITAET_FELDER) delete clean[f]; // Bewertung/Limit/Vorkasse ändert nur der Admin
    const kontaktAus = await bereichAusgeblendet('kundendaten', role);
    if (kontaktAus) for (const f of KONTAKT_FELDER) delete clean[f]; // ausgeblendete Felder weder lesen noch überschreiben
    if (clean.name !== undefined && !String(clean.name).trim()) {
      return NextResponse.json({ success: false, error: 'Name darf nicht leer sein.' }, { status: 400 });
    }
    const steuerFehler = steuerFelderPruefen(clean);
    if (steuerFehler) return NextResponse.json({ success: false, error: steuerFehler }, { status: 400 });
    const preisFehler = pruefeKundenPreis(clean);
    if (preisFehler) return NextResponse.json({ success: false, error: preisFehler }, { status: 400 });
    if (!emailOk(clean.email)) {
      return NextResponse.json({ success: false, error: 'E-Mail-Adresse ungültig.' }, { status: 400 });
    }
    const nrFehler2 = nummerPruefen(clean);
    if (nrFehler2) return NextResponse.json({ success: false, error: nrFehler2 }, { status: 400 });
    const zusatzFehler2 = zusatzPruefen(clean);
    if (zusatzFehler2) return NextResponse.json({ success: false, error: zusatzFehler2 }, { status: 400 });
    const stammFehler2 = stammPruefen(clean);
    if (stammFehler2) return NextResponse.json({ success: false, error: stammFehler2 }, { status: 400 });
    const bonitaetFehler2 = pruefeBonitaet(clean);
    if (bonitaetFehler2) return NextResponse.json({ success: false, error: bonitaetFehler2 }, { status: 400 });
    if (Object.keys(clean).length === 0) {
      return NextResponse.json({ success: false, error: 'Keine erlaubten Felder dabei.' }, { status: 400 });
    }
    if (clean.zahlungsbedingung_id !== undefined) clean.zahlungsbedingung_id = /^[a-z0-9-]{1,40}$/.test(String(clean.zahlungsbedingung_id || '')) ? String(clean.zahlungsbedingung_id) : null;
    clean.updated_at = new Date().toISOString();

    // Anschrift vor der Änderung merken, um danach nur bei einer echten Änderung offene Angebote nachzuziehen
    let altAnschrift: { street?: string | null; zip?: string | null; city?: string | null; land?: string | null } | null = null;
    if (adresseWurdeGeaendert(clean)) {
      try {
        const vr = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}&select=street,zip,city,land`, { headers, cache: 'no-store' });
        const vz = vr.ok ? await vr.json() : [];
        altAnschrift = vz?.[0] ?? null;
      } catch { altAnschrift = null; }
      if (!altAnschrift) { // Spalte "land" fehlt in dieser Instanz: ohne Land lesen
        try { const vr = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}&select=street,zip,city`, { headers, cache: 'no-store' }); const vz = vr.ok ? await vr.json() : []; altAnschrift = vz?.[0] ?? null; } catch { altAnschrift = null; }
      }
    }
    let res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(clean),
    });
    let landWarnung: string | undefined;
    if (!res.ok && hatBonitaet(clean)) {
      const t = await res.text();
      if (bonitaetSpalteFehlt(t)) {
        for (const f of BONITAET_FELDER) delete clean[f];
        if (Object.keys(clean).filter((k) => k !== 'updated_at').length === 0) return NextResponse.json({ success: false, error: BONITAET_FEHLT }, { status: 409 });
        res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = BONITAET_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && hatStamm(clean)) {
      const t = await res.text();
      if (stammSpalteFehlt(t)) {
        for (const f of STAMM_FELDER) delete clean[f];
        if (Object.keys(clean).filter((k) => k !== 'updated_at').length === 0) return NextResponse.json({ success: false, error: STAMM_FEHLT }, { status: 409 });
        res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = STAMM_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && clean.auftraggeberart !== undefined) {
      const t = await res.text();
      if (artSpalteFehlt(t)) {
        const { auftraggeberart: _a, ...ohneArt } = clean;
        delete clean.auftraggeberart;
        if (Object.keys(ohneArt).filter((k) => k !== 'updated_at').length === 0) return NextResponse.json({ success: false, error: ART_FEHLT }, { status: 409 });
        res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohneArt) });
        landWarnung = ART_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && hatZusatz(clean)) {
      const t = await res.text();
      if (zusatzSpalteFehlt(t)) {
        // ohne Zusatzfelder speichern (SQL phase-203 fehlt noch); sind nur sie geändert worden, gibt es nichts zu speichern
        const ohne = ohneZusatz(clean);
        for (const f of ZUSATZ_FELDER) delete clean[f];
        if (Object.keys(ohne).filter((k) => k !== 'updated_at').length === 0) return NextResponse.json({ success: false, error: ZUSATZ_FEHLT }, { status: 409 });
        res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
        landWarnung = ZUSATZ_FEHLT;
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && 'zahlungsbedingung_id' in clean) {
      const t = await res.text();
      if (/zahlungsbedingung_id/i.test(t)) {
        delete clean.zahlungsbedingung_id;
        res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(clean) });
        landWarnung = 'Die Zahlungsbedingung konnte nicht gespeichert werden: bitte phase-170-zahlungsbedingungen-liste.sql in Supabase ausführen.';
      } else res = new Response(t, { status: 400 });
    }
    if (!res.ok && 'kundennummer' in clean) {
      const t = await res.text();
      if (nummerBelegt(t)) return NextResponse.json({ success: false, error: `Die Kundennummer ${clean.kundennummer} ist schon vergeben.` }, { status: 409 });
      if (/kundennummer/i.test(t)) return NextResponse.json({ success: false, error: 'Die Kundennummer konnte nicht gespeichert werden: bitte phase-kundennummer.sql in Supabase ausführen.' }, { status: 409 });
      res = new Response(t, { status: 400 });   // anderer Fehler (z. B. Spalte Land/Kundenart): unten behandelt
    }
    if (!res.ok && 'kundenart' in clean) {
      const t = await res.text();
      if (!t.includes('kundenart')) throw new Error(t);
      const { kundenart: _k, ...ohne } = clean;
      res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
      landWarnung = 'Die Kundenart konnte nicht gespeichert werden: bitte phase-148-kundenart.sql in Supabase ausführen.';
    }
    if (!res.ok && 'land' in clean) {
      const t = await res.text();
      if (!t.includes('land')) throw new Error(t);
      const { land: _l, ...ohne } = clean;
      res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' }, body: JSON.stringify(ohne) });
      landWarnung = 'Das Land konnte nicht gespeichert werden: bitte phase-142-land.sql in Supabase ausführen.';
    }
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();
    if (!rows?.length) {
      return NextResponse.json({ success: false, error: 'Kunde nicht gefunden.' }, { status: 404 });
    }
    // Neue Anschrift in die offenen Material-Angebote übernehmen (nie in Rechnungen); Fehler dabei brechen das Speichern nicht ab
    let fortschreibung: { angebote: number; fehler: string[] } | undefined;
    if (altAnschrift && anschriftGeaendert(altAnschrift, rows[0])) fortschreibung = await schreibeAdresseFort({ url, headers }, rows[0], altAnschrift).catch(() => undefined);
    return NextResponse.json({ success: true, kunde: kontaktAus ? ohneKontaktfelder(rows[0]) : rows[0], ...(landWarnung ? { warnung: landWarnung } : {}), ...(fortschreibung && fortschreibung.angebote > 0 ? { adresse_fortgeschrieben: fortschreibung.angebote } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// DELETE ?id=... – echtes Löschen, aber NUR wenn keinerlei verknüpfte
// Daten existieren (Projekte, Rechnungen, Ansprechpartner). Sonst:
// klare Fehlermeldung mit Verweis auf "Deaktivieren" – ein versehentlich
// angelegter, noch leerer Kunde soll sich wirklich entfernen lassen,
// ein Kunde mit echten Geschäftsvorgängen aber nicht (würde sonst
// Rechnungen/Projekte verwaisen lassen oder mitlöschen).
export async function DELETE(req: NextRequest) {
  const role = await callerRole();
  if (!role || !['admin', 'disponent'].includes(role)) {
    return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  }
  try {
    const id = new URL(req.url).searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });

    const [projRes, invRes, kontakteRes] = await Promise.all([
      fetch(`${url}/rest/v1/projects?customer_id=eq.${filterWert(id)}&select=id&limit=1`, { headers }),
      fetch(`${url}/rest/v1/invoices?customer_id=eq.${filterWert(id)}&select=id&limit=1`, { headers }),
      fetch(`${url}/rest/v1/customer_contacts?customer_id=eq.${filterWert(id)}&select=id&limit=1`, { headers }).catch(() => null),
    ]);
    const hatProjekte = projRes.ok && (await projRes.json()).length > 0;
    const hatRechnungen = invRes.ok && (await invRes.json()).length > 0;
    const hatKontakte = kontakteRes && kontakteRes.ok && (await kontakteRes.json()).length > 0;

    if (hatProjekte || hatRechnungen || hatKontakte) {
      return NextResponse.json({
        success: false,
        error: `Dieser Kunde hat bereits ${hatProjekte ? 'Projekte' : hatRechnungen ? 'Rechnungen' : 'Ansprechpartner'} – kann nicht gelöscht werden (Daten blieben sonst verwaist). Bitte stattdessen „Deaktivieren" nutzen.`,
        code: 'HAT_VERKNUEPFTE_DATEN',
      }, { status: 409 });
    }

    const res = await fetch(`${url}/rest/v1/customers?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
