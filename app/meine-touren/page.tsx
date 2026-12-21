'use client';

import ZeitKnoepfe from '@/components/ZeitKnoepfe';
import MeineEinsaetze from '@/components/MeineEinsaetze';
import MeinStundenzettel from '@/components/MeinStundenzettel';
import MeineDokumenteInhalt from '@/components/MeineDokumenteInhalt';
import { useState, useEffect, useCallback, useRef } from 'react';
import { formatUhrzeit, formatDauer, fahrtdauerMinuten, standortErfassungAn } from '@/lib/touren/hof';
import { getEmployees, createAbsence } from '@/lib/actions/employees';
import UrlaubskontoKarte from '@/components/UrlaubskontoKarte';
import type { EmployeeWithSkills } from '@/types/employees';
import ProjektDokumentation from '@/components/ProjektDokumentation';
import Link from 'next/link';
import { Wrench, Navigation, Clock, FolderOpen, FileText } from 'lucide-react';
import BaustellenmappeMitarbeiter from '@/components/BaustellenmappeMitarbeiter';
import { FreigabeBadge, useFreigabeStatus } from '@/components/FreigabeBadge';
import { gruppiereStopps, routenAdressen, uhrzeitKurz, type StoppGruppe } from '@/lib/touren/stopp-gruppen';
import { baueTourPackliste, alleKeys } from '@/lib/touren/packliste';
import { legeNachtragVorOrtAn } from '@/lib/nachtrag-client';
import { starteNeuesAufmass } from '@/lib/aufmass-projekt-session';
import { lokalesDatumIso } from '@/lib/datum';

// ============================================================
// SCAFFOLD OS – Mitarbeiter-Bereich (Bauleiter / Mitarbeiter)
//
// Zentrale Startseite mit 2 Reitern – "oben" (über den Reitern)
// bleibt sichtbar, wer eingeloggt ist (Namens-Erkennung),
// unabhängig vom gewählten Reiter:
//   1. Werkzeuge   – Zugang zu Aufmaß/CAD/Brücke/Traggerüst/GAEB,
//                    darunter die Baustellen-Dokumentation
//                    (bestehende /dokumentation-Logik, mit
//                    vorausgewähltem eigenen Mitarbeiter)
//   2. Mitarbeiter – Tour des Tages, Packliste, Zeiterfassung,
//                    Krank/Urlaub (bisheriger Seiteninhalt,
//                    UNVERÄNDERT übernommen), darunter die
//                    Lohnabrechnungen (ansehen, versenden, als
//                    PDF speichern)
// ============================================================

interface Stop {
  id: string; stop_order: number; address: string; status: string;
  project_id?: string | null;
  notes?: string | null;
  transport_order?: {
    quantity: number; from_project_id?: string | null;
    inventory?: { name: string } | null;
    from_project?: { id?: string; name?: string | null; adresse?: string | null } | null;
  } | null;
}
interface Tour {
  id: string; name: string; status: string; planned_date: string; planned_start_time: string | null;
  vehicle?: { name: string; license_plate: string } | null;
  driver?: { name: string; employee_id?: string | null } | null;
  team_ids?: string[] | null;
  vehicle_id?: string | null;
  driver_id?: string | null;
  departed_at?: string | null;
  returned_at?: string | null;
  stops: Stop[];
}
interface TimeEntry {
  id: string; work_date: string; start_time: string | null; end_time: string | null;
  hours: number | null; note: string | null;
}
interface DokProject { id: string; name: string | null; adresse: string | null; status: string; }
interface PayrollDoc { id: string; month: string; file_name: string; uploaded_at: string; sent_at: string | null; }

const ME_KEY = 'scaffold_me_employee';
const PACK_KEY = 'scaffold_packliste_';
const DOK_PROJECT_KEY = 'scaffold_dokumentation_project';

type Tab = 'werkzeuge' | 'baustelle' | 'stundenzettel' | 'dokumente' | 'mitarbeiter';

