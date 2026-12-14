import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { importLeseZeilen, importProtokollieren } from '@/lib/import-auth';
import { bereinigeKundenname } from '@/lib/import-kunden';
import { pruefeLand } from '@/lib/land';
import { naechsteNummern } from '@/lib/kundennummer';

// ============================================================
// SCAFFOLD OS – CSV-Import: Kundenstamm
// POST { rows: [...] } → legt Kunden in der Tabelle customers an.
//
// SICHERHEIT: Nur admin + disponent (Session-Check per Cookie).
// Datenbank-Zugriff danach per REST + SERVICE_ROLE_KEY.
// Insert in Blöcken à 100 Zeilen (PostgREST-Bulk).
//
// FIX (Kunden-Duplikate): Dubletten-Check lief bisher über die
// Kombination Name+PLZ+Ort - fehlte bei einem bestehenden Kunden
// PLZ/Ort (oder war leicht anders erfasst), griff der Check nicht und
// es entstand trotzdem ein Duplikat. Jetzt dieselbe Regel wie beim
// normalen Kunden-Anlegen (POST /api/kunden): Name allein (getrimmt,
// ohne Groß-/Kleinschreibung) reicht für den Dubletten-Treffer.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const adminHeaders = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

const ALLOWED_CALLERS = ['admin', 'disponent'];
const MAX_ROWS = 5000;

async function checkCaller(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ success: false, error: 'Nicht eingeloggt' }, { status: 401 });
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (!profile || !ALLOWED_CALLERS.includes(profile.role)) {
    return NextResponse.json({ success: false, error: 'Keine Berechtigung (nur CEO/Dispo)' }, { status: 403 });
  }
  return null;
}

function s(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t === '' ? null : t.slice(0, max);
}

