'use client';

import SymbolIcon from '@/components/aufmaß/SymbolIcon';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { ArrowRight, ChevronDown, ClipboardList } from 'lucide-react';
import { useState, useEffect, useRef, Suspense } from 'react';
import { ansprechpartnerAusKunde, ansprechpartnerAusZustaendigem, type KundeKontakt } from '@/lib/kunde-vorbelegung';
import { findeDoppelte, strasseSchluessel, type ProjektKurz, type DoppeltTreffer } from '@/lib/projekt-doppelt';
import { istAnfragePhase } from '@/lib/auftragsliste';
import { useRouter, useSearchParams } from 'next/navigation';
import { vorschlagLastklasse, LASTKLASSEN, BREITENKLASSEN, breitenklasseText } from '@/lib/geruestklassen';
import { setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, WIZARD_KEYS, gewerkeVonStep1 } from '@/lib/aufmass-projekt-session';
import { NEU, SESSION_EIGENTUEMER_KEY, setzeLidarEigentuemer, sitzungGehoertZu } from '@/lib/aufmass-eigentuemer';
import { speichereEntwurf, leseEntwurfId } from '@/lib/aufmass-entwurf';
import { speichereSchrittAuto } from '@/lib/aufmass-autosave';
import PhotoUpload from '@/components/aufmaß/PhotoUpload';
import LiDARUpload from '@/components/aufmaß/LiDARUpload';
import FotoAnalyse from '@/components/aufmaß/FotoAnalyse';
import GrundrissUpload from '@/components/aufmaß/GrundrissUpload';
import type { LvPosition } from '@/lib/lv-preise';
import LbImport from '@/components/aufmaß/LbImport';
import DrohnenUpload from '@/components/aufmaß/DrohnenUpload';
import SprachNotiz from '@/components/aufmaß/SprachNotiz';
import LandAuswahl from '@/components/LandAuswahl';

const LEERES_FORM = {
  lvPositionen: [] as LvPosition[],
  // Projekt
  name: '',
  adresse: '',
  // Land der Baustelle (Paket 9): bestimmt u. a. den Steuervorschlag in der Rechnung (Luxemburg → 17 % TVA)
  land: 'Deutschland',
  // NEU: Bezeichnung der Baustelle, damit mehrere Baustellen desselben Kunden
  // unterscheidbar sind (Projektname bleibt der Kundenname).
  baustelle: '',
  // NEU (Phase 34): echte Verknüpfung zum Kundenstamm statt Namensvergleich.
  // null = neuer/nicht im Kundenstamm gefundener Kunde (bisheriges Verhalten).
  customerId: null as string | null,
  // NEU: Projektart – bestimmt, ob Schritt 2 Gebäude- oder Brücken-Felder zeigt
  projektart: 'gebaeude' as 'gebaeude' | 'bruecke',

  // Ansprechpartner
  ansprechpartnerName: '',
  ansprechpartnerTelefon: '',
  ansprechpartnerEmail: '',

  // Bauleiter
  bauleiterName: '',
  bauleiterTelefon: '',
  bauleiterEmail: '',

  // Termine
  projektbeginn: '',
  projektende: '',
  arbeitszeiten: 'Mo–Fr 7:00–17:00',

  // Gewerke & Dauer
  gewerke: [] as string[],
  lastklasse: null as number | null,
  breitenklasse: '' as string,
  dauer: '4',

  // Notizen
  notizen: '',

  // Digitale Erfassung
  fotos: false,
  lidar: false,
  drohnen: false,
  grundrisse: false,
  gps: false,
  gpsPosition: '',
};

