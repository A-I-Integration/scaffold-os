import { NextRequest, NextResponse } from 'next/server';
import { pruefeCronAufruf } from '@/lib/cron-auth';
import { faelligeErinnerung, markiereErinnerung } from '@/lib/aufgaben';

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an fällige und überfällige Aufgaben
// Täglich. Eine E-Mail je zuständiger Person (profiles.email) mit allen ihren Aufgaben.
// Stufen: am Fälligkeitstag und einmalig bei Überfälligkeit. Als gesendet wird erst nach erfolgreichem Versand markiert.
// ============================================================

export const maxDuration = 60;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const deutsch = (iso: string) => iso.split('-').reverse().join('.');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req);
  if (cronFehler) return cronFehler;
  const ergebnis = { faellig: 0, mails: 0, grund: '' };
  try {
    const heute = heuteIso();
    const r = await fetch(`${url}/rest/v1/aufgaben?erledigt=eq.false&faellig=lte.${heute}&zugewiesen_an=not.is.null&select=id,titel,faellig,bezug_label,zugewiesen_an,erledigt,erinnerungen&limit=1000`, { headers });
    if (!r.ok) { ergebnis.grund = 'Tabelle oder Spalte fehlt (phase-aufgaben.sql)'; return NextResponse.json({ success: true, ...ergebnis }); }
    const faellig = ((await r.json()) as any[]).map((a) => ({ a, stufe: faelligeErinnerung(a, heute) })).filter((f): f is { a: any; stufe: 'heute' | 'ueberfaellig' } => f.stufe !== null);
    ergebnis.faellig = faellig.length;
    if (faellig.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }); }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) { ergebnis.grund = 'RESEND_API_KEY nicht konfiguriert'; return NextResponse.json({ success: true, ...ergebnis }); }
    const ids = [...new Set(faellig.map((f) => f.a.zugewiesen_an as string))];
    const pr = await fetch(`${url}/rest/v1/profiles?id=in.(${ids.join(',')})&select=id,email,full_name`, { headers });
    const profile = new Map<string, any>(pr.ok ? ((await pr.json()) as any[]).map((p) => [p.id, p]) : []);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app';
    const { Resend } = await import('resend');
    const resend = new Resend(apiKey);

    for (const id of ids) {
      const eigene = faellig.filter((f) => f.a.zugewiesen_an === id);
      const mail = profile.get(id)?.email as string | undefined;
      if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) continue;
      const zeilen = eigene.map(({ a, stufe }) => `<li><strong>${esc(a.titel)}</strong>${a.bezug_label ? ` · ${esc(a.bezug_label)}` : ''} – ${stufe === 'heute' ? 'heute fällig' : `überfällig seit ${deutsch(a.faellig)}`}</li>`).join('');
      const { error } = await resend.emails.send({
        from: 'SCAFFOLD OS <onboarding@resend.dev>',
        to: mail,
        subject: `Aufgaben: ${eigene.length} fällig oder überfällig`,
        html: `<p>Für Sie ${eigene.length === 1 ? 'ist eine Aufgabe' : 'sind Aufgaben'} fällig:</p><ul>${zeilen}</ul><p><a href="${appUrl}/aufgaben">Aufgaben öffnen</a></p>`,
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
