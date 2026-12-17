import { NextRequest, NextResponse } from 'next/server';
import { serverErrorResponse, pruefeRolle } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { filterWert } from '@/lib/filter-wert'
import { ABLAGE_MAX_BYTE, UUID, endungVon, pruefeAblage, sauberDateiname } from '@/lib/mail-ablegen'

// ============================================================
// SCAFFOLD OS – E-Mail-Verlauf abrufen (Phase 20)
//
// GET /api/email-log?project_id=... → alle ausgehenden Mails
// (Angebot/Rechnung/Mahnung), die für dieses Projekt protokolliert
// wurden (siehe /api/email – schreibt bei jedem Versand einen
// Eintrag).
//
// WICHTIG: Das ist nur der ausgehende Versand, keine eingehenden
// Antworten des Kunden.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  apikey: key,
  Authorization: `Bearer ${key}`,
};

export async function GET(req: NextRequest) {
  // Mailverlauf enthält Kundenkorrespondenz: nur Büro (wie der Versand, Entscheidung 13.10.)
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rolle.ok) return rolle.response;

  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('project_id');
    // Rechnungs-/Mahn-Mails werden ohne project_id protokolliert (siehe /api/email) –
    // sie sind nur über die Rechnungsnummer auffindbar.
    const rechnungsNummern = (searchParams.get('invoice_numbers') || '')
      .split(',').map((n) => n.trim()).filter((n) => /^[\w.\-\/ ]{1,40}$/.test(n)).slice(0, 200);
    const customerId = searchParams.get('customer_id');
    if (customerId && !/^[0-9a-f-]{36}$/i.test(customerId)) {
      return NextResponse.json({ success: false, error: 'Ungültige customer_id' }, { status: 400 });
    }
    if (!projectId && !customerId && rechnungsNummern.length === 0) {
      return NextResponse.json({ success: false, error: 'project_id, customer_id oder invoice_numbers erforderlich' }, { status: 400 });
    }

    const filter = customerId
      ? `customer_id=eq.${filterWert(customerId)}`
      : projectId
      ? `project_id=eq.${encodeURIComponent(projectId)}`
      : `invoice_number=in.(${encodeURIComponent(rechnungsNummern.map((n) => `"${n}"`).join(','))})`;
    const res = await fetch(
      `${url}/rest/v1/email_log?${filter}&select=*&order=sent_at.desc`,
      { headers }
    );
    if (!res.ok) throw new Error(await res.text());
    const emails = await res.json();

    return NextResponse.json({ success: true, emails });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ------------------------------------------------------------
// Mail ablegen: eine außerhalb der App geschriebene oder empfangene Mail am Projekt festhalten
// (z. B. Anfrage an einen Nachunternehmer aus Outlook).
// POST { project_id, customer_id?, richtung: 'gesendet'|'erhalten', gegenseite?, adresse?, betreff, text?, datum?,
//        dateiName?, dateiBase64? } → { success, id }
// DELETE ?id=… → entfernt NUR abgelegte Mails (die App-Versandprotokolle bleiben unantastbar)
// ------------------------------------------------------------
const fehlerAntwort = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rolle.ok) return rolle.response;
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return fehlerAntwort('Ungültige Anfrage.');
    const pruefung = pruefeAblage(body);
    if (!pruefung.ok) return fehlerAntwort(pruefung.fehler);

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    const b64 = typeof body.dateiBase64 === 'string' ? body.dateiBase64 : '';
    if (b64) {
      const endung = endungVon(String(body.dateiName ?? ''));
      if (!endung) return fehlerAntwort('Dieser Dateityp ist nicht erlaubt (erlaubt: eml, msg, pdf, png, jpg, docx, xlsx, txt).');
      if (b64.length > Math.ceil(ABLAGE_MAX_BYTE * 1.4)) return fehlerAntwort('Die Datei ist zu groß (höchstens 10 MB).');
      const roh = Buffer.from(b64, 'base64');
      if (roh.length === 0 || roh.length > ABLAGE_MAX_BYTE) return fehlerAntwort('Die Datei ist leer oder zu groß (höchstens 10 MB).');
      const pfad = `email-log/${crypto.randomUUID()}.${endung}`;
      const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/octet-stream' },
        body: roh,
      });
      if (!up.ok) throw new Error(`Datei konnte nicht gespeichert werden (${up.status})`);
      attachmentPath = pfad;
      attachmentName = sauberDateiname(String(body.dateiName ?? ''));
    }

    const res = await fetch(`${url}/rest/v1/email_log`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ ...pruefung.zeile, attachment_path: attachmentPath, attachment_name: attachmentName, sent_by: rolle.userId }),
    });
    if (!res.ok) {
      const t = await res.text();
      if (/richtung|gegenseite|text_inhalt|email_log_type_check|violates check/i.test(t)) {
        return fehlerAntwort('Die Datenbank-Erweiterung für „Mail ablegen“ fehlt noch (SQL phase-mail-ablegen.sql im Supabase SQL Editor ausführen).', 409);
      }
      throw new Error(t);
    }
    const zeile = (await res.json())?.[0];
    return NextResponse.json({ success: true, id: zeile?.id });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rolle.ok) return rolle.response;
  try {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!UUID.test(id)) return fehlerAntwort('Ungültige ID.');
    const res = await fetch(`${url}/rest/v1/email_log?id=eq.${filterWert(id)}&type=eq.abgelegt`, {
      method: 'DELETE',
      headers: { ...headers, Prefer: 'return=representation' },
    });
    if (!res.ok) throw new Error(await res.text());
    const weg = await res.json();
    if (!Array.isArray(weg) || weg.length === 0) return fehlerAntwort('Nur abgelegte Mails können entfernt werden.', 404);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
