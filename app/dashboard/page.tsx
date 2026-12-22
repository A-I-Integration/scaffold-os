"use client";

import { useEffect, useState } from "react";
import { projekteFuerAnsicht, type AnsichtsGruppe } from "@/lib/dashboard-projektliste";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { starteNeuesAufmass } from "@/lib/aufmass-projekt-session";
import MieteEndeCard from "@/components/dashboard/MieteEndeCard";
import GenehmigungenCard from "@/components/dashboard/GenehmigungenCard";
import AnfrageAbgabeCard from "@/components/dashboard/AnfrageAbgabeCard";
import NeueAnfragenCard from "@/components/dashboard/NeueAnfragenCard";
import AnfrageAntwortCard from "@/components/dashboard/AnfrageAntwortCard";
import AusschreibungFristCard from "@/components/dashboard/AusschreibungFristCard";
import AufgabenCard from "@/components/dashboard/AufgabenCard";
import MonatsabrechnungCard from "@/components/dashboard/MonatsabrechnungCard";
import GeruestStatusCard from "@/components/dashboard/GeruestStatusCard";
import {
  RefreshCw, Plus, AlertTriangle, CalendarDays, Euro, Users, Warehouse,
  CheckCircle2, RotateCcw, Trash2, Inbox,
} from "lucide-react";

// ============================================================
// SCAFFOLD OS – Dashboard (Apple-Look, helles Design)
//
// Funktionen UNVERÄNDERT:
// • Gruppierte Abschnitte: Alerts → Betrieb heute → Finanzen →
//   Team & Lager → Charts → Projekte
// • KPI-Karten anklickbar, springen in den passenden Bereich
// • Projekte direkt abschließen / wieder öffnen / löschen
//   (Admin + Dispo, Sicherheitsabfrage)
// • Hinweis, wenn Geldbeträge 0 € sind (kein Aufmaß-Preis)
// • Daten aus /api/dashboard/stats, Live-Update alle 15 s
// Optik: hell (#fbfbfd), Brand-Orange #E8590C, weiche Karten.
// ============================================================

interface Project {
  id: string;
  name: string;
  customer: string;
  margin: number;
  value: number;
  status: string;
  art?: string;
  daysSinceUpdate: number;
}

interface Alert {
  severity: string;
  icon: string;
  title: string;
  message: string;
  action: string;
  actionLabel: string;
}

interface Stats {
  activeProjectsCount: number;
  completedProjectsCount: number;
  anfragenOffenCount?: number;
  vorlaufCount?: number;
  geruestStehtCount?: number;
  totalProjects: number;
  avgMargin: number;
  totalRevenue: number;
  totalEstimatedCosts: number;
  totalEstimatedProfit: number;
  inventoryValue: number;
  criticalStockCount: number;
  totalArticles: number;
  totalEmployees: number;
  activeEmployees: number;
  absentEmployees: number;
  pendingTransports: number;
  inTransitTransports: number;
  toursToday: number;
  toursPlanned: number;
  toursInProgress: number;
  absentToday: number;
  pendingAbsences: number;
  hoursThisWeek: number;
  withValueCount: number;
  anfragenCount?: number;
  gewinnProjekte?: number;
  ohneKostenCount?: number;
  kalkPruefenCount?: number;
  kalkPruefenListe?: { id: string; name: string; kunde: string; wert: number; marge: number }[];
}

interface RevenueMonth { month: string; revenue: number; count: number }
interface MarginDist { '0-10%': number; '10-20%': number; '20-30%': number; '30%+': number; 'Keine': number }
interface TopProfit { id: string; name: string; revenue: number; profit: number; margin: number }
interface ChartsData {
  revenueByMonth: RevenueMonth[];
  marginDistribution: MarginDist;
  topProfitProjects: TopProfit[];
}
interface MonthRechnung { id: string; nummer: string; kunde: string; projectId: string | null; projekt: string; datum: string; netto: number }
interface MonthProject {
  id: string; name: string; customer: string; status: string;
  value: number; margin: number; profit: number; created_at: string;
  art?: string;
  gruppe?: string;
  phaseLabel?: string;
  kostenBekannt?: boolean;
  daysSinceUpdate: number;
}

