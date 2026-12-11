import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { leseAlleZeilen } from '@/lib/zeit-validierung';
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand';
import { LAUFENDE_PHASEN, pruefeBetriebsferien, rundmailEmpfaenger, standardTexte, textAlsHtml, type KundeZeile, type ProjektZeile } from '@/lib/betriebsferien';

// ============================================================
// SCAFFOLD OS – Betriebsferien (nur Chef)
// GET   → gespeicherte Betriebsferien, Empfänger der Rundmail (Kunden mit laufenden Aufträgen), Firmenname
// POST  { typ: 'speichern', von, bis, wieder_ab, rundmail_betreff, rundmail_text, abwesenheit_text }
// POST  { typ: 'senden', bestaetigt: true, erneut?: true } → je Kunde eine eigene Mail, Protokoll im Kunden-Reiter E-Mails
// ============================================================

export const maxDuration = 120;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const TABELLE_FEHLT = /betriebsferien|42P01|PGRST205|schema cache/i;
const MELDUNG_TABELLE = 'Die Datenbank-Erweiterung für die Betriebsferien fehlt noch (SQL phase-197-betriebsferien.sql im Supabase SQL Editor ausführen).';
const MAX_EMPFAENGER = 300;

interface Gespeichert { id: string; von: string; bis: string; wieder_ab: string; rundmail_betreff: string; rundmail_text: string; abwesenheit_text: string; versendet_am: string | null; versendet_anzahl: number | null }

async function ladeGespeichert(): Promise<{ zeile: Gespeichert | null; fehlt: boolean }> {
  const r = await fetch(`${url}/rest/v1/betriebsferien?select=*&order=updated_at.desc&limit=1`, { headers });
  if (!r.ok) { const t = await r.text(); if (TABELLE_FEHLT.test(t)) return { zeile: null, fehlt: true }; throw new Error(t); }
  return { zeile: ((await r.json()) as Gespeichert[])[0] ?? null, fehlt: false };
}

async function ladeEmpfaenger() {
  const phasen = LAUFENDE_PHASEN.join(',');
  const projekte = await leseAlleZeilen<ProjektZeile>(`${url}/rest/v1/projects?select=customer_id,dispo_phase&dispo_phase=in.(${phasen})&customer_id=not.is.null&order=id.asc`, headers);
  const kunden = await leseAlleZeilen<KundeZeile>(`${url}/rest/v1/customers?select=id,name,email,is_active&order=id.asc`, headers);
  return rundmailEmpfaenger(kunden, projekte);
}

async function firmenname(): Promise<string> {
  const r = await fetch(`${url}/rest/v1/company_settings?select=company_name&limit=1`, { headers });
  return r.ok ? String((((await r.json()) as { company_name?: string | null }[])[0]?.company_name) ?? '') : '';
}

