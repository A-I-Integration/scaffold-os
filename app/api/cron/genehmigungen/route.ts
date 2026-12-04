import { NextRequest, NextResponse } from 'next/server';
import { pruefeCronAufruf } from '@/lib/cron-auth';
import { faelligeStufe, markiere, artLabel, restText, genehmigungStatus } from '@/lib/genehmigungen';

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an ablaufende Genehmigungen der Straßenbehörde
// Täglich. Eine interne E-Mail an die Firmen-Adresse (company_settings.email), nicht an Kunden.
// Stufen 28 / 14 / 7 Tage vor Ablauf und einmal nach Ablauf; jede Stufe nur einmal je Genehmigung.
// Als gesendet wird erst nach erfolgreichem Versand markiert (sonst neuer Versuch am nächsten Tag).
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
  const ergebnis = { faellig: [] as string[], versendet: false, grund: '' };
  try {
    const heute = heuteIso();
    const grenze = new Date(Date.now() + 29 * 86400000).toISOString().slice(0, 10);
    const r = await fetch(`${url}/rest/v1/project_genehmigungen?erledigt=eq.false&gueltig_bis=lte.${grenze}&select=*&order=gueltig_bis.asc&limit=500`, { headers });
    if (!r.ok) { const t = await r.text(); if (/project_genehmigungen/.test(t)) { ergebnis.grund = 'Tabelle fehlt (phase-genehmigungen.sql)'; return NextResponse.json({ success: true, ...ergebnis }); } throw new Error(t); }
    const alle = (await r.json()) as any[];
    const pids = [...new Set(alle.map((g) => g.project_id))];
    const pr = pids.length ? await fetch(`${url}/rest/v1/projects?id=in.(${pids.join(',')})&status=eq.active&select=id,name,adresse`, { headers }) : null;
    const projekte = new Map<string, any>(pr?.ok ? ((await pr.json()) as any[]).map((x) => [x.id, x]) : []);
    const faellig = alle.filter((g) => projekte.has(g.project_id)).map((g) => ({ g, stufe: faelligeStufe(g, heute, g.erinnerungen) })).filter((f): f is { g: any; stufe: number } => f.stufe !== null);
    ergebnis.faellig = faellig.map((f) => `${projekte.get(f.g.project_id).name} (${f.g.gueltig_bis}, Stufe ${f.stufe})`);
    if (faellig.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }); }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) { ergebnis.grund = 'RESEND_API_KEY nicht konfiguriert'; return NextResponse.json({ success: true, ...ergebnis }); }
    const cRes = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email`, { headers });
    const empfaenger: string | undefined = cRes.ok ? (await cRes.json())?.[0]?.email : undefined;
    if (!empfaenger || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger)) { ergebnis.grund = 'keine Firmen-E-Mail in den Einstellungen hinterlegt'; return NextResponse.json({ success: true, ...ergebnis }); }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app';
    const zeilen = faellig.map(({ g }) => {
      const pj = projekte.get(g.project_id);
      const { tage } = genehmigungStatus(g, heute);
      return `<li><strong>${esc(pj.name || '–')}</strong>${pj.adresse ? ` – ${esc(pj.adresse)}` : ''}: ${esc(artLabel(g.art))}${g.behoerde ? ` (${esc(g.behoerde)})` : ''}${g.aktenzeichen ? `, Az. ${esc(g.aktenzeichen)}` : ''} – gültig bis <strong>${deutsch(g.gueltig_bis)}</strong>, ${restText(tage)}</li>`;
    }).join('');
    const abgelaufen = faellig.some((f) => f.stufe === 0);
    const { Resend } = await import('resend');
    const { error: mailFehler } = await new Resend(apiKey).emails.send({
      from: 'SCAFFOLD OS <onboarding@resend.dev>',
      to: empfaenger,
      subject: `${abgelaufen ? 'Genehmigung abgelaufen' : 'Genehmigung läuft bald ab'}: ${faellig.length} Eintrag${faellig.length === 1 ? '' : 'e'}`,
      html: `<p>Bei folgenden Baustellen läuft eine Genehmigung der Straßenbehörde ab oder ist abgelaufen. Bitte rechtzeitig die Verlängerung beantragen:</p><ul>${zeilen}</ul><p>Die Daten pflegen Sie im Reiter „Genehmigungen“ der Baustelle, im <a href="${appUrl}/dashboard">Dashboard</a> sehen Sie alle offenen Fristen.</p>`,
    });
    if (mailFehler) { ergebnis.grund = `Versand fehlgeschlagen: ${mailFehler.message}`; return NextResponse.json({ success: false, ...ergebnis }, { status: 502 }); }
    for (const { g, stufe } of faellig) {
      await fetch(`${url}/rest/v1/project_genehmigungen?id=eq.${g.id}`, { method: 'PATCH', headers, body: JSON.stringify({ erinnerungen: markiere(g.erinnerungen, stufe, heute) }) });
    }
    ergebnis.versendet = true;
    return NextResponse.json({ success: true, ...ergebnis });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message, ...ergebnis }, { status: 500 });
  }
}
