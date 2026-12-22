import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse, serverErrorResponse, pruefeRolle } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { istGueltigeEmail } from '@/lib/email-verlauf';
import { textZuHtml } from '@/lib/email-kunde';
import { sperreFuerExterneVerwendung, markiereVersandFehler, pruefeProjektnummerImDokument, FEHLVERSAND_NICHT_PROTOKOLLIERT, SperreFehler } from '@/lib/cad/projektnummer-sperre';
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand';
import { ladeMailSignaturHtml, haengeSignaturAn } from '@/lib/mail-signatur'
import { freieAnhaengeAusBody } from '@/lib/mail-anhaenge';

// ============================================================
// SCAFFOLD OS – Neue Mail an einen Kunden (E-Mails-Reiter)
//
// POST /api/kunden/[id]/mail
//   { to, subject, text, invoiceNumber?, pdfBase64?, pdfName?, anhangMailId? }
//   freieAnhaenge = [{ name, content(Base64) }]: beliebige Dateien (bis 10 Stück, zusammen 3 MB; ausführbare Typen gesperrt)
//   anhangMailId = früher versendete Angebots-Mail DIESES Kunden; deren gespeicherte
//   PDF wird erneut angehängt (nur wenn sie damals mitgespeichert wurde).
//
// Die Mail gehört IMMER zu diesem Kunden (email_log.customer_id = [id]).
// Mit invoiceNumber wird eine Rechnung angehängt; geprüft wird, dass
// diese Rechnung wirklich zu DIESEM Kunden gehört (keine Vermischung).
// Versand zurzeit über den Standard-Absender (MAIL_FROM via Resend).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rollenPruefung = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  const auth = { userId: rollenPruefung.userId };
  const { id } = await params;
  let ereignisId: string | null = null;
  let gesendet = false;
  try {
    if (!UUID.test(id)) return NextResponse.json({ success: false, error: 'Ungültige Kunden-ID.' }, { status: 400 });
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey && !(await mailVersandMoeglich())) return NextResponse.json({ success: false, error: 'E-Mail-Versand nicht eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).' }, { status: 503 });

    const body = await req.json();
    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const text = String(body.text || '');
    const invoiceNumber = body.invoiceNumber ? String(body.invoiceNumber) : null;
    const pdfBase64 = body.pdfBase64 ? String(body.pdfBase64) : null;
    const anhangMailId = body.anhangMailId ? String(body.anhangMailId) : null;
    // Angebot zu einem Materialverkauf: PDF ohne Rechnungsnummer (es ist keine Rechnung, deshalb kein Rechnungsbezug)
    const materialAngebot = body.materialAngebot === true;
    // Zusätzliche PDF-Anhänge (Datenblätter) nur beim Angebot zu einem Materialverkauf: höchstens 8 PDF-Dateien, zusammen mit dem Angebot ca. 10 MB
    const zusatz: { filename: string; content: string }[] = [];
    let zusatzFehler: string | null = null;
    if (materialAngebot && Array.isArray(body.zusatzAnhaenge)) {
      if (body.zusatzAnhaenge.length > 8) zusatzFehler = 'Es sind höchstens 8 zusätzliche Anhänge möglich.';
      for (const a of body.zusatzAnhaenge.slice(0, 8)) {
        const name = String(a?.name || '').replace(/[^\w.\- äöüÄÖÜß]/g, '_').slice(0, 100);
        const inhalt = String(a?.content || '');
        if (!/\.pdf$/i.test(name) || !/^[A-Za-z0-9+/=\r\n]+$/.test(inhalt) || inhalt.length < 100) { zusatzFehler = 'Zusätzliche Anhänge müssen PDF-Dateien sein.'; break; }
        zusatz.push({ filename: name, content: inhalt.replace(/\s+/g, '') });
      }
      if (!zusatzFehler && (pdfBase64 ? pdfBase64.length : 0) + zusatz.reduce((s, z) => s + z.content.length, 0) > 14_000_000) zusatzFehler = 'Die Anhänge sind zusammen zu groß (max. ca. 10 MB).';
    }
    const freie = freieAnhaengeAusBody(body.freieAnhaenge);
    const pdfName = String(body.pdfName || 'Anhang.pdf').replace(/[^\w.\- äöüÄÖÜß]/g, '_').slice(0, 100);

    if (!freie.ok) return NextResponse.json({ success: false, error: freie.fehler }, { status: 400 });
    if (zusatzFehler) return NextResponse.json({ success: false, error: zusatzFehler }, { status: 400 });
    if (!istGueltigeEmail(to)) return NextResponse.json({ success: false, error: 'Bitte eine gültige Empfänger-Adresse angeben.' }, { status: 400 });
    if (!subject || subject.length > 200) return NextResponse.json({ success: false, error: 'Betreff fehlt oder ist zu lang (max. 200 Zeichen).' }, { status: 400 });
    if (!text.trim() || text.length > 20000) return NextResponse.json({ success: false, error: 'Nachricht fehlt oder ist zu lang.' }, { status: 400 });
    if (pdfBase64 && pdfBase64.length > 14_000_000) return NextResponse.json({ success: false, error: 'Der Anhang ist zu groß (max. ca. 10 MB).' }, { status: 413 });
    if (pdfBase64 && !invoiceNumber && !materialAngebot) return NextResponse.json({ success: false, error: 'Anhang ohne Rechnungsnummer nicht erlaubt.' }, { status: 400 });
    if (anhangMailId && (invoiceNumber || pdfBase64)) return NextResponse.json({ success: false, error: 'Bitte nur einen Anhang wählen.' }, { status: 400 });
    if (anhangMailId && !UUID.test(anhangMailId)) return NextResponse.json({ success: false, error: 'Ungültige Angebots-Mail.' }, { status: 400 });

    // Kunde muss existieren
    const kRes = await fetch(`${url}/rest/v1/customers?id=eq.${id}&select=id,name`, { headers });
    if (!kRes.ok) throw new Error(await kRes.text());
    const kunde = (await kRes.json())?.[0];
    if (!kunde) return NextResponse.json({ success: false, error: 'Kunde nicht gefunden.' }, { status: 404 });

    // Rechnung muss zu DIESEM Kunden gehören (direkt oder über ihr Projekt)
    let rechnungProjektId: string | null = null;
    if (invoiceNumber) {
      const iRes = await fetch(`${url}/rest/v1/invoices?invoice_number=eq.${encodeURIComponent(invoiceNumber)}&select=customer_id,project_id`, { headers });
      if (!iRes.ok) throw new Error(await iRes.text());
      const inv = (await iRes.json())?.[0];
      if (!inv) return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 });
      rechnungProjektId = inv.project_id || null;
      let gehoert = inv.customer_id === id;
      if (!gehoert && inv.project_id) {
        const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${inv.project_id}&select=customer_id`, { headers });
        if (pRes.ok) gehoert = (await pRes.json())?.[0]?.customer_id === id;
      }
      if (!gehoert) return NextResponse.json({ success: false, error: 'Diese Rechnung gehört nicht zu diesem Kunden.' }, { status: 403 });
    }

    // Früheres Angebot: Mail muss zu DIESEM Kunden gehören und eine gespeicherte PDF haben
    let altAngebot: { project_id: string | null; attachment_path: string; attachment_name: string | null } | null = null;
    let altPdfBase64: string | null = null;
    if (anhangMailId) {
      const mRes = await fetch(`${url}/rest/v1/email_log?id=eq.${anhangMailId}&select=customer_id,project_id,type,attachment_path,attachment_name`, { headers });
      if (!mRes.ok) throw new Error(await mRes.text());
      const m = (await mRes.json())?.[0];
      if (!m || m.type !== 'angebot') return NextResponse.json({ success: false, error: 'Angebots-Mail nicht gefunden.' }, { status: 404 });
      if (!m.attachment_path) return NextResponse.json({ success: false, error: 'Bei diesem Angebot wurde die PDF nicht gespeichert. Bitte das Angebot neu aus dem Aufmaß versenden.' }, { status: 409 });
      let gehoert = m.customer_id === id;
      if (!gehoert && m.project_id) {
        const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${m.project_id}&select=customer_id`, { headers });
        if (pRes.ok) gehoert = (await pRes.json())?.[0]?.customer_id === id;
      }
      if (!gehoert) return NextResponse.json({ success: false, error: 'Dieses Angebot gehört nicht zu diesem Kunden.' }, { status: 403 });
      const pdfRes = await fetch(`${url}/storage/v1/object/project-media/${m.attachment_path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (!pdfRes.ok) return NextResponse.json({ success: false, error: 'Die gespeicherte PDF konnte nicht geladen werden.' }, { status: 502 });
      altPdfBase64 = Buffer.from(await pdfRes.arrayBuffer()).toString('base64');
      altAngebot = { project_id: m.project_id || null, attachment_path: m.attachment_path, attachment_name: m.attachment_name || null };
    }

    const from = process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>';
    // Datenblätter aus der Ablage als Download-Links (nur eigene Datenblatt-Adressen, nur beim Materialangebot)
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const blattBasis = `${url}/storage/v1/object/public/datenblaetter/`;
    const blattLinks = materialAngebot && Array.isArray(body.datenblattLinks)
      ? body.datenblattLinks.slice(0, 20).map((l: { name?: unknown; url?: unknown }) => ({ name: String(l?.name ?? '').slice(0, 200), url: String(l?.url ?? '') }))
          .filter((l: { name: string; url: string }) => l.name && l.url.startsWith(blattBasis) && /^[A-Za-z0-9_\-./]+$/.test(l.url.slice(blattBasis.length)) && !l.url.includes('..'))
      : [];
    const linkTitel = body.datenblattTitel === 'anleitung' ? 'Aufbau- und Verwendungsanleitung zum Download:' : 'Datenblätter zum Download:';
    const blattHtml = blattLinks.length
      ? `<p style="margin-top:16px"><strong>${linkTitel}</strong></p><ul>${blattLinks.map((l: { name: string; url: string }) => `<li><a href="${esc(l.url)}">${esc(l.name)}</a></li>`).join('')}</ul>`
      : '';
    const htmlBody = haengeSignaturAn(`
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #f59e0b;">SCAFFOLD OS</h2>
        ${textZuHtml(text)}
        ${blattHtml}
      </div>`, await ladeMailSignaturHtml());
    const hauptAnhang = pdfBase64
      ? [{ filename: pdfName, content: pdfBase64 }, ...zusatz]
      : altPdfBase64 && altAngebot
      ? [{ filename: altAngebot.attachment_name || 'Angebot.pdf', content: altPdfBase64 }]
      : [];
    const alleAnhaenge = [...hauptAnhang, ...freie.anhaenge];
    const attachments = alleAnhaenge.length ? alleAnhaenge : undefined;
    const freieNamenHtml = freie.anhaenge.length ? `<p style="font-size:12px;color:#666">Weitere Anhänge: ${freie.anhaenge.map((a) => esc(a.filename)).join(', ')}</p>` : '';

    // Projektnummer sperren, bevor die Rechnung hinausgeht – nur wenn sie im angehängten Dokument steht (`projektnummer` = die gedruckte Nummer)
    const nummerImDokument = invoiceNumber && pdfBase64 && typeof body.projektnummer === 'string' && body.projektnummer.trim() ? body.projektnummer.trim().slice(0, 40) : null;
    try {
      if (invoiceNumber && pdfBase64) await pruefeProjektnummerImDokument(rechnungProjektId, nummerImDokument);
      ereignisId = await sperreFuerExterneVerwendung({ projectId: rechnungProjektId, typ: 'rechnung', dokumentId: invoiceNumber, userId: auth.userId, projektnummer: nummerImDokument });
    } catch (e) {
      if (e instanceof SperreFehler) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
      throw e;
    }

    const resend = await mailClient(apiKey, invoiceNumber ? 'rechnung' : altAngebot || body.zweck === 'angebot' ? 'angebot' : 'sonstiges', body.absender_id);
    const { data, error } = await resend.emails.send({ from, to: [to], subject, html: htmlBody, attachments });
    if (error) throw new Error(error.message);
    gesendet = true;

    // Protokoll – Fehler hier machen den erfolgreichen Versand nicht rückgängig
    let protokolliert = true;
    try {
      let attachmentPath: string | null = null;
      let attachmentName: string | null = null;
      if (pdfBase64) {
        try {
          const path = `email-log/${crypto.randomUUID()}.pdf`;
          const up = await fetch(`${url}/storage/v1/object/project-media/${path}`, {
            method: 'POST',
            headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' },
            body: Buffer.from(pdfBase64, 'base64'),
          });
          if (up.ok) { attachmentPath = path; attachmentName = pdfName; }
        } catch { /* Anhang nicht gespeichert – Protokoll trotzdem */ }
      }
      const logRes = await fetch(`${url}/rest/v1/email_log`, {
        method: 'POST', headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          customer_id: id, sent_by: auth.userId, sent_from: from,
          project_id: altAngebot ? altAngebot.project_id : null, invoice_number: invoiceNumber,
          type: altAngebot ? 'angebot' : invoiceNumber ? 'rechnung' : 'frei',
          to_email: to, subject, resend_id: data?.id || null,
          body_html: htmlBody + freieNamenHtml,
          attachment_path: altAngebot ? altAngebot.attachment_path : attachmentPath,
          attachment_name: altAngebot ? altAngebot.attachment_name : attachmentName,
        }),
      });
      if (!logRes.ok) { protokolliert = false; console.error('[Kunden-Mail] Protokoll:', await logRes.text()); }
    } catch (logErr) {
      protokolliert = false;
      console.error('[Kunden-Mail] Protokollierung fehlgeschlagen:', logErr);
    }

    return NextResponse.json({ success: true, id: data?.id, protokolliert });
  } catch (err: any) {
    if (ereignisId && !gesendet && !(await markiereVersandFehler(ereignisId, err?.message || 'Versand fehlgeschlagen'))) {
      return NextResponse.json({ success: false, error: 'Der Versand ist fehlgeschlagen.' + FEHLVERSAND_NICHT_PROTOKOLLIERT }, { status: 500 });
    }
    console.error('[Kunden-Mail] Fehler:', err);
    return serverErrorResponse(err);
  }
}