export async function POST(req: NextRequest) {
  const denied = await checkCaller();
  if (denied) return denied;

  const gelesen = await importLeseZeilen(req);
  if (gelesen instanceof NextResponse) return gelesen;
  const rows = gelesen.rows;

  // Vorhandene Kunden laden → Dubletten überspringen: zuerst über die Kundennummer der Altsoftware
  // (sicher), sonst über den Namen (getrimmt, ohne Groß-/Kleinschreibung)
  let vorhanden = new Set<string>();
  let vorhandenNr = new Set<string>();
  try {
    const res = await fetch(`${url}/rest/v1/customers?select=name,alt_nummer&is_active=eq.true&limit=50000`, { headers: adminHeaders });
    if (res.ok) {
      const bestand = (await res.json()) as { name: string; alt_nummer?: string | null }[];
      vorhanden = new Set(bestand.map((k) => String(k.name || '').trim().toLowerCase()));
      vorhandenNr = new Set(bestand.filter((k) => k.alt_nummer).map((k) => String(k.alt_nummer).trim()));
    } else {
      // Spalte alt_nummer noch nicht angelegt (phase-106 fehlt) → ohne Kundennummer prüfen
      const r2 = await fetch(`${url}/rest/v1/customers?select=name&is_active=eq.true&limit=50000`, { headers: adminHeaders });
      if (r2.ok) vorhanden = new Set(((await r2.json()) as { name: string }[]).map((k) => String(k.name || '').trim().toLowerCase()));
    }
  } catch (e) {
    console.error('customers-Bestand nicht lesbar (Import läuft ohne Dubletten-Check):', e);
  }
  const nummernSpalteDa = vorhandenNr.size > 0 || await spalteAltNummerDa();
  const landSpalteDa = await spalteLandDa();
  const zusatzSpalteDa = await spalteZusatzDa();
  // Kundennummer (phase-kundennummer.sql): die Nummer der Altsoftware wird zur Kundennummer, damit neue Kunden sie fortführen
  const kundennummerSpalteDa = await spalteKundennummerDa();
  const vergebeneNummern = new Set<string>();
  // Wer hält welche Kundennummer? Ein in der App angelegter Kunde (ohne Altsoftware-Nummer) macht Platz, wenn die Altsoftware-Nummer
  // eines importierten Kunden dieselbe ist: die Nummer aus der Altsoftware bleibt erhalten (Vorrang), der App-Kunde bekommt die nächste freie.
  const halter = new Map<string, { id: string; name: string; ausApp: boolean }>();
  if (kundennummerSpalteDa) {
    try {
      let r = await fetch(`${url}/rest/v1/customers?select=id,name,kundennummer${nummernSpalteDa ? ',alt_nummer' : ''}&kundennummer=not.is.null&limit=100000`, { headers: adminHeaders });
      if (!r.ok) r = await fetch(`${url}/rest/v1/customers?select=kundennummer&kundennummer=not.is.null&limit=100000`, { headers: adminHeaders });
      if (r.ok) {
        ((await r.json()) as { id?: string; name?: string; kundennummer: string; alt_nummer?: string | null }[]).forEach((x) => {
          vergebeneNummern.add(x.kundennummer);
          // nur sicher erkennbare App-Kunden: Spalte alt_nummer lesbar und leer
          if (x.id && nummernSpalteDa && 'alt_nummer' in x) halter.set(x.kundennummer, { id: x.id, name: String(x.name || ''), ausApp: !String(x.alt_nummer ?? '').trim() });
        });
      }
    } catch { /* ohne Prüfung */ }
  }
  // Geplante Umnummerierungen: Kundennummer der Altsoftware → bisheriger Halter (App-Kunde), Index des importierten Eintrags
  const umnummern: { nr: string; halter: { id: string; name: string }; eintrag: number; kunde: string; zeile: number; neu?: string }[] = [];

  const fehler: { zeile: number; grund: string }[] = [];
  const hinweise: { zeile: number; text: string }[] = [];
  const eintraege: Record<string, unknown>[] = [];
  const zeilenNr: number[] = [];
  let uebersprungen = 0;

  rows.forEach((roh, i) => {
    const zeile = i + 1;
    const r = (roh || {}) as Record<string, unknown>;
    // Mehrzeilige Namen aus der Altsoftware: eine Zeile, „z.Hd. …“ wird Ansprechpartner
    const bereinigt = bereinigeKundenname(r.name);
    const name = s(bereinigt.name, 200);
    if (!name) {
      fehler.push({ zeile, grund: 'Name fehlt' });
      return;
    }
    const nr = s(r.alt_nummer, 60);
    if (nr && vorhandenNr.has(nr)) { uebersprungen++; return; }
    const nameKey = name.toLowerCase();
    if (vorhanden.has(nameKey)) {
      uebersprungen++;
      if (nr) hinweise.push({ zeile, text: `Name „${name}“ gibt es schon – Kundennummer ${nr} wurde nicht übernommen` });
      return;
    }
    const email = s(r.email, 200);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fehler.push({ zeile, grund: `E-Mail ungültig: ${email}` });
      return;
    }
    const zip = s(r.zip, 10);
    if (zip && !/^\d{4,5}$/.test(zip)) hinweise.push({ zeile, text: `PLZ ungewöhnlich: ${zip}` });
    const landPruef = pruefeLand(r.land);
    if (!landPruef.ok) hinweise.push({ zeile, text: `Land nicht übernommen: ${landPruef.fehler}` });
    const land = landPruef.ok ? landPruef.land : null;
    // Zusatzfelder (phase-203): Mobil, Webseite, Branche, Anrede – nur gefüllte, getrimmt und gekürzt
    const zusatz: Record<string, string> = {};
    for (const [f, max] of [['mobil', 50], ['webseite', 200], ['branche', 100], ['anrede', 60]] as const) {
      const v = s((r as Record<string, unknown>)[f], max)?.replace(/\s+/g, ' ');
      if (v && !/[<>]/.test(v)) zusatz[f] = v;
    }
    vorhanden.add(nameKey); // gegen Dubletten INNERHALB derselben Import-Datei
    const verdraengbar = !!nr && vergebeneNummern.has(nr) && kundennummerSpalteDa && halter.get(nr)?.ausApp === true && !umnummern.some((u) => u.nr === nr);
    const nrFrei = !!nr && (!vergebeneNummern.has(nr) || verdraengbar);
    if (nr && verdraengbar) umnummern.push({ nr, halter: halter.get(nr)!, eintrag: eintraege.length, kunde: name, zeile });
    if (nr && kundennummerSpalteDa && !nrFrei) hinweise.push({ zeile, text: `Die Nummer ${nr} ist als Kundennummer schon vergeben – Kunde „${name}“ bekommt keine Kundennummer aus der Altsoftware (später automatisch).` });
    if (nr) { vorhandenNr.add(nr); vergebeneNummern.add(nr); }
    eintraege.push({
      name,
      contact_person: s(r.contact_person, 200) ?? s(bereinigt.ansprechpartner, 200),
      email,
      phone: s(r.phone, 50),
      street: s(r.street, 200),
      zip,
      city: s(r.city, 100),
      notes: s(r.notes, 2000),
      is_active: true,
      ...(land && landSpalteDa ? { land } : {}),
      ...(zusatzSpalteDa ? zusatz : {}),
      ...(nr && nummernSpalteDa ? { alt_nummer: nr } : {}),
      ...(nr && nummernSpalteDa && kundennummerSpalteDa && nrFrei ? { kundennummer: nr } : {}),
    });
    zeilenNr.push(zeile);
  });
  if (!nummernSpalteDa && rows.some((r) => s((r as Record<string, unknown>).alt_nummer, 60))) {
    hinweise.push({ zeile: 0, text: 'Kundennummern wurden nicht gespeichert: Die Datenbank-Erweiterung phase-106-wechsel-import.sql fehlt noch.' });
  }

  if (!landSpalteDa && rows.some((r) => s((r as Record<string, unknown>).land, 60))) {
    hinweise.push({ zeile: 0, text: 'Das Land wurde nicht gespeichert: Die Datenbank-Erweiterung phase-142-land.sql fehlt noch.' });
  }

  if (!zusatzSpalteDa && rows.some((r) => ['mobil', 'webseite', 'branche', 'anrede'].some((f) => s((r as Record<string, unknown>)[f], 200)))) {
    hinweise.push({ zeile: 0, text: 'Mobil, Webseite, Branche und Anrede wurden nicht gespeichert: Die Datenbank-Erweiterung phase-203-kunden-zusatzfelder.sql fehlt noch.' });
  }

  // Umnummerierung der App-Kunden, deren Nummer die Altsoftware behält. Die neuen Nummern setzen die Zählung fort
  // und kollidieren weder mit vorhandenen noch mit den Nummern dieser Import-Datei.
  if (umnummern.length > 0) {
    const belegt = [...vergebeneNummern, ...eintraege.map((e) => e.kundennummer as string | undefined)];
    const neueNummern = naechsteNummern(belegt, umnummern.length);
    for (let i = 0; i < umnummern.length; i++) {
      const u = umnummern[i];
      const neu = neueNummern[i];
      if (gelesen.trockenlauf) {
        hinweise.push({ zeile: u.zeile, text: `Kundennummer ${u.nr} bleibt bei „${u.kunde}“ (Altsoftware). Der Kunde „${u.halter.name}“ in SCAFFOLD OS bekäme dafür die Nummer ${neu}.` });
        continue;
      }
      let ok = false;
      try {
        const res = await fetch(`${url}/rest/v1/customers?id=eq.${u.halter.id}&kundennummer=eq.${encodeURIComponent(u.nr)}`, { method: 'PATCH', headers: { ...adminHeaders, Prefer: 'return=minimal' }, body: JSON.stringify({ kundennummer: neu }) });
        ok = res.ok;
      } catch { ok = false; }
      if (ok) {
        u.neu = neu;
        vergebeneNummern.add(neu);
        hinweise.push({ zeile: u.zeile, text: `Kundennummer ${u.nr} bleibt bei „${u.kunde}“ (Altsoftware). Der Kunde „${u.halter.name}“ in SCAFFOLD OS hat dafür die neue Nummer ${neu} bekommen.` });
      } else {
        // Nummer nicht freigegeben: der importierte Kunde bekommt sie nicht (sonst gäbe es sie doppelt)
        delete eintraege[u.eintrag].kundennummer;
        hinweise.push({ zeile: u.zeile, text: `Die Nummer ${u.nr} ist als Kundennummer schon vergeben und konnte nicht freigegeben werden – Kunde „${u.kunde}“ bekommt keine Kundennummer aus der Altsoftware.` });
      }
    }
  }

  // Trockenlauf: nur zählen und melden, nichts schreiben
  let importiert = 0;
  const fehlgeschlagen = new Set<number>();
  if (!gelesen.trockenlauf) {
    // Sammel-Einfügen verlangt in PostgREST für alle Zeilen dieselben Felder (PGRST102) → fehlende Felder mit null auffüllen
    const alleFelder = new Set<string>();
    eintraege.forEach((e) => Object.keys(e).forEach((k) => alleFelder.add(k)));
    const gleichfoermig = eintraege.map((e) => Object.fromEntries([...alleFelder].map((k) => [k, e[k] ?? null])));
    for (let von = 0; von < gleichfoermig.length; von += 100) {
      const block = gleichfoermig.slice(von, von + 100);
      try {
        const res = await fetch(`${url}/rest/v1/customers`, {
          method: 'POST',
          headers: { ...adminHeaders, Prefer: 'return=minimal' },
          body: JSON.stringify(block),
        });
        if (!res.ok) {
          const text = await res.text();
          console.error('customers-Import Blockfehler:', res.status, text);
          let grund = 'Datenbank-Fehler beim Einfügen';
          try {
            const msg = String((JSON.parse(text) as { message?: unknown }).message ?? '').slice(0, 120);
            if (msg) grund += `: ${msg}`;
          } catch { /* Antwort ohne JSON */ }
          block.forEach((_, j) => { fehler.push({ zeile: zeilenNr[von + j], grund }); fehlgeschlagen.add(von + j); });
        } else {
          importiert += block.length;
        }
      } catch (e) {
        console.error('customers-Import Fehler:', e);
        block.forEach((_, j) => { fehler.push({ zeile: zeilenNr[von + j], grund: 'Verbindungsfehler' }); fehlgeschlagen.add(von + j); });
      }
    }
    // Wurde der Kunde mit der Altsoftware-Nummer nicht angelegt, bekommt der App-Kunde seine alte Nummer zurück
    for (const u of umnummern) {
      if (!u.neu || !fehlgeschlagen.has(u.eintrag)) continue;
      try {
        const res = await fetch(`${url}/rest/v1/customers?id=eq.${u.halter.id}&kundennummer=eq.${encodeURIComponent(u.neu)}`, { method: 'PATCH', headers: { ...adminHeaders, Prefer: 'return=minimal' }, body: JSON.stringify({ kundennummer: u.nr }) });
        const i = hinweise.findIndex((h) => h.zeile === u.zeile && h.text.includes('neue Nummer'));
        if (res.ok && i >= 0) hinweise[i] = { zeile: u.zeile, text: `Kundennummer ${u.nr}: „${u.kunde}“ wurde nicht angelegt, „${u.halter.name}“ behält die Nummer ${u.nr}.` };
      } catch { /* Hinweis bleibt stehen */ }
    }
  }

  await importProtokollieren({ art: 'kunden', anfrage: gelesen, importiert, uebersprungen, neu: eintraege.length, fehler, hinweise });
  return NextResponse.json({ success: true, trockenlauf: gelesen.trockenlauf, neu: eintraege.length, importiert, uebersprungen, fehler, hinweise });
}

