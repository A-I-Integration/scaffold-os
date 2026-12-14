import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse, pruefeRolle } from '@/lib/auth';
import { darfZahlenSehen, ohneZahlen } from '@/lib/dashboard-zahlen';
import { ladeCockpitFreigaben } from '@/lib/cockpit-zugriff-server';
import { ROLLEN } from '@/lib/rollen';
import { angebotNettoAusProjekt } from '@/lib/auftragsstand';
import { istAnfragePhase } from '@/lib/auftragsliste';
import { projektGruppe, phaseLabel, GRUPPE_LABEL } from '@/lib/projekt-phasen';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function safeFetch(endpoint: string) {
  try {
    const res = await fetch(`${url}/rest/v1/${endpoint}`, { headers });
    if (!res.ok) { console.warn(`[Dashboard API] ${endpoint} ${res.status}`); return []; }
    return await res.json();
  } catch (e: any) { console.warn(`[Dashboard API] ${endpoint} failed:`, e.message); return []; }
}

function parseData(raw: any): any {
  if (!raw) return {};
  if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return {}; } }
  return raw;
}

function getMonthKey(d: string) {
  const date = new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export async function GET() {
  const rollenPruefung = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  try {
    // ─── PROJEKTE ───
    const allProjects = await safeFetch('projects?select=*&order=created_at.desc');
    const now = new Date();
    // Projekte mit Rechnung sind sicher Aufträge, auch wenn die Phase nie von „Anfrage“ weitergestellt wurde
    const rechnungsProjekte = new Set<string>((await safeFetch('invoices?select=project_id&status=neq.storniert&project_id=not.is.null')).map((i: any) => String(i.project_id)));
    // Kransatz der Firma: geht wie im Angebot in den Angebotswert ein (Standard 850 €)
    const firma = await safeFetch('company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=calc_crane_day');
    const kranSatz = Number(firma?.[0]?.calc_crane_day) || 850;

    type Angereichert = Record<string, unknown> & { phase: string; status: string; istAuftrag: boolean };
    // Archivierte Projekte (nach Schlussrechnung) erscheinen nicht mehr im Dashboard; sie bleiben über die Projektliste (Archiv) erreichbar
    const enrichedProjects = (allProjects as Array<Record<string, unknown>>).filter((p) => !p.archiviert_am).map((p: any): Angereichert => {
      const data = parseData(p.data);
      const step6 = data?.step6 || data?.s6 || {};
      // FIX: Die CAD-Planung speichert ihr kiResult AUF data-Ebene
      // (data.kiResult), nicht unter data.step6 – ohne diesen Fallback
      // blieben CAD-Projekte im Dashboard bei 0 €. Aufmaß (Schritt 6)
      // schreibt unter step6, deshalb zuerst dort suchen.
      const ki = step6.kiResult || step6.ki_result || data?.kiResult || data?.ki_result || {};
      // Wert = gespeicherter Wert, sonst der Angebotswert laut gewählter Preisbasis (Festpreis/Pauschale/Kalkulation, wie im Angebot und im
      // Auftragsstand), erst zuletzt der reine KI-Preis. Vorher wurde bei Festpreis/Pauschale fälschlich der KI-Preis angezeigt.
      const datenMitKi = data?.kiResult || !Object.keys(ki).length ? data : { ...data, kiResult: ki };
      const angebot = p.total_value ? 0 : angebotNettoAusProjekt(datenMitKi, kranSatz);
      const total_value = p.total_value || angebot || ki.suggestedPrice || ki.suggested_price || 0;
      const eigenerPreis = !p.total_value && angebot > 0 && (data?.preisModus === 'festpreis' || data?.preisModus === 'pauschale');
      const kiKosten = Number(ki.totalCost ?? ki.total_cost) || 0;
      // Bei eigenem Preis (Festpreis/Pauschale) ergibt sich die Marge aus den kalkulierten Kosten, nicht aus der KI-Marge
      const margin_percent = eigenerPreis && kiKosten > 0
        ? Math.round(((total_value - kiKosten) / total_value) * 1000) / 10
        : (p.margin_percent || ki.marginPercent || ki.margin_percent || 0);
      // Geschätzte Kosten = Umsatz * (1 - Marge/100); bei eigenem Preis die kalkulierten Kosten
      const estimated_costs = eigenerPreis && kiKosten > 0
        ? kiKosten
        : total_value > 0 && margin_percent > 0
          ? total_value * (1 - margin_percent / 100)
          : 0;
      const estimated_profit = total_value - estimated_costs;
      return {
        id: p.id,
        name: p.name || 'Unbenannt',
        status: p.status || 'active',
        created_at: p.created_at,
        updated_at: p.updated_at || p.created_at,
        customer: data?.step1?.name || data?.s1?.name || p.name || 'Unbekannt',
        total_value,
        margin_percent,
        estimated_costs,
        estimated_profit,
        monthKey: getMonthKey(p.created_at),
        // Auftrag = Phase über „Angebot“ hinaus, ODER Angebot als angenommen markiert, ODER es gibt eine Rechnung.
        // Die Phase steht von Anfang an auf „Anfrage“ und wird nicht überall weitergestellt, deshalb reicht sie allein nicht.
        istAuftrag: !istAnfragePhase(String(p.dispo_phase ?? '')) || data?.angebotsStatus === 'angenommen' || rechnungsProjekte.has(String(p.id)),
        phase: String(p.dispo_phase ?? ''),
      };
    }).map((p) => ({
      ...p,
      // Gruppe nach lib/projekt-phasen.ts: Anfrage / Im Vorlauf / Gerüst steht / Beendet
      gruppe: projektGruppe({ phase: p.phase, status: p.status, istAuftrag: p.istAuftrag }),
      // Auftrag, dessen Phase nie über „Anfrage/Angebot“ hinaus gestellt wurde: als „Im Vorlauf“ zeigen, nicht als „Anfrage“
      phaseLabel: p.istAuftrag && istAnfragePhase(p.phase) ? GRUPPE_LABEL.vorlauf : phaseLabel(p.phase),
    }));
    // Umsatz, Kosten, Gewinn und Marge zählen nur bestätigte Aufträge, nicht Anfragen und Angebote
    const auftraege = enrichedProjects.filter((p: any) => p.istAuftrag);
    // Kosten und Gewinn nur dort, wo Kosten bekannt sind (Marge oder Kalkulation). Ohne Kosten wäre der „Gewinn“ sonst der ganze Umsatz.
    const kalkPruefen = auftraege.filter((p: any) => p.total_value > 0 && p.estimated_costs > 0 && p.margin_percent < -100);
    const mitKosten = auftraege.filter((p: any) => p.total_value > 0 && p.estimated_costs > 0 && !(p.margin_percent < -100));
    const ohneKosten = auftraege.filter((p: any) => p.total_value > 0 && !(p.estimated_costs > 0));

    const activeProjects = enrichedProjects.filter((p: any) => p.status !== 'completed');
    const completedProjects = enrichedProjects.filter((p: any) => p.status === 'completed');
    // Dashboard-Karten: Anfragen sind keine Projekte; Projekte werden nach „Gerüst steht“ unterschieden
    const anfragen = enrichedProjects.filter((p: { gruppe: string }) => p.gruppe === 'anfrage');
    const imVorlauf = enrichedProjects.filter((p: { gruppe: string }) => p.gruppe === 'vorlauf');
    const geruestSteht = enrichedProjects.filter((p: { gruppe: string }) => p.gruppe === 'geruest_steht');

    // ─── CHART: Umsatz pro Monat ───
    // Zählt nur vollständig bezahlte Rechnungen (netto, ohne Gutschriften), nach Rechnungsmonat. Projekte ohne bezahlte Rechnung stehen hier nicht.
    const projektName: Record<string, string> = {};
    allProjects.forEach((p: any) => { projektName[String(p.id)] = p.name || 'Unbenannt'; });
    const bezahlteRechnungen = await safeFetch('invoices?select=id,invoice_number,customer_name,project_id,invoice_date,net_amount,status,invoice_type&status=eq.bezahlt&invoice_type=neq.gutschrift&order=invoice_date.asc&limit=5000');
    const monthlyRevenue: Record<string, number> = {};
    const monthlyCount: Record<string, number> = {};
    const rechnungenByMonth: Record<string, any[]> = {};
    bezahlteRechnungen.forEach((i: any) => {
      const netto = Number(i.net_amount) || 0;
      if (!i.invoice_date || netto <= 0) return;
      const m = getMonthKey(i.invoice_date);
      monthlyRevenue[m] = (monthlyRevenue[m] || 0) + netto;
      monthlyCount[m] = (monthlyCount[m] || 0) + 1;
      (rechnungenByMonth[m] ||= []).push({ id: i.id, nummer: i.invoice_number, kunde: i.customer_name || '', projectId: i.project_id || null, projekt: i.project_id ? (projektName[String(i.project_id)] || '') : '', datum: i.invoice_date, netto: Math.round(netto * 100) / 100 });
    });
    const months = Object.keys(monthlyRevenue).sort();
    const revenueChart = months.map(m => ({ month: m, revenue: Math.round(monthlyRevenue[m]), count: monthlyCount[m] || 0 }));

    // NEU (Dashboard-Aufräumen): Projektliste pro Monat, damit ein Klick
    // auf einen Monatsbalken im Dashboard die zugehörigen Projekte/
    // Rechnungen anzeigen kann (druckbar), ohne einen weiteren
    // API-Aufruf zu brauchen. Bewusst ALLE Projekte des Monats (nicht
    // nur die mit total_value > 0), damit z.B. auch offene Aufmaße ohne
    // Preis in der Liste auftauchen und nicht "verschwinden".
    const projectsByMonth: Record<string, any[]> = {};
    enrichedProjects.forEach((p: any) => {
      if (!projectsByMonth[p.monthKey]) projectsByMonth[p.monthKey] = [];
      projectsByMonth[p.monthKey].push({
        id: p.id,
        name: p.name,
        customer: p.customer,
        status: p.status,
        value: p.total_value,
        margin: p.margin_percent,
        profit: p.estimated_costs > 0 ? Math.round(p.estimated_profit) : 0,
        kostenBekannt: p.estimated_costs > 0,
        created_at: p.created_at,
        art: p.istAuftrag ? 'Auftrag' : 'Anfrage',
        gruppe: p.gruppe,
        phase: p.phase,
        phaseLabel: p.phaseLabel,
        // NEU (Dashboard "Letzte Projekte" jetzt monatsgefiltert statt
        // fest auf 10 Einträge begrenzt): daysSinceUpdate wird hier
        // genauso berechnet wie unten bei recentProjects, damit die
        // "Letzte Projekte"-Tabelle beim Wechsel auf einen Monat aus
        // projectsByMonth exakt dieselbe "Update"-Spalte anzeigen kann.
        daysSinceUpdate: Math.floor((now.getTime() - new Date(p.updated_at).getTime()) / (1000 * 60 * 60 * 24)),
      });
    });

    // ─── CHART: Margen-Verteilung ───
    const marginBuckets = { '0-10%': 0, '10-20%': 0, '20-30%': 0, '30%+': 0, 'Keine': 0 };
    auftraege.forEach((p: any) => {
      const m = p.margin_percent;
      if (m <= 0) marginBuckets['Keine']++;
      else if (m < 10) marginBuckets['0-10%']++;
      else if (m < 20) marginBuckets['10-20%']++;
      else if (m < 30) marginBuckets['20-30%']++;
      else marginBuckets['30%+']++;
    });

    // ─── CHART: Top-Profit-Projekte ───
    const topProfitProjects = [...mitKosten]
      .filter((p: any) => p.estimated_profit > 0)
      .sort((a: any, b: any) => b.estimated_profit - a.estimated_profit)
      .slice(0, 5);

    // ─── KPIs ───
    const totalRevenue = Math.round(Object.values(monthlyRevenue).reduce((s: number, v: number) => s + v, 0));
    const totalEstimatedCosts = mitKosten.reduce((s: number, p: any) => s + p.estimated_costs, 0);
    const totalEstimatedProfit = mitKosten.reduce((s: number, p: any) => s + p.estimated_profit, 0);
    const mitMarge = auftraege.filter((p: any) => p.margin_percent > 0);
    const avgMargin = mitMarge.length > 0 ? mitMarge.reduce((s: number, p: any) => s + p.margin_percent, 0) / mitMarge.length : 0;

    // ─── LAGER ───
    // PERFORMANCE-FIX: war select=* (zieht jede Spalte inkl. z.B. sku,
    // category, location bei jedem 45s-Tick) – hier werden nur name/
    // quantity/min_stock/unit_price wirklich ausgewertet.
    const inventoryItems = await safeFetch('inventory?select=id,name,quantity,min_stock,unit_price&is_active=eq.true');
    const criticalStock = inventoryItems.filter((i: any) => i.min_stock && i.quantity <= i.min_stock);
    const inventoryValue = inventoryItems.reduce((sum: number, i: any) => sum + (i.quantity || 0) * (i.unit_price || 0), 0);

    // ─── MITARBEITER ───
    // PERFORMANCE-FIX: war select=* – hier wird nur status ausgezählt.
    const allEmployees = await safeFetch('employees?select=id,status');

    // ─── TRANSPORTE ───
    // PERFORMANCE-FIX: war select=* – hier wird nur status ausgezählt.
    const activeTransports = await safeFetch('transport_orders?select=id,status&status=in.(pending,in_transit)');

    // ─── TOUREN, ZEITERFASSUNG, ABWESENHEITEN (Phase 4/5 – robust dank safeFetch) ───
    const todayStr = now.toISOString().split('T')[0];
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - 6);
    const weekStartStr = weekStart.toISOString().split('T')[0];

    const upcomingTours = await safeFetch(`tours?select=id,status,planned_date&planned_date=gte.${todayStr}`);
    const absencesToday = await safeFetch(`absences?select=id,type&status=eq.approved&start_date=lte.${todayStr}&end_date=gte.${todayStr}`);
    const pendingAbsenceRows = await safeFetch('absences?select=id&status=eq.pending');
    const weekEntries = await safeFetch(`time_entries?select=hours&work_date=gte.${weekStartStr}`);
    const hoursThisWeek = Math.round(weekEntries.reduce((s: number, e: any) => s + (e.hours || 0), 0) * 100) / 100;

    // ─── ALERTS ───
    const alerts: any[] = [];
    if (criticalStock.length > 0) {
      alerts.push({
        severity: 'critical', icon: '📦',
        title: `${criticalStock.length} Artikel kritisch`,
        message: criticalStock.slice(0, 3).map((i: any) => i.name).join(', ') + (criticalStock.length > 3 ? '...' : ''),
        action: '/lager', actionLabel: 'Lager öffnen',
      });
    }
    if (pendingAbsenceRows.length > 0) {
      alerts.push({
        severity: 'warning', icon: '🗓️',
        title: `${pendingAbsenceRows.length} Abwesenheits-Antrag${pendingAbsenceRows.length === 1 ? '' : 'e'} offen`,
        // FIX (Bug-Report): verlinkte vorher auf /planung (Übersicht) –
        // Genehmigen passiert aber im Abwesenheiten-Tab, also direkt dorthin.
        message: 'Krank/Urlaub wartet auf Genehmigung', action: '/disposition?bereich=mitarbeiter&tab=absences', actionLabel: 'Planung öffnen',
      });
    }
    if (avgMargin > 0 && avgMargin < 15 && activeProjects.length > 0) {
      alerts.push({
        severity: 'critical', icon: '📉',
        title: `Ø Marge nur ${avgMargin.toFixed(1)}%`,
        message: 'Ziel: mindestens 25%', action: '/aufmass/schritt1', actionLabel: 'Neues Aufmaß',
      });
    }

    // Geschäftszahlen nur für Freigeschaltete (lib/dashboard-zahlen.ts); sonst werden sie hier auf dem Server entfernt
    const zahlenFrei = darfZahlenSehen(rollenPruefung.role, rollenPruefung.userId, await ladeCockpitFreigaben({ url: process.env.NEXT_PUBLIC_SUPABASE_URL!, headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}` } }));
    const antwort = {
      success: true,
      debug: {
        totalProjects: enrichedProjects.length,
        activeCount: activeProjects.length,
        completedCount: completedProjects.length,
        withValue: auftraege.filter((p: any) => p.total_value > 0).length,
        anfragenOhneUmsatz: enrichedProjects.length - auftraege.length,
      },
      stats: {
        activeProjectsCount: activeProjects.length,
        completedProjectsCount: completedProjects.length,
        anfragenOffenCount: anfragen.length,
        vorlaufCount: imVorlauf.length,
        geruestStehtCount: geruestSteht.length,
        totalProjects: enrichedProjects.length,
        avgMargin: Math.round(avgMargin * 10) / 10,
        totalRevenue,
        totalEstimatedCosts: Math.round(totalEstimatedCosts),
        totalEstimatedProfit: Math.round(totalEstimatedProfit),
        inventoryValue,
        criticalStockCount: criticalStock.length,
        totalArticles: inventoryItems.length,
        totalEmployees: allEmployees.length,
        activeEmployees: allEmployees.filter((e: any) => e.status === 'active').length,
        // FIX (Dashboard-Aufräumen): vorher ['sick','vacation'] – diese
        // Statuswerte existieren in employees.status gar nicht (immer 0).
        // Richtig ist 'on_leave' (Urlaub/Krank über längeren Zeitraum).
        absentEmployees: allEmployees.filter((e: any) => e.status === 'on_leave').length,
        // NEU: Anzahl Projekte mit Preisdaten (für Hinweis im Dashboard)
        gewinnProjekte: mitKosten.length,
        ohneKostenCount: ohneKosten.length,
        kalkPruefenCount: kalkPruefen.length,
        kalkPruefenListe: kalkPruefen.slice(0, 10).map((p: any) => ({ id: p.id, name: p.name, kunde: p.customer, wert: Math.round(p.total_value), marge: Math.round(p.margin_percent) })),
        anfragenCount: enrichedProjects.length - auftraege.length,
        withValueCount: auftraege.filter((p: any) => p.total_value > 0).length,
        pendingTransports: activeTransports.filter((t: any) => t.status === 'pending').length,
        inTransitTransports: activeTransports.filter((t: any) => t.status === 'in_transit').length,
        toursToday: upcomingTours.filter((t: any) => t.planned_date === todayStr).length,
        toursPlanned: upcomingTours.filter((t: any) => t.status === 'planned').length,
        toursInProgress: upcomingTours.filter((t: any) => t.status === 'in_progress').length,
        absentToday: absencesToday.length,
        pendingAbsences: pendingAbsenceRows.length,
        hoursThisWeek,
      },
      charts: {
        revenueByMonth: revenueChart,
        marginDistribution: marginBuckets,
        topProfitProjects: topProfitProjects.map((p: any) => ({
          id: p.id,
          name: p.name,
          revenue: p.total_value,
          profit: Math.round(p.estimated_profit),
          margin: p.margin_percent,
        })),
      },
      projectsByMonth,
      rechnungenByMonth,
      alerts: alerts.slice(0, 6),
      recentProjects: enrichedProjects.slice(0, 10).map((p: any) => ({
        id: p.id,
        name: p.name,
        customer: p.customer,
        margin: p.margin_percent,
        value: p.total_value,
        status: p.status,
        art: p.istAuftrag ? 'Auftrag' : 'Anfrage',
        gruppe: p.gruppe,
        phase: p.phase,
        phaseLabel: p.phaseLabel,
        daysSinceUpdate: Math.floor((now.getTime() - new Date(p.updated_at).getTime()) / (1000 * 60 * 60 * 24)),
      })),
    };
    return NextResponse.json(zahlenFrei ? antwort : ohneZahlen(antwort));
  } catch (error: any) {
    console.error('[Dashboard API] CRASH:', error);
    return NextResponse.json({ error: error.message, success: false }, { status: 500 });
  }
}