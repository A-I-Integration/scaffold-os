import { NextRequest, NextResponse } from 'next/server';
import { pruefeCronAufruf } from '@/lib/cron-auth';
import { faelligeErinnerung, markiereErinnerung, erinnerungText, aufgabeLink, type ErinnerungStufe } from '@/lib/aufgaben';
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand';

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an fällige und überfällige Aufgaben
// Täglich. Eine E-Mail je zuständiger Person (profiles.email) mit allen ihren Aufgaben.
// Stufen: am Fälligkeitstag, einmalig bei Überfälligkeit und einmalig, wenn eine Aufgabe drei Tage nach dem Anlegen noch offen ist.
// Als gesendet wird erst nach erfolgreichem Versand markiert. Absender: das Postfach für „Alles andere“ (E-Mail → Versand), sonst der Systemversand.
// ============================================================

export const maxDuration = 60;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req);
  if (cronFehler) return cronFehler;
  const ergebnis = { faellig: 0, mails: 0, grund: '' };
  try {
    const heute = heuteIso();
    const r = await fetch(`${url}/rest/v1/aufgaben?erledigt=eq.false&zugewiesen_an=not.is.null&select=id,titel,faellig,bezug_label,zugewiesen_an,erledigt,erinnerungen,created_at&limit=2000`, { headers });
    if (!r.ok) { ergebnis.grund = 'Tabelle oder Spalte fehlt (phase-aufgaben.sql)'; return NextResponse.json({ success: true, ...ergebnis }); }
    const faellig = ((await r.json()) as any[]).map((a) => ({ a, stufe: faelligeErinnerung(a, heute) })).filter((f): f is { a: any; stufe: ErinnerungStufe } => f.stufe !== null);
    ergebnis.faellig = faellig.length;
    if (faellig.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }); }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey && !(await mailVersandMoeglich())) { ergebnis.grund = 'Kein E-Mail-Versand eingerichtet'; return NextResponse.json({ success: true, ...ergebnis }); }
    const ids = [...new Set(faellig.map((f) => f.a.zugewiesen_an as string))];
    const pr = await fetch(`${url}/rest/v1/profiles?id=in.(${ids.join(',')})&select=id,email,full_name`, { headers });
    const profile = new Map<string, any>(pr.ok ? ((await pr.json()) as any[]).map((p) => [p.id, p]) : []);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app';
    const resend = await mailClient(apiKey, 'sonstiges');

    for (const id of ids) {
      const eigene = faellig.filter((f) => f.a.zugewiesen_an === id);
      const mail = profile.get(id)?.email as string | undefined;
      if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) continue;
      const zeilen = eigene.map(({ a, stufe }) => `<li><a href="${esc(aufgabeLink(appUrl, a.id))}"><strong>${esc(a.titel)}</strong></a>${a.bezug_label ? ` · ${esc(a.bezug_label)}` : ''} – ${esc(erinnerungText(stufe, a))}</li>`).join('');
      const { error } = await resend.emails.send({
        from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
        to: [mail],
        subject: eigene.every((f) => f.stufe === 'offen3') ? `Aufgaben: ${eigene.length} noch offen` : `Aufgaben: ${eigene.length} fällig, überfällig oder noch offen`,
        html: `<p>${eigene.length === 1 ? 'Diese Aufgabe wartet' : 'Diese Aufgaben warten'} noch auf dich:</p><ul>${zeilen}</ul><p><a href="${appUrl}/aufgaben">Aufgaben öffnen</a></p>`,
      });
      if (error) { ergebnis.grund = `Versand fehlgeschlagen: ${error.message}`; continue; }
      for (const { a, stufe } of eigene) {
        await fetch(`${url}/rest/v1/aufgaben?id=eq.${a.id}`, { method: 'PATCH', headers, body: JSON.stringify({ erinnerungen: markiereErinnerung(a.erinnerungen, stufe, heute) }) });
      }
      ergebnis.mails += 1;
    }
    return NextResponse.json({ success: true, ...ergebnis });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message, ...ergebnis }, { status: 500 });
  }
}
