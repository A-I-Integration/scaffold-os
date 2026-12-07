import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { ladeAlleRechnungen, ListeZuGross } from '@/lib/forderung-server';
import { ladeCockpitFreigaben } from '@/lib/cockpit-zugriff-server';
import { offeneGenehmigungsgebuehren } from '@/lib/abrechnungsposten';
import { baueMietVorschlaege, baueOhneRechnung, baueCockpit, monatsGrenzen } from '@/lib/monatsabrechnung';

// ============================================================
// SCAFFOLD OS – Monatsabrechnung
// GET → { miete: [...], ohneRechnung: [...], monat, cockpit? }
// GET ?anzahl=1 → { ohneRechnung: Anzahl } für die Hinweiszahl im Menü
// Büro (Admin + Disposition) sieht Miete und „Gerüst gestellt, noch keine Rechnung".
// Das Umsatz-Cockpit (Beträge) wird NUR für Benutzer mit Freigabe (Tabelle cockpit_zugriff) berechnet und ausgeliefert.
// Rechnungen werden nicht hier angelegt, sondern über POST /api/invoices (alle Rechnungsregeln gelten dort).
// ============================================================

export const maxDuration = 60;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
    const { data: profil } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    const rolle = profil?.role || '';
    if (!['admin', 'disponent'].includes(rolle)) return NextResponse.json({ success: false, error: 'Dafür hast du keine Berechtigung.' }, { status: 403 });

    const heute = heuteIso();
    const rp = await fetch(`${url}/rest/v1/projects?select=id,name,adresse,status,data,customer_id&status=neq.completed&order=created_at.desc&limit=3000`, { headers, cache: 'no-store' });
    if (!rp.ok) throw new Error(await rp.text());
    const projekte = await rp.json();

    let rechnungen: Record<string, any>[] = [];
    try { rechnungen = await ladeAlleRechnungen({ url, headers }, ''); }
    catch (e) { if (e instanceof ListeZuGross) return NextResponse.json({ success: false, code: 'LISTE_ZU_GROSS', error: e.message }, { status: 413 }); throw e; }

    // Offene Regieberichte je Baustelle (noch keiner Rechnung zugeordnet); fehlt die Tabelle, bleibt der Hinweis weg
    const offeneRegie = new Map<string, number>();
    let regieHinweis: string | null = null;
    const rr = await fetch(`${url}/rest/v1/regieberichte?rechnung_id=is.null&select=project_id&limit=5000`, { headers, cache: 'no-store' });
    if (rr.ok) for (const x of (await rr.json()) as { project_id: string }[]) offeneRegie.set(x.project_id, (offeneRegie.get(x.project_id) || 0) + 1);
    else regieHinweis = 'Regieberichte konnten nicht geprüft werden.';

    // Offene Genehmigungsgebühren je Baustelle (Posten „Noch abzurechnen“); fehlt die Spalte noch, bleibt der Hinweis weg
    let offeneGenehmigungen = new Map<string, number>();
    try {
      const gr = await fetch(`${url}/rest/v1/abrechnungsposten?kategorie=eq.genehmigung&status=eq.offen&select=project_id,kategorie,status&limit=5000`, { headers, cache: 'no-store' });
      if (gr.ok) offeneGenehmigungen = offeneGenehmigungsgebuehren((await gr.json()) as { project_id: string; kategorie: 'genehmigung'; status: 'offen' }[]);
    } catch { /* Hinweis entfällt */ }

    const rf = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=calc_crane_day`, { headers, cache: 'no-store' });
    const kran = rf.ok ? Number((await rf.json())?.[0]?.calc_crane_day) || 850 : 850;

    const miete = baueMietVorschlaege(projekte, heute);
    const ohneRechnung = baueOhneRechnung(projekte, rechnungen, offeneRegie, heute, kran, offeneGenehmigungen);
    // Zähler für das Menü: nur die Anzahl „Gerüst gestellt, noch keine Rechnung“ – dieselbe Rechnung wie auf der Seite, ohne Beträge
    // cockpit: ob diese Person das Umsatz-Cockpit sehen darf (steuert nur den Menüpunkt; Beträge liefert weiterhin nur der volle Abruf)
    if (req.nextUrl.searchParams.get('anzahl') === '1') {
      const frei = await ladeCockpitFreigaben({ url, headers });
      return NextResponse.json({ success: true, ohneRechnung: ohneRechnung.length, cockpit: !!frei?.has(user.id) });
    }
    const antwort: Record<string, unknown> = { success: true, ...monatsGrenzen(heute), heute, miete, ohneRechnung, regieHinweis, istAdmin: rolle === 'admin' };
    const freigaben = await ladeCockpitFreigaben({ url, headers });
    if (freigaben?.has(user.id)) antwort.cockpit = baueCockpit(rechnungen, miete, ohneRechnung, heute);
    return NextResponse.json(antwort);
  } catch (err) { return serverErrorResponse(err, 'monatsabrechnung GET'); }
}