function Schritt1Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // FIX (Bug-Report): Projekt-ID durch den ganzen Assistenten durchreichen –
  // vorher kannte NUR Schritt 6 die ID, alle anderen Schritte zeigten beim
  // Zurückgehen immer den zuletzt im Browser gespeicherten Zwischenstand,
  // unabhängig davon, welches Projekt man eigentlich geöffnet hatte.
  const projectId = searchParams.get('id');

  const [form, setForm] = useState({ ...LEERES_FORM });
  const [mehrAngaben, setMehrAngaben] = useState(false);
  // NEU (Phase 34): echte Kunden-Verknüpfung statt reinem Namensvergleich.
  const [kundenListe, setKundenListe] = useState<{ id: string; name: string; street?: string; zip?: string; city?: string; contact_person?: string | null; phone?: string | null; email?: string | null; land?: string | null }[]>([]);
  const [zeigeKundenDropdown, setZeigeKundenDropdown] = useState(false);

  // Doppelte vermeiden: bei einem neuen Aufmaß bestehende Projekte mit gleicher Baustellenadresse als Hinweis zeigen (keine Sperre)
  const [alleProjekte, setAlleProjekte] = useState<ProjektKurz[] | null>(null);
  const projekteGeladen = useRef(false);
  const adresseSchluessel = strasseSchluessel(form.adresse);
  useEffect(() => {
    if (projectId || !adresseSchluessel || projekteGeladen.current) return;
    projekteGeladen.current = true;
    fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setAlleProjekte(j.projects || []); }).catch(() => { projekteGeladen.current = false; });
  }, [projectId, adresseSchluessel]);
  const [kopierMeldung, setKopierMeldung] = useState('');
  const [kopiertLaeuft, setKopiertLaeuft] = useState(false);
  async function uebernimmAngebot(quelle: ProjektKurz) {
    setKopierMeldung('');
    if (!form.name.trim() || !form.adresse.trim()) { setKopierMeldung('Bitte zuerst Kunde und Adresse des neuen Projekts eintragen.'); return; }
    if (!window.confirm(`Das komplette Angebot aus „${quelle.name || 'Projekt'}“ in dieses neue Projekt kopieren? Kunde und Adresse bleiben die des neuen Projekts.`)) return;
    setKopiertLaeuft(true);
    try {
      localStorage.setItem('scaffold_step1', JSON.stringify({ ...form, dauerEinheit: 'wochen' }));
      await speichereEntwurf();
      const neuId = leseEntwurfId();
      if (!neuId) { setKopierMeldung('Das neue Projekt konnte nicht gespeichert werden. Bitte Verbindung prüfen und noch einmal versuchen.'); return; }
      const res = await fetch('/api/projects/angebot-kopieren', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quelleId: quelle.id, zielId: neuId }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setKopierMeldung(j.error || 'Das Angebot konnte nicht kopiert werden.'); return; }
      // Browser-Zwischenspeicher verwerfen, damit das Cockpit die kopierten Daten aus der Datenbank lädt
      for (const k of ['scaffold_step2', 'scaffold_step3', 'scaffold_step4', 'scaffold_step5', 'scaffold_step6']) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
      router.push(`/aufmass/cockpit/${neuId}`);
    } catch { setKopierMeldung('Das Angebot konnte nicht kopiert werden.'); } finally { setKopiertLaeuft(false); }
  }
  const doppelte: DoppeltTreffer[] = !projectId && alleProjekte ? findeDoppelte({ name: form.name, adresse: form.adresse }, alleProjekte, leseEntwurfId()) : [];
  const [neuerKundeLaeuft, setNeuerKundeLaeuft] = useState(false);

  // Ist beim Kunden ein Ansprechpartner ausdrücklich für „Baustelle“ zuständig, ersetzt er den Kunden-Ansprechpartner (nur Vorschlag)
  const zustaendigenEintragen = (k: KundeKontakt & { id: string }) => {
    fetch(`/api/kunden-kontakte?customer_id=${encodeURIComponent(k.id)}`).then((r) => r.json())
      .then((j) => { if (j?.success && Array.isArray(j.contacts)) setForm((prev) => ansprechpartnerAusZustaendigem(prev, j.contacts, k, 'baustelle')) })
      .catch(() => undefined)
  }

  useEffect(() => {
    fetch('/api/kunden').then(r => r.json()).then(j => { if (j.success) setKundenListe(j.kunden || []) }).catch(() => {});
  }, []);

  // NEU: ?kunde=<id> (Button "Neue Baustelle" auf der Kundenseite) wählt den
  // Kunden aus dem Kundenstamm vor. Die Adresse bleibt bewusst leer, weil
  // die Stammadresse nicht die neue Baustelle ist.
  const kundeParam = searchParams.get('kunde');
  const kundeVorgewaehlt = useRef(false);
  useEffect(() => {
    if (!kundeParam || projectId || kundeVorgewaehlt.current || kundenListe.length === 0) return;
    const k = kundenListe.find((x) => x.id === kundeParam);
    if (!k) return;
    kundeVorgewaehlt.current = true;
    setForm((prev) => ansprechpartnerAusKunde({ ...prev, name: k.name, customerId: k.id }, k));
    zustaendigenEintragen(k);
  }, [kundeParam, projectId, kundenListe]);

  const [sessionId, setSessionId] = useState<string>('');
  const [hatAlteDaten, setHatAlteDaten] = useState(false);

  // Session-ID für Uploads
  useEffect(() => {
    let sid = localStorage.getItem('scaffold_session_id');
    // Upload-Sitzung gehört zu genau einem Projekt (oder zum neuen Aufmaß):
    // passt der Vermerk nicht zum geöffneten Projekt, gibt es eine frische
    // Sitzung – sonst würden alte Test-Uploads im falschen Projekt landen.
    const ziel = projectId || NEU;
    const sitzungPasst = sitzungGehoertZu(projectId);
    if (!sid || !sitzungPasst) {
      sid = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
      localStorage.setItem('scaffold_session_id', sid);
    }
    try { localStorage.setItem(SESSION_EIGENTUEMER_KEY, ziel); } catch { /* ignore */ }
    setSessionId(sid);
  }, [projectId]);

  // Gespeicherte Daten laden
  useEffect(() => {
    // FIX (Regression): Der erste Versuch hat bei JEDEM Schritt-Wechsel die
    // Server-Daten neu geladen – das hat frische, noch nicht gespeicherte
    // Änderungen aus einem früheren Schritt (z.B. Name/Datum hier in
    // Schritt 1) wieder überschrieben, bevor sie in Schritt 6 gespeichert
    // werden konnten. Jetzt: nur EINMAL pro Bearbeitungs-Sitzung von der
    // Datenbank laden – erkannt daran, ob sich die Projekt-ID gegenüber der
    // zuletzt bearbeiteten geändert hat (neues/anderes Projekt geöffnet).
    // Innerhalb derselben Sitzung (gleiche ID) bleibt der Zwischenspeicher
    // mit den eigenen, frischen Änderungen unangetastet.
    const zwischenstand = localStorage.getItem('scaffold_step1');
    // FIX (Bug-Report: "über Dashboard -> Schritt 1 -> Schritt 2 bleibt
    // Schritt 2 leer" – dasselbe Muster betrifft aber auch Schritt 1
    // selbst): Die geteilte Markierung (sollFrischGeladenWerden) sagt nur
    // "irgendein Schritt hat dieses Projekt diese Sitzung schon
    // angefasst" – nicht "Schritt 1 hat seine eigenen Daten für GENAU
    // dieses Projekt schon geladen". Und "!zwischenstand" allein prüfte
    // nur, OB überhaupt ein scaffold_step1 im Speicher liegt – nicht, ob
    // es zu DIESEM Projekt gehört (könnte von einem vorher besuchten,
    // ANDEREN Projekt stammen). Jetzt: projektgenauer, nur von Schritt 1
    // selbst beschriebener Ladestand (siehe lib/aufmass-projekt-session.ts).
    if (leseSchrittGeladenesProjekt(1) !== projectId) {
        setzeMarkierung(projectId!);
        // FIX: Sofort auf leer zurücksetzen, BEVOR der Datenbank-Abruf
        // überhaupt startet – sonst zeigt das Formular für einen Moment
        // (oder bei einem fehlschlagenden Abruf sogar dauerhaft) noch die
        // Werte des VORHERIGEN, anderen Projekts an.
        setForm({ ...LEERES_FORM });
        (async () => {
          try {
            const res = await fetch('/api/projects?id=' + projectId);
            const json = await res.json();
            // Erst NACH erfolgreicher Antwort vermerken – bei einem Fehler
            // (siehe catch unten) soll ein erneuter Versuch weiterhin
            // frisch laden.
            if (json.success) setzeSchrittGeladenesProjekt(1, projectId!);
            if (json.success && json.project?.data?.step1) {
              const parsed = json.project.data.step1;
              // FIX (Bug-Report: "Gewerke wieder gelöscht" / "Merola ...
              // gewerke"): zentrale Funktion statt eigener Migration hier –
              // versteht sowohl das alte Einzelfeld "gewerk" als auch
              // bekannte umbenannte Alt-Werte (z.B. "Fassade" ->
              // "WDVS/Fassade", siehe lib/aufmass-projekt-session.ts). Vorher
              // gab es diese Übersetzung nur auf dem Zwischenspeicher-Pfad
              // unten, nicht hier beim frischen Laden von der Datenbank.
              parsed.gewerke = gewerkeVonStep1(parsed);
              delete parsed.gewerk;
              // FIX: Datums-Strings normalisieren – je nach Erstellungsweg liegt
              // hier mal "2026-09-19", mal "2026-09-19T00:00:00.000Z" vor.
              // <input type="date"> zeigt Letzteres als LEER an.
              if (typeof parsed.projektbeginn === 'string') parsed.projektbeginn = parsed.projektbeginn.slice(0, 10);
              if (typeof parsed.projektende === 'string') parsed.projektende = parsed.projektende.slice(0, 10);
              localStorage.setItem('scaffold_step1', JSON.stringify(parsed));
              // Das an der Baustelle gepflegte Land (Kundenansicht) hat Vorrang vor dem alten Stand im Aufmaß
              if (json.project?.land) parsed.land = json.project.land;
              setForm({ ...LEERES_FORM, ...parsed });
            } else if (json.success && json.project) {
              // Kein step1 in den Daten, aber Projekt existiert – zumindest
              // den (echten) Namen aus dem Projekt selbst übernehmen, statt
              // leer zu lassen.
              // FIX (Bug-Report: "Gewerke wieder gelöscht"): Bei sehr alten,
              // über den CAD-Planer erzeugten Projekten (vor Phase 80) gibt
              // es gar kein step1 – nur kiResult. Der CAD-Planer selbst legt
              // in diesem Fall 'allgemein' als Gewerk an; das hier
              // übernehmen, statt die Gewerke-Auswahl leer zu lassen.
              const kiResult = json.project.data?.kiResult;
              setForm((prev) => ({
                ...prev,
                name: json.project.name || prev.name,
                adresse: json.project.adresse || prev.adresse,
                gewerke: prev.gewerke.length > 0 ? prev.gewerke : (kiResult ? ['allgemein'] : prev.gewerke),
              }));
            }
            // LiDAR-Maße des gespeicherten Projekts wiederherstellen (für die
            // LiDAR-Hinweise in Schritt 2), falls vorhanden.
            try {
              const lidar = json.success ? json.project?.data?.lidarMeasurements : null;
              if (lidar) { localStorage.setItem('scaffold_lidar_measurements', JSON.stringify(lidar)); setzeLidarEigentuemer(projectId); }
            } catch { /* Speicher voll o. ä. – unkritisch */ }
          } catch {
            // FIX: Vorher blieb das Formular bei einem Fehler in einem
            // undefinierten Zustand (weder alte noch neue Daten sicher) –
            // jetzt zumindest sichtbar melden, statt stillschweigend falsche
            // Werte stehen zu lassen.
            setHatAlteDaten(false);
          }
        })();
        return;
      }
    const saved = zwischenstand;
    // Hinweis anzeigen, wenn irgendwo noch Wizard-Daten liegen
    // Nur Schritt-Daten zählen – reine LiDAR-/Upload-Reste sind kein "früheres Aufmaß".
    const irgendwoDaten = ['scaffold_step1', 'scaffold_step2', 'scaffold_step3', 'scaffold_step4', 'scaffold_step5'].some((k) => localStorage.getItem(k) !== null);
    setHatAlteDaten(irgendwoDaten);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Migration: altes Format (gewerk: string) → neues Format (gewerke: string[]),
        // plus Übersetzung bekannter umbenannter Alt-Werte (siehe gewerkeVonStep1).
        parsed.gewerke = gewerkeVonStep1(parsed);
        delete parsed.gewerk;
        if (typeof parsed.projektbeginn === 'string') parsed.projektbeginn = parsed.projektbeginn.slice(0, 10);
        if (typeof parsed.projektende === 'string') parsed.projektende = parsed.projektende.slice(0, 10);
        setForm((prev) => ({ ...prev, ...parsed }));
      } catch {
        // ignore
      }
    }
  }, [projectId]);

  const gewerkListe = [
    { id: 'Maler', icon: '🎨', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
    { id: 'WDVS/Fassade', icon: '🏢', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
    { id: 'Fenster', icon: '🪟', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
    { id: 'Dach', icon: '🏠', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
    { id: 'Putz', icon: '🧱', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
    { id: 'Sonstiges', icon: '🔧', color: 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' },
  ];

  const erfassungKacheln = [
    { id: 'fotos', label: 'Fotos / PDF', icon: '📸' },
    { id: 'lidar', label: 'LiDAR / 3D', icon: '📐' },
    { id: 'drohnen', label: 'Drohnen', icon: '🚁' },
    { id: 'grundrisse', label: 'Grundrisse', icon: '📋' },
    { id: 'gps', label: 'GPS-Standort', icon: '📍' },
  ];

  function toggleGewerk(g: string) {
    setForm((prev) => ({
      ...prev,
      gewerke: prev.gewerke.includes(g)
        ? prev.gewerke.filter((x) => x !== g)
        : [...prev.gewerke, g],
    }));
  }

  // Aus dem Foto-Bereich zur Planerkennung: Kachel „Grundrisse“ einschalten und dorthin springen
  function zuGrundrissen() {
    setForm((prev) => ({ ...prev, grundrisse: true }));
    setTimeout(() => document.getElementById('erfassung-grundrisse')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }

  function toggleErfassung(id: string) {
    setForm((prev) => ({ ...prev, [id]: !prev[id as keyof typeof prev] }));
  }

  // GPS-Standort der Baustelle per Browser-Geolocation erfassen
  const [gpsStatus, setGpsStatus] = useState<'bereit' | 'laedt' | 'fehler'>('bereit');
  function captureGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('fehler');
      return;
    }
    setGpsStatus('laedt');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setForm((prev) => ({ ...prev, gpsPosition: `${latitude.toFixed(6)}, ${longitude.toFixed(6)}` }));
        setGpsStatus('bereit');
      },
      () => setGpsStatus('fehler'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  function getStandzeit() {
    if (!form.projektbeginn || !form.projektende) return null;
    const start = new Date(form.projektbeginn);
    const ende = new Date(form.projektende);
    const diff = Math.ceil((ende.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  }

  function getWochen() {
    const tage = getStandzeit();
    return tage ? Math.ceil(tage / 7) : parseInt(form.dauer) || 4;
  }

  function handleChange(field: string, value: string | null) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleNeuBeginnen() {
    if (!window.confirm('Wirklich neu beginnen? Alle bisherigen Aufmaß-Eingaben (Schritte 1–6, Fotos, LiDAR, Grundriss) werden gelöscht.')) {
      return;
    }
    WIZARD_KEYS.forEach((k) => localStorage.removeItem(k));
    const neueSid = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    localStorage.setItem('scaffold_session_id', neueSid);
    setSessionId(neueSid);
    setForm({ ...LEERES_FORM });
    setHatAlteDaten(false);
  }

  // Stilles Sichern vor einem Sprung über die Schrittleiste (ohne Pflichtfeld-Meldung)
  function sichereStill() {
    try { localStorage.setItem('scaffold_step1', JSON.stringify({ ...form, dauerEinheit: 'wochen' })); } catch { /* ignore */ }
    if (projectId) void speichereSchrittAuto(projectId, 'step1', form);
    else if (form.name.trim() && form.adresse.trim() && form.gewerke.length > 0) void speichereEntwurf();
  }

  const [meldung, setMeldung] = useState('');
  const [weiterLaeuft, setWeiterLaeuft] = useState(false);
  async function handleWeiter() {
    if (!form.name.trim() || !form.adresse.trim()) { setMeldung('Bitte Kunde und Adresse eintragen.'); return; }
    if (form.gewerke.length === 0) { setMeldung('Bitte mindestens ein Gewerk wählen.'); return; }
    setMeldung('');
    localStorage.setItem('scaffold_step1', JSON.stringify({ ...form, dauerEinheit: 'wochen' }));
    setWeiterLaeuft(true);
    if (projectId) { await speichereSchrittAuto(projectId, 'step1', form); router.push(`/aufmass/cockpit/${projectId}`); return; }
    // Neues Aufmaß: erst sichern, dann im Cockpit weiterarbeiten. Ohne Verbindung geht es wie bisher mit Schritt 2 weiter.
    await speichereEntwurf();
    const neuId = leseEntwurfId();
    router.push(neuId ? `/aufmass/cockpit/${neuId}` : '/aufmass/schritt2');
  }

  const standTage = getStandzeit();
  return (
    <main className="mx-auto max-w-[1560px] p-3 sm:p-4 text-slate-900" data-testid="aufmass-start">
        <WizardKopf schritt={1} titel={projectId ? 'Projektdaten' : 'Neues Aufmaß'} icon={ClipboardList} vorWechsel={sichereStill} breit />

        {hatAlteDaten && (
          <div className="mb-6 bg-orange-50 border border-[#e8590c]/40 rounded-xl p-4">
            <p className="text-amber-800 text-sm font-medium mb-1">
              Es sind noch Daten eines früheren Aufmaßes gespeichert.
            </p>
            <p className="text-[#e8590c]/80 text-xs mb-3">
              Diese bleiben im Browser erhalten – auch nach Schließen der Seite. Für eine neue Baustelle solltest du neu beginnen, sonst tauchen alte Werte wieder auf.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setHatAlteDaten(false)}
                className="flex-1 bg-black/10 hover:bg-black/15 text-[#1d1d1f] text-sm font-medium py-2 px-4 rounded-xl transition"
              >
                Fortsetzen (Daten behalten)
              </button>
              <button
                onClick={handleNeuBeginnen}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white text-sm font-bold py-2 px-4 rounded-xl transition"
              >
                Neu beginnen (alles löschen)
              </button>
            </div>
          </div>
        )}

        <div className={`grid items-start gap-3 lg:grid-cols-2 ${mehrAngaben ? 'xl:grid-cols-3' : ''}`}>
          {/* ── Links: Projekt ── */}
          <div className="space-y-3">
          {/* ─── PROJEKTART ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Projektart</h3>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleChange('projektart', 'gebaeude')}
                className={`rounded-xl border-2 p-4 text-left transition ${form.projektart === 'gebaeude' ? 'border-[#e8590c] bg-[#e8590c]/10' : 'border-slate-200 bg-white hover:border-slate-400'}`}
              >
                <SymbolIcon e="🏢" className="w-6 h-6 mb-1 shrink-0" />
                <div className="font-semibold text-[#1d1d1f]">Gebäude</div>
                <div className="text-xs text-[#86868b] mt-0.5">Fassadengerüst, Standard-Aufmaß</div>
              </button>
              <button
                type="button"
                onClick={() => handleChange('projektart', 'bruecke')}
                className={`rounded-xl border-2 p-4 text-left transition ${form.projektart === 'bruecke' ? 'border-[#e8590c] bg-[#e8590c]/10' : 'border-slate-200 bg-white hover:border-slate-400'}`}
              >
                <SymbolIcon e="🌉" className="w-6 h-6 mb-1 shrink-0" />
                <div className="font-semibold text-[#1d1d1f]">Brücke</div>
                <div className="text-xs text-[#86868b] mt-0.5">Trag-/Hängegerüst, Spannweiten statt Gebäudemaße</div>
              </button>
            </div>
          </div>
          {/* ─── PROJEKT ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Projekt</h3>
            <div className="space-y-4">
              <div className="relative">
                <label className="block text-sm font-medium mb-2 text-[#424245]">Kunde / Projektname *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => { handleChange('name', e.target.value); handleChange('customerId', null); setZeigeKundenDropdown(true); }}
                  onFocus={() => setZeigeKundenDropdown(true)}
                  onBlur={() => setTimeout(() => setZeigeKundenDropdown(false), 150)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-slate-500 transition"
                  placeholder="z.B. Musterbau GmbH"
                />
                {form.customerId && (
                  <span className="absolute right-3 top-[42px] text-[10px] px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/40">✓ Kundenstamm</span>
                )}
                {/* NEU (Phase 34): Live-Vorschläge aus dem Kundenstamm – verhindert
                    Tippfehler/andere Schreibweise, die Rechnungen später unsichtbar
                    vom eigentlichen Kunden trennen würden. */}
                {zeigeKundenDropdown && form.name.trim().length >= 2 && !form.customerId && (() => {
                  const treffer = kundenListe.filter(k => k.name.toLowerCase().includes(form.name.trim().toLowerCase())).slice(0, 6);
                  if (treffer.length === 0) return null;
                  return (
                    <div className="absolute z-10 mt-1 w-full bg-white border border-black/10 rounded-xl shadow-lg overflow-hidden">
                      <p className="px-3 py-1.5 text-[10px] text-[#86868b] uppercase bg-[#f5f5f7]">Aus dem Kundenstamm auswählen</p>
                      {treffer.map(k => (
                        <button
                          key={k.id}
                          type="button"
                          onMouseDown={() => {
                            handleChange('name', k.name);
                            handleChange('customerId', k.id);
                            setForm((prev) => ansprechpartnerAusKunde(prev, k));
                            zustaendigenEintragen(k);
                            if (!form.adresse && k.street) {
                              handleChange('adresse', [k.street, [k.zip, k.city].filter(Boolean).join(' ')].filter(Boolean).join(', '));
                              if (k.land) handleChange('land', k.land);
                            }
                            setZeigeKundenDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-[#f5f5f7] border-t border-black/5"
                        >
                          <span className="font-medium text-[#1d1d1f]">{k.name}</span>
                          {k.city && <span className="text-[#86868b]"> · {k.city}</span>}
                        </button>
                      ))}
                    </div>
                  );
                })()}
                {form.name.trim().length >= 2 && !form.customerId && !kundenListe.some(k => k.name.toLowerCase() === form.name.trim().toLowerCase()) && (
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="text-[11px] text-[#86868b]">Kein Eintrag im Kundenstamm gefunden. Schreibweise prüfen (Vorschläge oben) oder:</p>
                    <button
                      type="button"
                      disabled={neuerKundeLaeuft}
                      onClick={async () => {
                        setNeuerKundeLaeuft(true);
                        try {
                          const res = await fetch('/api/kunden', {
                            method: 'POST', headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name: form.name.trim() }),
                          });
                          const json = await res.json();
                          if (!json.success) throw new Error(json.error || 'Anlegen fehlgeschlagen');
                          setKundenListe((prev) => [...prev, json.kunde]);
                          handleChange('customerId', json.kunde.id);
                        } catch (e: any) { alert('❌ ' + e.message); }
                        setNeuerKundeLaeuft(false);
                      }}
                      className="shrink-0 text-[11px] font-semibold text-[#e8590c] hover:underline disabled:opacity-50"
                    >
                      {neuerKundeLaeuft ? 'Wird angelegt…' : '+ Als neuen Kunden im Kundenstamm anlegen'}
                    </button>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Bezeichnung der Baustelle (optional)</label>
                <input
                  type="text"
                  value={form.baustelle}
                  onChange={(e) => handleChange('baustelle', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-slate-500 transition"
                  placeholder="z.B. Haus Müller, Nordseite"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">{form.projektart === 'bruecke' ? 'Brücken-Standort *' : 'Baustellen-Adresse *'}</label>
                <input
                  type="text"
                  value={form.adresse}
                  onChange={(e) => handleChange('adresse', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-slate-500 transition"
                  placeholder={form.projektart === 'bruecke' ? 'z.B. A1, Rheinbrücke Musterhausen' : 'z.B. Musterstraße 1, 12345 Berlin'}
                />
                {doppelte.length > 0 && (
                  <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="doppelt-hinweis">
                    <p className="font-medium">Zu dieser Adresse gibt es schon {doppelte.length === 1 ? 'ein Projekt' : `${doppelte.length} Projekte`}.</p>
                    <ul className="mt-1 space-y-1">
                      {doppelte.map((d) => (
                        <li key={d.projekt.id}>
                          <a href={`/aufmass/cockpit/${d.projekt.id}`} className="font-semibold underline">{d.projekt.name || 'Ohne Namen'}</a>
                          {' – '}{d.projekt.archiviert_am ? 'archiviert' : istAnfragePhase(d.projekt.dispo_phase ?? '') ? 'Anfrage' : 'Auftrag'}
                          {d.art === 'gleicher-kunde' ? ', gleicher Kunde: vermutlich schon angelegt, bitte dort weiterarbeiten.' : ', anderer Kunde: dieselbe Anfrage ist vielleicht mehrfach eingegangen.'}
                          {d.art === 'anderer-kunde' && (
                            <button type="button" disabled={kopiertLaeuft} onClick={() => void uebernimmAngebot(d.projekt)} data-testid="angebot-kopieren" className="ml-2 rounded-md border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50">
                              {kopiertLaeuft ? 'Wird kopiert …' : 'Angebot kopieren'}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {kopierMeldung && <p role="alert" className="mt-2 font-medium text-red-700" data-testid="kopier-meldung">{kopierMeldung}</p>}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Land der Baustelle</label>
                <LandAuswahl
                  value={form.land}
                  onChange={(l) => handleChange('land', l)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                />
                <p className="text-xs text-[#86868b] mt-1">Luxemburg: In der Rechnung wird 17 % TVA vorgeschlagen.</p>
              </div>
            </div>
          </div>
          {/* Weitere Angaben (Ansprechpartner, Bauleiter, Termine, Notizen) stehen erst nach einem Klick da: oben bleibt nur, was jede Baustelle braucht */}
          <button type="button" onClick={() => setMehrAngaben((v) => !v)} aria-expanded={mehrAngaben} data-testid="start-mehr-angaben"
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-slate-50">
            <span>{mehrAngaben ? 'Weniger anzeigen' : 'Weitere Angaben'}<span className="ml-2 font-normal text-slate-500">Ansprechpartner, Bauleiter, Termine, Notizen</span></span>
            <ChevronDown className={`h-4 w-4 shrink-0 transition ${mehrAngaben ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {mehrAngaben && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Notizen</h3>
            <textarea
              value={form.notizen}
              onChange={(e) => handleChange('notizen', e.target.value)}
              rows={3}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-slate-500 transition resize-none"
              placeholder="Besonderheiten, Zugang, Parken..."
            />
            {/* NEU (Phase 18): Sprachnotiz – sprechen statt tippen */}
            <SprachNotiz onText={(t) => handleChange('notizen', (form.notizen ? form.notizen + '\n' : '') + t)} />
          </div>
          )}
          </div>
          {/* ── Mitte: Kontakte und Termine ── */}
          {mehrAngaben && (
          <div className="space-y-3">
          {/* ─── ANSPRECHPARTNER ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Ansprechpartner vor Ort</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Name</label>
                <input
                  type="text"
                  value={form.ansprechpartnerName}
                  onChange={(e) => handleChange('ansprechpartnerName', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="Name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Telefon</label>
                <input
                  type="tel"
                  value={form.ansprechpartnerTelefon}
                  onChange={(e) => handleChange('ansprechpartnerTelefon', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="+49..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">E-Mail</label>
                <input
                  type="email"
                  value={form.ansprechpartnerEmail}
                  onChange={(e) => handleChange('ansprechpartnerEmail', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="email@beispiel.de"
                />
              </div>
            </div>
          </div>
          {/* ─── BAULEITER ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Bauleiter</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Name</label>
                <input
                  type="text"
                  value={form.bauleiterName}
                  onChange={(e) => handleChange('bauleiterName', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="Name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Telefon</label>
                <input
                  type="tel"
                  value={form.bauleiterTelefon}
                  onChange={(e) => handleChange('bauleiterTelefon', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="+49..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">E-Mail</label>
                <input
                  type="email"
                  value={form.bauleiterEmail}
                  onChange={(e) => handleChange('bauleiterEmail', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="email@beispiel.de"
                />
              </div>
            </div>
          </div>
          {/* ─── TERMINE ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Termine</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Projektbeginn</label>
                <input
                  type="date"
                  value={form.projektbeginn}
                  onChange={(e) => handleChange('projektbeginn', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Projektende</label>
                <input
                  type="date"
                  value={form.projektende}
                  onChange={(e) => handleChange('projektende', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[#424245]">Arbeitszeiten</label>
                <input
                  type="text"
                  value={form.arbeitszeiten}
                  onChange={(e) => handleChange('arbeitszeiten', e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-[#1d1d1f] focus:outline-none focus:border-slate-500 transition"
                  placeholder="Mo–Fr 7:00–17:00"
                />
              </div>
            </div>
            {getStandzeit() !== null && (
              <div className="mt-3 flex items-center gap-2 text-sm text-[#86868b]">
                <span>Standzeit:</span>
                <span className="text-[#e8590c] font-medium">{getStandzeit()} Tage</span>
                <span>(ca. {getWochen()} Wochen)</span>
              </div>
            )}
          </div>
          {/* ─── PROJEKTDAUER ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Projektdauer</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#424245]">Wochen</span>
                <span className="text-2xl font-bold text-[#e8590c]">{getWochen()}</span>
              </div>
              <input
                type="range"
                min="1"
                max="52"
                value={getWochen()}
                onChange={(e) => handleChange('dauer', e.target.value)}
                className="w-full h-2 bg-black/10 rounded-xl appearance-none cursor-pointer accent-orange-500"
              />
              <div className="flex justify-between text-xs text-[#86868b]">
                <span>1 Woche</span>
                <span>52 Wochen</span>
              </div>
            </div>
          </div>
          </div>
          )}
          {/* ── Rechts: Gewerke und Erfassung ── */}
          <div className={`space-y-3 ${mehrAngaben ? 'lg:col-span-2 xl:col-span-1' : ''}`}>
          {/* ─── GEWERKE ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Gewerke</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {gewerkListe.map((g) => (
                <button
                  key={g.id}
                  onClick={() => toggleGewerk(g.id)}
                  className={`p-3 rounded-xl border-2 text-sm font-medium transition flex flex-col items-center gap-1.5 ${
                    form.gewerke.includes(g.id)
                      ? g.color
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                  }`}
                >
                  <SymbolIcon e={g.icon} />
                  <span>{g.id}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 space-y-3">
              {(() => {
                const v = vorschlagLastklasse(form.gewerke);
                return (
                  <p className="text-sm text-[#86868b]">
                    {v.grund ? <>Vorschlag für {v.grund}: <span className="text-[#e8590c] font-medium">LK {v.klasse}</span>{form.lastklasse !== v.klasse && (
                      <> · <button type="button" onClick={() => setForm((prev) => ({ ...prev, lastklasse: v.klasse }))} className="text-[#e8590c] font-medium underline">übernehmen</button></>
                    )}</> : 'Wähle die Lastklasse selbst (Gewerk wählen für einen Vorschlag).'}
                  </p>
                );
              })()}
              <div>
                <p className="text-xs font-medium text-[#424245] mb-1">Lastklasse (DIN EN 12811-1)</p>
                <div className="grid grid-cols-3 gap-2">
                  {LASTKLASSEN.map((l) => (
                    <button key={l.klasse} type="button" onClick={() => setForm((prev) => ({ ...prev, lastklasse: prev.lastklasse === l.klasse ? null : l.klasse }))}
                      className={`p-2 rounded-xl border text-sm transition ${form.lastklasse === l.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-white border-slate-200 text-slate-700'}`}>
                      <div>LK {l.klasse}</div>
                      <div className="text-[10px] text-[#86868b]">{l.q1KnM2.toLocaleString('de-DE')} kN/m²</div>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-[#424245] mb-1">Breitenklasse (DIN EN 12811-1, optional)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BREITENKLASSEN.map((b) => (
                    <button key={b.klasse} type="button" onClick={() => setForm((prev) => ({ ...prev, breitenklasse: prev.breitenklasse === b.klasse ? '' : b.klasse }))}
                      className={`p-2 rounded-xl border text-sm transition ${form.breitenklasse === b.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-white border-slate-200 text-slate-700'}`}>
                      <div>{b.klasse}</div>
                      <div className="text-[10px] text-[#86868b]">{breitenklasseText(b).replace(b.klasse + ' ', '')}</div>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#86868b] mt-1">Nochmal klicken hebt die Auswahl auf. Beides lässt sich in Schritt 2 noch ändern.</p>
              </div>
            </div>
          </div>
          {/* ─── DIGITALE ERFASSUNG ─── */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-[13px] font-semibold text-slate-900">Digitale Erfassung</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {erfassungKacheln.map((k) => (
                <button
                  key={k.id}
                  onClick={() => toggleErfassung(k.id)}
                  className={`p-3 rounded-xl border-2 text-sm font-medium transition flex flex-col items-center gap-1.5 ${
                    form[k.id as keyof typeof form]
                      ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                  }`}
                >
                  <SymbolIcon e={k.icon} />
                  <span>{k.label}</span>
                </button>
              ))}
            </div>
          </div>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {/* ─── GPS-STANDORT (nur wenn aktiviert) ─── */}
          {form.gps && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-lg font-bold text-[#1d1d1f] mb-2 flex items-center gap-2"><SymbolIcon e="📍" className="w-5 h-5 shrink-0 text-[#e8590c]" />Baustellen-Standort</h3>
              <p className="text-sm text-[#86868b] mb-4">
                Erfasst die GPS-Koordinaten der Baustelle – Grundlage für Anfahrtsplanung und Leerfahrt-Reduktion.
              </p>
              {form.gpsPosition ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-mono text-[#1d1d1f] bg-emerald-500/10 border border-emerald-500/40 rounded-lg px-3 py-2">
                    {form.gpsPosition}
                  </span>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${form.gpsPosition.split(',')[0].trim()}&mlon=${form.gpsPosition.split(',')[1].trim()}#map=17`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-[#e8590c] hover:underline"
                  >
                    Auf Karte ansehen ↗
                  </a>
                  <button
                    onClick={() => setForm((prev) => ({ ...prev, gpsPosition: '' }))}
                    className="text-sm text-[#86868b] hover:text-[#1d1d1f]"
                  >
                    Entfernen
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    onClick={captureGps}
                    disabled={gpsStatus === 'laedt'}
                    className="px-4 py-2.5 rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white text-sm font-semibold transition disabled:opacity-50"
                  >
                    {gpsStatus === 'laedt' ? 'Erfasse Standort…' : 'Standort erfassen'}
                  </button>
                  {gpsStatus === 'fehler' && (
                    <span className="text-sm text-red-600">Standortzugriff nicht möglich – bitte im Browser erlauben.</span>
                  )}
                </div>
              )}
            </div>
          )}
          {/* ─── FOTO-UPLOAD (nur wenn aktiviert) ─── */}
          {form.fotos && sessionId && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-lg font-bold text-[#1d1d1f] mb-2 flex items-center gap-2"><SymbolIcon e="📸" className="w-5 h-5 shrink-0 text-[#e8590c]" />Baustellen-Fotos</h3>
              <p className="text-sm text-[#86868b] mb-4">
                Fotos und PDF-Dateien (z. B. Pläne oder Schreiben des Kunden) werden mit dem Projekt verknüpft, sobald es gespeichert wird.
              </p>
              <PhotoUpload sessionId={sessionId} projectId={projectId} onGrundrisse={zuGrundrissen} />
              <div className="mt-4">
                <FotoAnalyse sessionId={sessionId} projectId={projectId} onGrundrisse={zuGrundrissen} />
              </div>
            </div>
          )}
          {/* ─── LiDAR-UPLOAD (nur wenn aktiviert) ─── */}
          {form.lidar && sessionId && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-lg font-bold text-[#1d1d1f] mb-2 flex items-center gap-2"><SymbolIcon e="📐" className="w-5 h-5 shrink-0 text-[#e8590c]" />LiDAR / 3D-Scan</h3>
              <p className="text-sm text-[#86868b] mb-4">
                Punktwolke oder 3D-Modell hochladen (Drohne: .laz/.las/.e57, Textliste: .xyz/.pts, Polycam: .ply/.las, 3D-Modell: .glb/.obj) für automatische Maßextraktion.
              </p>
              <LiDARUpload
                sessionId={sessionId}
                projectId={projectId}
                onMeasurements={(m, name) => {
                  localStorage.setItem('scaffold_lidar_measurements', JSON.stringify(m));
                  setzeLidarEigentuemer(projectId);
                  if (name) localStorage.setItem('scaffold_lidar_scan_name', name);
                  // Neu: markiert diesen Scan als "frisch" – Schritt 2 übernimmt ihn
                  // dann garantiert, auch wenn dort schon (ggf. veraltete) Werte
                  // stehen, statt ihn wegen "nur leere Felder" stillschweigend zu
                  // ignorieren (gleiches Muster wie bei der Grundriss-Analyse).
                  localStorage.setItem('scaffold_lidar_fresh', '1');
                }}
              />
              <p className="text-[11px] text-[#86868b] mt-2">
                Erkannte Maße werden in Schritt 2 automatisch eingetragen.
              </p>
            </div>
          )}
          {/* ─── DROHNEN-UPLOAD (nur wenn aktiviert) ─── */}
          {form.drohnen && sessionId && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-lg font-bold text-[#1d1d1f] mb-2 flex items-center gap-2"><SymbolIcon e="🚁" className="w-5 h-5 shrink-0 text-[#e8590c]" />Drohnen-Aufnahmen</h3>
              <p className="text-sm text-[#86868b] mb-4">
                Luftbilder der Baustelle hochladen – Dachform, Aufbauten und schwer zugängliche
                Bereiche dokumentieren. Aufnahmen werden mit dem Projekt verknüpft.
              </p>
              <DrohnenUpload sessionId={sessionId} projectId={projectId} />
            </div>
          )}
          {/* ─── GRUNDRISS-UPLOAD + KI (nur wenn aktiviert) ─── */}
          {form.grundrisse && sessionId && (
            <div id="erfassung-grundrisse" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-lg font-bold text-[#1d1d1f] mb-2 flex items-center gap-2"><SymbolIcon e="📋" className="w-5 h-5 shrink-0 text-[#e8590c]" />Grundrisse / Baupläne</h3>
              <p className="text-sm text-[#86868b] mb-4">
                Grundriss als Bild oder PDF hochladen – die KI liest Maße und Gebäudedaten aus
                und füllt das Aufmaß in Schritt 2 automatisch vor.
              </p>
              <GrundrissUpload sessionId={sessionId} projectId={projectId} />
            </div>
          )}
          {/* ─── LV (Leistungsverzeichnis) einlesen ─── */}
          <LbImport onLvPositionen={(p) => setForm((prev) => ({ ...prev, lvPositionen: p }))} onKlassen={(k) => setForm((prev) => ({ ...prev, ...(k.lastklasse ? { lastklasse: k.lastklasse } : {}), ...(k.breitenklasse ? { breitenklasse: k.breitenklasse } : {}) }))} />
        </div>

        {/* Fußleiste wie im Cockpit: Stand und nächster Schritt */}
        <footer className="z-10 mt-3 rounded-2xl border border-slate-200 bg-white/95 shadow-[0_4px_16px_rgba(15,23,42,0.10)] backdrop-blur lg:sticky lg:bottom-2" aria-label="Projektübersicht">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-[120px]"><p className="text-[11px] text-slate-500">Kunde</p><p className="max-w-[260px] truncate text-sm font-semibold text-slate-900" data-testid="start-kunde">{form.name.trim() || 'fehlt'}</p></div>
              <div className="min-w-[120px] border-l border-slate-200 pl-4"><p className="text-[11px] text-slate-500">Adresse</p><p className="max-w-[260px] truncate text-sm font-semibold text-slate-900">{form.adresse.trim() || 'fehlt'}</p></div>
              <div className="min-w-[90px] border-l border-slate-200 pl-4"><p className="text-[11px] text-slate-500">Gewerke</p><p className="text-sm font-semibold text-slate-900">{form.gewerke.length > 0 ? form.gewerke.length : 'fehlt'}</p></div>
              <div className="min-w-[90px] border-l border-slate-200 pl-4"><p className="text-[11px] text-slate-500">Standzeit</p><p className="text-sm font-semibold text-slate-900">{standTage !== null ? `${standTage} Tage` : `${getWochen()} Wo.`}</p></div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {meldung && (!form.name.trim() || !form.adresse.trim() || form.gewerke.length === 0) && <p role="alert" className="text-sm font-medium text-red-700" data-testid="start-meldung">{meldung}</p>}
              <button type="button" onClick={handleWeiter} disabled={weiterLaeuft} className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#e8590c] px-4 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-60" data-testid="start-weiter">
                {weiterLaeuft ? 'Wird gespeichert …' : 'Weiter: 2. Gebäude'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </footer>
    </main>
  );
}
// useSearchParams braucht in Next eine Suspense-Grenze (Prerendering)
export default function Schritt1Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white p-8 text-[#86868b]">Lädt…</div>}>
      <Schritt1Content />
    </Suspense>
  );
}