/** Gibt es die Spalte customers.alt_nummer (phase-106)? */
async function spalteAltNummerDa(): Promise<boolean> {
  try {
    const res = await fetch(`${url}/rest/v1/customers?select=alt_nummer&limit=1`, { headers: adminHeaders });
    return res.ok;
  } catch { return false; }
}

/** Gibt es die Spalte customers.land (phase-142)? */
async function spalteLandDa(): Promise<boolean> {
  try {
    const res = await fetch(`${url}/rest/v1/customers?select=land&limit=1`, { headers: adminHeaders });
    return res.ok;
  } catch { return false; }
}

/** Gibt es die Zusatzspalten customers.mobil/webseite/branche/anrede (phase-203)? */
async function spalteZusatzDa(): Promise<boolean> {
  try {
    const res = await fetch(`${url}/rest/v1/customers?select=mobil,webseite,branche,anrede&limit=1`, { headers: adminHeaders });
    return res.ok;
  } catch { return false; }
}

/** Gibt es die Spalte customers.kundennummer (phase-kundennummer)? */
async function spalteKundennummerDa(): Promise<boolean> {
  try {
    const res = await fetch(`${url}/rest/v1/customers?select=kundennummer&limit=1`, { headers: adminHeaders });
    return res.ok;
  } catch { return false; }
}