// Für "Letzte Projekte": aktueller Monat als "YYYY-MM", gleiches Format
// wie monthKey serverseitig (getMonthKey in stats/route.ts).
function aktuellerMonatKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const MONATSNAMEN = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
function formatMonthLong(m: string) {
  const [y, mo] = m.split('-');
  return `${MONATSNAMEN[parseInt(mo, 10) - 1]} ${y}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [charts, setCharts] = useState<ChartsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [zeigeOnboarding, setZeigeOnboarding] = useState(false);
  const [projectsByMonth, setProjectsByMonth] = useState<Record<string, MonthProject[]>>({});
  const [rechnungenByMonth, setRechnungenByMonth] = useState<Record<string, MonthRechnung[]>>({});
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  // NEU (Bug-Report: "Aktualisieren-Button funktioniert nicht"): der Klick
  // hat vorher tatsächlich neu geladen, aber ohne jedes sichtbare Feedback
  // (kein Spinner, Button blieb unverändert) – wenn sich die Daten gerade
  // nicht geändert hatten, sah es für den Nutzer so aus, als würde gar
  // nichts passieren. `refreshing` macht den Klick jetzt sichtbar.
  const [refreshing, setRefreshing] = useState(false);
  // NEU (Bug-Report: "Letzte Projekte" wird sonst unbegrenzt lang):
  // Tabelle zeigt jetzt nur noch den gewählten Monat, Default = aktueller
  // Monat, Auswahl per Dropdown unter der Tabelle.
  const [letzteProjekteMonat, setLetzteProjekteMonat] = useState<string>(aktuellerMonatKey());
  // Klick auf eine Kennzahl (Vorlauf, Gerüst steht, Abgeschlossen): Tabelle zeigt alle Projekte der Gruppe aus allen Monaten
  const [gruppenFilter, setGruppenFilter] = useState<AnsichtsGruppe | null>(null);

  // Geschäftszahlen (Umsatz, Kosten, Gewinn, Marge, Lagerwert) nur für Freigeschaltete – der Server liefert sie sonst gar nicht
  const [zahlenGesperrt, setZahlenGesperrt] = useState(false);
  async function loadDashboard() {
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/dashboard/stats?t=${Date.now()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (!json.success) throw new Error(json.error || "API success=false");
      setStats(json.stats);
      setProjects(json.recentProjects || []);
      setAlerts(json.alerts || []);
      setCharts(json.charts || null);
      setZahlenGesperrt(json.zahlenGesperrt === true);
      setProjectsByMonth(json.projectsByMonth || {});
      setRechnungenByMonth(json.rechnungenByMonth || {});
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    // PERFORMANCE-FIX: War 15s – bei vielen gleichzeitig offenen Dashboard-
    // Tabs (mehrere Nutzer einer Firma) macht jeder Tab bei jedem Tick ~8
    // volle Tabellen-Abfragen. 45s hält das Dashboard weiterhin "live"
    // genug für eine Übersichtsseite, senkt die Last aber um Faktor 3.
    const interval = setInterval(loadDashboard, 45000);
    // Onboarding-Banner: nur für Admins, solange Ersteinrichtung offen ist
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: profil } = await supabase
          .from('profiles').select('role').eq('id', user.id).single();
        if (profil?.role !== 'admin') return;
        const c = await fetch('/api/company', { cache: 'no-store' }).then(r => r.json());
        if (c?.success && !c.company?.onboarding_done) setZeigeOnboarding(true);
      } catch { /* still bleiben */ }
    })();
    return () => clearInterval(interval);
  }, []);

  // Hinweis „Ersteinrichtung“ dauerhaft ausblenden (setzt wie der Assistent onboarding_done im Firmenprofil)
  async function onboardingAusblenden() {
    setZeigeOnboarding(false);
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ onboarding_done: true }) });
      if (!r.ok) setZeigeOnboarding(true);
    } catch { setZeigeOnboarding(true); }
  }

  // ─── Projekt abschließen / wieder öffnen ───
  async function setProjectStatus(p: Project, status: 'active' | 'completed') {
    setBusyId(p.id);
    setMsg("");
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, status }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg(status === 'completed' ? `✅ „${p.name}" abgeschlossen.` : `✅ „${p.name}" wieder geöffnet.`);
      await loadDashboard();
    } catch (e: any) {
      setMsg('Fehler: ' + e.message);
    } finally {
      setBusyId(null);
    }
  }

  // ─── Projekt löschen (mit Sicherheitsabfrage) ───
  async function deleteProject(p: Project) {
    if (!window.confirm(`Projekt „${p.name}" wirklich löschen?\n\nDas kann nicht rückgängig gemacht werden. Falls Touren/Transporte/Zeiten damit verknüpft sind, wird das Löschen verweigert – dann besser abschließen.`)) return;
    setBusyId(p.id);
    setMsg("");
    try {
      const res = await fetch(`/api/projects?id=${p.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg(`✅ „${p.name}" gelöscht.`);
      await loadDashboard();
    } catch (e: any) {
      setMsg('Fehler: ' + e.message);
    } finally {
      setBusyId(null);
    }
  }

  // ─── CHART HELPERS (unverändert) ───
  function formatCurrency(val: number) {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M €`;
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k €`;
    return `${Math.round(val)} €`;
  }
  function formatMonth(m: string) {
    const [y, mo] = m.split('-');
    return `${mo}/${y}`;
  }

  const maxRevenue = charts?.revenueByMonth?.length
    ? Math.max(...charts.revenueByMonth.map(d => d.revenue)) * 1.1
    : 1;
  const marginTotal = charts?.marginDistribution
    ? Object.values(charts.marginDistribution).reduce((a, b) => a + b, 0)
    : 1;

  // NEU: Projekte des im Dropdown gewählten Monats für "Letzte Projekte".
  // aktuellerMonatKey() steht immer als Option zur Verfügung, auch wenn in
  // diesem Monat noch kein Projekt angelegt wurde (dann leere Liste statt
  // fehlender Dropdown-Option).
  const letzteProjekteListe = projekteFuerAnsicht({ projectsByMonth, monat: letzteProjekteMonat, aktuellerMonat: aktuellerMonatKey(), gruppe: gruppenFilter });
  // Anfragen sind keine Projekte: eigene Tabelle unter den Aufträgen
  const auftraegeImMonat = letzteProjekteListe.filter((p) => p.art !== "Anfrage");
  const anfragenImMonat = letzteProjekteListe.filter((p) => p.art === "Anfrage");
  // Tabelle für Aufträge und Anfragen (gleiche Spalten, gleiche Aktionen)
  const projektTabelle = (liste: MonthProject[]) => (
            <div className="bg-white border border-[var(--os-linie)] rounded-md overflow-x-auto">
              <table className="w-full text-left min-w-[720px]">
                <thead className="bg-[#f5f5f7] text-[#86868b] text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Projekt</th>
                    <th className="px-4 py-3">Kunde</th>
                    <th className="px-4 py-3">Wert</th>
                    <th className="px-4 py-3">Marge</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Update</th>
                    <th className="px-4 py-3 text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {liste.map((p) => (
                    <tr key={p.id} className="hover:bg-[#f5f5f7] transition-colors cursor-pointer"
                      onClick={() => router.push(`/aufmass/cockpit/${p.id}`)}>
                      <td className="px-4 py-3 font-medium text-[#1d1d1f]">{p.name}</td>
                      <td className="px-4 py-3 text-[#86868b]">{p.customer}</td>
                      <td className="px-4 py-3 text-emerald-600">
                        {p.value > 0 ? `${p.value.toLocaleString("de-DE")} €` : "–"}
                      </td>
                      <td className="px-4 py-3">
                        {p.margin > 0 ? (
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            p.margin >= 25 ? "bg-emerald-50 text-emerald-700" :
                            p.margin >= 15 ? "bg-amber-50 text-amber-700" :
                            "bg-red-50 text-red-600"
                          }`}>
                            {p.margin}%
                          </span>
                        ) : (
                          <span className="text-[#86868b]">–</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          p.status === "active" ? "bg-orange-50 text-[#e8590c]" :
                          p.status === "completed" ? "bg-emerald-50 text-emerald-700" :
                          "bg-[#f5f5f7] text-[#86868b]"
                        }`}>
                          {p.status === "entwurf" ? "Entwurf" : p.status === "active" ? "Aktiv" : p.status === "completed" ? "Abgeschlossen" : p.status}
                        </span>
                        {p.art === "Anfrage" && <span className="ml-1 px-2 py-0.5 rounded text-xs bg-blue-50 text-blue-700" data-testid="projekt-art-anfrage">Anfrage</span>}
                        {p.art !== "Anfrage" && p.phaseLabel && p.status !== "completed" && (
                          <span className={`ml-1 px-2 py-0.5 rounded text-xs ${p.gruppe === "geruest_steht" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`} data-testid="projekt-phase">{p.phaseLabel}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#86868b] text-sm">
                        {p.daysSinceUpdate === 0 ? "Heute" : `vor ${p.daysSinceUpdate} Tagen`}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex gap-2">
                          {p.status === "active" ? (
                            <button
                              disabled={busyId === p.id}
                              onClick={() => setProjectStatus(p, 'completed')}
                              title="Projekt abschließen"
                              className="inline-flex items-center gap-1 text-xs border border-[var(--os-linie)] hover:border-emerald-500 text-[#424245] hover:text-emerald-600 px-2.5 py-1.5 rounded transition-colors disabled:opacity-40">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Abschließen
                            </button>
                          ) : p.status === "entwurf" ? null : (
                            <button
                              disabled={busyId === p.id}
                              onClick={() => setProjectStatus(p, 'active')}
                              title="Projekt wieder öffnen"
                              className="inline-flex items-center gap-1 text-xs border border-[var(--os-linie)] hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] px-2.5 py-1.5 rounded transition-colors disabled:opacity-40">
                              <RotateCcw className="w-3.5 h-3.5" /> Öffnen
                            </button>
                          )}
                          <button
                            disabled={busyId === p.id}
                            onClick={() => deleteProject(p)}
                            title="Projekt löschen"
                            className="inline-flex items-center gap-1 text-xs border border-[var(--os-linie)] hover:border-red-500 text-[#424245] hover:text-red-600 px-2.5 py-1.5 rounded transition-colors disabled:opacity-40">
                            <Trash2 className="w-3.5 h-3.5" /> Löschen
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
  );
  const letzteProjekteMonate = Array.from(
    new Set([...Object.keys(projectsByMonth), aktuellerMonatKey()])
  ).sort().reverse();

  if (loading && !stats) {
    return (
      <div className="min-h-screen bg-[var(--os-grund)] text-[#1d1d1f] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e8590c] mx-auto mb-4" />
          <p className="text-[#86868b]">Dashboard wird geladen …</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--os-grund)] text-[#1d1d1f] p-4 md:p-8">
      <div className="max-w-[1400px] mx-auto">

        {/* ─── Kopf ─── */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">Übersicht</h1>
            <p className="text-[#86868b] text-sm mt-1">Live-Übersicht · aktualisiert alle 45 s</p>
          </div>
          <div className="flex gap-3">
            <button onClick={loadDashboard} disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-[var(--os-linie)] hover:border-[#e8590c] text-[#1d1d1f] rounded text-sm transition-colors disabled:opacity-60 disabled:cursor-wait">
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Aktualisiert …' : 'Aktualisieren'}
            </button>
            <button onClick={() => { starteNeuesAufmass(); router.push("/aufmass/schritt1"); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#e8590c] hover:bg-[#d9480f] text-[#171b20] rounded text-sm font-semibold transition-colors">
              <Plus className="w-4 h-4" /> Neues Aufmaß
            </button>
          </div>
        </div>

        {/* ─── Onboarding-Hinweis (nur Admin, bis Ersteinrichtung fertig) ─── */}
        {zeigeOnboarding && (
          <div className="bg-blue-50 border border-blue-200 rounded-md p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-blue-900">Ersteinrichtung noch nicht abgeschlossen</div>
              <div className="text-sm text-blue-700">Firmenprofil, Stammdaten und Demo-Daten – der Assistent führt Sie in 3 Schritten durch.</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={onboardingAusblenden} data-testid="onboarding-ausblenden"
                title="Die Einrichtung gilt dann als erledigt, der Hinweis verschwindet für alle Administratoren."
                className="px-4 py-2 bg-white hover:bg-blue-100 text-blue-800 border border-blue-300 rounded text-sm font-semibold transition-colors">
                Schon eingerichtet – ausblenden
              </button>
              <button onClick={() => router.push('/onboarding')}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-semibold transition-colors">
                Einrichtung starten →
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-md p-4 mb-6 text-red-700">
            Fehler: {error}
          </div>
        )}
        {msg && (
          <div className={`rounded-md p-3 text-sm mb-6 ${msg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg}
          </div>
        )}

        {/* Mietende in Kürze (blendet sich selbst aus, wenn nichts ansteht) */}
        <MieteEndeCard />
        <GeruestStatusCard />
        <GenehmigungenCard />
        <NeueAnfragenCard />
        <AnfrageAbgabeCard />
        <AusschreibungFristCard />
        <AnfrageAntwortCard />
        <AufgabenCard />
        <MonatsabrechnungCard />

        {/* ═══ 1) ALERTS – Wichtigstes zuerst ═══ */}
        {alerts.length > 0 && (
          <Section icon={<AlertTriangle className="w-5 h-5 text-red-500" />} title="Handlungsbedarf">
            <div className="space-y-2">
              {alerts.map((a, i) => (
                <div key={i} className={`flex items-center justify-between gap-3 p-4 rounded-md border ${
                  a.severity === "critical" ? "bg-red-50 border-red-200" : "bg-amber-50 border-amber-200"
                }`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xl shrink-0">{a.icon}</span>
                    <div className="min-w-0">
                      <p className="font-medium text-[#1d1d1f]">{a.title}</p>
                      <p className="text-sm text-[#86868b] truncate">{a.message}</p>
                    </div>
                  </div>
                  <button onClick={() => {
                    // FIX (Bug-Report: "neues Aufmaß soll immer leer sein"): auch
                    // dieser Alert-Button führt zu einem NEUEN, noch nicht
                    // gespeicherten Aufmaß (kein ?id= im Ziel) – muss also
                    // genauso zurückgesetzt werden wie die anderen "Neues
                    // Aufmaß"-Einstiege, sonst könnten Reste eines vorherigen,
                    // nie gespeicherten Versuchs durchscheinen.
                    if (a.action.startsWith('/aufmass/schritt1') && !a.action.includes('?id=')) starteNeuesAufmass();
                    router.push(a.action);
                  }}
                    className="shrink-0 px-3 py-1.5 bg-white border border-[var(--os-linie)] hover:border-[#e8590c] text-[#1d1d1f] rounded text-sm transition-colors">
                    {a.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ═══ 2) BETRIEB HEUTE ═══ */}
        {stats && (
          <Section icon={<CalendarDays className="w-5 h-5 text-blue-500" />} title="Betrieb heute">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <KpiCard label="Touren heute" value={stats.toursToday} color="text-blue-600" href="/touren" />
              <KpiCard label="Unterwegs" value={stats.toursInProgress} color={stats.toursInProgress > 0 ? "text-[#e8590c]" : "text-[#86868b]"} href="/touren" />
              <KpiCard label="Geplante Touren" value={stats.toursPlanned} color="text-violet-600" href="/touren" />
              <KpiCard label="Stunden (7 Tage)" value={stats.hoursThisWeek.toLocaleString("de-DE")} color="text-emerald-600" href="/zeiterfassung" />
              <KpiCard label="Abwesend heute" value={stats.absentToday} color={stats.absentToday > 0 ? "text-red-600" : "text-emerald-600"} href="/planung" />
              <KpiCard label="Offene Anträge" value={stats.pendingAbsences} color={stats.pendingAbsences > 0 ? "text-[#e8590c]" : "text-[#86868b]"} href="/disposition?bereich=mitarbeiter&tab=absences" />
            </div>
          </Section>
        )}

        {/* ═══ 3) FINANZEN ═══ */}
        {stats && (
          <Section icon={<Euro className="w-5 h-5 text-emerald-500" />} title="Finanzen">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              <KpiCard label="Anfragen" value={stats.anfragenOffenCount ?? 0} color="text-blue-600" href="#anfragen" />
              <KpiCard label="Projekte im Vorlauf" value={stats.vorlaufCount ?? 0} color="text-[#e8590c]" href="#projekte" onKlick={() => setGruppenFilter("vorlauf")} />
              <KpiCard label="Gerüst steht" value={stats.geruestStehtCount ?? 0} color="text-emerald-600" href="#projekte" onKlick={() => setGruppenFilter("geruest_steht")} />
              <KpiCard label="Abgeschlossen" value={stats.completedProjectsCount} color="text-[#86868b]" href="#projekte" onKlick={() => setGruppenFilter("beendet")} />
              {!zahlenGesperrt && <>
              <KpiCard label="Umsatz (bezahlt)" value={formatCurrency(stats.totalRevenue)} color="text-emerald-600" href="#projekte" />
              <KpiCard label="Gesch. Kosten" value={formatCurrency(stats.totalEstimatedCosts)} color="text-red-600" href="#projekte" />
              <KpiCard label="Gesch. Gewinn" value={formatCurrency(stats.totalEstimatedProfit)} color="text-emerald-600" href="#projekte" />
              <KpiCard label="Ø Marge" value={`${stats.avgMargin}%`} color={stats.avgMargin < 15 ? "text-red-600" : "text-emerald-600"} href="#projekte" />
              </>}
            </div>
            {!zahlenGesperrt && (stats.kalkPruefenCount ?? 0) > 0 && (
              <div className="text-xs text-red-600 mt-2" data-testid="dashboard-kalk-pruefen">
                <p>Kalkulation prüfen: {stats.kalkPruefenCount} Projekt{stats.kalkPruefenCount === 1 ? '' : 'e'} mit Marge unter −100 % – nicht in Kosten, Gewinn und Marge enthalten.</p>
                <ul className="mt-1 space-y-0.5">
                  {(stats.kalkPruefenListe ?? []).map((k) => (
                    <li key={k.id}>
                      <button onClick={() => router.push(`/aufmass/cockpit/${k.id}`)} className="underline hover:text-red-800 text-left">
                        {k.name}{k.kunde && k.kunde !== k.name ? ` (${k.kunde})` : ''} – Wert {formatCurrency(k.wert)}, Marge {k.marge} %
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!zahlenGesperrt && (stats.ohneKostenCount ?? 0) > 0 && (
              <p className="text-xs text-[#86868b] mt-3" data-testid="dashboard-gewinn-hinweis">
                Kosten, Gewinn und Marge rechnen nur Aufträge, bei denen Kosten bekannt sind ({stats.gewinnProjekte ?? 0} Projekte). Bei {stats.ohneKostenCount} Aufträgen mit Wert fehlt eine Marge oder Kalkulation; sie fehlen in Kosten, Gewinn und Marge. Der Umsatz zählt nur bezahlte Rechnungen.
              </p>
            )}
            {zahlenGesperrt && <p className="text-xs text-[#86868b] mt-3" data-testid="dashboard-zahlen-gesperrt">Umsatz, Kosten, Gewinn und Marge sind für diesen Zugang nicht freigeschaltet.</p>}
            {!zahlenGesperrt && stats.withValueCount === 0 && stats.totalProjects > 0 && (
              <p className="text-xs text-[#86868b] mt-3">
                {(stats.anfragenCount ?? 0) > 0
                  ? `Umsatz/Kosten/Gewinn/Marge stehen auf 0, weil sie nur bestätigte Aufträge zählen. Aktuell sind ${stats.anfragenCount} von ${stats.totalProjects} Projekten noch Anfrage oder Angebot. Mit „Auftrag erteilt“ in der Projektliste zählt ein Projekt mit.`
                  : "Umsatz/Kosten/Gewinn/Marge stehen auf 0, weil noch kein Auftrag einen Preis hat. Sobald ein Aufmaß komplett durchgerechnet ist, füllen sich diese Werte automatisch."}
              </p>
            )}
          </Section>
        )}

        {/* ═══ 4) TEAM & LAGER ═══ */}
        {stats && (
          <Section icon={<Users className="w-5 h-5 text-[#e8590c]" />} title="Team & Lager">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <KpiCard label="Mitarbeiter aktiv" value={stats.activeEmployees} color="text-emerald-600" href="/planung" />
              <KpiCard label="Langzeit abwesend" value={stats.absentEmployees} color={stats.absentEmployees > 0 ? "text-[#e8590c]" : "text-[#86868b]"} href="/planung" />
              {!zahlenGesperrt && <KpiCard label="Lagerwert" value={formatCurrency(stats.inventoryValue)} color="text-blue-600" href="/lager" />}
              <KpiCard label="Artikel kritisch" value={stats.criticalStockCount} color={stats.criticalStockCount > 0 ? "text-red-600" : "text-emerald-600"} href="/prognose" />
              <KpiCard label="Transporte offen" value={stats.pendingTransports} color={stats.pendingTransports > 0 ? "text-[#e8590c]" : "text-[#86868b]"} href="/lager" />
              <KpiCard label="Unterwegs (Transport)" value={stats.inTransitTransports} color="text-blue-600" href="/lager" />
            </div>
          </Section>
        )}

        {/* ═══ 5) CHARTS ═══ */}
        {charts && !zahlenGesperrt && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Umsatz pro Monat */}
            <div className="bg-white border border-[var(--os-linie)] rounded-md p-6">
              <h3 className="text-lg font-semibold text-[#1d1d1f] mb-4">📊 Umsatz pro Monat</h3>
              {charts.revenueByMonth.length === 0 ? (
                <p className="text-[#86868b] text-sm">Noch kein Umsatz – gezählt werden nur bezahlte Rechnungen.</p>
              ) : (
                <div className="space-y-3">
                  {charts.revenueByMonth.map((d) => (
                    <div key={d.month} className="flex items-center gap-3 cursor-pointer group"
                      onClick={() => setSelectedMonth(selectedMonth === d.month ? null : d.month)}
                      title="Klicken für die Projektliste dieses Monats">
                      <div className={`w-16 text-xs text-right shrink-0 ${selectedMonth === d.month ? 'text-[#e8590c] font-semibold' : 'text-[#86868b]'}`}>
                        {formatMonth(d.month)}
                      </div>
                      <div className={`flex-1 h-8 bg-[#f5f5f7] rounded overflow-hidden relative transition-all ${
                        selectedMonth === d.month ? 'ring-2 ring-[#e8590c]' : 'group-hover:ring-1 group-hover:ring-[#e8590c]/40'
                      }`}>
                        <div className="h-full bg-[#e8590c]/85 rounded transition-all duration-700"
                          style={{ width: `${Math.max(5, (d.revenue / maxRevenue) * 100)}%` }} />
                        <span className="absolute inset-0 flex items-center px-3 text-xs font-medium text-[#1d1d1f]">
                          {formatCurrency(d.revenue)} ({d.count} Rechnung{d.count === 1 ? '' : 'en'})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Monats-Drilldown: Projektliste zum angeklickten Monat, druckbar */}
              {selectedMonth && (
                <MonthDrilldown
                  month={selectedMonth}
                  monthLabel={formatMonth(selectedMonth)}
                  rechnungen={rechnungenByMonth[selectedMonth] || []}
                  onClose={() => setSelectedMonth(null)}
                  onOpenProject={(id) => router.push(`/aufmass/cockpit/${id}`)}
                />
              )}
            </div>

            {/* Margen-Verteilung */}
            <div className="bg-white border border-[var(--os-linie)] rounded-md p-6">
              <h3 className="text-lg font-semibold text-[#1d1d1f] mb-4">📈 Margen-Verteilung</h3>
              {marginTotal === 0 ? (
                <p className="text-[#86868b] text-sm">Noch keine Marge-Daten vorhanden.</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(charts.marginDistribution).map(([label, count]) => {
                    if (count === 0) return null;
                    const pct = (count / marginTotal) * 100;
                    const barColor =
                      label === '30%+' ? 'bg-emerald-500' :
                      label === '20-30%' ? 'bg-emerald-400' :
                      label === '10-20%' ? 'bg-amber-400' :
                      label === '0-10%' ? 'bg-red-500' :
                      'bg-[#86868b]';
                    return (
                      <div key={label} className="flex items-center gap-3">
                        <div className="w-20 text-xs text-[#86868b] text-right shrink-0">{label}</div>
                        <div className="flex-1 h-8 bg-[#f5f5f7] rounded overflow-hidden relative">
                          <div className={`h-full ${barColor}/80 rounded transition-all duration-700`} style={{ width: `${Math.max(5, pct)}%` }} />
                          <span className="absolute inset-0 flex items-center px-3 text-xs font-medium text-[#1d1d1f]">
                            {count} Projekt{count !== 1 ? 'e' : ''} ({Math.round(pct)}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top-Gewinn-Projekte */}
        {charts && !zahlenGesperrt && charts.topProfitProjects.length > 0 && (
          <div className="bg-white border border-[var(--os-linie)] rounded-md p-6 mb-8">
            <h3 className="text-lg font-semibold text-[#1d1d1f] mb-4">🏆 Top-Gewinn-Projekte</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {charts.topProfitProjects.map((p) => (
                <div key={p.id}
                  className="bg-[#f5f5f7] rounded-md p-4 hover:ring-1 hover:ring-[#e8590c]/40 transition cursor-pointer"
                  onClick={() => router.push(`/aufmass/cockpit/${p.id}`)}>
                  <div className="text-sm font-medium text-[#1d1d1f] truncate">{p.name}</div>
                  <div className="text-xs text-[#86868b] mt-1">Umsatz: {formatCurrency(p.revenue)}</div>
                  <div className="text-lg font-bold text-emerald-600 mt-2">+{formatCurrency(p.profit)}</div>
                  <div className="text-xs text-[#86868b]">Marge: {p.margin}%</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═══ 6) PROJEKTE – mit Abschließen / Löschen ═══ */}
        <div id="projekte">
          <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[var(--os-text-leise)] mb-3 flex items-center gap-2 border-b border-[var(--os-linie)] pb-2">
            <Warehouse className="w-5 h-5 text-[#e8590c]" /> Letzte Projekte {auftraegeImMonat.length > 0 && `(${auftraegeImMonat.length})`}
          </h2>

          {gruppenFilter && (
            <div className="mb-3 flex items-center gap-2 text-sm" data-testid="dashboard-gruppenfilter">
              <span className="rounded bg-orange-50 px-2 py-1 text-[#e8590c]">Alle Monate: {gruppenFilter === "vorlauf" ? "Im Vorlauf" : gruppenFilter === "geruest_steht" ? "Gerüst steht" : "Abgeschlossen"}</span>
              <button type="button" className="text-[#86868b] underline" onClick={() => setGruppenFilter(null)} data-testid="dashboard-gruppenfilter-weg">Filter aufheben</button>
            </div>
          )}
          {(stats?.totalProjects ?? 0) === 0 ? (
            <div className="bg-white border border-[var(--os-linie)] rounded-md p-8 text-center">
              <p className="text-[#86868b] mb-4">Keine Projekte gefunden.</p>
              <button onClick={() => { starteNeuesAufmass(); router.push("/aufmass/schritt1"); }}
                className="px-4 py-2 bg-[#e8590c] hover:bg-[#d9480f] text-[#171b20] rounded text-sm font-semibold transition-colors">
                Erstes Aufmaß anlegen
              </button>
            </div>
          ) : auftraegeImMonat.length === 0 ? (
            <div className="bg-white border border-[var(--os-linie)] rounded-md p-8 text-center" data-testid="dashboard-keine-auftraege">
              <p className="text-[#86868b]">{gruppenFilter ? "Keine Projekte in dieser Gruppe." : <>Keine beauftragten Projekte im gewählten Monat ({formatMonthLong(letzteProjekteMonat)}).</>}</p>
            </div>
          ) : (
            projektTabelle(auftraegeImMonat)
          )}

          <h2 id="anfragen" className="text-[13px] font-semibold uppercase tracking-wider text-[var(--os-text-leise)] mt-8 mb-3 flex items-center gap-2 border-b border-[var(--os-linie)] pb-2">
            <Inbox className="w-5 h-5 text-blue-600" /> Anfragen {anfragenImMonat.length > 0 && `(${anfragenImMonat.length})`}
          </h2>
          {anfragenImMonat.length === 0 ? (
            <div className="bg-white border border-[var(--os-linie)] rounded-md p-6 text-center" data-testid="dashboard-keine-anfragen">
              <p className="text-[#86868b]">Keine offenen Anfragen im gewählten Monat ({formatMonthLong(letzteProjekteMonat)}).</p>
            </div>
          ) : (
            projektTabelle(anfragenImMonat)
          )}

          {/* NEU: Monatsauswahl für "Letzte Projekte" – Default aktueller Monat,
              damit die Seite nicht unbegrenzt lang wird, alte Monate bleiben
              aber über das Dropdown erreichbar. */}
          <div className="flex items-center gap-2 mt-3">
            <label htmlFor="letzte-projekte-monat" className="text-sm text-[#86868b]">Monat:</label>
            <select
              id="letzte-projekte-monat"
              value={letzteProjekteMonat}
              onChange={(e) => setLetzteProjekteMonat(e.target.value)}
              className="bg-white border border-[var(--os-linie)] rounded px-3 py-1.5 text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
            >
              {letzteProjekteMonate.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLong(m)}{m === aktuellerMonatKey() ? ' (aktuell)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Abschnitts-Rahmen ───
function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[var(--os-text-leise)] mb-3 flex items-center gap-2 border-b border-[var(--os-linie)] pb-2">{icon} {title}</h2>
      {children}
    </div>
  );
}

// ─── Monats-Drilldown: druckbare/speicherbare Projektliste eines Monats ───
function MonthDrilldown({
  month, monthLabel, rechnungen, onClose, onOpenProject,
}: {
  month: string; monthLabel: string; rechnungen: MonthRechnung[];
  onClose: () => void; onOpenProject: (id: string) => void;
}) {
  const printAreaId = "monats-druckbereich";
  const gesamt = rechnungen.reduce((s, r) => s + (r.netto || 0), 0);
  const datum = (iso: string) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "");

  function drucken() {
    window.print();
  }

  return (
    <div className="mt-5 border-t border-[var(--os-linie)] pt-5">
      {/* Nur dieser Bereich wird gedruckt (Browser-Druckdialog = "Drucken" oder "Als PDF speichern") */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #${printAreaId}, #${printAreaId} * { visibility: visible; }
          #${printAreaId} { position: absolute; top: 0; left: 0; width: 100%; padding: 24px; }
          #${printAreaId} .no-print { display: none !important; }
        }
      `}</style>

      <div id={printAreaId}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h4 className="text-base font-semibold text-[#1d1d1f]">
            Bezahlte Rechnungen – {monthLabel} ({rechnungen.length})
          </h4>
          <div className="no-print flex gap-2">
            <button onClick={drucken}
              className="px-3 py-1.5 bg-white border border-[var(--os-linie)] hover:border-[#e8590c] text-[#1d1d1f] rounded text-xs transition-colors">
              🖨️ Drucken / Als PDF speichern
            </button>
            <button onClick={onClose}
              className="px-3 py-1.5 bg-white border border-[var(--os-linie)] hover:border-red-400 text-[#1d1d1f] rounded text-xs transition-colors">
              Schließen
            </button>
          </div>
        </div>

        {rechnungen.length === 0 ? (
          <p className="text-[#86868b] text-sm">Keine bezahlten Rechnungen in diesem Monat.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-[#f5f5f7] text-[#86868b] text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Rechnung</th>
                  <th className="px-3 py-2">Kunde</th>
                  <th className="px-3 py-2">Projekt</th>
                  <th className="px-3 py-2">Datum</th>
                  <th className="px-3 py-2 text-right">Netto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {rechnungen.map((r) => (
                  <tr key={r.id} className={`no-print-hover ${r.projectId ? "hover:bg-[#f5f5f7] cursor-pointer" : ""}`}
                    onClick={() => { if (r.projectId) onOpenProject(r.projectId); }}>
                    <td className="px-3 py-2 font-medium text-[#1d1d1f]">{r.nummer}</td>
                    <td className="px-3 py-2 text-[#86868b]">{r.kunde}</td>
                    <td className="px-3 py-2 text-[#86868b]">{r.projekt || "–"}</td>
                    <td className="px-3 py-2 text-[#86868b]">{datum(r.datum)}</td>
                    <td className="px-3 py-2 text-right text-emerald-600">{r.netto.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--os-linie)] font-semibold">
                  <td className="px-3 py-2" colSpan={4}>Summe (netto, bezahlt)</td>
                  <td className="px-3 py-2 text-right text-emerald-700" data-testid="monat-summe">{gesamt.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── KPI-Karte (optional anklickbar) ───
function KpiCard({ label, value, color, href, onKlick }: { label: string; value: string | number; color: string; href?: string; onKlick?: () => void }) {
  const router = useRouter();
  const clickable = !!href;
  return (
    <div
      onClick={clickable ? () => { onKlick?.(); router.push(href!) } : undefined}
      className={`bg-white border border-[var(--os-linie)] border-t-2 border-t-[#171b20] rounded-md p-4 transition ${
        clickable ? 'cursor-pointer hover:border-[var(--os-akzent)]' : ''
      }`}
      title={clickable ? 'Bereich öffnen' : undefined}
    >
      <p className="text-[#86868b] text-xs uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-xl font-bold ${color}`}>{value}</p>
    </div>
  );
}
