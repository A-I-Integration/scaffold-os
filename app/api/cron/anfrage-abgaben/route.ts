import { NextRequest, NextResponse } from 'next/server';
import { pruefeCronAufruf } from '@/lib/cron-auth';
import { faelligeAbgabeStufe, markiereAbgabe, abgabeText } from '@/lib/abgabetermine';
import { tageBis } from '@/lib/miete';
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand';

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an Abgabe-/Submissionstermine offener Anfragen
// Täglich. Eine interne E-Mail an die Firmen-Adresse (company_settings.email), nicht an Kunden.
// 14 / 7 / 3 Tage vorher und am Abgabetag; jede Stufe nur einmal je Termin. Als gesendet wird erst nach erfolgreichem Versand markiert.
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
    const grenze = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const r = await fetch(`${url}/rest/v1/externe_anfragen?status=in.(neu,gelesen,in_pruefung,rueckfrage,in_bearbeitung)&abgabedatum=lte.${grenze}&abgabedatum=gte.${heute}&select=id,nummer,absender_name,absender_firma,baustelle_name,baustelle_adresse,abgabedatum,abgabe_uhrzeit,abgabe_erinnerungen&order=abgabedatum.asc&limit=500`, { headers });
    // Anfragen & Angebote (Projekte in der Phase Anfrage/Angebot) mit Abgabetermin; fehlt die Spalte, bleibt es bei den Portal-Anfragen
    let pr = await fetch(`${url}/rest/v1/projects?dispo_phase=in.(anfrage,angebot)&archiviert_am=is.null&abgabedatum=lte.${grenze}&abgabedatum=gte.${heute}&select=id,name,adresse,abgabedatum,abgabe_uhrzeit,abgabe_erinnerungen&order=abgabedatum.asc&limit=500`, { headers });
    if (!pr.ok) pr = await fetch(`${url}/rest/v1/projects?dispo_phase=in.(anfrage,angebot)&abgabedatum=lte.${grenze}&abgabedatum=gte.${heute}&select=id,name,adresse,abgabedatum,abgabe_uhrzeit,abgabe_erinnerungen&order=abgabedatum.asc&limit=500`, { headers });
    type ProjektAbgabe = { id: string; name: string | null; adresse: string | null; abgabedatum: string; abgabe_uhrzeit: string | null; abgabe_erinnerungen: Record<string, string> | null };
    const projekte = pr.ok ? ((await pr.json()) as ProjektAbgabe[]).map((a) => ({ a, stufe: faelligeAbgabeStufe(a.abgabedatum, heute, true, a.abgabe_erinnerungen) })).filter((f): f is { a: ProjektAbgabe; stufe: number } => f.stufe !== null) : [];
    const faellig = (r.ok ? ((await r.json()) as any[]) : []).map((a) => ({ a, stufe: faelligeAbgabeStufe(a.abgabedatum, heute, true, a.abgabe_erinnerungen) })).filter((f): f is { a: any; stufe: number } => f.stufe !== null);
    ergebnis.faellig = [...faellig.map((f) => `${f.a.nummer} (${f.a.abgabedatum}, Stufe ${f.stufe})`), ...projekte.map((f) => `${f.a.name} (${f.a.abgabedatum}, Stufe ${f.stufe})`)];
    if (faellig.length === 0 && projekte.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }); }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey && !(await mailVersandMoeglich())) { ergebnis.grund = 'Kein E-Mail-Versand eingerichtet'; return NextResponse.json({ success: true, ...ergebnis }); }
    const cRes = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email`, { headers });
    const empfaenger: string | undefined = cRes.ok ? (await cRes.json())?.[0]?.email : undefined;
    if (!empfaenger || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger)) { ergebnis.grund = 'keine Firmen-E-Mail in den Einstellungen hinterlegt'; return NextResponse.json({ success: true, ...ergebnis }); }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app';
    const zeilenProjekte = projekte.map(({ a }) => `<li><a href="${appUrl}/anfragen-angebote"><strong>${esc(a.name || 'Anfrage')}</strong></a>${a.adresse ? ` · ${esc(a.adresse)}` : ''}: Abgabe <strong>${deutsch(a.abgabedatum)}</strong>${a.abgabe_uhrzeit ? `, ${esc(a.abgabe_uhrzeit)} Uhr` : ''} (${abgabeText(tageBis(a.abgabedatum, heute), null)})</li>`).join('');
    const zeilen = zeilenProjekte + faellig.map(({ a }) => `<li><a href="${appUrl}/externe-anfragen?id=${a.id}"><strong>${esc(a.nummer || 'Anfrage')}</strong></a> · ${esc(a.absender_firma || a.absender_name)}${a.baustelle_name || a.baustelle_adresse ? ` · ${esc(a.baustelle_name || a.baustelle_adresse)}` : ''}: Abgabe <strong>${deutsch(a.abgabedatum)}</strong>${a.abgabe_uhrzeit ? `, ${esc(a.abgabe_uhrzeit)} Uhr` : ''} (${abgabeText(tageBis(a.abgabedatum, heute), null)})</li>`).join('');
    const { error: mailFehler } = await (await mailClient(apiKey, 'sonstiges')).emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: empfaenger,
      subject: `Abgabetermin: ${faellig.length + projekte.length} offene Anfrage${faellig.length + projekte.length === 1 ? '' : 'n'}`,
      html: `<p>Für folgende offene Anfragen steht ein Abgabe- bzw. Submissionstermin an:</p><ul>${zeilen}</ul><p>Alle offenen Termine sehen Sie im <a href="${appUrl}/dashboard">Dashboard</a>.</p>`,
    });
    if (mailFehler) { ergebnis.grund = `Versand fehlgeschlagen: ${mailFehler.message}`; return NextResponse.json({ success: false, ...ergebnis }, { status: 502 }); }
    for (const { a, stufe } of projekte) {
      await fetch(`${url}/rest/v1/projects?id=eq.${a.id}`, { method: 'PATCH', headers, body: JSON.stringify({ abgabe_erinnerungen: markiereAbgabe(a.abgabe_erinnerungen, stufe, heute) }) });
    }
    for (const { a, stufe } of faellig) {
      await fetch(`${url}/rest/v1/externe_anfragen?id=eq.${a.id}`, { method: 'PATCH', headers, body: JSON.stringify({ abgabe_erinnerungen: markiereAbgabe(a.abgabe_erinnerungen, stufe, heute) }) });
    }
    ergebnis.versendet = true;
    return NextResponse.json({ success: true, ...ergebnis });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message, ...ergebnis }, { status: 500 });
  }
}