function todayISO() { return lokalesDatumIso(); }
function fmtTime(iso: string | null) {
  if (!iso) return '–';
  return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export default function MeineTourenPage() {
  const [activeTab, setActiveTab] = useState<Tab>('mitarbeiter');
  const [employees, setEmployees] = useState<EmployeeWithSkills[]>([]);
  const [meId, setMeId] = useState<string>('');
  const [dispoAnzahl, setDispoAnzahl] = useState<number | null>(null);
  const [heutigerEinsatz, setHeutigerEinsatz] = useState<{ id: string; name: string } | null>(null);
  // Baustelle beim „Kommen“: null = nicht gewählt → heutiger Einsatz aus der Wochenplanung (falls vorhanden)
  const [stempelProjekte, setStempelProjekte] = useState<{ id: string; name: string }[]>([]);
  const [stempelWahl, setStempelWahl] = useState<string | null>(null);
  useEffect(() => {
    let aktiv = true;
    fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (aktiv && j.success) setStempelProjekte((j.projects || []).map((p: { id: string; name: string | null }) => ({ id: p.id, name: p.name || 'Ohne Name' })));
    }).catch(() => {});
    return () => { aktiv = false; };
  }, []);
  const [tours, setTours] = useState<Tour[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState('');
  // ─── "Fertig" / "Nicht fertig geworden" je Stopp (Phase 90) ───
  const [stoppLaeuft, setStoppLaeuft] = useState<Record<string, boolean>>({});
  const [stoppMsg, setStoppMsg] = useState<Record<string, string>>({});
  const [autoMe, setAutoMe] = useState<{ id: string; name: string } | null>(null);
  const [showAllHint, setShowAllHint] = useState(false);
  // Rolle des Logins (aus /api/me) – steuert, welche Werkzeug-Kacheln sichtbar sind
  const [rolle, setRolle] = useState<string | null>(null);
  // Vom Hof gefahren / Zurück auf dem Hof (+ GPS unterwegs)
  const [hofLaeuft, setHofLaeuft] = useState(false);
  const [hofMsg, setHofMsg] = useState('');
  // Einstellung "Standort bei Touren erfassen" (Standard an; der Server erzwingt sie zusätzlich)
  const [standortAn, setStandortAn] = useState(true);
  const gpsWatchRef = useRef<number | null>(null);
  const gpsLastSentRef = useRef(0);
  // team_ids auf tours enthält drivers.id (nicht employees.id, siehe
  // api/tours POST: team_ids = fDrivers, die Fahrer-Auswahl-IDs). Um zu
  // prüfen, ob "ich" (employees.id) im Team einer Tour stehe, brauchen wir
  // die Zuordnung drivers.id -> employee_id aus /api/drivers.
  const [meineFahrerIds, setMeineFahrerIds] = useState<string[]>([]);

  // Abwesenheit-Formular
  const [absType, setAbsType] = useState<'sick' | 'vacation' | 'weather' | 'flextime'>('sick');
  const [absFrom, setAbsFrom] = useState(todayISO());
  const [absTo, setAbsTo] = useState(todayISO());
  const [absReason, setAbsReason] = useState('');
  const [absSaving, setAbsSaving] = useState(false);
  const [absMsg, setAbsMsg] = useState('');

  // ─── Baustellen-Dokumentation (Reiter 3) ───
  const [dokProjects, setDokProjects] = useState<DokProject[]>([]);
  const [dokProjectId, setDokProjectId] = useState('');
  const [dokLoading, setDokLoading] = useState(false);

  // ─── Lohnabrechnungen (Reiter 4) ───
  const [lohnDocs, setLohnDocs] = useState<PayrollDoc[]>([]);
  const [lohnLoading, setLohnLoading] = useState(false);
  const [lohnMsg, setLohnMsg] = useState('');
  const [lohnSending, setLohnSending] = useState<string | null>(null);

  // Mitarbeiter laden + gespeicherte Auswahl
  useEffect(() => {
    (async () => {
      try {
        const emps = await getEmployees();
        setEmployees(emps.filter(e => e.status === 'active'));
        const saved = localStorage.getItem(ME_KEY);
        if (saved && emps.some(e => e.id === saved)) setMeId(saved);
      } catch (e) { console.error(e); }
    })();
  }, []);

  // Automatische Erkennung: Ist der Login mit einem Mitarbeiter verknüpft?
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/me', { cache: 'no-store' });
        const json = await res.json();
        if (json.success && typeof json.role === 'string') setRolle(json.role);
        if (json.success && json.employee) {
          setAutoMe({ id: json.employee.id, name: `${json.employee.first_name} ${json.employee.last_name}` });
          setMeId(json.employee.id);
          localStorage.setItem(ME_KEY, json.employee.id);
        }
      } catch { /* keine Verknüpfung → Namenswahl bleibt als Fallback */ }
    })();
  }, []);

  // Eigene Fahrer-IDs auflösen, sobald bekannt ist, wer "ich" bin – damit
  // Touren erkannt werden, in denen ich nur als Team-Mitglied (nicht als
  // Hauptfahrer) über team_ids eingeteilt bin.
  useEffect(() => {
    if (!meId) { setMeineFahrerIds([]); return; }
    (async () => {
      try {
        const res = await fetch('/api/drivers', { cache: 'no-store' });
        const json = await res.json();
        if (json.success) {
          setMeineFahrerIds(
            (json.drivers || []).filter((d: any) => d.employee_id === meId).map((d: any) => d.id)
          );
        }
      } catch (e) { console.error(e); }
    })();
  }, [meId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/tours?t=' + Date.now(), { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        const today = todayISO();
        const relevant = (json.tours || []).filter((t: Tour) =>
          t.planned_date >= today && t.status !== 'completed' && t.status !== 'cancelled'
        );
        // Persönliche Touren zuerst: bin ich Fahrer ODER im Team der Tour
        // (team_ids)? VORHER: nur der Fahrer sah seine Tour hier – ein als
        // Team-Mitglied (nicht Fahrer) eingeteilter Mitarbeiter sah "seine"
        // Tour nicht, obwohl er ihr zugewiesen war. team_ids enthält
        // drivers.id (nicht employees.id, s. api/tours POST), daher der
        // Abgleich über meineFahrerIds (aufgelöst aus /api/drivers).
        const mine = meId ? relevant.filter((t: Tour) =>
          t.driver?.employee_id === meId ||
          (t.team_ids || []).some((id) => meineFahrerIds.includes(id))
        ) : [];
        setShowAllHint(meId !== '' && mine.length === 0 && relevant.length > 0);
        setTours(mine.length > 0 ? mine : relevant);
      }
      if (meId) {
        const er = await fetch(`/api/time-entries?employee_id=${meId}&from=${todayISO()}`, { cache: 'no-store' });
        const ej = await er.json();
        if (ej.success) setEntries(ej.entries || []);
        // NEU (Phase 54): heutigen Wochenplan-Einsatz laden – zeigt sofort
        // Änderungen, die der Bauleiter/Disponent per Drag & Drop in der
        // Wochenplanung vorgenommen hat.
        try {
          const heute = todayISO();
          const wr = await fetch(`/api/wochenplanung?start=${heute}&end=${heute}`, { cache: 'no-store' });
          const wj = await wr.json();
          if (wj.success) {
            const meiner = (wj.einsaetze || []).find((e: any) => e.employee_id === meId);
            setHeutigerEinsatz(meiner?.project || null);
          }
        } catch { /* nicht kritisch, Rest der Seite funktioniert weiter */ }
      }
    } catch (e) { console.error(e); }
    setLoading(false);
  }, [meId, meineFahrerIds]);

  useEffect(() => { loadData(); }, [loadData]);

  // Packliste-Häkchen je Tour laden
  const myTour = tours.find(t => t.planned_date === todayISO()) || tours[0] || null;
  useEffect(() => {
    if (!myTour) return;
    try {
      const saved = localStorage.getItem(PACK_KEY + myTour.id);
      setChecked(saved ? JSON.parse(saved) : {});
    } catch { setChecked({}); }
  }, [myTour?.id]);

  // Ist das wirklich MEINE Tour (Fahrer oder Team)? Nur dann gibt es die
  // Hof-Knöpfe (ist keine eigene Tour vorhanden, zeigt die Seite zur
  // Orientierung alle Touren – die dürfen hier nicht geschaltet werden).
  const istMeineTour = !!(myTour && meId && (
    myTour.driver?.employee_id === meId ||
    (myTour.team_ids || []).some((id) => meineFahrerIds.includes(id))
  ));

  // Seite neu geladen, während die Tour läuft: GPS-Übertragung wieder aufnehmen
  // (nur auf dem Gerät, auf dem „Vom Hof gefahren“ gedrückt wurde).
  useEffect(() => {
    if (!myTour || !istMeineTour || myTour.status !== 'in_progress') return;
    try {
      if (localStorage.getItem('scaffold_gps_tour_' + myTour.id) === '1') starteGpsLauf(myTour);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTour?.id, myTour?.status, istMeineTour, standortAn]);

  // Beim Verlassen der Seite die Übertragung beenden (Standort-Symbol aus)
  useEffect(() => {
    return () => {
      if (gpsWatchRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
    };
  }, []);

  // ─── Baustellen-Dokumentation: Projekte laden, heutigen Einsatz vorauswählen ───
  const loadDokProjects = useCallback(async () => {
    setDokLoading(true);
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        const list: DokProject[] = json.projects || [];
        setDokProjects(list);
        const saved = localStorage.getItem(DOK_PROJECT_KEY);
        if (heutigerEinsatz?.id && list.some(p => p.id === heutigerEinsatz.id)) {
          setDokProjectId(heutigerEinsatz.id);
        } else if (saved && list.some(p => p.id === saved)) {
          setDokProjectId(saved);
        }
      }
    } catch (e) { console.error(e); }
    setDokLoading(false);
  }, [heutigerEinsatz]);

  useEffect(() => {
    if ((activeTab === 'werkzeuge' || activeTab === 'baustelle') && dokProjects.length === 0) loadDokProjects();
  }, [activeTab, dokProjects.length, loadDokProjects]);

  function selectDokProject(id: string) {
    setDokProjectId(id);
    localStorage.setItem(DOK_PROJECT_KEY, id);
  }

  // ─── Lohnabrechnungen laden ───
  const loadLohnDocs = useCallback(async () => {
    if (!meId) return;
    setLohnLoading(true);
    try {
      const res = await fetch(`/api/lohnabrechnungen?employee_id=${meId}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) setLohnDocs(json.documents || []);
    } catch (e) { console.error(e); }
    setLohnLoading(false);
  }, [meId]);

  useEffect(() => {
    if (activeTab === 'stundenzettel' && meId) loadLohnDocs();
  }, [activeTab, meId, loadLohnDocs]);

  async function lohnAnsehen(id: string) {
    try {
      const res = await fetch(`/api/lohnabrechnungen/signed-url?id=${id}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      window.open(json.url, '_blank');
    } catch (e: any) { setLohnMsg('Fehler: ' + e.message); }
  }

  async function lohnHerunterladen(id: string) {
    try {
      const res = await fetch(`/api/lohnabrechnungen/signed-url?id=${id}&download=1`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      window.location.href = json.url;
    } catch (e: any) { setLohnMsg('Fehler: ' + e.message); }
  }

  async function lohnVersenden(id: string) {
    setLohnSending(id); setLohnMsg('');
    try {
      // Geht immer an die eigene Login-E-Mail (kein Abfragen mehr).
      const res = await fetch('/api/lohnabrechnungen/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setLohnMsg(`✅ Versendet an ${json.to}`);
      loadLohnDocs();
    } catch (e: any) { setLohnMsg('Fehler: ' + e.message); }
    setLohnSending(null);
  }

  function selectMe(id: string) {
    setMeId(id);
    localStorage.setItem(ME_KEY, id);
  }

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/company', { cache: 'no-store' });
        const j = await r.json();
        if (j?.success) setStandortAn(standortErfassungAn(j.company));
      } catch { /* Standard bleibt, der Server prüft ohnehin */ }
    })();
  }, []);

  // ─── Vom Hof gefahren / Zurück auf dem Hof ───
  // Beim Knopfdruck wird die Position des Handys einmalig mitgeschickt.
  // Unterwegs sendet das Handy alle 30 s die Position (nur solange diese
  // Seite geöffnet ist – im Browser ist kein Hintergrund-Tracking möglich).
  const GPS_KEY = 'scaffold_gps_tour_';

  function aktuellePosition(): Promise<{ lat: number; lng: number } | null> {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });
  }

  function stoppeGpsLauf(tourId?: string) {
    if (gpsWatchRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
    }
    gpsWatchRef.current = null;
    try { if (tourId) localStorage.removeItem(GPS_KEY + tourId); } catch {}
  }

  function starteGpsLauf(tour: Tour) {
    if (gpsWatchRef.current !== null) return;
    if (!standortAn || typeof navigator === 'undefined' || !navigator.geolocation || !tour.vehicle_id) return;
    try { localStorage.setItem(GPS_KEY + tour.id, '1'); } catch {}
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - gpsLastSentRef.current < 30000) return;
        gpsLastSentRef.current = now;
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        try {
          await fetch('/api/gps', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ vehicle_id: tour.vehicle_id, driver_id: tour.driver_id, lat: latitude, lng: longitude, accuracy, speed, heading }),
          });
        } catch { /* nächster Versuch in 30 s */ }
      },
      () => { /* Standort verweigert/nicht verfügbar: Tour läuft trotzdem weiter */ },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  }

  async function handleHof(aktion: 'abfahrt' | 'rueckkehr') {
    if (!myTour) return;
    setHofLaeuft(true); setHofMsg('');
    try {
      const pos = standortAn ? await aktuellePosition() : null;
      const res = await fetch('/api/tours/hof', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tour_id: myTour.id, aktion, lat: pos?.lat, lng: pos?.lng }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Das hat nicht geklappt.');
      if (aktion === 'abfahrt') starteGpsLauf(myTour); else stoppeGpsLauf(myTour.id);
      const hinweise: string[] = [aktion === 'abfahrt' ? '✅ Gute Fahrt! Abfahrt gespeichert.' : '✅ Willkommen zurück! Rückkehr gespeichert.'];
      if (json.zeitenGespeichert === false) hinweise.push('Die Uhrzeit konnte noch nicht gespeichert werden (Datenbank-Update steht aus – bitte der Disposition Bescheid geben).');
      else if (standortAn && !pos) hinweise.push('Dein Standort war nicht verfügbar – die Uhrzeit wurde trotzdem gespeichert.');
      setHofMsg(hinweise.join(' '));
      await loadData();
    } catch (e: any) {
      setHofMsg('❌ ' + (e?.message || 'Das hat nicht geklappt.'));
    } finally {
      setHofLaeuft(false);
    }
  }

  // ─── Nachtrag melden (fehlt etwas beim Kunden): offener Nachtrag ohne Betrag, Büro ergänzt ───
  const [nachtragOffen, setNachtragOffen] = useState<string | null>(null);
  const [nachtragForm, setNachtragForm] = useState({ titel: '', grund: '' });
  const [nachtragDateien, setNachtragDateien] = useState<File[]>([]);
  const [nachtragLaeuft, setNachtragLaeuft] = useState(false);
  const [nachtragMsg, setNachtragMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  async function handleNachtragMelden(g: StoppGruppe<Stop>) {
    if (!g.project_id) return;
    if (!nachtragForm.titel.trim()) { setNachtragMsg((m) => ({ ...m, [g.schluessel]: { ok: false, text: 'Bitte kurz schreiben, was fehlt.' } })); return; }
    setNachtragLaeuft(true);
    try {
      await legeNachtragVorOrtAn(g.project_id, { titel: nachtragForm.titel, grund: nachtragForm.grund.trim() || 'Auf der Baustelle gemeldet (Material/Leistung fehlt)', dateien: nachtragDateien });
      setNachtragMsg((m) => ({ ...m, [g.schluessel]: { ok: true, text: 'Nachtrag ans Büro gemeldet. Das Büro trägt den Betrag ein.' } }));
      setNachtragForm({ titel: '', grund: '' }); setNachtragDateien([]); setNachtragOffen(null);
    } catch (e: any) {
      setNachtragMsg((m) => ({ ...m, [g.schluessel]: { ok: false, text: e?.message || 'Das hat nicht geklappt.' } }));
    } finally {
      setNachtragLaeuft(false);
    }
  }

  function togglePacked(key: string) {
    if (!myTour) return;
    const next = { ...checked, [key]: !checked[key] };
    setChecked(next);
    localStorage.setItem(PACK_KEY + myTour.id, JSON.stringify(next));
  }

  // ─── Lieferung (Karte = alle Stopps an einer Adresse) als "Fertig" markieren (Phase 90) ───
  // Jeder Mitarbeiter (nicht nur der eingetragene Fahrer, siehe darfStoppAendern
  // in der API) kann abschließen. Vorher wird EINMAL je Baustelle geprüft, ob
  // eine Dokumentation (Foto/Notiz, siehe ProjektDokumentation) existiert – ohne
  // Doku kein "Fertig", damit der Papierkram nicht hinten runterfällt.
  // Danach wird jeder offene Stopp der Karte einzeln abgeschlossen (je Stopp
  // wird der Transportauftrag geliefert und im Lager verbucht).
  async function handleGruppeFertig(g: StoppGruppe<Stop>) {
    const key = g.schluessel;
    setStoppLaeuft(prev => ({ ...prev, [key]: true }));
    setStoppMsg(prev => ({ ...prev, [key]: '' }));
    try {
      if (g.project_id) {
        const dokRes = await fetch(`/api/project-events?project_id=${g.project_id}&t=${Date.now()}`, { cache: 'no-store' });
        const dokJson = await dokRes.json();
        const hatDoku = dokJson.success && (dokJson.events || []).length > 0;
        if (!hatDoku) {
          setStoppMsg(prev => ({ ...prev, [key]: 'doku_fehlt' }));
          setStoppLaeuft(prev => ({ ...prev, [key]: false }));
          return;
        }
      }
      for (const stop of g.offeneStops) {
        const res = await fetch('/api/tour-stops', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: stop.id, status: 'completed', actual_arrival: new Date().toISOString() }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Fehler beim Speichern.');
      }
      await loadData();
    } catch (e: any) {
      setStoppMsg(prev => ({ ...prev, [key]: e.message || 'Fehler beim Speichern.' }));
      try { await loadData(); } catch { /* Anzeige bleibt wie sie ist */ }
    }
    setStoppLaeuft(prev => ({ ...prev, [key]: false }));
  }

  // ─── Lieferung als "Nicht fertig geworden" markieren (Phase 90) ───
  // Merkt den Mitarbeiter automatisch für den nächsten freien Werktag beim selben
  // Projekt vor (Server-Logik siehe /api/tour-stops/nicht-fertig). WICHTIG: das
  // darf nur EINMAL je Karte passieren – jeder weitere Aufruf würde den nächsten
  // freien Tag belegen und den Mitarbeiter auf mehrere Tage verteilen. Deshalb
  // geht nur der erste offene Stopp über diese Route, die übrigen werden direkt
  // auf "übersprungen" gesetzt.
  async function handleGruppeNichtFertig(g: StoppGruppe<Stop>) {
    if (!confirm('Diese Lieferung als "nicht fertig geworden" markieren? Sie wird automatisch für den nächsten freien Tag vorgemerkt.')) return;
    const [erster, ...rest] = g.offeneStops;
    if (!erster) return;
    const key = g.schluessel;
    setStoppLaeuft(prev => ({ ...prev, [key]: true }));
    setStoppMsg(prev => ({ ...prev, [key]: '' }));
    try {
      const res = await fetch('/api/tour-stops/nicht-fertig', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stopId: erster.id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Fehler beim Speichern.');
      for (const stop of rest) {
        const r = await fetch('/api/tour-stops', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: stop.id, status: 'skipped' }),
        });
        const j = await r.json();
        if (!j.success) throw new Error(j.error || 'Fehler beim Speichern.');
      }
      setStoppMsg(prev => ({ ...prev, [key]: json.vorgemerkt ? `vorgemerkt:${json.vorgemerkt}` : 'kein_folgetag' }));
      await loadData();
    } catch (e: any) {
      setStoppMsg(prev => ({ ...prev, [key]: e.message || 'Fehler beim Speichern.' }));
      try { await loadData(); } catch { /* Anzeige bleibt wie sie ist */ }
    }
    setStoppLaeuft(prev => ({ ...prev, [key]: false }));
  }

  const stoppGruppen = myTour ? gruppiereStopps(myTour.stops) : [];
  const freigaben = useFreigabeStatus(stoppGruppen.map(g => g.project_id));

  // Packliste: aus dem Lager mitnehmen vs. unterwegs abholen
  const packliste = baueTourPackliste(myTour ? myTour.stops : []);
  const packKeys = alleKeys(packliste);

  const openEntry = entries.find(e => e.start_time && !e.end_time) || null;
  const todayHours = entries.reduce((s, e) => s + (e.hours || 0), 0);

  async function stampIn() {
    if (!meId) { setMsg('Bitte zuerst oben deinen Namen wählen.'); return; }
    setMsg('');
    try {
      const res = await fetch('/api/time-entries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // NEU: heutigen Wochenplanungs-Einsatz automatisch als Projekt
        // vorschlagen – das eigentliche Einstempeln bleibt weiterhin ein
        // aktiver, manueller Schritt des Mitarbeiters, nur das Projekt-Feld
        // wird ihm dabei nicht nochmal abverlangt.
        body: JSON.stringify({ employee_id: meId, tour_id: myTour?.id || null, project_id: (stempelWahl ?? heutigerEinsatz?.id) || null, note: myTour ? `Tour: ${myTour.name}` : null }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg('✅ Eingestempelt um ' + fmtTime(json.entry.start_time));
      loadData();
    } catch (e: any) { setMsg('Fehler: ' + e.message); }
  }

  async function stampOut() {
    if (!openEntry) return;
    setMsg('');
    try {
      const res = await fetch('/api/time-entries', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: openEntry.id, end_time: new Date().toISOString() }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg(`✅ Ausgestempelt – ${json.entry.hours ?? '–'} h erfasst.`);
      loadData();
    } catch (e: any) { setMsg('Fehler: ' + e.message); }
  }

  async function submitAbsence() {
    if (!meId) { setAbsMsg('Bitte zuerst oben deinen Namen wählen.'); return; }
    if (absTo < absFrom) { setAbsMsg('„Bis" darf nicht vor „Von" liegen.'); return; }
    if (absType === 'weather' && !absReason.trim()) { setAbsMsg('Bitte den Grund angeben, z. B. Sturm, Glatteis oder Starkregen.'); return; }
    setAbsSaving(true); setAbsMsg('');
    try {
      const fd = new FormData();
      fd.set('employee_id', meId);
      fd.set('start_date', absFrom);
      fd.set('end_date', absTo);
      fd.set('type', absType);
      fd.set('reason', absReason);
      const result = await createAbsence(fd);
      if (!result.success) throw new Error(result.error);
      setAbsMsg(absType === 'weather' || absType === 'flextime'
        ? '✅ Antrag gesendet – die Disposition sieht ihn in der Planung und entscheidet. Du bekommst eine E-Mail mit der Antwort.'
        : '✅ Gemeldet – die Disposition sieht die Meldung jetzt in der Planung und kann umplanen.');
      setAbsReason('');
    } catch (e: any) { setAbsMsg('Fehler: ' + e.message); }
    setAbsSaving(false);
  }

  // Google-Maps-Route mit allen Stopps als Wegpunkte
  function mapsUrl(tour: Tour): string {
    const stops = routenAdressen(tour.stops).map(a => encodeURIComponent(a));
    if (stops.length === 0) return '#';
    const dest = stops[stops.length - 1];
    const waypoints = stops.slice(0, -1).join('|');
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}${waypoints ? `&waypoints=${waypoints}` : ''}&travelmode=driving`;
  }

  // Sichtbarkeit der Werkzeug-Kacheln = tatsächlicher Zugriff (siehe proxy.ts)
  const darfCad = rolle !== null && ['admin', 'disponent', 'bauleiter'].includes(rolle);
  const darfAufmass = rolle !== null && ['admin', 'bauleiter'].includes(rolle);

  const inputCls = 'w-full bg-[#f5f5f7] border border-black/10 rounded-lg px-3 py-2 text-[#1d1d1f] focus:border-[#e8590c] focus:outline-none';

  const TABS: { key: Tab; label: string; icon: any }[] = [
    { key: 'werkzeuge', label: 'Werkzeuge', icon: Wrench },
    { key: 'baustelle', label: 'Baustellenmappe', icon: FolderOpen },
    { key: 'stundenzettel', label: 'Stundenzettel', icon: Clock },
    { key: 'dokumente', label: 'Meine Dokumente', icon: FileText },
    { key: 'mitarbeiter', label: 'Mitarbeiter', icon: Navigation },
  ];

  if (loading && tours.length === 0) {
    return (
      <div className="min-h-screen bg-white text-[#1d1d1f] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e8590c]"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-[#1d1d1f]">
      <div className="max-w-2xl mx-auto p-4 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#e8590c]">👷 Mein Bereich</h1>
          <p className="text-[#86868b] text-sm">
            {new Date().toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
          </p>
        </div>

        {/* Wer bist du? – automatisch erkannt ODER Namenswahl. Bleibt über
            allen Reitern sichtbar, damit immer klar ist, wer gerade
            stempelt/dokumentiert/seine Lohnabrechnung ansieht. */}
        <div className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4">
          {autoMe ? (
            <div className="flex items-center gap-3">
              <span className="text-2xl">👤</span>
              <div>
                <div className="font-semibold">{autoMe.name}</div>
                <div className="text-[#86868b] text-xs">Automatisch erkannt – dein Login ist mit dir verknüpft.</div>
              </div>
            </div>
          ) : (
            <>
              <label className="block text-sm text-[#86868b] mb-1">Wer bist du? (für Zeiterfassung & Abwesenheit)</label>
              <select value={meId} onChange={e => selectMe(e.target.value)} className={inputCls}>
                <option value="">– Namen wählen –</option>
                {employees.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.first_name} {e.last_name}{e.is_available_today ? '' : ' (heute abwesend)'}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {/* ═══ REITER ═══ */}
        <div className="flex gap-0.5 border-b border-black/10" data-testid="mt-reiter">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-center break-words hyphens-manual text-[11px] leading-tight sm:text-xs font-medium border-b-2 transition-colors ${
                activeTab === t.key ? 'border-[#e8590c] text-[#e8590c]' : 'border-transparent text-[#86868b] hover:text-[#1d1d1f]'
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label.replace('Baustellenmappe', 'Baustellen\u00ADmappe').replace('Stundenzettel', 'Stunden\u00ADzettel')}
            </button>
          ))}
        </div>

        {/* ═══ REITER: BAUSTELLENMAPPE (Aufbauplan, Lieferscheine zum Unterschreiben, Fotos) ═══ */}
        {activeTab === 'baustelle' && (
          <BaustellenmappeMitarbeiter projekte={dokProjects} vorgewaehlt={dokProjectId} onWahl={selectDokProject} />
        )}

        {/* ═══ REITER 1: WERKZEUGE (inkl. Baustellen-Dokumentation) ═══ */}
        {activeTab === 'werkzeuge' && (
          <div className="space-y-5">
          <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-5 space-y-3">
            <h2 className="font-semibold">🛠️ Werkzeuge</h2>
            <p className="text-sm text-[#86868b]">Werkzeuge für die Baustelle – aktuell verfügbar:</p>
            <div className="space-y-2">
              {darfAufmass && (
              <Link
                href="/aufmass/schritt1"
                onClick={() => starteNeuesAufmass()}
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">📐 Aufmaß</div>
                  <div className="text-[#86868b] text-sm">Baustelle erfassen – Maße, Fotos, Material.</div>
                </div>
              </Link>
              )}
              {darfCad && (
              <Link
                href="/cad"
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">📏 CAD</div>
                  <div className="text-[#86868b] text-sm">Gerüst am Bildschirm konstruieren.</div>
                </div>
              </Link>
              )}
              {darfCad && (
              <Link
                href="/cad/bruecke"
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">🌉 Brücke</div>
                  <div className="text-[#86868b] text-sm">Brückengerüst planen.</div>
                </div>
              </Link>
              )}
              {darfCad && (
              <Link
                href="/cad/traggeruest"
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">🏗️ Traggerüst-Anfrage</div>
                  <div className="text-[#86868b] text-sm">Anfrage für ein Traggerüst stellen.</div>
                </div>
              </Link>
              )}
              <Link
                href="/regiebericht"
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">📝 Regiebericht</div>
                  <div className="text-[#86868b] text-sm">Stunden und Material einer Baustelle zuordnen, vor Ort unterschreiben lassen.</div>
                </div>
              </Link>
              <Link
                href="/gaeb"
                className="flex items-center gap-3 bg-white border border-black/10 rounded-xl p-4 hover:border-[#e8590c]/40 transition"
              >
                <Wrench className="w-6 h-6 text-[#e8590c] shrink-0" />
                <div>
                  <div className="font-semibold">📄 GAEB</div>
                  <div className="text-[#86868b] text-sm">GAEB-Leistungsverzeichnis einlesen/exportieren.</div>
                </div>
              </Link>
            </div>
          </section>

          <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4">
            <h2 className="font-semibold mb-3">📋 Baustellen-Dokumentation</h2>
            <label className="block text-sm text-[#86868b] mb-1">Projekt / Baustelle *</label>
            {dokLoading ? (
              <p className="text-sm text-[#86868b]">Lade Projekte…</p>
            ) : (
              <select value={dokProjectId} onChange={e => selectDokProject(e.target.value)} className={inputCls}>
                <option value="">– Projekt wählen –</option>
                {dokProjects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name || p.adresse || p.id} {p.status === 'completed' ? '(abgeschlossen)' : ''}
                  </option>
                ))}
              </select>
            )}
          </section>
          {dokProjectId && <ProjektDokumentation projectId={dokProjectId} employeeId={meId || null} />}
          </div>
        )}

        {/* ═══ REITER: MEINE DOKUMENTE (Bescheinigungen, Personalfragebogen, bereitgestellte Dokumente) ═══ */}
        {activeTab === 'dokumente' && <MeineDokumenteInhalt />}

        {/* ═══ REITER: STUNDENZETTEL (Tage, Plus/Minus-Stunden, darunter die Lohnabrechnungen) ═══ */}
        {activeTab === 'stundenzettel' && (
          <div className="space-y-5">
            {meId ? <MeinStundenzettel employeeId={meId} /> : <p className="text-sm text-[#86868b]">Bitte zuerst oben deinen Namen wählen.</p>}
          <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4 space-y-3">
            <h2 className="font-semibold">💶 Lohnabrechnungen</h2>
            {!meId ? (
              <p className="text-sm text-[#86868b]">Bitte zuerst oben deinen Namen wählen.</p>
            ) : lohnLoading ? (
              <p className="text-sm text-[#86868b]">Lade…</p>
            ) : lohnDocs.length === 0 ? (
              <p className="text-sm text-[#86868b]">Noch keine Lohnabrechnung hinterlegt. Deine Geschäftsführung legt sie hier ab, sobald sie fertig ist.</p>
            ) : (
              <ul className="space-y-2">
                {lohnDocs.map(d => (
                  <li key={d.id} className="bg-white border border-black/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{d.month}</div>
                      <div className="text-[#86868b] text-xs">{d.file_name}{d.sent_at ? ' · zuletzt versendet' : ''}</div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => lohnAnsehen(d.id)} className="text-sm px-3 py-1.5 rounded-lg bg-black/5 hover:bg-black/10 transition">👁️ Ansehen</button>
                      <button onClick={() => lohnHerunterladen(d.id)} className="text-sm px-3 py-1.5 rounded-lg bg-black/5 hover:bg-black/10 transition">⬇️ Als PDF speichern</button>
                      <button
                        onClick={() => lohnVersenden(d.id)}
                        disabled={lohnSending === d.id}
                        className="text-sm px-3 py-1.5 rounded-lg bg-[#e8590c]/10 hover:bg-[#e8590c]/20 text-[#e8590c] transition disabled:opacity-50"
                      >
                        {lohnSending === d.id ? '⏳ …' : '✉️ An meine E-Mail senden'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {lohnMsg && (
              <div className={`rounded-xl p-3 text-sm ${lohnMsg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
                {lohnMsg}
              </div>
            )}
          </section>
          </div>
        )}

        {/* ═══ REITER: MITARBEITER (Touren, Stempeln, Krank/Urlaub) ═══ */}
        {activeTab === 'mitarbeiter' && (
          <div className="space-y-5">
            {showAllHint && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-800">
                ℹ️ Für dich ist aktuell keine eigene Tour zugeordnet – du siehst die Übersicht aller Touren.
              </div>
            )}

            <ZeitKnoepfe employeeId={meId || undefined} />

            {/* NEU (Phase 54): heutiger Einsatz aus der Wochenplanung – zeigt
                automatisch, wenn der Bauleiter/Disponent per Drag & Drop
                geändert hat, ohne dass eine formale Tour (Fahrzeug+Fahrer)
                angelegt sein muss. */}
            {heutigerEinsatz && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Heutiger Einsatz (Wochenplanung)</p>
                <p className="text-lg font-bold text-emerald-900 mt-1">📁 {heutigerEinsatz.name}</p>
              </div>
            )}

            {/* ═══ TOUR DES TAGES ═══ */}
            <section className="bg-[#f5f5f7] border border-black/10 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-black/10 flex items-center justify-between">
                <h2 className="font-semibold">🚛 {myTour ? (myTour.planned_date === todayISO() ? 'Deine Tour heute' : 'Deine nächste Tour') : (dispoAnzahl ?? 0) > 0 ? 'Dein Einsatz (Disposition)' : 'Keine Tour geplant'}</h2>
                {myTour && (
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                    myTour.status === 'in_progress' ? 'bg-amber-600' : 'bg-blue-600'
                  }`}>
                    {myTour.status === 'in_progress' ? 'Unterwegs' : 'Geplant'}
                  </span>
                )}
              </div>
              {myTour ? (
                <div className="p-4 space-y-4">
                  <div className="text-sm text-[#424245]">
                    <strong>{myTour.name}</strong>
                    {myTour.planned_start_time ? ` · Start ${uhrzeitKurz(myTour.planned_start_time)}` : ''}
                    {myTour.vehicle ? ` · 🚛 ${myTour.vehicle.name} (${myTour.vehicle.license_plate})` : ''}
                    {myTour.planned_date !== todayISO() && (
                      <span className="block text-[#e8590c] mt-1">
                        📅 {new Date(myTour.planned_date + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })}
                      </span>
                    )}
                  </div>

                  {/* Stopp-Timeline: eine Karte je Adresse (siehe lib/touren/stopp-gruppen.ts) */}
                  <ol className="relative border-l-2 border-black/10 ml-3 space-y-4">
                    {stoppGruppen.map((g, idx) => (
                      <li key={g.schluessel} className="ml-5 relative">
                        <span className={`absolute -left-[31px] w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          g.status === 'completed' ? 'bg-emerald-600' : g.status === 'skipped' ? 'bg-amber-600' : 'bg-black/20'
                        }`}>
                          {g.status === 'completed' ? '✓' : g.status === 'skipped' ? '⏭' : idx + 1}
                        </span>
                        <div className="font-medium">
                          {g.istAbholung && <span className="mr-2 rounded-full bg-sky-100 text-sky-800 px-2 py-0.5 text-[11px] font-semibold">🔄 Abholung / Abbau</span>}
                          {g.address}
                          {g.project_id && freigaben[g.project_id] && <span className="ml-2 bg-white rounded"><FreigabeBadge status={freigaben[g.project_id]} /></span>}
                        </div>
                        {g.material.length > 0 && (
                          <ul className="text-[#86868b] text-sm mt-0.5 space-y-0.5">
                            {g.material.map(m => <li key={m.name}>{m.name} × {m.quantity}</li>)}
                          </ul>
                        )}
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(g.address)}&travelmode=driving`}
                          target="_blank" rel="noreferrer"
                          className="text-[#e8590c] text-sm hover:underline"
                        >
                          → Navigation
                        </a>

                        {g.status === 'offen' && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => handleGruppeFertig(g)}
                              disabled={!!stoppLaeuft[g.schluessel]}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold transition disabled:opacity-50"
                            >
                              ✅ Fertig
                            </button>
                            <button
                              onClick={() => handleGruppeNichtFertig(g)}
                              disabled={!!stoppLaeuft[g.schluessel]}
                              className="px-3 py-1.5 rounded-lg bg-black/10 hover:bg-black/20 text-xs font-semibold transition disabled:opacity-50"
                            >
                              ⏭️ Nicht fertig geworden
                            </button>
                          </div>
                        )}

                        {g.project_id && (
                          <div className="mt-2">
                            {nachtragOffen !== g.schluessel ? (
                              <button
                                onClick={() => { setNachtragOffen(g.schluessel); setNachtragMsg((m) => { const n = { ...m }; delete n[g.schluessel]; return n; }); }}
                                className="text-xs font-semibold text-[#e8590c] hover:underline"
                              >
                                ➕ Es fehlt etwas? Nachtrag melden
                              </button>
                            ) : (
                              <div className="bg-white/60 border border-black/10 rounded-lg p-2 space-y-2">
                                <input
                                  value={nachtragForm.titel}
                                  onChange={(e) => setNachtragForm({ ...nachtragForm, titel: e.target.value })}
                                  placeholder="Was fehlt / was soll zusätzlich gemacht werden?"
                                  className="w-full rounded-lg border border-black/10 px-2 py-1.5 text-sm"
                                />
                                <input
                                  value={nachtragForm.grund}
                                  onChange={(e) => setNachtragForm({ ...nachtragForm, grund: e.target.value })}
                                  placeholder={absType === 'weather' ? 'Grund, z. B. Sturm, Glatteis, Starkregen (Pflicht)' : 'Grund (optional)'}
                                  className="w-full rounded-lg border border-black/10 px-2 py-1.5 text-sm"
                                />
                                <label className="inline-flex items-center gap-1.5 text-xs text-[#86868b] cursor-pointer">
                                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => setNachtragDateien((prev) => [...prev, ...Array.from(e.target.files || [])])} />
                                  📷 Foto hinzufügen{nachtragDateien.length > 0 ? ` (${nachtragDateien.length})` : ''}
                                </label>
                                <p className="text-[11px] text-[#86868b]">Der Betrag bleibt leer – das Büro trägt ihn ein.</p>
                                <div className="flex gap-2">
                                  <button onClick={() => handleNachtragMelden(g)} disabled={nachtragLaeuft} className="px-3 py-1.5 rounded-lg bg-[#e8590c] text-white text-xs font-semibold disabled:opacity-50">{nachtragLaeuft ? 'Sendet…' : 'Ans Büro melden'}</button>
                                  <button onClick={() => { setNachtragOffen(null); setNachtragDateien([]); }} disabled={nachtragLaeuft} className="px-3 py-1.5 rounded-lg bg-black/10 text-xs">Abbrechen</button>
                                </div>
                              </div>
                            )}
                            {nachtragMsg[g.schluessel] && (
                              <p className={`mt-1 text-xs ${nachtragMsg[g.schluessel].ok ? 'text-emerald-700' : 'text-red-600'}`}>{nachtragMsg[g.schluessel].text}</p>
                            )}
                          </div>
                        )}

                        {stoppMsg[g.schluessel] === 'doku_fehlt' && (
                          <div className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                            ⚠️ Bitte zuerst eine Dokumentation (Foto/Notiz) für diese Baustelle hinzufügen, bevor du auf &quot;Fertig&quot; setzt.
                            {g.project_id && (
                              <button
                                onClick={() => { setDokProjectId(g.project_id!); setActiveTab('werkzeuge'); }}
                                className="block mt-1 text-[#e8590c] font-semibold hover:underline"
                              >
                                → Jetzt dokumentieren
                              </button>
                            )}
                          </div>
                        )}
                        {stoppMsg[g.schluessel]?.startsWith('vorgemerkt:') && (
                          <div className="mt-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                            ↻ Automatisch vorgemerkt für {new Date(stoppMsg[g.schluessel].split(':')[1] + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })}.
                          </div>
                        )}
                        {stoppMsg[g.schluessel] === 'kein_folgetag' && (
                          <div className="mt-2 text-xs text-[#86868b]">Als &quot;nicht fertig&quot; markiert.</div>
                        )}
                        {stoppMsg[g.schluessel] && stoppMsg[g.schluessel] !== 'doku_fehlt' && stoppMsg[g.schluessel] !== 'kein_folgetag' && !stoppMsg[g.schluessel].startsWith('vorgemerkt:') && (
                          <div className="mt-2 text-xs text-red-600">❌ {stoppMsg[g.schluessel]}</div>
                        )}
                      </li>
                    ))}
                  </ol>

                  {/* Vom Hof gefahren / Zurück auf dem Hof */}
                  {istMeineTour && String(myTour.planned_date).slice(0, 10) <= todayISO() && (
                    <div className="rounded-xl border border-black/10 bg-white/60 p-3 space-y-2">
                      {!myTour.departed_at && myTour.status !== 'in_progress' ? (
                        <button
                          onClick={() => handleHof('abfahrt')}
                          disabled={hofLaeuft}
                          className="w-full bg-[#e8590c] hover:bg-[#d9480f] text-white rounded-xl px-4 py-3 font-semibold transition disabled:opacity-50"
                        >
                          {hofLaeuft ? 'Einen Moment …' : '🚛 Vom Hof gefahren'}
                        </button>
                      ) : (
                        <>
                          <div className="text-sm text-[#424245]">
                            🚛 Vom Hof gefahren{myTour.departed_at ? ` um ${formatUhrzeit(myTour.departed_at)} Uhr` : ''}
                            {myTour.departed_at && !myTour.returned_at ? ` · unterwegs seit ${formatDauer(fahrtdauerMinuten(myTour.departed_at, new Date().toISOString()))}` : ''}
                          </div>
                          <button
                            onClick={() => handleHof('rueckkehr')}
                            disabled={hofLaeuft}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl px-4 py-3 font-semibold transition disabled:opacity-50"
                          >
                            {hofLaeuft ? 'Einen Moment …' : '🏠 Zurück auf dem Hof'}
                          </button>
                        </>
                      )}
                      {hofMsg && <div className="text-xs text-[#424245]">{hofMsg}</div>}
                      <p className="text-[11px] text-[#86868b]">
                        {standortAn
                          ? 'Beim Drücken wird einmalig die Position deines Handys gespeichert. Unterwegs wird sie alle 30 Sekunden an die Disposition übertragen, solange diese Seite geöffnet bleibt. Nur Admin und Disposition sehen sie.'
                          : 'Beim Drücken wird nur die Uhrzeit gespeichert. Dein Standort wird in diesem Betrieb nicht erfasst.'}
                      </p>
                    </div>
                  )}

                  <a
                    href={mapsUrl(myTour)}
                    target="_blank" rel="noreferrer"
                    className="block text-center bg-blue-600 hover:bg-blue-500 rounded-xl px-4 py-3 font-semibold transition"
                  >
                    🧭 Gesamte Route in Google Maps öffnen
                  </a>
                </div>
              ) : (dispoAnzahl ?? 0) > 0 ? null : (
                <div className="p-6 text-center text-[#86868b] text-sm">
                  Für dich ist aktuell keine Tour eingeplant. Frage bei der Disposition nach.
                </div>
              )}
              {meId && <div className={`p-4 ${myTour ? 'pt-0' : ''} empty:hidden`}><MeineEinsaetze employeeId={meId} onAnzahl={setDispoAnzahl} /></div>}
            </section>

            {/* ═══ PACKLISTE ═══ */}
            {myTour && packKeys.length > 0 && (
              <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4">
                <h2 className="font-semibold mb-3">📦 Packliste</h2>
                {(() => {
                  const zeile = (z: { key: string; name: string; quantity: number }) => {
                    const done = !!checked[z.key];
                    return (
                      <button
                        key={z.key}
                        onClick={() => togglePacked(z.key)}
                        className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                          done ? 'border-emerald-600 bg-emerald-900/20' : 'border-black/10 bg-white/50'
                        }`}
                      >
                        <span className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 ${
                          done ? 'border-emerald-500 bg-emerald-500 text-black' : 'border-black/20'
                        }`}>
                          {done ? '✓' : ''}
                        </span>
                        <span className={`flex-1 ${done ? 'line-through text-[#86868b]' : ''}`}>{z.name}</span>
                        <span className="font-bold">{z.quantity}×</span>
                      </button>
                    );
                  };
                  return (
                    <div className="space-y-4">
                      {packliste.beimKunden.map((k) => (
                        <div key={k.stoppId} className="space-y-2">
                          <h3 className="text-sm font-semibold text-[#1d1d1f]">
                            🔄 Beim Kunden abholen (Abbau)
                            {k.adresse && <span className="block text-xs font-normal text-[#86868b]">{k.adresse}</span>}
                          </h3>
                          {k.zeilen.map(zeile)}
                          <p className="text-xs text-[#86868b]">Menge laut Lager vor Ort. Was intakt zurückkommt und was fehlt, wird danach im Lager unter „Abbau / Rücklauf“ gebucht.</p>
                        </div>
                      ))}
                      {packliste.ausLager.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-sm font-semibold text-[#1d1d1f]">🏭 Aus dem Lager mitnehmen (zur Baustelle bringen)</h3>
                          {packliste.ausLager.map(zeile)}
                        </div>
                      )}
                      {packliste.abholen.map((ort) => (
                        <div key={ort.projectId} className="space-y-2">
                          <h3 className="text-sm font-semibold text-[#1d1d1f]">
                            🔄 Abholen bei: {ort.name}
                            {ort.adresse && <span className="block text-xs font-normal text-[#86868b]">{ort.adresse}</span>}
                          </h3>
                          {ort.zeilen.map(zeile)}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <p className="text-[#86868b] text-xs mt-2">
                  {packKeys.filter(k => checked[k]).length} von {packKeys.length} Positionen geladen
                </p>
              </section>
            )}

            {/* ═══ ZEITERFASSUNG ═══ */}
            <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4 space-y-3">
              <h2 className="font-semibold">⏱️ Zeiterfassung</h2>
              {stempelProjekte.length > 0 && !openEntry && (
                <label className="block text-sm text-[#86868b]">
                  Baustelle
                  <select value={stempelWahl ?? heutigerEinsatz?.id ?? ''} onChange={(e) => setStempelWahl(e.target.value)} disabled={!meId}
                    className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-base text-[#1d1d1f]" data-testid="kommen-baustelle">
                    <option value="">Keine Baustelle</option>
                    {stempelProjekte.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={stampIn}
                  disabled={!!openEntry || !meId}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition"
                >
                  ▶ Kommen
                </button>
                <button
                  onClick={stampOut}
                  disabled={!openEntry}
                  className="bg-red-600 hover:bg-red-500 disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition"
                >
                  ⏹ Gehen
                </button>
              </div>
              {openEntry && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-sm text-emerald-700">
                  Läuft seit {fmtTime(openEntry.start_time)} Uhr
                </div>
              )}
              {msg && (
                <div className={`rounded-xl p-3 text-sm ${msg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
                  {msg}
                </div>
              )}
              {entries.length > 0 && (
                <div className="text-sm text-[#424245] border-t border-black/10 pt-3">
                  Heute erfasst: <strong className="text-[#e8590c]">{todayHours.toLocaleString('de-DE')} h</strong>
                  <ul className="mt-1 space-y-1 text-[#86868b]">
                    {entries.map(e => (
                      <li key={e.id}>
                        {fmtTime(e.start_time)} – {fmtTime(e.end_time)}
                        {e.hours !== null ? ` (${e.hours.toLocaleString('de-DE')} h)` : ' (läuft)'}
                        {e.note ? ` · ${e.note}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* ═══ KRANK / URLAUB MELDEN ═══ */}
            <section className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4 space-y-3">
              <h2 className="font-semibold">🩺 Krank / Urlaub / Gleitzeit melden</h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setAbsType('sick')}
                  className={`rounded-xl border px-3 py-2 text-sm transition ${absType === 'sick' ? 'border-red-500 bg-red-50' : 'border-black/10 bg-white/50'}`}
                >
                  🤒 Krank
                </button>
                <button
                  onClick={() => setAbsType('vacation')}
                  className={`rounded-xl border px-3 py-2 text-sm transition ${absType === 'vacation' ? 'border-blue-500 bg-blue-50' : 'border-black/10 bg-white/50'}`}
                >
                  🏖️ Urlaub
                </button>
                <button
                  onClick={() => setAbsType('weather')}
                  className={`rounded-xl border px-3 py-2 text-sm transition ${absType === 'weather' ? 'border-sky-500 bg-sky-50' : 'border-black/10 bg-white/50'}`}
                >
                  🌧️ Schlechtwetter
                </button>
                <button
                  onClick={() => setAbsType('flextime')}
                  className={`rounded-xl border px-3 py-2 text-sm transition ${absType === 'flextime' ? 'border-teal-500 bg-teal-50' : 'border-black/10 bg-white/50'}`}
                >
                  🕒 Gleitzeit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-[#86868b] mb-1">Von</label>
                  <input type="date" value={absFrom} onChange={e => setAbsFrom(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm text-[#86868b] mb-1">Bis</label>
                  <input type="date" value={absTo} onChange={e => setAbsTo(e.target.value)} className={inputCls} />
                </div>
              </div>
              {absType === 'vacation' && meId && <UrlaubskontoKarte key={absMsg} employeeId={meId} von={absFrom} bis={absTo} />}
              <input
                value={absReason}
                onChange={e => setAbsReason(e.target.value)}
                placeholder="Grund (optional)"
                className={inputCls}
              />
              {absMsg && (
                <div className={`rounded-xl p-3 text-sm ${absMsg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
                  {absMsg}
                </div>
              )}
              <button
                onClick={submitAbsence}
                disabled={absSaving || !meId}
                className="w-full bg-[#e8590c] hover:bg-[#d9480f] text-white disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition"
              >
                {absSaving ? 'Sende…' : 'Meldung absenden'}
              </button>
              <p className="text-[#86868b] text-xs">
                {absType === 'weather' || absType === 'flextime'
                  ? 'Das ist ein Antrag: Die Disposition genehmigt oder lehnt ab. Wie der Tag verbucht wird (Gleitzeit, bezahlt oder anders), entscheidet dein Betrieb.'
                  : 'Die Meldung erscheint sofort in der Planung – die Disposition kann Personal und Fahrten umplanen.'}
              </p>
            </section>

          </div>
        )}
      </div>
    </div>
  );
}