export async function GET() {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  try {
    const { zeile, fehlt } = await ladeGespeichert();
    if (fehlt) return fehler(MELDUNG_TABELLE, 503);
    const [{ empfaenger, ohneEmail }, firma, versandMoeglich] = await Promise.all([ladeEmpfaenger(), firmenname(), mailVersandMoeglich()]);
    return NextResponse.json({ success: true, betriebsferien: zeile, empfaenger, ohneEmail, firma, versandMoeglich });
  } catch (err) {
    return serverErrorResponse(err, 'betriebsferien/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  let b: Record<string, unknown>;
  try { const x = await req.json(); if (!x || typeof x !== 'object') return fehler('Ungültige Anfrage'); b = x; } catch { return fehler('Ungültige Anfrage'); }
  try {
    if (b.typ === 'vorschlag') {
      const p = pruefeBetriebsferien({ von: b.von, bis: b.bis, wieder_ab: b.wieder_ab, rundmail_betreff: 'x', rundmail_text: 'x' });
      if (!p.ok) return fehler(p.fehler);
      const t = standardTexte({ firma: await firmenname(), von: p.daten.von, bis: p.daten.bis, wiederAb: p.daten.wieder_ab });
      return NextResponse.json({ success: true, ...t });
    }
    if (b.typ === 'speichern') {
      const p = pruefeBetriebsferien(b);
      if (!p.ok) return fehler(p.fehler);
      const { zeile, fehlt } = await ladeGespeichert();
      if (fehlt) return fehler(MELDUNG_TABELLE, 503);
      const aenderung = { ...p.daten, updated_by: rolle.userId, updated_at: new Date().toISOString() };
      // Wurde der Zeitraum geändert, gilt die Rundmail wieder als nicht versendet.
      const neuerZeitraum = !zeile || zeile.von !== p.daten.von || zeile.bis !== p.daten.bis || zeile.wieder_ab !== p.daten.wieder_ab;
      const r = zeile
        ? await fetch(`${url}/rest/v1/betriebsferien?id=eq.${zeile.id}`, { method: 'PATCH', headers, body: JSON.stringify(neuerZeitraum ? { ...aenderung, versendet_am: null, versendet_anzahl: null } : aenderung) })
        : await fetch(`${url}/rest/v1/betriebsferien`, { method: 'POST', headers, body: JSON.stringify(aenderung) });
      if (!r.ok) { const t = await r.text(); if (TABELLE_FEHLT.test(t)) return fehler(MELDUNG_TABELLE, 503); throw new Error(t); }
      return NextResponse.json({ success: true });
    }
    if (b.typ === 'senden') {
      if (b.bestaetigt !== true) return fehler('Bitte den Versand bestätigen.');
      const { zeile, fehlt } = await ladeGespeichert();
      if (fehlt) return fehler(MELDUNG_TABELLE, 503);
      if (!zeile) return fehler('Bitte die Betriebsferien zuerst speichern.');
      if (zeile.versendet_am && b.erneut !== true) return fehler(`Die Rundmail wurde schon am ${new Date(zeile.versendet_am).toLocaleDateString('de-DE')} an ${zeile.versendet_anzahl ?? 0} Kunden gesendet. Zum erneuten Senden bitte ausdrücklich bestätigen.`, 409);
      if (!(await mailVersandMoeglich())) return fehler('Es ist noch kein E-Mail-Versand eingerichtet (Einstellungen → E-Mail).');
      const { empfaenger } = await ladeEmpfaenger();
      if (empfaenger.length === 0) return fehler('Es gibt keine Kunden mit laufenden Aufträgen und E-Mail-Adresse.');
      if (empfaenger.length > MAX_EMPFAENGER) return fehler(`Es sind ${empfaenger.length} Empfänger, erlaubt sind ${MAX_EMPFAENGER} je Versand. Bitte beim Support melden.`);
      const client = await mailClient(process.env.RESEND_API_KEY, 'sonstiges');
      const html = textAlsHtml(zeile.rundmail_text);
      let gesendet = 0; const gescheitert: { name: string; grund: string }[] = [];
      for (const e of empfaenger) {
        try {
          const { error } = await client.emails.send({ from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>', to: [e.email], subject: zeile.rundmail_betreff, html });
          if (error) { gescheitert.push({ name: e.name, grund: error.message }); continue; }
          gesendet++;
          try { await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ type: 'frei', to_email: e.email, subject: zeile.rundmail_betreff, body_html: html, customer_id: e.kundeId, sent_by: rolle.userId }) }); } catch { /* Protokoll optional */ }
        } catch (err) { gescheitert.push({ name: e.name, grund: err instanceof Error ? err.message : 'unbekannter Fehler' }); }
      }
      if (gesendet > 0) await fetch(`${url}/rest/v1/betriebsferien?id=eq.${zeile.id}`, { method: 'PATCH', headers, body: JSON.stringify({ versendet_am: new Date().toISOString(), versendet_anzahl: gesendet }) });
      return NextResponse.json({ success: true, gesendet, gescheitert });
    }
    return fehler('Unbekannter Typ');
  } catch (err) {
    return serverErrorResponse(err, 'betriebsferien/POST');
  }
}
