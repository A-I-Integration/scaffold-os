import { ladeMailSignaturHtml } from '@/lib/mail-signatur'
import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse, serverErrorResponse, pruefeRolle } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { sichereAngebotToken } from '@/lib/angebot-link';
import { protokolliereVersand, type VersandProtokollEingabe } from '@/lib/versand-protokoll';
import { sperreFuerExterneVerwendung, markiereVersandFehler, pruefeProjektnummerImDokument, projektIdZuRechnung, FEHLVERSAND_NICHT_PROTOKOLLIERT, SperreFehler } from '@/lib/cad/projektnummer-sperre';
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand';
import { ladeProjektAnlagen } from '@/lib/projekt-anlage';
import { bewertePdfVersandFuerRechnung } from '@/lib/e-rechnung-pflicht-server';
import { pdfErlaubt } from '@/lib/e-rechnung-pflicht';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export async function POST(req: Request) {
  const rollenPruefung = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  const auth = { userId: rollenPruefung.userId };
  let ereignisId: string | null = null;
  let gesendet = false;
  // Versandprotokoll (Faktura F4): gilt für Rechnungen und Mahnungen; gefüllt, sobald die Anfrage gelesen und geprüft ist
  let protokollKontext: Omit<VersandProtokollEingabe, 'status' | 'error' | 'resendId' | 'subject' | 'attachmentName'> | null = null;
  let protokollBetreff = '';
  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey && !(await mailVersandMoeglich())) {
      return NextResponse.json({ 
        success: false, 
        error: 'RESEND_API_KEY nicht konfiguriert. E-Mail-Versand deaktiviert.' 
      }, { status: 503 });
    }

    const { to, projectName, projectId, pdfBase64, customerName, type, invoiceNumber, grossAmount, dueDate, projektnummer, format, xmlBase64, vorabFehler, absender_id, pdfZustimmung } = await req.json();
    if (!to || !projectName) {
      return NextResponse.json({ error: 'Empfänger und Projektname erforderlich' }, { status: 400 });
    }
    // NEU (Prio-2-Sprint): type 'rechnung'/'mahnung' braucht keine Projekt-ID
    const mailType = type === 'rechnung' || type === 'mahnung' ? type : 'angebot';
    if (mailType === 'angebot' && !projectId) {
      return NextResponse.json({ error: 'Projekt-ID erforderlich' }, { status: 400 });
    }

    if (mailType !== 'angebot' && invoiceNumber) {
      protokollKontext = { invoiceNumber: String(invoiceNumber), kind: mailType, to: String(to), format: format === 'zugferd' || format === 'pdf' || format === 'xrechnung' ? format : null, pdfBase64: format === 'xrechnung' && typeof xmlBase64 === 'string' ? xmlBase64 : typeof pdfBase64 === 'string' ? pdfBase64 : null, sentBy: auth.userId ?? null };
    }

    // F5: Anhang konnte schon im Browser nicht erzeugt werden (E-Rechnung strikt): nur protokollieren, nichts versenden
    if (typeof vorabFehler === 'string' && vorabFehler && protokollKontext) {
      await protokolliereVersand({ ...protokollKontext, status: 'fehlgeschlagen', error: vorabFehler });
      return NextResponse.json({ success: false, error: vorabFehler }, { status: 422 });
    }

    // E-Rechnung: „nur PDF“ ist an inländische Geschäftskunden je nach Jahr und Betrieb gesperrt oder nur mit Zustimmung des Kunden erlaubt (UStG § 27 Abs. 38)
    if (mailType === 'rechnung' && format === 'pdf') {
      const pflicht = await bewertePdfVersandFuerRechnung(invoiceNumber ? String(invoiceNumber) : null);
      if (!pdfErlaubt(pflicht, pdfZustimmung === true || !!pflicht.zustimmungAm)) {
        const text = pflicht.fall === 'zustimmung' ? 'Für den Versand als PDF ist die Zustimmung des Kunden nötig. ' + pflicht.text : pflicht.text;
        if (protokollKontext) await protokolliereVersand({ ...protokollKontext, status: 'fehlgeschlagen', error: text });
        return NextResponse.json({ success: false, error: text + ' Es wurde nichts versendet.' }, { status: 422 });
      }
    }

    // Anlagen zum Angebot (z. B. Fremdangebote): vor der Sperre lesen, damit eine unlesbare Anlage keine Projektnummer verbraucht
    let anlagen: { filename: string; content: string }[] = [];
    if (mailType === 'angebot' && projectId) {
      const geladen = await ladeProjektAnlagen(String(projectId));
      if (!geladen.ok) return NextResponse.json({ success: false, error: geladen.fehler }, { status: 502 });
      anlagen = geladen.anlagen;
    }

    // Projektnummer sperren, BEVOR etwas das Haus verlässt – aber nur, wenn sie im Dokument steht (`projektnummer` = die gedruckte Nummer).
    // Schlägt das fehl oder ist die Nummer veraltet, wird nicht versendet.
    const nummerImDokument = typeof projektnummer === 'string' && projektnummer.trim() ? projektnummer.trim().slice(0, 40) : null;
    try {
      const sperrProjekt = mailType === 'angebot' ? (projectId || null) : (invoiceNumber ? await projektIdZuRechnung(String(invoiceNumber)) : null);
      await pruefeProjektnummerImDokument(sperrProjekt, nummerImDokument);
      ereignisId = await sperreFuerExterneVerwendung({ projectId: sperrProjekt, typ: mailType === 'angebot' ? 'angebot' : mailType, dokumentId: mailType === 'angebot' ? (projectId || null) : (invoiceNumber || null), userId: auth.userId, projektnummer: nummerImDokument });
    } catch (e) {
      if (e instanceof SperreFehler) {
        // Auch ein durch die Sperre verhinderter Versand gehört ins Protokoll (nichts verlässt das Haus, aber der Versuch war da)
        if (protokollKontext) await protokolliereVersand({ ...protokollKontext, status: 'fehlgeschlagen', error: e.message });
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }

    // Absender laut Versand-Zuordnung (E-Mail → Versand): Rechnungen/Mahnungen bzw. Angebote
    const resend = await mailClient(apiKey, mailType === 'angebot' ? 'angebot' : 'rechnung', absender_id);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app';

    // NEU (Phase 33): Fern-Annahme-Link statt der geschützten internen Seite –
    // Kunde bekommt einen unerratbaren Token, keine interne Projekt-ID im Link,
    // und braucht keinen eigenen Login mehr, um das Angebot zu sehen/anzunehmen.
    let projectUrl = `${appUrl}/aufmass/schritt6?id=${projectId}`;
    if (mailType === 'angebot' && projectId) {
      try {
        const token = await sichereAngebotToken(projectId);
        if (token) projectUrl = `${appUrl}/angebot/${token}`;
      } catch { /* Fällt zurück auf die interne Seite, falls Token-Erzeugung fehlschlägt */ }
    }

    const attachments = [];
    if (pdfBase64) {
      const base64Data = pdfBase64.split(',')[1] || pdfBase64;
      const fname =
        mailType === 'rechnung' ? `Rechnung_${(invoiceNumber || projectName).replace(/\s+/g, '_')}.pdf` :
        mailType === 'mahnung' ? `Mahnung_${(invoiceNumber || projectName).replace(/\s+/g, '_')}.pdf` :
        `Angebot_${projectName.replace(/\s+/g, '_')}.pdf`;
      const istXr = mailType === 'rechnung' && format === 'xrechnung' && typeof xmlBase64 === 'string' && xmlBase64;
      if (istXr) {
        // XRechnung: die XML ist die Rechnung (zuerst), die PDF liegt als Lesekopie dabei
        attachments.push({ filename: `Rechnung_${String(invoiceNumber || projectName).replace(/\s+/g, '_')}_xrechnung.xml`, content: xmlBase64 });
        attachments.push({ filename: fname.replace(/\.pdf$/, '_Lesekopie.pdf'), content: base64Data });
      } else {
        attachments.push({ filename: fname, content: base64Data });
      }
    }
    attachments.push(...anlagen);

    // NEU (Prio-2-Sprint): Inhalte je Typ
    const fmtEur = (n: number) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    let subject = `Ihr Angebot: ${projectName}`;
    let innerHtml = `
          <p>Hallo ${customerName || 'Kunde'},</p>
          <p>vielen Dank für Ihr Interesse. Ihr persönliches Angebot für <strong>${projectName}</strong> ist fertig.</p>
          <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0;"><strong>Projekt:</strong> ${projectName}</p>
            ${nummerImDokument ? `<p style="margin: 8px 0 0;"><strong>Projektnummer:</strong> ${esc(nummerImDokument)}</p>` : ''}
            <p style="margin: 8px 0 0;"><strong>Projekt-ID:</strong> ${projectId}</p>
          </div>
          <p>Das Angebot finden Sie im Anhang dieser E-Mail${anlagen.length === 1 ? ', ebenso eine weitere Anlage dazu' : anlagen.length > 1 ? ', ebenso weitere Anlagen dazu' : ''}. Sie können es auch online einsehen:</p>
          <a href="${projectUrl}" style="display: inline-block; background: #f59e0b; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 10px 0;">Angebot online ansehen</a>`;

    if (mailType === 'rechnung') {
      subject = `Ihre Rechnung ${invoiceNumber || ''} – ${projectName}`;
      protokollBetreff = subject;
      innerHtml = `
          <p>Hallo ${customerName || 'Kunde'},</p>
          <p>anbei erhalten Sie Ihre Rechnung für <strong>${projectName}</strong>.</p>
          <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0;"><strong>Rechnungsnummer:</strong> ${invoiceNumber || '-'}</p>
            ${nummerImDokument ? `<p style="margin: 8px 0 0;"><strong>Projektnummer:</strong> ${esc(nummerImDokument)}</p>` : ''}
            ${grossAmount != null ? `<p style="margin: 8px 0 0;"><strong>Betrag:</strong> ${fmtEur(grossAmount)} €</p>` : ''}
            ${dueDate ? `<p style="margin: 8px 0 0;"><strong>Zahlbar bis:</strong> ${dueDate}</p>` : ''}
          </div>
          <p>Die Rechnung finden Sie im Anhang dieser E-Mail.</p>`;
    } else if (mailType === 'mahnung') {
      subject = `Zahlungserinnerung zu Rechnung ${invoiceNumber || ''} – ${projectName}`;
      protokollBetreff = subject;
      innerHtml = `
          <p>Hallo ${customerName || 'Kunde'},</p>
          <p>trotz Fälligkeit konnten wir für die Rechnung <strong>${invoiceNumber || '-'}</strong> (${projectName}) noch keinen Zahlungseingang feststellen.</p>
          <div style="background: #fef2f2; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0;"><strong>Rechnungsnummer:</strong> ${invoiceNumber || '-'}</p>
            ${nummerImDokument ? `<p style="margin: 8px 0 0;"><strong>Projektnummer:</strong> ${esc(nummerImDokument)}</p>` : ''}
            ${grossAmount != null ? `<p style="margin: 8px 0 0;"><strong>Offener Betrag:</strong> ${fmtEur(grossAmount)} €</p>` : ''}
          </div>
          <p>Wir bitten um Ausgleich des Betrags innerhalb von 7 Tagen. Die Mahnung finden Sie im Anhang.</p>`;
    }

    // Phase 18: Öffnungs-Pixel (1×1, unsichtbar). Referenz: Projekt-ID
    // bei Angeboten, Rechnungsnummer bei Rechnungen/Mahnungen.
    const trackRef = mailType === 'angebot' ? projectId : (invoiceNumber || projectName);
    const pixel = `<img src="${appUrl}/api/track/open?typ=${mailType}&ref=${encodeURIComponent(trackRef)}" width="1" height="1" alt="" style="display:none" />`;

    const signaturHtml = await ladeMailSignaturHtml();
    const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #f59e0b;">SCAFFOLD OS</h2>
          ${innerHtml}
          ${signaturHtml}
          <p style="color: #64748b; font-size: 12px; margin-top: 30px;">
            Diese E-Mail wurde automatisch von SCAFFOLD OS versendet.<br>
            Bei Fragen antworten Sie einfach auf diese E-Mail.
          </p>
          ${pixel}
        </div>
      `;

    const { data, error } = await resend.emails.send({
      // MAIL_FROM wie in lib/notify.ts (Standard unverändert: Resend-Testabsender)
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [to],
      subject,
      html: htmlBody,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    if (error) throw new Error(error.message);
    gesendet = true;

    // Phase 20: Versand protokollieren – Fehler hier dürfen den
    // erfolgreichen Versand nicht rückwirkend als fehlgeschlagen melden.
    // Phase 97: zusätzlich Inhalt + Anhang speichern (Ansehen / erneut senden).
    try {
      const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
      const logHeaders = {
        'Content-Type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: 'return=minimal',
      };
      // Anhang im Bucket "project-media" ablegen (best effort)
      let attachmentPath: string | null = null;
      let attachmentName: string | null = null;
      if (attachments.length > 0) {
        try {
          const path = `email-log/${crypto.randomUUID()}.pdf`;
          const up = await fetch(`${supaUrl}/storage/v1/object/project-media/${path}`, {
            method: 'POST',
            headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/pdf' },
            body: Buffer.from((attachments.find((a) => a.filename.endsWith('.pdf')) || attachments[0]).content, 'base64'),
          });
          if (up.ok) { attachmentPath = path; attachmentName = (attachments.find((a) => a.filename.endsWith('.pdf')) || attachments[0]).filename; }
        } catch { /* Anhang nicht gespeichert – Protokoll trotzdem */ }
      }
      const basis = {
        project_id: mailType === 'angebot' ? (projectId || null) : null,
        invoice_number: invoiceNumber || null,
        type: mailType,
        to_email: to,
        subject,
        resend_id: data?.id || null,
      };
      // Phase 99: Mail dem Kunden zuordnen – nur wo eindeutig (Projekt bzw. Rechnungsnummer).
      let customerId: string | null = null;
      try {
        if (projectId) {
          const pr = await fetch(`${supaUrl}/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}&select=customer_id`, { headers: logHeaders });
          if (pr.ok) customerId = (await pr.json())?.[0]?.customer_id || null;
        }
        if (!customerId && invoiceNumber) {
          const ir = await fetch(`${supaUrl}/rest/v1/invoices?invoice_number=eq.${encodeURIComponent(invoiceNumber)}&select=customer_id`, { headers: logHeaders });
          if (ir.ok) customerId = (await ir.json())?.[0]?.customer_id || null;
        }
      } catch { /* Zuordnung optional */ }
      let logRes = await fetch(`${supaUrl}/rest/v1/email_log`, {
        method: 'POST', headers: logHeaders,
        body: JSON.stringify({
          ...basis, body_html: htmlBody, attachment_path: attachmentPath, attachment_name: attachmentName,
          customer_id: customerId, sent_by: auth.userId, sent_from: process.env.MAIL_FROM || null,
        }),
      });
      // Phase-99-Spalten evtl. noch nicht da → ohne sie versuchen (Phase 97)
      if (!logRes.ok) {
        logRes = await fetch(`${supaUrl}/rest/v1/email_log`, {
          method: 'POST', headers: logHeaders,
          body: JSON.stringify({ ...basis, body_html: htmlBody, attachment_path: attachmentPath, attachment_name: attachmentName }),
        });
      }
      // Spalten aus Phase 97 evtl. noch nicht angelegt → altes Protokoll-Format
      if (!logRes.ok) {
        logRes = await fetch(`${supaUrl}/rest/v1/email_log`, { method: 'POST', headers: logHeaders, body: JSON.stringify(basis) });
      }
    } catch (logErr) {
      console.error('[Email API] Protokollierung fehlgeschlagen (ignoriert):', logErr);
    }

    if (protokollKontext) await protokolliereVersand({ ...protokollKontext, subject, status: 'versendet', resendId: data?.id ?? null, attachmentName: attachments[0]?.filename ?? null });

    return NextResponse.json({ success: true, id: data?.id });
  } catch (err: any) {
    // Fehlgeschlagener Versand ins Protokoll (nie bei bereits gesendeter Mail: dort hat nur das Protokollieren gehakt)
    if (protokollKontext && !gesendet) await protokolliereVersand({ ...protokollKontext, subject: protokollBetreff, status: 'fehlgeschlagen', error: err?.message || 'Versand fehlgeschlagen' });
    // Nach erfolgter Sperre, aber ohne Versand: als fehlgeschlagener Versand festhalten (die Sperre bleibt)
    // Ist die Projektnummer schon gesperrt, aber der Fehlversand nicht protokollierbar, muss das sichtbar werden (kein stiller Zustand)
    if (ereignisId && !gesendet && !(await markiereVersandFehler(ereignisId, err?.message || 'Versand fehlgeschlagen'))) {
      return NextResponse.json({ success: false, error: 'Der Versand ist fehlgeschlagen.' + FEHLVERSAND_NICHT_PROTOKOLLIERT }, { status: 500 });
    }
    console.error('[Email API] Fehler:', err);
    return serverErrorResponse(err);
  }
}