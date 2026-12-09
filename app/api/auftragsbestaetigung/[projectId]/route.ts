import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAuth, unauthorizedResponse, serverErrorResponse } from '@/lib/auth';
import { generateAbPdf, type AbPosition } from '@/lib/ab-pdf';
import { angebotNettoAusProjekt } from '@/lib/auftragsstand';

// ============================================================
// SCAFFOLD OS – Auftragsbestätigung erstellen (Bundle 2)
//
// GET  → liefert das PDF als base64 zur Vorschau / zum Herunterladen
// POST → markiert die AB als versendet (Versanddatum in projects.data)
// ============================================================

const ROLLEN = new Set(['admin', 'disposition']);

async function kontext(projectId: string) {
  const sb = await createClient();
  const [proj, firma] = await Promise.all([
    sb.from('projects').select('id, name, adresse, data, bestellnummer, customer_id').eq('id', projectId).maybeSingle(),
    sb.from('company_settings').select('*').eq('id', '00000000-0000-0000-0000-000000000001').maybeSingle(),
  ]);
  if (proj.error) throw proj.error;
  const projekt = proj.data;
  if (!projekt) return { fehler: 'Projekt nicht gefunden.' as const };
  let kunde: any = null;
  if (projekt.customer_id) {
    const k = await sb.from('customers').select('id, name, email, street, zip, city, kundennummer, kundenart, anrede').eq('id', projekt.customer_id).maybeSingle();
    kunde = k.data;
  }
  return { projekt, firma: firma.data ?? {}, kunde };
}

function baueAbDaten(projekt: any, firma: any, kunde: any) {
  const data = (projekt.data ?? {}) as any;
  const abNummer = data.auftragsbestaetigungNr || data.bauvorhabenNr || '';
  const angebotNetto = angebotNettoAusProjekt(projekt?.data ?? {}, Number(firma?.calc_crane_day ?? 0)) || 0;
  const ustSatz = Number(firma.default_ust ?? 19);
  const ustEur = Math.round(angebotNetto * ustSatz) / 100;
  const bruttoEur = angebotNetto + ustEur;
  const kundenAdr = [kunde?.street, [kunde?.zip, kunde?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const positionen: AbPosition[] = [
    { position: '1', menge: '1', einheit: 'pauschal', beschreibung: projekt.name || 'Gerüstarbeiten gemäß Angebot', einzelpreisEur: angebotNetto, gesamtpreisEur: angebotNetto },
  ];
  return {
    abNummer, kundenNr: kunde?.kundennummer ?? null, bestellnummer: projekt.bestellnummer || null,
    objekt: projekt.name || null, datum: new Date().toISOString().slice(0, 10),
    kundenname: kunde?.name || data.auftraggeber || '—', kundenadresse: kundenAdr, anrede: kunde?.anrede ?? null,
    sachbearbeiter: null,
    positionen, nettoEur: angebotNetto, ustSatz, ustEur, bruttoEur,
    zahlungsziel: firma.default_zahlungsziel_tage ? `${firma.default_zahlungsziel_tage} Tage ab Rechnungsdatum` : null,
    companySnapshot: firma, firmenname: firma.company_name || 'SCAFFOLD OS',
    vorlagen: {
      begleittext: firma.ab_begleittext || '',
      hinweisDiebstahl: firma.ab_hinweis_diebstahl || '',
      hinweisParabolspiegel: firma.ab_hinweis_parabolspiegel || '',
      grussformel: firma.ab_grussformel || '',
    },
  };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const session = await requireAuth();
    if (!session) return unauthorizedResponse();
    const { projectId } = await params;
    const ctx = await kontext(projectId);
    if ('fehler' in ctx) return NextResponse.json({ success: false, error: ctx.fehler }, { status: 404 });
    const daten = baueAbDaten(ctx.projekt, ctx.firma, ctx.kunde);
    if (!daten.abNummer) return NextResponse.json({ success: false, error: 'Auftrag noch nicht angenommen – keine AB-Nummer vergeben.' }, { status: 400 });
    const pdfBase64 = generateAbPdf(daten).output('datauristring');
    return NextResponse.json({ success: true, pdfBase64, abNummer: daten.abNummer, mitBestellnummer: !!daten.bestellnummer });
  } catch (err) { return serverErrorResponse(err, 'auftragsbestaetigung GET'); }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const session = await requireAuth();
    if (!session) return unauthorizedResponse();
    const { projectId } = await params;
    const sb = await createClient();
    const { data: pr } = await sb.from('projects').select('data').eq('id', projectId).maybeSingle();
    const data = { ...(pr?.data ?? {}), abVersandtAm: new Date().toISOString() };
    const up = await sb.from('projects').update({ data }).eq('id', projectId);
    if (up.error) throw up.error;
    return NextResponse.json({ success: true });
  } catch (err) { return serverErrorResponse(err, 'auftragsbestaetigung POST'); }
}
