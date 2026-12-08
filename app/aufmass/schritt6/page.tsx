'use client';

import { wendeMietregelAn, mietBedingung, mietPosition, hatMietregel, type MieteFelder } from '@/lib/mietregel'
import { adresseMitLand } from '@/lib/land';
import { zahlAusEingabe } from '@/lib/zahl-eingabe';
import { berechneAngebot, gueltigeZusatzpositionen, type ZusatzPosition } from '@/lib/schlussrechnung';
import { dauerTage, dauerText } from '@/lib/projektdauer';
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import { angebotsVorbelegung, fahrtSatz, fahrtBetrag, fahrtText, type KundenPreis } from '@/lib/kunden-preis';
import { merkeBefehl } from '@/lib/offline/nachsenden';
import type { AngebotStatus } from '@/lib/angebot-rueckmeldung';
import { normalisiereKatalog, type LeistungKatalogEintrag } from '@/lib/leistungskatalog';
import AngebotRueckmeldungHinweis from '@/components/AngebotRueckmeldungHinweis';
import { geruestZeilen, kundenAufstellung, angebotAnsicht, ANSICHT_NAME, type AngebotAnsicht } from '@/lib/aufmass-kundenaufstellung';
import type { StrukturPosition } from '@/lib/rechnung-position';
import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { jsPDF } from 'jspdf';
import { bereinigeLvPositionen, hatLvPreise, lvUebersicht } from '@/lib/lv-preise';
import { erzeugeAngebotPdf, gewerkeAnzeige, systemUebersicht } from '@/lib/angebot-pdf';
import AbsenderWahl from '@/components/AbsenderWahl';
import { absenderFeld } from '@/lib/mail-absender-wahl';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { aufmassZuCad, CAD_UEBERNAHME_KEY } from '@/lib/cad/aufmass-zu-cad';
import type { PlanImport } from '@/lib/cad/plan-import';
import { waehleCadAnsicht, passeBildEin, ladeBild, type GeladenesBild } from '@/lib/angebot-3d-ansicht';
import autoTable from 'jspdf-autotable';
import KIMaterialResult from '@/components/aufmaß/KIMaterialResult';
import KiHinweis from '@/components/KiHinweis';
import SignaturePad from '@/components/aufmaß/SignaturePad';
import DinCheck from '@/components/aufmaß/DinCheck';
import { KIAnalysis } from '@/types/scaffold';
import { systemAnzeigename } from '@/lib/calculations/geruest-systeme';
import { geruesttypZuScaffoldType } from '@/lib/calculations/scaffold-engine';
import { sollFrischGeladenWerden, leseMarkierung, setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, schliesseSitzungAb, loescheWizardDaten, leiteStepsAusKiResultAb, gewerkeVonStep1 } from '@/lib/aufmass-projekt-session';
import { leseLidarFuerProjekt, sitzungGehoertZu } from '@/lib/aufmass-eigentuemer';
import { speichereEntwurf, leseEntwurfId } from '@/lib/aufmass-entwurf';
import DispositionResult from '@/components/aufmaß/DispositionResult';
import { DispositionResult as DispositionData } from '@/lib/calculations/disposition';
import { uebernehmeMaterialBearbeitung } from '@/lib/stueckliste-bearbeiten';
import { passendeArtikelFuerKategorie, setzeKatalogArtikel, stelleStandardWiederHer, katalogListenName, artikelLabel } from '@/lib/cad/katalog-zuordnung';
import { mjArtikelNachNr } from '@/lib/mj-katalog';
import { dataUriMitAgb, speichereDokument } from '@/lib/dokument-layout-pdf';
import { generateInvoicePDF, zeichneProjektnummer, fmtDate as fmtRechnungsDatum, type Invoice } from '@/lib/invoice-pdf';
import { versendeRechnung } from '@/lib/rechnung-versand-dienst';
import { balkoneFuerAbschnitt } from '@/lib/balkon';
import { abschnitteAusSchritt2, berechneAufmass, erzeugeAufmassblattPdf, type AufmassFoto, type AufmassZulage } from '@/lib/aufmassblatt-pdf';
import { Save, FileText, Pencil, Check, Ruler, PenLine, ClipboardList, Sparkles, Mail } from 'lucide-react';
import { ladeAufmassFotos } from '@/lib/aufmassblatt-fotos';
import SchlussrechnungDialog from '@/components/SchlussrechnungDialog';
import { aufmassblattDateiname, legeAufmassblattAmProjektAb } from '@/lib/aufmassblatt-ablage';
import { getProjectMediaClient } from '@/lib/media-client';

const DigitalTwin = dynamic(() => import('@/components/aufmaß/DigitalTwin'), {
  ssr: false,
  loading: () => (
    <div className="h-[500px] rounded-xl border border-black/10 bg-[#f5f5f7] flex items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-purple-500 border-t-transparent"></div>
    </div>
  ),
});

function Schritt6Content() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [stepData, setStepData] = useState<Record<string, any>>({});
  const [kiResult, setKiResult] = useState<KIAnalysis | null>(null);
  const [kiLoading, setKiLoading] = useState(false);
  const [kiError, setKiError] = useState<string | null>(null);
  const [preisHinweis, setPreisHinweis] = useState<string | null>(null);
  const [dispResult, setDispResult] = useState<DispositionData | null>(null);
  const [dispLoading, setDispLoading] = useState(false);
  const [dispError, setDispError] = useState<string | null>(null);
  const [show3D, setShow3D] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedProjectId, setSavedProjectId] = useState<string | null>(null);
  // Projektnummer des verknüpften CAD-Projekts (steht auf dem Angebot; Voraussetzung dafür, dass der Versand sie sperrt)
  const [projektnummer, setProjektnummer] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editedMaterials, setEditedMaterials] = useState<any[]>([]);
  // NEU: Sonderteile – frei eintragbare Zusatzpositionen, die es in der
  // parametrischen Berechnung nicht gibt (z.B. Sonderanfertigung,
  // ungewöhnliche Verbinder, Fremdleistung als Materialposition).
  const [neuesSonderteil, setNeuesSonderteil] = useState({ name: '', menge: '1', einzelpreis: '', einheit: 'Stk' });
  // Leistungskatalog der Firma (Datenpflege): Auswahl füllt das Sonderteil-Formular mit Bezeichnung, Einheit und Preis
  const [leistungskatalog, setLeistungskatalog] = useState<LeistungKatalogEintrag[]>([]);
  useEffect(() => {
    fetch('/api/leistungskatalog', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j?.success) setLeistungskatalog(normalisiereKatalog(j.eintraege).filter((k) => k.is_active !== false));
    }).catch(() => {});
  }, []);

  function sonderteilHinzufuegen() {
    if (!neuesSonderteil.name.trim() || !neuesSonderteil.einzelpreis) {
      alert('Bitte Bezeichnung und Einzelpreis angeben.');
      return;
    }
    const menge = parseFloat(neuesSonderteil.menge.replace(',', '.')) || 1;
    const einzelpreis = parseFloat(neuesSonderteil.einzelpreis.replace(',', '.')) || 0;
    setEditedMaterials((prev) => [
      ...prev,
      {
        articleNumber: 'SONDER', name: neuesSonderteil.name.trim(), category: 'Sonderteil',
        quantity: menge, unit: neuesSonderteil.einheit.trim() || 'Stk', unitPrice: einzelpreis, totalPrice: menge * einzelpreis,
        weightKg: 0, riskLevel: 'green', aiRecommendation: 'Manuell als Sonderteil hinzugefügt',
      },
    ]);
    setNeuesSonderteil({ name: '', menge: '1', einzelpreis: '', einheit: 'Stk' });
  }

  function sonderteilEntfernen(index: number) {
    setEditedMaterials((prev) => prev.filter((_, i) => i !== index));
  }

  // ═══════════════════════════════════════════════════════════
  // NEU: Phase 1 Features
  // ═══════════════════════════════════════════════════════════
  const [showSignature, setShowSignature] = useState(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [aufmassLaeuft, setAufmassLaeuft] = useState(false);
  const [aufmassAblageHinweis, setAufmassAblageHinweis] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailStatus, setEmailStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [showQR, setShowQR] = useState(false);
  const [angebotsStatus, setAngebotsStatus] = useState<AngebotStatus>('erstellt');
  const [angebotRueckmeldungen, setAngebotRueckmeldungen] = useState<unknown>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [customerEmail, setCustomerEmail] = useState('')
  // Phase 82: E-Mail-Formular standardmäßig zugeklappt (war nach jedem
  // Speichern sofort sichtbar und hat sich aufgedrängt).
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [vorschauUrl, setVorschauUrl] = useState<string | null>(null);

  // ═══════════════════════════════════════════════════════════
  // NEU: Angebot-Anpassungen (Skonto, Mietverlängerung, Nachtrag, Sonderrabatt)
  // Alle Felder manuell steuerbar – rechnet auf den KI-Verkaufspreis auf.
  // ═══════════════════════════════════════════════════════════
  const [anpassungen, setAnpassungen] = useState({
    skonto: false,
    // Darstellung im Angebot: Gerüstleistung nach Fassaden (Vorgabe) oder Materialliste (lib/aufmass-kundenaufstellung.ts)
    angebotAnsicht: 'fassaden' as AngebotAnsicht,
    // Mietregel: enthaltene Standzeit, danach Satz je Woche oder je m² und Woche (lib/mietregel.ts); wochen/preisProWoche bleiben die maßgeblichen Werte
    miete: { aktiv: false, wochen: '', preisProWoche: '', inklWochen: '', standzeit: '', satz: '', basis: 'woche' } as MieteFelder,
    nachtrag: { aktiv: false, text: '', betrag: '' },
    // Statik / Standsicherheitsnachweis: Fremdleistung (Statiker/Prüfstatiker), keine Software-Berechnung
    statik: { aktiv: false, text: '', betrag: '' },
    rabatt: { aktiv: false, betrag: '' },
    // Fahrt nach Kilometern (nur zusammen mit festem Preis): km gesamt (Hin- und Rückfahrt) × Satz
    fahrt: { aktiv: false, km: '', satzProKm: '' },
    // Gerüstergänzungen fürs Aufmaßblatt (Stück/lfm) – fließen NICHT in den Angebotspreis
    zulagen: [] as { bezeichnung: string; einheit: 'Stk' | 'lfm'; menge: string }[],
    // Freie Zusatzpositionen (Schutzgitter, Material, Werkzeug, Baustellentoilette …): gehen in den Angebotspreis, ins PDF und in die Rechnung
    zusatz: [] as ZusatzPosition[],
  });

  // NEU (Phase 30): Preisbasis wählbar – KI-Kalkulation oder Festpreis pro m².
  const [preisModus, setPreisModus] = useState<'ki' | 'festpreis' | 'pauschale' | 'lv'>('ki');
  const [festpreisProM2, setFestpreisProM2] = useState('');
  const [pauschale, setPauschale] = useState('');
  // Kunde mit festem Preis: Vorbelegung (Preisart, Preis, Fahrt nach km) – nur für Angebote, die noch nie gespeichert wurden
  const [kundenPreisRoh, setKundenPreis] = useState<(KundenPreis & { id: string; kundennummer?: string | null }) | null>(null);
  const [preisAusProjekt, setPreisAusProjekt] = useState(false);
  const [vorbelegtVonKunde, setVorbelegtVonKunde] = useState(false);
  const [fahrtHinweis, setFahrtHinweis] = useState('');
  const [fahrtLaedt, setFahrtLaedt] = useState(false);
  // NEU (Phase 46): Preisliste je Gerüst-Typ aus den Einstellungen
  const [preisliste, setPreisliste] = useState<{ name: string; preis_pro_m2: number }[]>([])
  // Phase 87: Firmenprofil fuer Angebot-PDF (Absender + Fusszeile, wie Rechnung)
  const [companyProfile, setCompanyProfile] = useState<any>(null)
  useEffect(() => {
    fetch('/api/company').then(r => r.json()).then(j => {
      const v = j.company?.calc_festpreis_pro_m2;
      if (v != null && v !== '') setFestpreisProM2(String(v));
      if (Array.isArray(j.company?.preisliste_geruesttypen)) setPreisliste(j.company.preisliste_geruesttypen);
      setCompanyProfile(j.company || null);
    }).catch(() => {});
  }, []);

  // NEU (Phase 31): Rechnung direkt anlegen + Versand-Dialog inline in Schritt 6
  const [rechnungErstellenLaeuft, setRechnungErstellenLaeuft] = useState(false);
  const [rechnungErstellt, setRechnungErstellt] = useState<Invoice | null>(null);
  const [zeigeVersandDialog, setZeigeVersandDialog] = useState(false);
  const [rechnungEmail, setRechnungEmail] = useState('');
  const [rechnungSendenLaeuft, setRechnungSendenLaeuft] = useState(false);
  const [rechnungVersendet, setRechnungVersendet] = useState(false);
  const [rechnungFehler, setRechnungFehler] = useState('');
  const [rgGeruestNr, setRgGeruestNr] = useState('');
  const [rgLeistungsdatum, setRgLeistungsdatum] = useState('');
  const [rgBemerkungen, setRgBemerkungen] = useState('');
  // Schlussrechnung-Dialog (Basis Angebot/Aufmaß, bestätigte Nachträge) – Momentaufnahme des Bildschirmstands
  const [schlussDaten, setSchlussDaten] = useState<any | null>(null);

  // Live-Kalkulation: Basis = KI-Verkaufspreis ODER Festpreis/m² × Fläche, dann Zu-/Abschläge
  const lvPositionen = bereinigeLvPositionen((stepData as any)?.step1?.lvPositionen);
  const lvVorhanden = hatLvPreise(lvPositionen);
  // LV-Preise gelten als Standard, sobald das LV Preise enthält und weder ein gespeichertes Angebot noch eine Kundenvereinbarung eine Preisart vorgibt
  const lvStandardGesetzt = useRef(false);
  useEffect(() => {
    if (lvStandardGesetzt.current || !lvVorhanden || preisAusProjekt || vorbelegtVonKunde || preisModus !== 'ki') return;
    lvStandardGesetzt.current = true;
    setPreisModus('lv');
  }, [lvVorhanden, preisAusProjekt, vorbelegtVonKunde, preisModus]);
  function calcAngebot() {
    // Eine gemeinsame Rechnung (lib/schlussrechnung): Anzeige, PDF, Rechnung und Dashboard dürfen nie auseinanderlaufen
    // (früher: parseFloat ohne Komma-Behandlung → „1,5 Wochen“ wurde als 1 gerechnet, die Rechnung aber mit 1,5).
    const kranTage = parseInt(String((stepData as any)?.step1?.dauer || '1')) || 1;
    const kranTagessatz = Number(companyProfile?.calc_crane_day) || 850;
    const kranAktiv = !!((stepData as any)?.step4?.kranErforderlich);
    const r = berechneAngebot({
      kiResult: kiResult ?? null, preisModus, festpreisProM2, pauschale, lvPositionen, anpassungen: anpassungen as any,
      kranAktiv, kranTage, kranTagessatz,
    });
    return { basis: r.basis, mieteBetrag: r.mieteBetrag, nachtragBetrag: r.nachtragBetrag, statikBetrag: r.statikBetrag, kranBetrag: r.kranBetrag, kranTage, kranTagessatz, kranAktiv, fahrtBetrag: r.fahrtBetrag, rabattBetrag: r.rabattBetrag, zusatzBetrag: r.zusatzBetrag, endpreis: r.endpreis, skontoBetrag: r.skontoBetrag };
  }
  // Mietregel: ändert sich die Gerüstfläche (neue Berechnung), rechnet sich der Preis je Woche neu
  const mietFlaeche = Number((kiResult as { totalAreaM2?: number } | null)?.totalAreaM2) || 0;
  const mieteNachRegel = wendeMietregelAn(anpassungen.miete, mietFlaeche);
  if (mieteNachRegel !== anpassungen.miete) setAnpassungen((p) => ({ ...p, miete: wendeMietregelAn(p.miete, mietFlaeche) }));
  const setzeMiete = (teil: Partial<MieteFelder>) => setAnpassungen((p) => ({ ...p, miete: wendeMietregelAn({ ...p.miete, ...teil }, mietFlaeche) }));
  const eur = (n: number) => n.toFixed(2) + ' €';

  // ── Kunde mit festem Preis ──
  const schritt1 = (stepData as { step1?: { customerId?: string | null; adresse?: string } } | null)?.step1;
  const kundeId: string | null = schritt1?.customerId || null;
  useEffect(() => {
    if (!kundeId) return;
    let aktiv = true;
    (async () => {
      try {
        const r = await fetch('/api/kunden?id=' + encodeURIComponent(kundeId));
        const j = await r.json();
        if (aktiv && j.success) setKundenPreis(j.kunden?.[0] ?? null);
      // ohne Kundendaten (z. B. fehlende Berechtigung): Angebot wie bisher
      } catch { /* ohne Kundendaten: Angebot wie bisher */ }
    })();
    return () => { aktiv = false; };
  }, [kundeId]);

  // Strecke Lager → Baustelle per Google; km gesamt = Hin- und Rückfahrt (einfache Strecke × 2), danach von Hand änderbar
  async function ermittleFahrtstrecke() {
    setFahrtLaedt(true); setFahrtHinweis('');
    try {
      const r = await fetch('/api/fahrtstrecke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adresse: schritt1?.adresse || '' }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || 'Fehler');
      if (j.km == null) { setFahrtHinweis(j.grund || 'Strecke nicht ermittelbar – bitte km von Hand eintragen.'); return; }
      const gesamt = Math.round(j.km * 2 * 10) / 10;
      setAnpassungen((p) => ({ ...p, fahrt: { ...p.fahrt, km: String(gesamt).replace('.', ',') } }));
      setFahrtHinweis(`Strecke ${String(j.km).replace('.', ',')} km einfach (Google), Hin- und Rückfahrt = ${String(gesamt).replace('.', ',')} km. Bei Bedarf ändern.`);
    } catch { setFahrtHinweis('Strecke nicht ermittelbar – bitte km von Hand eintragen.'); }
    finally { setFahrtLaedt(false); }
  }
  // nur Kundendaten des aktuell gewählten Kunden gelten
  const kundenPreis = kundenPreisRoh && kundenPreisRoh.id === kundeId ? kundenPreisRoh : null;
  const firmenKmSatz = companyProfile?.calc_km_satz;
  const satzFuerFahrt = () => { const v = fahrtSatz(zahlAusEingabe(kundenPreis?.fahrt_satz_pro_km) || null, firmenKmSatz); return v === null ? '' : String(v).replace('.', ','); };

  // Vorbelegung aus dem Kunden: nur einmal und nur, wenn das Angebot noch nie gespeichert/versendet wurde
  const [vorbelegtFuer, setVorbelegtFuer] = useState<string | null>(null);
  useEffect(() => {
    if (!kundenPreis || preisAusProjekt || vorbelegtFuer === kundenPreis.id) return;
    let aktiv = true;
    void (async () => {
      await Promise.resolve(); // Zustand erst nach dem Render setzen
      if (!aktiv) return;
      setVorbelegtFuer(kundenPreis.id);
      const v = angebotsVorbelegung(kundenPreis);
      if (v.preisModus === 'ki') return;
      setPreisModus(v.preisModus); setFestpreisProM2(v.festpreisProM2); setPauschale(v.pauschale);
      setVorbelegtVonKunde(true);
      if (v.fahrtNachKm) {
        setAnpassungen((p) => ({ ...p, fahrt: { aktiv: true, km: '', satzProKm: satzFuerFahrt() } }));
        void ermittleFahrtstrecke();
      }
    })();
    return () => { aktiv = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kundenPreis, preisAusProjekt, vorbelegtFuer]);

  // NEU: Projekt aus dem Dashboard öffnen (?id=...) → Daten aus der Datenbank laden
  useEffect(() => {
    const projectId = searchParams.get('id');
    if (!projectId) return;
    // FIX (zweiter, damit verbundener Fehler): savedProjectId wurde bisher
    // NUR gesetzt, wenn hier tatsächlich von der Datenbank geladen wurde.
    // Beim zweiten Betreten in derselben Sitzung (Guard unten überspringt
    // den Datenbank-Abruf bewusst) wäre savedProjectId leer geblieben –
    // React-State wird beim Verlassen/Wiederkommen der Seite zurückgesetzt.
    // Das hätte beim Speichern zu einem NEUEN, doppelten Projekt geführt
    // statt das bestehende zu aktualisieren. Jetzt: sofort aus der URL
    // setzen, unabhängig davon, ob unten neu geladen wird.
    setSavedProjectId(projectId);
    // FIX (der eigentliche, verbleibende Fehler): Dieser Effekt lief bisher
    // bei JEDEM Betreten von Schritt 6 mit ?id= – auch dann, wenn man
    // gerade erst über Schritt 1-5 etwas geändert hatte und zum Speichern
    // zurückkommt. Er hat die frischen, noch nicht gespeicherten Änderungen
    // dabei IMMER wieder mit dem alten Datenbank-Stand überschrieben, direkt
    // bevor "Speichern" geklickt wurde. Jetzt: nur EINMAL pro Bearbeitungs-
    // Sitzung von der Datenbank laden (gleiches Muster wie in Schritt 1-5).
    // FIX (Bug-Report: "alles weg, keine Höhen/Breite, Gerüsttyp auch nicht
    // mehr drin"): Die Markierung wird von JEDEM Schritt geteilt und sagt
    // nur "irgendein Schritt hat dieses Projekt diese Sitzung schon frisch
    // geladen" – nicht "Schritt 6 hat seine eigenen Daten schon geladen".
    // Wurde z.B. vorher nur Schritt 1 besucht (Markierung dadurch gesetzt)
    // und man kommt DANACH direkt zu Schritt 6 – etwa über "Aufmaß öffnen"
    // auf der Kunden-Detailseite, die immer direkt hierher verlinkt –, ohne
    // Schritt 2-5 zu durchlaufen, dachte Schritt 6 fälschlich "schon
    // geladen" und blieb komplett leer, obwohl das Projekt vollständige
    // Daten in der Datenbank hat.
    // FIX (2. Anlauf, Bug-Report: "Angebot öffnen" zeigt ein Aufmaß OHNE die
    // CAD-Daten"): Die erste Absicherung dafür hat nur geprüft, OB
    // irgendein scaffold_step2 im (von allen Projekten gemeinsam genutzten)
    // Zwischenspeicher lag – nicht, ob es wirklich zu DIESEM Projekt
    // gehört. Wurde zwischendurch ein ANDERES Projekt besucht, blieb dessen
    // scaffold_step2 stehen und hat den Check fälschlich "erfüllt". Jetzt:
    // eigener, nur von Schritt 6 selbst beschriebener Zwischenspeicher
    // (siehe leseSchrittGeladenesProjekt/setzeSchrittGeladenesProjekt in
    // lib/aufmass-projekt-session.ts), der GENAU festhält, für welche
    // Projekt-ID Schritt 6 seine Daten zuletzt selbst geladen hat –
    // projektgenau und unabhängig davon, was andere Schritte zwischendurch
    // im geteilten Zwischenspeicher abgelegt haben.
    // FIX (Bug-Report: "über Touren/Kunden-Link auf ein Projekt geklickt,
    // Schritt 6 landet leer"): Die Markierung allein reicht nicht - sie
    // übersteht ein normales <a href>-Neuladen der Seite (kein interner
    // App-Wechsel, z.B. von der Touren- oder Kunden-Seite), der React-
    // Zustand (stepData) aber nicht. War die Markierung von einem FRÜHEREN
    // Seitenaufruf noch für GENAU dieses Projekt gesetzt, dachte Schritt 6
    // fälschlich "schon geladen" und übersprang den Datenbank-Abruf, obwohl
    // auf der frisch geladenen Seite noch gar keine Daten im Speicher
    // waren. Jetzt: nur überspringen, wenn tatsächlich schon Daten da sind.
    if (leseSchrittGeladenesProjekt(6) === projectId && Object.keys(stepData).length > 0) return; // Schritt 6 hat DIESES Projekt bereits selbst geladen
    setzeMarkierung(projectId!);
    // FIX (systematische Prüfung): sofort zurücksetzen, bevor der Abruf
    // startet – sonst könnten kurzzeitig oder bei einem fehlschlagenden
    // Abruf dauerhaft die Werte/Ergebnisse eines ANDEREN Projekts
    // sichtbar bleiben.
    setStepData({});
    setKiResult(null);
    setAngebotsStatus('erstellt');
    setAngebotRueckmeldungen(null);
    (async () => {
      try {
        const res = await fetch('/api/projects?id=' + projectId);
        const json = await res.json();
        if (!json.success || !json.project) throw new Error(json.error || 'Projekt nicht gefunden');
        const p = json.project;
        const d = p.data || {};
        const { angebotAnpassungen, kiResult: savedKi, angebotsStatus: savedStatus, angebotRueckmeldungen: savedRueckmeldungen, preisModus: savedPreisModus, festpreisProM2: savedFestpreis, pauschale: savedPauschale, ...steps } = d;
        // Phase 81 (jetzt zentral in leiteStepsAusKiResultAb, siehe dort):
        // Fehlende step2/step3 aus kiResult ableiten (CAD-Projekte, deren
        // Frontend step2/3 nicht mitschrieb - z. B. veraltetes Bundle).
        Object.assign(steps as any, leiteStepsAusKiResultAb(steps as any, savedKi));
        setStepData(steps);
        // Phase 68 (Fix Ruecknavigation): Schritte 1-5 auch in den lokalen
        // Zwischenspeicher spiegeln. Vorher landeten sie nur im React-State.
        // Konsequenz: Dashboard -> Projekt -> Schritt 6 -> zurueck zu Schritt 1
        // zeigte Name/Adresse LEER an (Schritt 1 fand keinen Zwischenspeicher,
        // die Markierung sagte aber 'schon geladen').
        for (let i = 1; i <= 5; i++) {
          const schritt = (steps as Record<string, any>)[`step${i}`];
          if (schritt) {
            try { localStorage.setItem(`scaffold_step${i}`, JSON.stringify(schritt)); } catch { /* Speicher voll o.ae. */ }
          }
        }
        // merge: ältere Projekte kennen 'statik' noch nicht
        if (angebotAnpassungen) setAnpassungen((p) => ({ ...p, ...angebotAnpassungen }));
        // NEU (Prio-2-Sprint): KI-Ergebnis und Angebotsstatus wiederherstellen
        if (savedKi) setKiResult(savedKi);
        if (savedStatus) setAngebotsStatus(savedStatus);
        setAngebotRueckmeldungen(savedRueckmeldungen ?? null);
        // NEU (Phase 30): gewählte Preisbasis wiederherstellen
        if (savedPreisModus) setPreisModus(savedPreisModus);
        if (savedFestpreis) setFestpreisProM2(savedFestpreis);
        if (savedPauschale) setPauschale(String(savedPauschale));
        // Ein schon gespeichertes/versendetes Angebot behält seine Preisart – die Vorbelegung aus dem Kunden gilt nur für neue
        setPreisAusProjekt(!!(savedPreisModus || savedStatus || savedKi));
        setSavedProjectId(p.id);
        // Erst NACH erfolgreichem Laden vermerken – bei einem Fehler (siehe
        // catch unten) soll ein erneuter Versuch weiterhin frisch laden.
        setzeSchrittGeladenesProjekt(6, projectId!);
      } catch (err: any) {
        console.error('Projekt-Laden fehlgeschlagen:', err);
        setKiError('Projekt konnte nicht geladen werden: ' + err.message);
      }
    })();
  }, [searchParams]);

  useEffect(() => {
    // FIX: Vorher wurde hier IMMER übersprungen, sobald ?id= gesetzt war –
    // das ließ Schritt 6 ohne jede Datenquelle da stehen, wenn man (wegen
    // des Fixes oben) NICHT erneut von der Datenbank geladen hat, weil man
    // gerade erst über Schritt 1-5 in DERSELBEN Sitzung etwas geändert hat.
    // Jetzt: der Zwischenspeicher (mit den frischen Änderungen aus den
    // vorherigen Schritten) wird in genau diesem Fall gelesen – nur beim
    // allerersten Laden eines Projekts (siehe Effekt oben) NICHT, da dort
    // schon die Datenbank-Daten gesetzt wurden.
    const projectId = searchParams.get('id');
    if (projectId) {
      if (sollFrischGeladenWerden(projectId, leseMarkierung())) return; // Effekt oben hat gerade frisch geladen
    }
    const data: Record<string, any> = {};
    for (let i = 1; i <= 5; i++) {
      const raw = localStorage.getItem(`scaffold_step${i}`);
      if (raw) {
        try { data[`step${i}`] = JSON.parse(raw); } catch { data[`step${i}`] = {}; }
      } else { data[`step${i}`] = {}; }
    }
    // LiDAR-Maße und KI-Foto-Analyse aus Schritt 1 mit ins Projekt übernehmen
    const lidarRaw = leseLidarFuerProjekt('scaffold_lidar_measurements', projectId);
    if (lidarRaw) {
      try { data.lidarMeasurements = JSON.parse(lidarRaw); } catch { /* ignore */ }
    }
    const fotoAnalyse = localStorage.getItem('scaffold_foto_analyse');
    if (fotoAnalyse) data.fotoAnalyse = fotoAnalyse;
    const fotoDatenRaw = localStorage.getItem('scaffold_foto_daten');
    if (fotoDatenRaw) {
      try { data.fotoAnalyseStrukturiert = JSON.parse(fotoDatenRaw); } catch { /* ignore */ }
    }
    // KI-Grundriss-Analyse aus Schritt 1 mit ins Projekt übernehmen
    const grundrissAnalyse = localStorage.getItem('scaffold_grundriss_analyse');
    if (grundrissAnalyse) data.grundrissAnalyse = grundrissAnalyse;
    const grundrissDatenRaw = localStorage.getItem('scaffold_grundriss_daten');
    if (grundrissDatenRaw) {
      try { data.grundrissAnalyseStrukturiert = JSON.parse(grundrissDatenRaw); } catch { /* ignore */ }
    }
    setStepData(data);
    // Kunden-E-Mail aus Schritt 1 laden
    if (data.step1?.ansprechpartnerEmail) setCustomerEmail(data.step1.ansprechpartnerEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s1 = stepData.step1 || {};
  const s2 = stepData.step2 || {};
  const s3 = stepData.step3 || {};
  // Einhausung/Wetterschutzdach haben keine eigene Materialberechnung →
  // Hinweis, Festpreis pro m² zu verwenden.
  const hatOhneBerechnungTyp = [s3.geruesttyp, ...((stepData.step2?.abschnitte as any[]) || []).map((a: any) => a?.geruesttyp)]
    .some((t) => t === 'einhausung' || t === 'wetterschutz');
  const s4 = stepData.step4 || {};
  const s5 = stepData.step5 || {};

  // ═══════════════════════════════════════════════════════════
  // BESTEHENDE HELPER (unverändert)
  // ═══════════════════════════════════════════════════════════
  function mapDachform(d: string): string {
    const map: Record<string, string> = { Satteldach: 'satteldach', Flachdach: 'flachdach', Pultdach: 'pultdach', Walmdach: 'walmdach', Mansarddach: 'mansardendach', Zeltdach: 'satteldach' };
    return map[d] || 'flachdach';
  }
  function mapFassade(f: string): string {
    const map: Record<string, string> = { Klinker: 'mauerwerk', WDVS: 'wdvs', Beton: 'beton', Naturstein: 'mauerwerk', Glas: 'glas', Holz: 'holz', Putz: 'mauerwerk', Denkmalschutz: 'denkmal' };
    return map[f] || 'mauerwerk';
  }
  function mapHindernisse(step2: any): any[] {
    const list = step2.hindernisse || [];
    const map: Record<string, string> = { Erker: 'erker', Balkon: 'balkon', Wintergarten: 'sonstiges', Kamin: 'schornstein', Gaube: 'gaube', Markise: 'sonstiges' };
    const obstacles = list.map((h: string) => ({ type: map[h] || 'sonstiges', count: 1, notes: h }));
    if (step2.werbeanlagen) obstacles.push({ type: 'werbeanlage', count: 1, notes: 'Werbeanlage' });
    if (step2.garagen) obstacles.push({ type: 'sonstiges', count: 1, notes: 'Garage/Nebengebäude' });
    return obstacles;
  }
  // FIX (Bug-Report: "Gewerke wird auch nicht gespeichert"): Schritt 1
  // speichert seit der Umstellung auf Mehrfachauswahl unter s1.gewerke
  // (string[]) – hier wurde aber noch überall das alte, seit dieser
  // Migration nie mehr befüllte Einzelfeld s1.gewerk gelesen (immer
  // undefined). Dadurch zeigten Zusammenfassung und Angebots-PDF trotz
  // Auswahl in Schritt 1 immer "–" bzw. rechneten mit dem Trade-Default
  // "allgemein". Für die Anzeige werden jetzt alle ausgewählten Gewerke
  // aufgelistet; für das strukturelle "trade"-Feld der Kalkulation wird
  // – bei mehreren Gewerken – dasselbe Prioritäts-Mapping verwendet, das
  // schon in Schritt 1 (getLastklasse) für die dortige Lastklassen-
  // Einschätzung gilt, keine neue Regel.
  function mapGewerkeZuTrade(gewerke: string[]): string {
    const g = gewerke || [];
    if (g.includes('WDVS/Fassade') || g.includes('Putz')) return 'fassade';
    if (g.includes('Dach')) return 'dach';
    if (g.includes('Fenster')) return 'fenster';
    return 'allgemein';
  }
  // NEU: Gerüstsystem-Anzeige inkl. gemischter Systeme (unterschiedliche
  // Hersteller je Abschnitt, siehe Schritt 3 "Gerüstsystem je Abschnitt").
  // Liefert den Hauptsystem-Namen für Abschnitt 1 sowie – falls mindestens
  // ein zusätzlicher Abschnitt bewusst ein abweichendes System gewählt hat
  // (a.system gesetzt und ungleich Hauptsystem) – eine Aufschlüsselung je
  // Abschnitt. Rein informativ: Material-/Feldlängen-Berechnung bleibt wie
  // bisher an die Standard-Feldlänge in Schritt 3 gekoppelt.
  function mapGefahren(step4: any): string[] {
    const hazards: string[] = [];
    if (step4.hochspannung) hazards.push('hochspannung');
    if (step4.bahnstrecke) hazards.push('bahnstrecke');
    if (step4.oeffentlicher_weg) hazards.push('oeffentlicher_weg');
    if (step4.glasfassade) hazards.push('glasfassade');
    if (step4.denkmalschutz) hazards.push('denkmalschutz');
    if (step4.nachbargrundstueck) hazards.push('nachbargrundstueck');
    return hazards;
  }
  function buildScaffoldInput() {
    // NEU: Brücken-Aufmaß – Spannweiten werden wie Abschnitte behandelt
    // (jede Spannweite = eine Sektion für die Mengenberechnung), aber mit
    // eigener Breite je Feld statt einer einzigen Gebäudebreite.
    if (s1.projektart === 'bruecke' && s2.bruecke) {
      const spannweiten = (s2.bruecke.spannweiten || []).filter((sp: any) => parseFloat(sp.spannweiteM) > 0)
      const hoehe = parseFloat(s2.bruecke.hoeheUeberGrundM) || 0
      const breite = parseFloat(spannweiten[0]?.breiteM) || parseFloat(s2.breite) || 2
      const sections = spannweiten.map((sp: any, i: number) => ({ bezeichnung: sp.bezeichnung || `Feld ${i + 1}`, lengthM: parseFloat(sp.spannweiteM), heightM: hoehe }))
      return {
        customer: s1.name || '', address: s1.adresse || '', trade: 'bruecke',
        projectDurationDays: dauerTage(s1) ?? 30, lengthM: sections.reduce((s: number, x: any) => s + x.lengthM, 0), heightM: hoehe,
        widthM: breite, eavesHeightM: hoehe, roofForm: 'kein' as const,
        roofOverhangM: 0, facadeType: 'putz' as const, obstacles: [],
        sections,
        scaffoldType: geruesttypZuScaffoldType(s3.geruesttyp), deckingType: (s3.belag || 'stahl').toLowerCase(),
        fieldLengthM: parseFloat(s3.feldlänge || s3.feldlange) || 2.07, groundType: (s3.untergrund || s3.boden || 'beton').toLowerCase(),
        manufacturer: systemAnzeigename(s3.system, s3.customSystem) || undefined,
        anchorType: (s4.anker || 'fassadenanker').toLowerCase(), groundCondition: (s4.untergrund || 'beton').toLowerCase(),
        hasSlope: false, hasLightShafts: false, hasBasement: false, needsLoadDistribution: s2.bruecke.untergrundArt === 'gewaesser' || s2.bruecke.untergrundArt === 'gelaende',
        environment: { hasPowerLines: false, hasVegetation: false, hasNeighborProperty: false, hasPublicTraffic: s2.bruecke.untergrundArt === 'strasse', needsNoParkingZone: s2.bruecke.verkehrEinschraenkungNoetig, needsSpecialUse: s2.bruecke.verkehrEinschraenkungNoetig, hasStorageArea: false, hasTruckAccess: false, needsCrane: false, needsProtectionRoof: false, needsSafetyNet: s2.bruecke.untergrundArt === 'strasse' || s2.bruecke.untergrundArt === 'schiene' || s2.bruecke.untergrundArt === 'gewaesser' },
        windZone: (parseInt(s4.windzone) as 1 | 2 | 3 | 4) || 2, hazards: s2.bruecke.untergrundArt === 'strasse' ? ['oeffentlicher_weg'] : s2.bruecke.untergrundArt === 'schiene' ? ['bahnstrecke'] : [], additionalNotes: s4.zusaetzliche_hinweise || '',
        bruecke: { aufhaengung: s2.bruecke.aufhaengung, untergrundArt: s2.bruecke.untergrundArt, verkehrEinschraenkungNoetig: s2.bruecke.verkehrEinschraenkungNoetig },
      }
    }
    // NEU: Mehrere Abschnitte (unterschiedliche Höhen/ums Eck) aus Schritt 2,
    // falls vorhanden. Abschnitt 1 = die Haupt-Länge/Höhe oben im Formular.
    const zusatzAbschnitte = Array.isArray(s2.abschnitte) ? s2.abschnitte : [];
    const rohZusatz: { bezeichnung?: string; laenge?: string; hoehe?: string; geruesttyp?: string }[] = zusatzAbschnitte;
    const gueltigeZusatzAbschnitte = rohZusatz
      .map((a, originalIndex) => ({ a, originalIndex }))
      .filter(({ a }) => parseFloat(a.laenge ?? '') > 0 && parseFloat(a.hoehe ?? '') > 0)
      .map(({ a, originalIndex }, i: number) => {
        const balkone = balkoneFuerAbschnitt(s2.balkone, originalIndex + 1);
        return { bezeichnung: a.bezeichnung || `Abschnitt ${i + 2}`, lengthM: parseFloat(a.laenge ?? ''), heightM: parseFloat(a.hoehe ?? ''), scaffoldType: a.geruesttyp ? geruesttypZuScaffoldType(a.geruesttyp) : undefined, ...(balkone.length > 0 ? { balkone } : {}) };
      });
    // Balkone an der Hauptfassade (Abschnitt 1): erzwingen "sections", auch ohne weitere Abschnitte.
    const hauptBalkone = balkoneFuerAbschnitt(s2.balkone, 0);
    const hauptLaenge = parseFloat(s2.laenge) || 0;
    const hauptHoehe = parseFloat(s2.hoehe) || 0;
    const sections = gueltigeZusatzAbschnitte.length > 0 || (hauptBalkone.length > 0 && hauptLaenge > 0 && hauptHoehe > 0)
      ? [{ bezeichnung: gueltigeZusatzAbschnitte.length > 0 ? 'Abschnitt 1' : 'Fassade', lengthM: hauptLaenge, heightM: hauptHoehe, ...(hauptBalkone.length > 0 ? { balkone: hauptBalkone } : {}) }, ...gueltigeZusatzAbschnitte]
      : undefined;

    return {
      customer: s1.name || '', address: s1.adresse || '', trade: mapGewerkeZuTrade(gewerkeVonStep1(s1)),
      projectDurationDays: dauerTage(s1) ?? 30, lengthM: parseFloat(s2.laenge) || 0, heightM: parseFloat(s2.hoehe) || 0,
      widthM: parseFloat(s2.breite) || 0, eavesHeightM: parseFloat(s2.traufhoehe) || 0, roofForm: mapDachform(s2.dachform),
      roofOverhangM: parseFloat(s2.dachueberstand) || 0, facadeType: mapFassade(s2.fassade), obstacles: mapHindernisse(s2),
      sections,
      scaffoldType: geruesttypZuScaffoldType(s3.geruesttyp), deckingType: (s3.belag || 'stahl').toLowerCase(),
      fieldLengthM: parseFloat(s3.feldlänge || s3.feldlange) || 2.07, groundType: (s3.untergrund || s3.boden || 'beton').toLowerCase(),
      manufacturer: systemAnzeigename(s3.system, s3.customSystem) || undefined,
      anchorType: (s4.anker || 'fassadenanker').toLowerCase(), groundCondition: (s4.untergrund || 'beton').toLowerCase(),
      hasSlope: s4.gefaelle || false, hasLightShafts: s4.lichtschaechte || false, hasBasement: s4.keller || false,
      needsLoadDistribution: s4.lastverteilplatten || false,
      // Phase 88: falscher Key behoben - Schritt 4 speichert 'kranErforderlich'
      // (Hinweis bewusst in eigener Zeile: ein Zeilenkommentar mitten in
      // dem Object-Literal würde den Rest der Zeile auskommentieren).
      environment: { hasPowerLines: s4.freileitungen || false, hasVegetation: s4.vegetation || false, hasNeighborProperty: s4.nachbargrundstueck || false, hasPublicTraffic: s2.durchfahrt || false, needsNoParkingZone: s4.halteverbotszone || false, needsSpecialUse: s4.sondernutzung || false, hasStorageArea: s4.lagerflaeche || false, hasTruckAccess: s4.lkw_zufahrt || false, needsCrane: s4.kranErforderlich || false, needsProtectionRoof: s4.schutzdach || false, needsSafetyNet: s4.fangnetz || false },
      windZone: (parseInt(s4.windzone) as 1|2|3|4) || 1, hazards: mapGefahren(s4), additionalNotes: s4.zusaetzliche_hinweise || '',
    };
  }

  // ═══════════════════════════════════════════════════════════
  // BESTEHENDE HANDLER (unverändert)
  // ═══════════════════════════════════════════════════════════
  // Aufmaß → CAD: Gebäude + System aus den Aufmaß-Daten ins CAD übergeben (3D-Ansicht)
  const [cadFehler, setCadFehler] = useState<string | null>(null);
  // 3D-Ansicht aus dem CAD (neuestes Bild "CAD-Ansicht-…") für eine eigene Seite im Angebots-PDF
  const [cadAnsicht, setCadAnsicht] = useState<GeladenesBild | null>(null);
  useEffect(() => {
    if (!savedProjectId) { setCadAnsicht(null); return; }
    let weg = false;
    (async () => {
      try {
        const medien = await getProjectMediaClient('', savedProjectId);
        const m = waehleCadAnsicht(medien);
        if (!m) { if (!weg) setCadAnsicht(null); return; }
        const bild = await ladeBild(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/project-media/${m.storage_path}`);
        if (!weg) setCadAnsicht(bild);
      } catch { if (!weg) setCadAnsicht(null); }
    })();
    return () => { weg = true; };
  }, [savedProjectId]);
  useEffect(() => {
    if (!savedProjectId) return;
    let weg = false;
    (async () => {
      try {
        const r = await fetch(`/api/cad/projektnummer?project_id=${savedProjectId}`);
        const j = await r.json();
        if (!weg) setProjektnummer(j?.success && typeof j.projektnummer === 'string' ? j.projektnummer : null);
      } catch { if (!weg) setProjektnummer(null); }
    })();
    return () => { weg = true; };
  }, [savedProjectId]);
  function handleImCadOeffnen() {
    let planImport: PlanImport | null = null
    try {
      const roh = localStorage.getItem('scaffold_plan_import')
      if (roh) planImport = JSON.parse(roh) as PlanImport
    } catch { /* fehlerhafter/alter Planimport wird nicht übernommen */ }
    const r = aufmassZuCad({ step2: s2, step3: s3, kiResult: kiResult as object | null, planImport });
    if (!r.ok || !r.building) { setCadFehler('Für das CAD fehlen noch: ' + r.fehlend.join(', ') + '. Bitte in Schritt 2 ergänzen.'); return; }
    setCadFehler(null);
    try {
      sessionStorage.setItem(CAD_UEBERNAHME_KEY, JSON.stringify({ aufmassListe: (kiResult as { materialList?: unknown } | null)?.materialList, building: r.building, systemId: r.systemId, hinweise: r.hinweise, projektName: s1.name || '', baustelle: s1.adresse || '', notizen: Array.isArray((stepData as Record<string, unknown>).cadNotizen) ? (stepData as Record<string, unknown>).cadNotizen : undefined, statikDaten: (stepData as Record<string, unknown>).statikDaten }));
    } catch { setCadFehler('Die Daten konnten nicht für das CAD zwischengespeichert werden (Browser-Speicher gesperrt).'); return; }
    router.push('/cad?aus=aufmass');
  }
  async function handleKIBerechnung() {
    setKiLoading(true); setKiError(null); setPreisHinweis(null);
    try {
      const payload = buildScaffoldInput();
      if (!payload.lengthM || !payload.heightM) throw new Error('Länge und Höhe fehlen. Bitte zuerst Schritt 2 ausfüllen.');
      const response = await fetch('/api/ki-material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Berechnung fehlgeschlagen'); }
      const json = await response.json();
      setKiResult(json.data);
      setPreisHinweis(typeof json.preisHinweis === 'string' ? json.preisHinweis : null);
      // NEU: Disposition (Lager + andere Baustellen prüfen, bevor neu
      // gekauft wird) läuft jetzt automatisch direkt im Anschluss an die
      // Materialberechnung - kein extra Klick mehr nötig. Nutzt json.data
      // direkt statt kiResult (State-Update von setKiResult oben ist an
      // dieser Stelle noch nicht sichtbar).
      runDisposition(json.data.materialList);
    } catch (err: any) { setKiError(err.message); } finally { setKiLoading(false); }
  }
  async function runDisposition(materialList: any[]) {
    setDispLoading(true); setDispError(null);
    try {
      const response = await fetch('/api/disposition', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ materialList, targetSiteId: s1.id || 'neu', targetAddress: s1.adresse || '', targetStart: s1.projektbeginn || '' }) });
      if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Disposition fehlgeschlagen'); }
      const json = await response.json(); setDispResult(json.data);
    } catch (err: any) { setDispError(err.message); } finally { setDispLoading(false); }
  }
  async function handleDisposition() {
    if (!kiResult) { alert('Bitte zuerst KI-Materialberechnung durchführen!'); return; }
    await runDisposition(kiResult.materialList);
  }

  // NEU (Bug-Report, tote Buttons in DispositionResult): reine Ablage der
  // Disposition-Vorschau am Projekt (data.dispositionsplan), damit sie
  // später nachvollziehbar ist. Rührt bewusst NICHT an Lager/Transport –
  // das bleibt der Automatik bei Angebotsannahme vorbehalten (siehe
  // lib/angebot-annahme.ts).
  const [dispSpeichernLaeuft, setDispSpeichernLaeuft] = useState(false);
  async function handleDispositionsplanSpeichern() {
    if (!savedProjectId || !dispResult) return;
    setDispSpeichernLaeuft(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: savedProjectId,
          data: { dispositionsplan: { ...dispResult, gespeichertAm: new Date().toISOString() } },
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Speichern fehlgeschlagen');
      alert('✅ Dispositionsplan am Projekt gespeichert.');
    } catch (err: any) {
      alert('❌ ' + err.message);
    }
    setDispSpeichernLaeuft(false);
  }
  async function handleSpeichern() {
    setIsSaving(true);
    try {
      // Auto-Save: Gibt es aus Schritt 1–5 schon einen Entwurf, wird DER zum
      // endgültigen Projekt (PATCH) – sonst entstünde ein Duplikat.
      let projektId = savedProjectId;
      if (!projektId) { await speichereEntwurf(); projektId = leseEntwurfId(); }
      // KI-Ergebnis und Angebotsstatus mit ins Projekt speichern (siehe Kommentar weiter unten)
      const gespeicherteDaten = { ...stepData, angebotAnpassungen: anpassungen, entwurf: false, kiResult, angebotsStatus, ...(angebotRueckmeldungen ? { angebotRueckmeldungen } : {}), preisModus, festpreisProM2, pauschale };
      // Offline (Stufe 4): Ist das Projekt schon angelegt, wird der ganze Stand gemerkt und mit Verbindung gesendet (der letzte Stand gewinnt).
      // Einen neuen Kunden legt erst das nächste Speichern mit Netz an; Fotos hängen ebenfalls erst dann am Projekt.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!projektId) { alert('Kein Netz: Das allererste Speichern braucht einmal Verbindung, weil das Projekt dort seine Nummer bekommt. Deine Eingaben bleiben hier erhalten – bitte mit Netz erneut speichern.'); setIsSaving(false); return; }
        const gemerkt = merkeBefehl('schritt6', projektId, { id: projektId, name: s1.name || 'Unbenanntes Projekt', adresse: s1.adresse || '', data: gespeicherteDaten, customer_id: s1.customerId || null }, 'Aufmaß speichern');
        if (!gemerkt) { alert('Kein Netz und das Gerät hat keinen Speicherplatz mehr für das Aufmaß – es wurde NICHT gemerkt. Bitte mit Netz speichern.'); return; }
        alert('Kein Netz – das Aufmaß ist gemerkt und wird gesendet, sobald wieder Verbindung da ist. Bitte die Seite bis dahin nicht leeren.');
        setIsSaving(false);
        return;
      }
      // NEU (Zusammenspiel-Kette): Wurde in Schritt 1 kein bestehender Kunde
      // ausgewählt, sondern nur ein Name eingetippt, blieb das Projekt bisher
      // KOMPLETT ohne Kundenverknüpfung – das Projekt tauchte dann nirgends
      // in "Kunden" auf. Jetzt: automatisch einen neuen Kunden anlegen, bevor
      // das Projekt gespeichert wird (Straße/PLZ/Ort lassen sich aus der
      // freien Adresse hier nicht zuverlässig trennen – landet bewusst
      // komplett im Straße-Feld, in Kunden-Detail jederzeit nachbearbeitbar).
      let ermittelteCustomerId = s1.customerId || null;
      if (!ermittelteCustomerId && s1.name?.trim()) {
        try {
          const kRes = await fetch('/api/kunden', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: s1.name.trim(), street: s1.adresse || null }),
          });
          const kJson = await kRes.json();
          if (kJson.success && kJson.kunde?.id) {
            ermittelteCustomerId = kJson.kunde.id;
            // FIX: die neu angelegte/gefundene Kunden-ID zurück in Schritt 1
            // schreiben. Vorher blieb sie nur lokal in dieser Funktion -
            // jedes erneute Speichern (z.B. nach Preisanpassung) fand
            // s1.customerId wieder leer vor und legte einen weiteren
            // Kunden mit demselben Namen an (Duplikate).
            setStepData((prev) => ({ ...prev, step1: { ...(prev.step1 || {}), customerId: ermittelteCustomerId } }));
            try {
              const raw = localStorage.getItem('scaffold_step1');
              const parsed = raw ? JSON.parse(raw) : {};
              localStorage.setItem('scaffold_step1', JSON.stringify({ ...parsed, customerId: ermittelteCustomerId }));
            } catch { /* Speicher voll o.ae. - Projekt wird trotzdem gespeichert */ }
          }
        } catch { /* Projekt wird trotzdem gespeichert, auch ohne Kundenverknüpfung */ }
      }
      // NEU (Prio-2-Sprint): KI-Ergebnis und Angebotsstatus mit ins Projekt speichern,
      // damit sie beim Öffnen aus dem Dashboard wieder da sind
      // Phase 25 – WICHTIGER FIX: Bisher wurde hier IMMER POST aufgerufen, auch wenn
      // das Projekt schon existierte (savedProjectId gesetzt) – dadurch entstand bei
      // jedem erneuten Speichern ein komplett neues, doppeltes Projekt statt einer
      // Aktualisierung. Jetzt: existiert savedProjectId schon, wird PATCH verwendet
      // (aktualisiert das bestehende Projekt UND sichert automatisch eine Version
      // des bisherigen Stands, siehe /api/projects PATCH).
      let result: any;
      if (projektId) {
        const response = await fetch('/api/projects', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: projektId, name: s1.name || 'Unbenanntes Projekt', adresse: s1.adresse || '', data: gespeicherteDaten, customer_id: ermittelteCustomerId }),
        });
        const json = await response.json();
        if (!response.ok || !json.success) throw new Error(json.error || 'Speichern fehlgeschlagen');
        result = { id: projektId };
        // NEU: Nach erfolgreichem Speichern die "Sitzungs"-Markierung
        // zurücksetzen – ein späteres, erneutes Öffnen desselben Projekts
        // lädt dann wieder frisch von der Datenbank statt dem (jetzt eh
        // identischen) Zwischenspeicher zu vertrauen.
        schliesseSitzungAb();
      } else {
        const response = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: s1.name || 'Unbenanntes Projekt', adresse: s1.adresse || '', data: gespeicherteDaten, status: 'active', customer_id: ermittelteCustomerId }) });
        result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Speichern fehlgeschlagen');
      }
      const sessionId = localStorage.getItem('scaffold_session_id');
      // Nur anhängen, wenn die Upload-Sitzung zu GENAU diesem Projekt gehört
      // (nicht zu einem früheren Test-Aufmaß).
      if (sessionId && sitzungGehoertZu(searchParams.get('id'))) {
        try { await fetch('/api/attach-photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, projectId: result.id }) }); localStorage.removeItem('scaffold_session_id'); } catch (photoErr) { console.error('Foto-Verknüpfung fehlgeschlagen:', photoErr); }
      }
      // FIX (Bug-Report, Projekt-Duplikate): Nach dem ALLERERSTEN Speichern
      // (POST, neues Projekt) wurde bisher nur der React-State
      // (savedProjectId) gesetzt, NICHT aber die Browser-URL - die zeigte
      // weiterhin kein ?id=. Kam es direkt danach zu einem Reload/einer
      // Zurück-Navigation (z.B. über den Browser), "vergaß" die Seite beim
      // Neuladen, dass das Projekt schon existiert (kein ?id= in der URL,
      // React-State zurückgesetzt) - ein erneutes "Speichern" legte dann
      // über POST ein komplett ZWEITES, doppeltes Projekt an, statt das
      // bestehende zu aktualisieren (siehe z.B. zwei "Merola"-Duplikate mit
      // identischen, alten Daten, 10 Sekunden auseinander angelegt). Jetzt:
      // URL sofort still (ohne History-Eintrag/Scroll) auf ?id=<neue-ID>
      // aktualisieren und die Sitzungs-Markierung setzen - ein Reload lädt
      // danach korrekt über PATCH statt erneut über POST.
      if (!searchParams.get('id')) {
        router.replace(`/aufmass/schritt6?id=${result.id}`, { scroll: false });
        setzeMarkierung(result.id);
        // Die URL-Änderung löst den Lade-Effekt oben erneut aus (neue
        // searchParams) – ohne diesen Vermerk würde er unnötig sofort
        // wieder von der Datenbank nachladen (kurzes Flackern) und dabei
        // den gerade erst gespeicherten, im React-State bereits aktuellen
        // Stand überschreiben.
        setzeSchrittGeladenesProjekt(6, result.id);
      }
      setSavedProjectId(result.id);
      // BUGFIX (Aufmaß-Kette): Vorher wurden hier nur die Upload-/KI-Zwischen-
      // daten (LiDAR/Foto/Grundriss) gelöscht, NICHT aber scaffold_step1–5
      // (Kunde, Adresse, Gewerke, alle Maße). Diese blieben im Browser stehen –
      // ein direkt danach gestartetes NEUES Aufmaß (ohne ?id=) las in Schritt 1
      // genau diese Reste wieder ein und zeigte die Daten des GERADE
      // gespeicherten Projekts als Vorbelegung für das neue an. Jetzt: nach
      // erfolgreichem Speichern werden wirklich ALLE Wizard-Zwischenspeicher
      // gelöscht (React-State auf dieser Seite bleibt unberührt, die Seite
      // selbst liest ab hier nicht mehr aus localStorage nach).
      loescheWizardDaten();
      alert('✅ Projekt gespeichert! ID: ' + result.id);
    } catch (err: any) { alert('❌ Speichern fehlgeschlagen: ' + err.message); } finally { setIsSaving(false); }
  }
  function handleManualEdit() {
    if (!kiResult) { alert('Bitte zuerst KI-Berechnung durchführen!'); return; }
    if (!editMode) { setEditedMaterials(kiResult.materialList.map((item: any) => ({ ...item }))); } else {
      const updated = uebernehmeMaterialBearbeitung(kiResult, editedMaterials);
      setKiResult(updated);
    }
    setEditMode(!editMode);
  }
  // Katalogwahl je Position (nur Systeme mit hinterlegtem MJ-Katalog); '' = Standard wiederherstellen
  function handleKatalogArtikel(index: number, nr: string) {
    setEditedMaterials((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const system: string = stepData.step3?.system || '';
      const art = nr ? passendeArtikelFuerKategorie(system, item.category).find((a) => a.nr === nr) : undefined;
      updated[index] = art ? setzeKatalogArtikel(item, art, katalogListenName(system)) : stelleStandardWiederHer(item);
      return updated;
    });
  }
  function handleQuantityChange(index: number, newQty: number) {
    setEditedMaterials((prev) => { const updated = [...prev]; const item = { ...updated[index] }; item.quantity = Math.max(0, newQty); item.totalPrice = item.quantity * item.unitPrice; updated[index] = item; return updated; });
  }
  // Aufmaßblatt: nachvollziehbare Flächenermittlung (Länge × Höhe je Abschnitt) für den Auftraggeber,
  // inkl. Nachtrag (aus den Angebots-Anpassungen) und Fotodokumentation (Projekt-Fotos, falls gespeichert)
  async function handleAufmassblatt() {
    const abschnitte = abschnitteAusSchritt2(s2);
    if (abschnitte.length === 0) return;
    setAufmassLaeuft(true);
    setAufmassAblageHinweis(null);
    try {
      let fotos: AufmassFoto[] = [];
      if (savedProjectId) {
        try {
          const sessionId = localStorage.getItem('scaffold_session_id') || '';
          const medien = await getProjectMediaClient(sessionId, savedProjectId);
          fotos = await ladeAufmassFotos(medien, process.env.NEXT_PUBLIC_SUPABASE_URL || '');
        } catch {
          fotos = []; // Fotos sind optional – das Blatt wird trotzdem erzeugt
        }
      }
      const nachtraege = anpassungen.nachtrag.aktiv
        ? [{ text: anpassungen.nachtrag.text?.trim() || 'Nachtrag', betragEur: parseFloat(String(anpassungen.nachtrag.betrag).replace(',', '.')) || 0 }]
        : [];
      const doc = erzeugeAufmassblattPdf({
        kunde: s1.name || '',
        adresse: adresseMitLand(s1.adresse || '', s1.land),
        gewerk: gewerkeAnzeige(s1),
        system: systemAnzeigename(s3.system, s3.customSystem) || undefined,
        abschnitte,
        zulagen: (anpassungen.zulagen ?? []).map((z): AufmassZulage => ({ bezeichnung: z.bezeichnung, einheit: z.einheit, menge: parseFloat(String(z.menge).replace(',', '.')) || 0 })),
        nachtraege,
        fotos,
        unterschriftDataUrl: signatureData,
        firma: companyProfile
          ? { name: companyProfile.company_name, street: companyProfile.street, zip: companyProfile.zip, city: companyProfile.city }
          : null,
      });
      const dateiname = aufmassblattDateiname(String(s1.name || 'Projekt'));
      doc.save(dateiname);
      // Zusätzlich am Projekt ablegen (Dokumente), sobald das Projekt gespeichert ist
      if (savedProjectId) {
        try {
          await legeAufmassblattAmProjektAb(doc.output('blob'), savedProjectId, dateiname, !!signatureData);
          setAufmassAblageHinweis({ ok: true, text: 'Zusätzlich am Projekt unter „Dokumente“ gespeichert.' });
        } catch (e: any) {
          setAufmassAblageHinweis({ ok: false, text: `Heruntergeladen, aber nicht am Projekt gespeichert: ${e?.message || 'Fehler'}` });
        }
      } else {
        setAufmassAblageHinweis({ ok: false, text: 'Nur heruntergeladen. Zum Ablegen am Projekt bitte zuerst „Projekt speichern“ klicken und das Aufmaßblatt erneut erstellen.' });
      }
    } finally {
      setAufmassLaeuft(false);
    }
  }
  function handleZurueck() { router.push(searchParams.get('id') ? `/aufmass/cockpit/${searchParams.get('id')}` : '/aufmass/schritt5'); }

  // ═══════════════════════════════════════════════════════════
  // NEU: E-MAIL, QR, UNTERSCHRIFT HANDLER
  // ═══════════════════════════════════════════════════════════

  // PDF generieren UND als Base64 speichern (für E-Mail)
  async function generatePDFBase64Mit(): Promise<string | null> {
    const roh = generatePDFBase64();
    return roh ? dataUriMitAgb(roh, 'angebot') : null;
  }
  function generatePDFBase64(): string | null {
    return erzeugeAngebotPdf({ kiResult, s1, s2, s3, projektnummer, kundennummer: kundenPreis?.kundennummer ?? null, companyProfile, preisModus, festpreisProM2, lvPositionen, anpassungen, ang: calcAngebot(), cadAnsicht });
  }

  // Angebot vor dem Versand ansehen: PDF frisch aus dem aktuellen Stand erzeugen und im Dialog zeigen
  async function handleVorschau() {
    if (!kiResult) { alert('Bitte zuerst KI-Materialberechnung durchführen!'); return; }
    const base64 = await generatePDFBase64Mit();
    if (!base64) return;
    try {
      const blob = await (await fetch(base64)).blob();
      if (vorschauUrl) URL.revokeObjectURL(vorschauUrl);
      setVorschauUrl(URL.createObjectURL(blob));
    } catch { alert('Die Vorschau konnte nicht erstellt werden.'); }
  }
  function schliesseVorschau() {
    if (vorschauUrl) URL.revokeObjectURL(vorschauUrl);
    setVorschauUrl(null);
  }

  // NEU: PDF + Download
  async function handlePDF() {
    if (!kiResult) { alert('Bitte zuerst KI-Materialberechnung durchführen!'); return; }
    const base64 = await generatePDFBase64Mit();
    if (!base64) return;
    setPdfBase64(base64);
    // Download
    const link = document.createElement('a');
    link.href = base64;
    link.download = `Angebot_${s1.name?.replace(/\s+/g, '_') || 'Projekt'}_${new Date().toISOString().split('T')[0]}.pdf`;
    link.click();
    setAngebotsStatus('erstellt');
  }

  // NEU (Prio-2-Sprint): Angebotsstatus dauerhaft im Projekt sichern
  async function persistAngebotsStatus(status: string) {
    if (!savedProjectId) return;
    try {
      await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: savedProjectId, data: { angebotsStatus: status } }),
      });
    } catch { /* Status-Speicherung optional, UI bleibt führend */ }
  }

  // NEU: E-Mail senden
  async function handleEmailSend() {
    if (!kiResult || !savedProjectId) { alert('Bitte zuerst KI-Berechnung durchführen und Projekt speichern!'); return; }
    if (!customerEmail) { alert('Bitte E-Mail-Adresse des Kunden eingeben!'); return; }
    setEmailStatus('sending');
    try {
      // immer frisch erzeugen: ein früher zwischengespeichertes PDF könnte nach Änderungen veraltet sein
      const base64 = await generatePDFBase64Mit();
      const res = await fetch('/api/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: customerEmail,
          projectName: s1.name || 'Projekt',
          projectId: savedProjectId,
          ...absenderFeld('angebot'),
          customerName: s1.name || 'Kunde',
          pdfBase64: base64,
          projektnummer: projektnummer || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setEmailStatus('sent');
      setAngebotsStatus('versendet');
      persistAngebotsStatus('versendet');
      alert('✅ E-Mail erfolgreich versendet!');
    } catch (err: any) {
      setEmailStatus('error');
      alert('❌ E-Mail fehlgeschlagen: ' + err.message);
    }
  }

  // NEU: Unterschrift speichern
  async function handleSignatureSave(dataUrl: string) {
    setSignatureData(dataUrl);
    setShowSignature(false);
    if (savedProjectId) {
      try {
        // Unterschrift als Base64 in project_media speichern
        const res = await fetch('/api/attach-photos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: savedProjectId,
            signatureData: dataUrl,
            type: 'signature',
          }),
        });
        if (!res.ok) throw new Error('Fehler beim Speichern');
        alert('✅ Unterschrift gespeichert!');
        setAngebotsStatus('angenommen');
        persistAngebotsStatus('angenommen');
      } catch (err: any) {
        console.error('Unterschrift speichern fehlgeschlagen:', err);
        alert('⚠️ Unterschrift lokal gespeichert (Server-Fehler)');
      }
    } else {
      alert('⚠️ Projekt zuerst speichern, damit die Unterschrift dauerhaft gespeichert wird.');
    }
  }

  // NEU (Phase 13): Rechnung aus angenommenem Angebot erstellen
  function handleRechnung() {
    if (!kiResult || !savedProjectId) return;
    // Dialog: Rechnungsart, Abrechnung nach Angebot oder Aufmaß, bestätigte Nachträge
    setSchlussDaten({ ...stepData, angebotAnpassungen: anpassungen, kiResult, preisModus, festpreisProM2, pauschale });
  }

  // NEU (Phase 31): 1 Klick in Schritt 6 → Rechnung wird direkt angelegt UND
  // der Versand-Dialog öffnet sich hier, ohne zu /rechnungen zu navigieren.
  // Sendet nichts automatisch – Versand bleibt ein bewusster, zweiter Klick.
  async function erstelleUndOeffneVersand(overrideGrund?: string) {
    if (!kiResult || !savedProjectId) return;
    const ang = calcAngebot();
    const flaeche = kiResult.totalAreaM2;
    // Gerüst nach Abschnitten/m² aufgeschlüsselt (Summe = Angebotspreis); ohne Aufteilung eine Sammelposition
    const positions: StrukturPosition[] = geruestZeilen({ basis: ang.basis, flaecheM2: flaeche, preisModus, festpreisProM2, abschnitte: kiResult.sectionBreakdown });

    if (ang.kranBetrag > 0) {
      positions.push({ bezeichnung: `Kran (${ang.kranTage} Tage à ${ang.kranTagessatz} €)`, menge: 1, einheit: 'Pauschale', einzelpreis: ang.kranBetrag });
    }
    if (ang.fahrtBetrag > 0) {
      positions.push({ bezeichnung: fahrtText(anpassungen.fahrt), menge: 1, einheit: 'Pauschale', einzelpreis: ang.fahrtBetrag });
    }
    if (anpassungen.miete.aktiv && ang.mieteBetrag > 0) {
      positions.push({ bezeichnung: mietPosition(anpassungen.miete, mietFlaeche), menge: 1, einheit: 'Pauschale', einzelpreis: ang.mieteBetrag });
    }
    if (anpassungen.nachtrag.aktiv && ang.nachtragBetrag > 0) {
      positions.push({ bezeichnung: anpassungen.nachtrag.text?.trim() || 'Nachtrag', menge: 1, einheit: 'Pauschale', einzelpreis: ang.nachtragBetrag });
    }
    if (anpassungen.statik?.aktiv && ang.statikBetrag > 0) {
      positions.push({ bezeichnung: anpassungen.statik.text?.trim() || 'Statik (Fremdleistung)', menge: 1, einheit: 'Pauschale', einzelpreis: ang.statikBetrag });
    }
    for (const z of gueltigeZusatzpositionen(anpassungen.zusatz)) positions.push(z);
    if (anpassungen.rabatt.aktiv && ang.rabattBetrag > 0) {
      positions.push({ bezeichnung: 'Sonderrabatt', menge: 1, einheit: 'Pauschale', einzelpreis: -ang.rabattBetrag });
    }

    setRechnungErstellenLaeuft(true);
    setRechnungFehler('');
    try {
      const res = await fetchRechnungAnlegen('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: savedProjectId,
          customer_name: s1.name || '',
          customer_address: adresseMitLand(s1.adresse || '', s1.land) || '',
          notes: [rgBemerkungen.trim(), anpassungen.skonto ? '2% Skonto bei Zahlung innerhalb von 8 Tagen.' : ''].filter(Boolean).join('\n') || undefined,
          geruest_nr: rgGeruestNr.trim() || undefined,
          leistungsdatum: rgLeistungsdatum || undefined,
          positions,
          override_grund: overrideGrund || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        if (json.code === 'FREIGABE_FEHLT_OVERRIDE_MOEGLICH') {
          const grund = prompt(json.error + '\n\nBegründung für die Überschreibung eingeben:');
          setRechnungErstellenLaeuft(false);
          if (grund && grund.trim()) { await erstelleUndOeffneVersand(grund.trim()); }
          return;
        }
        throw new Error(json.error || 'Rechnung konnte nicht angelegt werden.');
      }
      setRechnungErstellt(json.invoice);
      setRechnungEmail(s1.ansprechpartnerEmail || s1.bauleiterEmail || '');
      setZeigeVersandDialog(true);
    } catch (err: any) {
      setRechnungFehler(err.message);
    }
    setRechnungErstellenLaeuft(false);
  }

  async function handleRechnungVersenden() {
    if (!rechnungErstellt || !rechnungEmail.trim() || !rechnungEmail.includes('@')) {
      setRechnungFehler('Bitte eine gültige E-Mail-Adresse eingeben.');
      return;
    }
    setRechnungSendenLaeuft(true);
    setRechnungFehler('');
    try {
      // gemeinsamer Versandweg (lib/rechnung-versand-dienst.ts); dieser Assistent behält sein eigenes Eingabefeld
      const erg = await versendeRechnung(rechnungErstellt, rechnungEmail, {
        projectId: savedProjectId, projectName: s1.name, customerName: s1.name, faelligText: fmtRechnungsDatum(rechnungErstellt.due_date),
      });
      if (erg.hinweis) setRechnungFehler('Gesendet, aber: ' + erg.hinweis);
      setRechnungVersendet(true);
    } catch (err: any) {
      setRechnungFehler(err.message);
    }
    setRechnungSendenLaeuft(false);
  }

  // ═══════════════════════════════════════════════════════════
  // RENDER ZUSAMMENFASSUNG (unverändert)
  // ═══════════════════════════════════════════════════════════
  function renderZusammenfassung() {
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-black/10/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e8590c] mb-2">Schritt 1 – Projekt</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-[#86868b]">Kunde:</span> <span className="text-[#1d1d1f]">{s1.name || '–'}</span></div>
            <div><span className="text-[#86868b]">Adresse:</span> <span className="text-[#1d1d1f]">{adresseMitLand(s1.adresse || '', s1.land) || '–'}</span></div>
            <div><span className="text-[#86868b]">Gewerk:</span> <span className="text-[#1d1d1f]">{gewerkeAnzeige(s1)}</span></div>
            <div><span className="text-[#86868b]">Dauer:</span> <span className="text-[#1d1d1f]">{dauerText(s1)}</span></div>
            {s1.ansprechpartnerName && <div className="col-span-2"><span className="text-[#86868b]">Ansprechpartner:</span> <span className="text-[#1d1d1f]">{s1.ansprechpartnerName} {s1.ansprechpartnerTelefon} {s1.ansprechpartnerEmail}</span></div>}
            {s1.bauleiterName && <div className="col-span-2"><span className="text-[#86868b]">Bauleiter:</span> <span className="text-[#1d1d1f]">{s1.bauleiterName} {s1.bauleiterTelefon} {s1.bauleiterEmail}</span></div>}
            {s1.projektbeginn && <div><span className="text-[#86868b]">Beginn:</span> <span className="text-[#1d1d1f]">{s1.projektbeginn}</span></div>}
            {s1.arbeitszeiten && <div><span className="text-[#86868b]">Arbeitszeiten:</span> <span className="text-[#1d1d1f]">{s1.arbeitszeiten}</span></div>}
            {s1.gpsPosition && <div className="col-span-2"><span className="text-[#86868b]">GPS-Standort:</span> <span className="text-[#1d1d1f] font-mono text-xs">{s1.gpsPosition}</span></div>}
            {s1.projektende && <div><span className="text-[#86868b]">Ende:</span> <span className="text-[#1d1d1f]">{s1.projektende}</span></div>}
          </div>
        </div>
        <div className="rounded-xl bg-black/10/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e8590c] mb-2">Schritt 2 – Gebäude</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-[#86868b]">Länge:</span> <span className="text-[#1d1d1f]">{s2.laenge || '–'} m</span></div>
            <div><span className="text-[#86868b]">Höhe:</span> <span className="text-[#1d1d1f]">{s2.hoehe || '–'} m</span></div>
            <div><span className="text-[#86868b]">Breite:</span> <span className="text-[#1d1d1f]">{s2.breite || '–'} m</span></div>
            <div><span className="text-[#86868b]">Traufhöhe:</span> <span className="text-[#1d1d1f]">{s2.traufhoehe || '–'} m</span></div>
            <div><span className="text-[#86868b]">Dachform:</span> <span className="text-[#1d1d1f]">{s2.dachform || '–'}</span></div>
            <div><span className="text-[#86868b]">Fassade:</span> <span className="text-[#1d1d1f]">{s2.fassade || '–'}</span></div>
            <div><span className="text-[#86868b]">Lastklasse:</span> <span className="text-[#1d1d1f]">{s2.lastklasse ? `LK ${s2.lastklasse}` : '–'}</span></div>
            <div><span className="text-[#86868b]">Breitenklasse:</span> <span className="text-[#1d1d1f]">{s2.breitenklasse || '–'}</span></div>
            <div className="col-span-2"><span className="text-[#86868b]">Hindernisse:</span> <span className="text-[#1d1d1f]">{(s2.hindernisse || []).join(', ') || 'Keine'}</span></div>
          </div>
        </div>
        <div className="rounded-xl bg-black/10/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e8590c] mb-2">Schritt 3 – Gerüstplanung</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-[#86868b]">Gerüsttyp:</span> <span className="text-[#1d1d1f]">{s3.geruesttyp || '–'}</span></div>
            <div><span className="text-[#86868b]">System:</span> <span className="text-[#1d1d1f]">{systemUebersicht(s3, s2).gemischt ? 'Gemischt (siehe Abschnitte unten)' : (systemAnzeigename(s3.system, s3.customSystem) || 'Hersteller-neutral')}</span></div>
            <div><span className="text-[#86868b]">Belag:</span> <span className="text-[#1d1d1f]">{s3.belag || '–'}</span></div>
            <div><span className="text-[#86868b]">Feldlänge:</span> <span className="text-[#1d1d1f]">{s3.feldlänge || s3.feldlange || '–'} m</span></div>
            <div><span className="text-[#86868b]">Untergrund:</span> <span className="text-[#1d1d1f]">{s3.untergrund || s3.boden || '–'}</span></div>
            {systemUebersicht(s3, s2).gemischt && (
              <div className="col-span-2">
                <span className="text-[#86868b]">Systeme je Abschnitt:</span>{' '}
                <span className="text-[#1d1d1f]">
                  Abschnitt 1: {systemUebersicht(s3, s2).haupt}
                  {systemUebersicht(s3, s2).abschnitte.map((a, i) => `, ${a.bezeichnung}: ${a.system}`).join('')}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="rounded-xl bg-black/10/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e8590c] mb-2">Schritt 4 – Sicherheit</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-[#86868b]">Anker:</span> <span className="text-[#1d1d1f]">{s4.anker || '–'}</span></div>
            <div><span className="text-[#86868b]">Windzone:</span> <span className="text-[#1d1d1f]">{s4.windzone || '–'}</span></div>
            <div className="col-span-2"><span className="text-[#86868b]">Gefahren:</span> <span className="text-[#1d1d1f]">{mapGefahren(s4).join(', ') || 'Keine'}</span></div>
          </div>
        </div>
        <div className="rounded-xl bg-black/10/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e8590c] mb-2">Schritt 5 – Material & Termine</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-[#86868b]">Liefertermin:</span> <span className="text-[#1d1d1f]">{s5.liefertermin || '–'}</span></div>
            <div><span className="text-[#86868b]">Abholtermin:</span> <span className="text-[#1d1d1f]">{s5.abholtermin || '–'}</span></div>
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════
  const kopfAbschnitte = abschnitteAusSchritt2(s2);
  const kopfFlaeche = berechneAufmass(kopfAbschnitte).gesamtM2;
  const kopfWert = kiResult ? calcAngebot().endpreis : null;
  const kopfEur = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const zustandText = angebotsStatus === 'erstellt' ? 'Angebot erstellt' : angebotsStatus === 'versendet' ? 'Angebot versendet' : angebotsStatus === 'gelesen' ? 'Angebot gelesen' : angebotsStatus === 'korrektur' ? 'Korrektur gewünscht' : angebotsStatus === 'abgelehnt' ? 'Angebot abgelehnt' : 'Angebot angenommen';
  const zustandCls = angebotsStatus === 'angenommen' ? 'border-green-600/30 bg-green-50 text-green-800'
    : angebotsStatus === 'abgelehnt' ? 'border-red-600/30 bg-red-50 text-red-800'
    : angebotsStatus === 'korrektur' ? 'border-amber-600/30 bg-amber-50 text-amber-900'
    : angebotsStatus === 'gelesen' ? 'border-blue-600/30 bg-blue-50 text-blue-800'
    : angebotsStatus === 'versendet' ? 'border-amber-600/30 bg-amber-50 text-amber-800'
    : 'border-black/10 bg-black/5 text-[#424245]';
  const kennzahl = (label: string, wert: string, hinweis?: string) => (
    <div className="px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-[#86868b]">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-[#1d1d1f]">{wert}</div>
      {hinweis && <div className="text-[11px] text-[#86868b]">{hinweis}</div>}
    </div>
  );

  return (
    <div className="min-h-screen p-3 text-[#1d1d1f] sm:p-4">
      <div className="mx-auto max-w-[1560px]" data-testid="aufmass-planung">
        <WizardKopf schritt={6} titel="Planung und Angebot" icon={ClipboardList} breit />
        {!searchParams.get('id') && <button onClick={handleZurueck} className="mb-3 h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">Zurück zu Schritt 5</button>}

        {/* Vorgangskopf: Kunde, Zustand und Kennzahlen auf einen Blick */}
        <div className="mb-3 rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-t-xl border-b border-black/10 bg-[#f5f5f7] px-4 py-3 text-sm">
            <span className="font-semibold">{s1.name || 'Ohne Kundenname'}</span>
            {s1.baustelle && <span className="font-medium text-[#424245]">{s1.baustelle}</span>}
            <span className="text-[#86868b]">{adresseMitLand(s1.adresse || '', s1.land) || '–'}</span>
            <span className="text-[#86868b]">Stand {new Date().toLocaleDateString('de-DE')}</span>
            <span className={`ml-auto rounded-md border px-2 py-0.5 text-xs font-semibold ${zustandCls}`}>{savedProjectId ? zustandText : 'Entwurf – noch nicht gespeichert'}</span>
          </div>
          <div className="grid grid-cols-2 divide-black/10 md:grid-cols-4 md:divide-x">
            {kennzahl('Aufmaßfläche', kopfFlaeche > 0 ? `${kopfFlaeche.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²` : '–', 'Länge × Höhe der Abschnitte')}
            {kennzahl('Abschnitte', kopfAbschnitte.length > 0 ? String(kopfAbschnitte.length) : '–')}
            {kennzahl('Angebotswert', kopfWert !== null ? kopfEur(kopfWert) : '–', kopfWert !== null ? 'zzgl. MwSt.' : 'noch nicht berechnet')}
            {kennzahl('Gewerk', gewerkeAnzeige(s1) || '–')}
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* ANGEBOTSSTATUS-TRACKER */}
        {savedProjectId && (
          <div className="mb-6 bg-[#f5f5f7] rounded-xl border border-black/10 p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-[#e8590c] uppercase tracking-wider">Angebotsstatus</h3>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                angebotsStatus === 'angenommen' ? 'bg-green-500 text-green-950' :
                angebotsStatus === 'abgelehnt' ? 'bg-red-500 text-red-950' :
                angebotsStatus === 'korrektur' ? 'bg-amber-400 text-amber-950' :
                angebotsStatus === 'gelesen' ? 'bg-blue-500 text-blue-950' :
                angebotsStatus === 'versendet' ? 'bg-amber-500 text-amber-950' :
                'bg-black/10 text-[#424245]'
              }`}>
                {angebotsStatus === 'erstellt' ? 'Erstellt' :
                 angebotsStatus === 'versendet' ? 'Versendet' :
                 angebotsStatus === 'gelesen' ? 'Gelesen' :
                 angebotsStatus === 'korrektur' ? 'Korrektur gewünscht' :
                 angebotsStatus === 'abgelehnt' ? 'Abgelehnt' :
                 'Angenommen'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {['erstellt', 'versendet', 'gelesen', 'angenommen'].map((status, i) => (
                <div key={status} className="flex items-center gap-2 flex-1">
                  <div className={`h-2 flex-1 rounded-full ${
                    ['erstellt', 'versendet', 'gelesen', 'angenommen'].indexOf(angebotsStatus) >= i
                      ? status === 'angenommen' ? 'bg-green-500' : 'bg-amber-500'
                      : 'bg-black/10'
                  }`} />
                  {i < 3 && <div className="w-2 h-2 rounded-full bg-black/20" />}
                </div>
              ))}
            </div>
            <div className="flex justify-between mt-1 text-xs text-[#86868b]">
              <span>Erstellt</span><span>Versendet</span><span>Gelesen</span><span>Angenommen</span>
            </div>
            <AngebotRueckmeldungHinweis verlauf={angebotRueckmeldungen} />
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-[#f5f5f7] rounded-xl p-6">
              <h2 className="text-lg font-bold text-[#1d1d1f] mb-4">Projektdaten</h2>
              {renderZusammenfassung()}
            </div>

            {/* ═══════════════════════════════════════════════════════════ */}
            {/* AKTIONEN – ERWEITERT */}
            <div className="bg-[#f5f5f7] rounded-xl p-6 space-y-3">
              <h2 className="text-lg font-bold text-[#1d1d1f] mb-2">Aktionen</h2>

              <button onClick={handleSpeichern} disabled={isSaving} className="w-full rounded-xl bg-black/10 hover:bg-black/15 disabled:opacity-50 disabled:cursor-not-allowed py-3 font-semibold text-[#1d1d1f] transition-colors">
                <span className="inline-flex items-center justify-center gap-2"><Save className="w-4 h-4" />{isSaving ? 'Wird gespeichert…' : 'Projekt speichern'}</span>
              </button>

              <button onClick={handleVorschau} className="w-full rounded-xl border border-[#e8590c] bg-white hover:bg-[#e8590c]/5 py-3 font-semibold text-[#e8590c] transition-colors">
                <span className="inline-flex items-center justify-center gap-2"><FileText className="w-4 h-4" />Angebot ansehen (Vorschau)</span>
              </button>

              <button onClick={handlePDF} className="w-full rounded-xl bg-black/10 hover:bg-black/15 py-3 font-semibold text-[#1d1d1f] transition-colors">
                <span className="inline-flex items-center justify-center gap-2"><FileText className="w-4 h-4" />PDF erzeugen & herunterladen</span>
              </button>

              {vorschauUrl && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3" onClick={schliesseVorschau}>
                  <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-[92vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-2 p-3 border-b border-black/10">
                      <p className="flex-1 text-sm font-semibold text-[#1d1d1f]">Angebot – Vorschau</p>
                      <a href={vorschauUrl} target="_blank" rel="noreferrer" className="text-xs text-[#e8590c] underline">In neuem Tab öffnen</a>
                      {savedProjectId && (
                        <button onClick={() => { schliesseVorschau(); setShowEmailForm(true); }} className="rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white">Weiter zum Senden</button>
                      )}
                      <button onClick={schliesseVorschau} className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-1.5 text-xs font-semibold text-[#1d1d1f]">Schließen</button>
                    </div>
                    <iframe src={vorschauUrl} title="Angebot Vorschau" className="flex-1 w-full rounded-b-2xl" />
                  </div>
                </div>
              )}

              {/* NEU: E-Mail (Phase 82: aufklappbar, nicht mehr aufdringlich) */}
              {savedProjectId && !showEmailForm && ( // 82-Fix: kiResult-Bedingung entfernt – Angebot-E-Mail geht auch ohne KI-Ergebnis
                <button
                  onClick={() => setShowEmailForm(true)}
                  className="w-full rounded-xl border border-black/10 bg-white hover:bg-black/5 py-3 font-semibold text-[#1d1d1f] transition-colors"
                >
                  <span className="inline-flex items-center justify-center gap-2"><Mail className="w-4 h-4" />Angebot per E-Mail senden…</span>
                </button>
              )}
              {savedProjectId && showEmailForm && ( // 82-Fix: dto.
                <div className="space-y-2 pt-2 border-t border-black/10">
                  <AbsenderWahl zweck="angebot" />
                  <label className="block text-xs text-[#86868b]">E-Mail Kunde</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={e => setCustomerEmail(e.target.value)}
                    placeholder="kunde@beispiel.de"
                    className="w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-[#e8590c]"
                  />
                  <button
                    onClick={handleEmailSend}
                    disabled={emailStatus === 'sending' || !customerEmail}
                    className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed py-3 font-semibold text-white transition-colors"
                  >
                    {emailStatus === 'sending' ? '📧 Wird gesendet...' :
                     emailStatus === 'sent' ? '✅ E-Mail versendet' :
                     emailStatus === 'error' ? '❌ Fehler – erneut versuchen' :
                     '📧 Jetzt senden'}
                  </button>
                  <button
                    onClick={() => setShowEmailForm(false)}
                    className="w-full text-xs text-[#86868b] hover:underline"
                  >
                    Abbrechen
                  </button>
                </div>
              )}

              {/* NEU: QR-Code */}
              {savedProjectId && (
                <div className="pt-2 border-t border-black/10">
                  <button onClick={() => setShowQR(!showQR)} className="w-full rounded-xl bg-purple-600 hover:bg-purple-500 py-3 font-semibold text-white transition-colors">
                    {showQR ? '📱 QR-Code ausblenden' : '📱 QR-Code anzeigen'}
                  </button>
                  {showQR && (
                    <div className="mt-3 bg-white rounded-xl p-4 text-center">
                      <img
                        src={`/api/qr?projectId=${savedProjectId}&size=200`}
                        alt="QR-Code"
                        className="mx-auto"
                      />
                      <p className="text-xs text-[#86868b] mt-2">Scanne für Projekt-Details</p>
                      <p className="text-xs text-[#86868b]">ID: {savedProjectId}</p>
                    </div>
                  )}
                </div>
              )}

              {/* NEU (Phase 18): DIN EN 12811 KI-Check */}
              <DinCheck projektId={savedProjectId} />

              {/* NEU: Unterschrift */}
              {savedProjectId && (
                <div className="pt-2 border-t border-black/10">
                  {/* Hinweis statt Sperre: Die Annahme (auch per Kunden-Link) darf nie an einem internen
                      Datum scheitern. Ohne Projektbeginn wird nur keine Fahrt angelegt – sie entsteht
                      automatisch, sobald das Datum nachgetragen ist (siehe lib/angebot-annahme.ts). */}
                  {!s1.projektbeginn && angebotsStatus !== 'angenommen' && (
                    <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                      <strong>Projektbeginn fehlt.</strong> Bei der Annahme wird Material reserviert, aber noch keine Fahrt angelegt.
                      Trage den Beginn in Schritt 1 ein (oben anklickbar) – die Fahrt entsteht dann automatisch.
                    </div>
                  )}
                  <button onClick={() => setShowSignature(!showSignature)} className="w-full rounded-xl border border-black/10 bg-white hover:bg-black/5 py-3 font-semibold text-[#1d1d1f] transition-colors">
                    <span className="inline-flex items-center justify-center gap-2">{signatureData && !showSignature ? <Check className="w-4 h-4 text-green-600" /> : <PenLine className="w-4 h-4" />}{showSignature ? 'Unterschrift schließen' : signatureData ? 'Unterschrift vorhanden' : 'Kunden-Unterschrift'}</span>
                  </button>
                  {showSignature && (
                    <div className="mt-3">
                      <SignaturePad
                        onSave={handleSignatureSave}
                        onCancel={() => setShowSignature(false)}
                      />
                    </div>
                  )}
                  {signatureData && !showSignature && (
                    <div className="mt-3 bg-white rounded-xl p-2">
                      <img src={signatureData} alt="Unterschrift" className="h-16 mx-auto" />
                    </div>
                  )}
                </div>
              )}

              {schlussDaten && savedProjectId && (
                <SchlussrechnungDialog
                  projectId={savedProjectId}
                  customerName={s1.name || 'Kunde'}
                  customerAddress={adresseMitLand(s1.adresse || '', s1.land) || undefined}
                  daten={schlussDaten}
                  onClose={() => setSchlussDaten(null)}
                  onCreated={(inv) => {
                    setRechnungFehler('');
                    setRechnungErstellt(inv);
                    setRechnungEmail(s1.ansprechpartnerEmail || s1.bauleiterEmail || '');
                    setZeigeVersandDialog(true);
                  }}
                />
              )}

              {/* NEU (Phase 13/31): Rechnung erstellen, sobald Angebot angenommen –
                  1 Klick legt die Rechnung direkt an und öffnet den Versand-Dialog hier. */}
              {/* Nächste Schritte: Baukasten-Aufmaß ändern (solange das Angebot nicht beim Kunden liegt) bzw. nach der Annahme ins Aufmaß vor Ort und ins CAD */}
              {savedProjectId && (angebotsStatus === 'angenommen' || (angebotsStatus === 'erstellt' && !!(stepData as Record<string, unknown>).baukasten)) && !zeigeVersandDialog && (
                <div className="pt-2 border-t border-black/10 space-y-2" data-testid="naechste-schritte">
                  <p className="text-xs font-semibold uppercase text-[#86868b]">{angebotsStatus === 'angenommen' ? 'Nächste Schritte' : 'Aufmaß'}</p>
                  {angebotsStatus === 'erstellt' && (
                    <a href={`/aufmass/manuell?id=${savedProjectId}`} className="block w-full rounded-xl border border-[#e8590c] py-2.5 text-center text-sm font-semibold text-[#e8590c] hover:bg-orange-50">Im Baukasten bearbeiten</a>
                  )}
                  {angebotsStatus === 'angenommen' && (
                    <div className="grid grid-cols-2 gap-2">
                      <a href={`/aufmass/schritt1?id=${savedProjectId}`} className="rounded-xl bg-[#e8590c] py-2.5 text-center text-sm font-semibold text-white hover:bg-[#d9480f]">Aufmaß vor Ort erfassen</a>
                      <button type="button" onClick={handleImCadOeffnen} className="rounded-xl border border-[#0071e3] py-2.5 text-sm font-semibold text-[#0071e3] hover:bg-[#0071e3]/5">Im CAD planen</button>
                    </div>
                  )}
                  {cadFehler && <p className="text-xs text-red-700">{cadFehler}</p>}
                </div>
              )}

              {angebotsStatus === 'angenommen' && savedProjectId && kiResult && !zeigeVersandDialog && (
                <div className="pt-2 border-t border-black/10">
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <label className="text-xs text-black/60">Gerüst-Nr.
                      <input value={rgGeruestNr} onChange={e => setRgGeruestNr(e.target.value)} maxLength={60} className="mt-1 w-full rounded-lg border border-black/15 px-2 py-1.5 text-sm text-black" />
                    </label>
                    <label className="text-xs text-black/60">Leistungsdatum
                      <input type="date" value={rgLeistungsdatum} onChange={e => setRgLeistungsdatum(e.target.value)} className="mt-1 w-full rounded-lg border border-black/15 px-2 py-1.5 text-sm text-black" />
                    </label>
                    <label className="text-xs text-black/60 col-span-2">Bemerkungen (erscheinen auf der Rechnung)
                      <textarea value={rgBemerkungen} onChange={e => setRgBemerkungen(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-black/15 px-2 py-1.5 text-sm text-black" />
                    </label>
                  </div>
                  <button onClick={handleRechnung} disabled={rechnungErstellenLaeuft} className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors">
                    {rechnungErstellenLaeuft ? '⏳ Rechnung wird angelegt…' : '🧾 Rechnung erstellen'}
                  </button>
                  {rechnungFehler && <p className="text-xs text-red-600 mt-2">❌ {rechnungFehler}</p>}
                </div>
              )}

              {/* NEU (Phase 31): Versand-Dialog direkt hier, kein Sprung zu /rechnungen */}
              {zeigeVersandDialog && rechnungErstellt && (
                <div className="pt-2 border-t border-black/10">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                    <p className="text-sm font-semibold text-emerald-800">✅ Rechnung {rechnungErstellt.invoice_number} angelegt ({Number(rechnungErstellt.gross_amount).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €)</p>
                    {!rechnungVersendet ? (
                      <>
                        <div>
                          <AbsenderWahl zweck="rechnung" className="mb-2" />
                          <label className="block text-xs text-[#86868b] mb-1">An welche E-Mail-Adresse senden?</label>
                          <input
                            value={rechnungEmail}
                            onChange={(e) => setRechnungEmail(e.target.value)}
                            placeholder="kunde@beispiel.de"
                            className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]"
                          />
                        </div>
                        {rechnungFehler && <p className="text-xs text-red-600">❌ {rechnungFehler}</p>}
                        <div className="flex gap-2">
                          <button onClick={handleRechnungVersenden} disabled={rechnungSendenLaeuft} className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 font-bold text-white text-sm transition-colors">
                            {rechnungSendenLaeuft ? '⏳ Wird gesendet…' : '📧 Jetzt senden'}
                          </button>
                          <button onClick={() => { const doc = generateInvoicePDF(rechnungErstellt); void speichereDokument(doc, 'rechnung', `Rechnung_${rechnungErstellt.invoice_number}.pdf`); }} className="rounded-xl bg-black/5 hover:bg-black/10 px-4 py-2.5 text-sm font-medium">📄 PDF</button>
                        </div>
                        <button onClick={() => router.push('/rechnungen')} className="text-xs text-[#86868b] hover:underline">Später versenden – zu allen Rechnungen</button>
                      </>
                    ) : (
                      <p className="text-sm text-emerald-800">📧 Versendet an {rechnungEmail}.</p>
                    )}
                  </div>
                </div>
              )}

              {kiResult && (
                <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-black/10">
                  <button onClick={handlePDF} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white hover:bg-black/5 py-2 text-xs font-semibold text-[#1d1d1f] transition-colors"><FileText className="w-3.5 h-3.5" />Angebot PDF</button>
                  <button onClick={handleManualEdit} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white hover:bg-black/5 py-2 text-xs font-semibold text-[#1d1d1f] transition-colors">{editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}{editMode ? 'Fertig' : 'Manuell'}</button>
                </div>
              )}
              {kiResult && abschnitteAusSchritt2(s2).length > 0 && (
                <div className="mt-3 rounded-lg border border-black/10 p-3">
                  <p className="text-xs font-semibold text-[#1d1d1f]">Gerüstergänzungen fürs Aufmaß</p>
                  <p className="mb-2 text-[11px] text-[#86868b]">Eigene Positionen (Konsolen, Treppentürme, Netze …), nicht in der Fläche enthalten. Wirkt nur auf das Aufmaßblatt, nicht auf den Angebotspreis.</p>
                  <datalist id="zulagen-vorschlaege">
                    <option value="Konsole (Verbreiterung)" /><option value="Treppenturm" /><option value="Netz" /><option value="Schutzdach" /><option value="Überbrückung" />
                  </datalist>
                  {(anpassungen.zulagen ?? []).map((z, i) => (
                    <div key={i} className="mb-1.5 flex items-center gap-1.5">
                      <input list="zulagen-vorschlaege" value={z.bezeichnung} placeholder="Bezeichnung"
                        onChange={(e) => setAnpassungen((p) => ({ ...p, zulagen: (p.zulagen ?? []).map((x, j) => j === i ? { ...x, bezeichnung: e.target.value } : x) }))}
                        className="min-w-0 flex-1 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                      <input type="number" min="0" step="0.01" value={z.menge} placeholder="Menge"
                        onChange={(e) => setAnpassungen((p) => ({ ...p, zulagen: (p.zulagen ?? []).map((x, j) => j === i ? { ...x, menge: e.target.value } : x) }))}
                        className="w-16 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                      <select value={z.einheit}
                        onChange={(e) => setAnpassungen((p) => ({ ...p, zulagen: (p.zulagen ?? []).map((x, j) => j === i ? { ...x, einheit: e.target.value as 'Stk' | 'lfm' } : x) }))}
                        className="rounded-md border border-black/10 bg-white px-1.5 py-1.5 text-xs">
                        <option value="Stk">Stk</option><option value="lfm">lfm</option>
                      </select>
                      <button type="button" aria-label="Position entfernen"
                        onClick={() => setAnpassungen((p) => ({ ...p, zulagen: (p.zulagen ?? []).filter((_, j) => j !== i) }))}
                        className="px-1.5 text-sm text-[#86868b] hover:text-red-600">✕</button>
                    </div>
                  ))}
                  <button type="button"
                    onClick={() => setAnpassungen((p) => ({ ...p, zulagen: [...(p.zulagen ?? []), { bezeichnung: '', einheit: 'Stk' as const, menge: '' }] }))}
                    className="text-xs font-semibold text-[#e8590c] hover:underline">+ Position hinzufügen</button>
                </div>
              )}
              {kiResult && abschnitteAusSchritt2(s2).length > 0 && (
                <button onClick={handleAufmassblatt} disabled={aufmassLaeuft} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white hover:bg-black/5 disabled:opacity-60 py-2 text-xs font-semibold text-[#1d1d1f] transition-colors"><Ruler className="w-3.5 h-3.5" />{aufmassLaeuft ? 'Aufmaßblatt wird erstellt …' : 'Aufmaßblatt (PDF) – Maße, Flächen, Fotos, Unterschrift'}</button>
              )}
              {aufmassAblageHinweis && (
                <p className={`mt-1 text-[11px] ${aufmassAblageHinweis.ok ? 'text-emerald-600' : 'text-amber-700'}`}>{aufmassAblageHinweis.text}</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6">
            {/* KI-Berechnung (unverändert) */}
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-blue-500/20">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-3xl">🤖</span>
                <div>
                  <h2 className="text-xl font-bold text-[#1d1d1f]">KI-Materialberechnung</h2>
                  <p className="text-sm text-[#86868b]">Automatische Stückliste, Kostenkalkulation und Risikoanalyse</p>
                  <KiHinweis text="KI-gestützte Berechnung (Mistral). Materialliste und Preis sind Vorschläge – bitte fachlich prüfen, bevor das Angebot rausgeht." />
                </div>
              </div>
              <button onClick={handleKIBerechnung} disabled={kiLoading} className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 disabled:cursor-not-allowed py-3.5 font-semibold text-white transition-colors">
                {kiLoading ? <span className="flex items-center justify-center gap-2"><span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></span>KI berechnet Materialliste...</span> : <span className="inline-flex items-center justify-center gap-2"><Sparkles className="w-4 h-4" />KI Planung starten</span>}
              </button>
              <button onClick={handleImCadOeffnen} className="mt-3 w-full rounded-xl border border-[#0071e3] text-[#0071e3] hover:bg-[#0071e3]/5 py-3 font-semibold transition-colors">
                Im CAD öffnen (3D-Ansicht mit diesen Maßen)
              </button>
              {cadFehler && <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3"><p className="text-sm text-red-700">{cadFehler}</p></div>}
              {preisHinweis && <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4"><p className="text-sm font-medium text-amber-800">{preisHinweis}</p></div>}
              {kiError && <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4"><p className="text-sm font-medium text-red-700">Fehler: {kiError}</p></div>}
            </div>

            {kiResult && (
              <div className="animate-in fade-in slide-in-from-top-4 duration-500">
                {kiResult.sectionBreakdown && kiResult.sectionBreakdown.length > 1 && (
                  <div className="bg-[#f5f5f7] rounded-xl p-4 mb-4 border border-black/10">
                    <p className="text-sm font-semibold text-[#1d1d1f] mb-2">📐 Abschnitte ({kiResult.sectionBreakdown.length}, Gesamtfläche {kiResult.totalAreaM2} m²)</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {kiResult.sectionBreakdown.map((s: any, i: number) => (
                        <div key={i} className="bg-white rounded-lg px-3 py-2 text-xs border border-black/5">
                          <span className="font-medium text-[#1d1d1f]">{s.bezeichnung}</span>
                          <span className="text-[#86868b]"> · {s.areaM2} m² · {s.fields} Felder × {s.levels} Ebenen</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <KIMaterialResult result={kiResult} loading={kiLoading} onGeneratePDF={handlePDF} onManualEdit={handleManualEdit} preisModus={preisModus} angebotspreis={kiResult ? calcAngebot().endpreis : null} />
              </div>
            )}

            {/* ═══ NEU: Angebot anpassen (Skonto / Mietverlängerung / Nachtrag / Sonderrabatt) ═══ */}
            {kiResult && (() => {
              const a = calcAngebot();
              const toggleCls = (on: boolean) =>
                `rounded-lg border px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-[#f5f5f7] border-black/10 text-[#86868b] hover:border-black/20'}`;
              const inputCls = 'w-full bg-[#f5f5f7] border border-black/10 rounded-lg px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:outline-none focus:border-[#e8590c]';
              return (
                <div className="bg-[#f5f5f7] rounded-xl p-6 border border-[#e8590c]/20 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center gap-3 mb-4">
                    <span className="text-3xl">💶</span>
                    <div>
                      <h3 className="text-xl font-bold text-[#1d1d1f]">Angebot anpassen</h3>
                      <p className="text-sm text-[#86868b]">Skonto, Mietverlängerung, Nachtrag und Sonderrabatt – fließt automatisch ins PDF</p>
                    </div>
                  </div>

                  {/* ─── Skonto: 1 Klick ─── */}
                  <div className="flex items-center justify-between bg-black/10/40 rounded-xl p-3 mb-3">
                    <div>
                      <p className="text-sm font-semibold text-[#1d1d1f]">2 % Skonto</p>
                      <p className="text-xs text-[#86868b]">Wird als Skonto-Klausel und Skonto-Preis im Angebot ausgewiesen</p>
                    </div>
                    <button onClick={() => setAnpassungen((p) => ({ ...p, skonto: !p.skonto }))} className={toggleCls(anpassungen.skonto)}>
                      {anpassungen.skonto ? '✅ Aktiv' : 'Aktivieren'}
                    </button>
                  </div>

                  {/* ─── NEU (Phase 30): Preisbasis – KI-Kalkulation oder Festpreis/m² ─── */}
                  <div className="bg-white rounded-xl p-4 mb-4 border border-black/10">
                    <p className="text-sm font-semibold text-[#1d1d1f] mb-2">Preisbasis für dieses Angebot</p>
                    {hatOhneBerechnungTyp && preisModus === 'ki' && (
                      <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                        <p className="font-semibold mb-1">Einhausung/Wetterschutzdach: keine eigene Berechnung</p>
                        <p className="mb-2">Die KI-Kalkulation rechnet diesen Typ wie ein normales Rahmengerüst, ohne Plane, Binder oder Dachfläche. Bitte den Preis über „Festpreis pro m²“ ansetzen.</p>
                        <button onClick={() => setPreisModus('festpreis')} className="rounded-lg border border-amber-400 bg-white px-3 py-1 font-semibold hover:bg-amber-100 transition">Auf Festpreis pro m² umstellen</button>
                      </div>
                    )}
                    {vorbelegtVonKunde && <p className="text-[11px] text-[#e8590c] mb-2" data-testid="kunden-festpreis-hinweis">Preisart laut Kundenvereinbarung vorbelegt – für dieses Angebot änderbar.</p>}
                    <div className={`grid ${lvVorhanden ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 mb-2`}>
                      {lvVorhanden && <button onClick={() => setPreisModus('lv')} data-testid="modus-lv" className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${preisModus === 'lv' ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-[#f5f5f7] border-black/10 text-[#86868b]'}`}>LV-Preise</button>}
                      <button onClick={() => setPreisModus('ki')} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${preisModus === 'ki' ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-[#f5f5f7] border-black/10 text-[#86868b]'}`}>
                        KI-Kalkulation
                      </button>
                      <button onClick={() => setPreisModus('festpreis')} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${preisModus === 'festpreis' ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-[#f5f5f7] border-black/10 text-[#86868b]'}`}>
                        Festpreis pro m²
                      </button>
                      <button onClick={() => setPreisModus('pauschale')} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${preisModus === 'pauschale' ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-[#f5f5f7] border-black/10 text-[#86868b]'}`}>
                        💶 Pauschale
                      </button>
                    </div>
                    {preisModus === 'lv' && (() => {
                      const u = lvUebersicht(lvPositionen, kiResult);
                      return (
                        <div className="rounded-lg border border-black/10 bg-white p-2 mb-2 text-xs" data-testid="lv-tabelle">
                          <p className="font-semibold text-[#1d1d1f] mb-1">Preise aus dem Leistungsverzeichnis ({u.nLv} von {lvPositionen.length} Positionen)</p>
                          <table className="w-full">
                            <tbody>
                              {u.zeilen.map((z, i) => {
                                const p = lvPositionen[i];
                                return (
                                  <tr key={i} className={z.quelle === 'lager' ? 'bg-amber-50' : z.quelle === 'offen' ? 'bg-red-50' : ''}>
                                    <td className="py-0.5 pr-2 align-top">{p.nr} {p.text}</td>
                                    <td className="py-0.5 pr-2 text-right whitespace-nowrap">{p.menge.toLocaleString('de-DE')} {p.einheit}</td>
                                    <td className="py-0.5 pr-2 text-right whitespace-nowrap">{z.ep != null ? eur(z.ep) : '–'}</td>
                                    <td className="py-0.5 pr-2 text-right whitespace-nowrap font-semibold">{z.quelle === 'offen' ? '–' : eur(z.gesamt)}</td>
                                    <td className="py-0.5 text-[10px] whitespace-nowrap">{z.quelle === 'lv' ? 'LV-Preis' : z.quelle === 'lager' ? 'aus Lager kalkuliert' : 'kein Preis'}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {u.nLager > 0 && <p className="mt-1 text-amber-700">{u.nLager} Position(en) ohne LV-Preis sind aus der Lager-Kalkulation (€/m²) gerechnet – bitte prüfen.</p>}
                          {u.nOffen > 0 && <p className="mt-1 text-red-700">{u.nOffen} Position(en) ohne Preis sind nicht in der Summe. {kiResult ? 'Preis bitte als Zusatzposition ergänzen.' : 'Die Lager-Kalkulation (KI-Materialberechnung) liefert nur für m²-Positionen einen Preis.'}</p>}
                          <p className="mt-1 text-[#86868b]">LV-Preise werden von der KI-Materialberechnung nie überschrieben.</p>
                        </div>
                      );
                    })()}
                    {preisModus === 'pauschale' && (
                      <div className="flex items-center gap-2 mb-2">
                        <input value={pauschale} onChange={(e) => setPauschale(e.target.value)} placeholder="z.B. 2.500,00" aria-label="Pauschalbetrag" className={inputCls + ' w-36'} />
                        <span className="text-xs text-[#86868b]">€ netto für den ganzen Auftrag</span>
                      </div>
                    )}
                    {preisModus !== 'ki' && (
                      <div className="rounded-lg border border-black/10 bg-[#f5f5f7] p-2 mb-2" data-testid="fahrt-nach-km">
                        <label className="flex items-center gap-2 text-xs font-semibold text-[#1d1d1f]">
                          <input type="checkbox" checked={anpassungen.fahrt.aktiv} onChange={(e) => {
                            const aktiv = e.target.checked;
                            setAnpassungen((p) => ({ ...p, fahrt: { ...p.fahrt, aktiv, satzProKm: p.fahrt.satzProKm || satzFuerFahrt() } }));
                            if (aktiv && !anpassungen.fahrt.km) void ermittleFahrtstrecke();
                          }} />
                          Fahrt zusätzlich nach Kilometern abrechnen
                        </label>
                        {anpassungen.fahrt.aktiv && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#86868b]">
                            <input value={anpassungen.fahrt.km} onChange={(e) => setAnpassungen((p) => ({ ...p, fahrt: { ...p.fahrt, km: e.target.value } }))} placeholder="km" aria-label="Kilometer gesamt" className={inputCls + ' w-20'} />
                            <span>km gesamt ×</span>
                            <input value={anpassungen.fahrt.satzProKm} onChange={(e) => setAnpassungen((p) => ({ ...p, fahrt: { ...p.fahrt, satzProKm: e.target.value } }))} placeholder="€/km" aria-label="Satz je km" className={inputCls + ' w-20'} />
                            <span>€/km = <strong>{eur(fahrtBetrag(anpassungen.fahrt))}</strong></span>
                            <button type="button" onClick={() => void ermittleFahrtstrecke()} disabled={fahrtLaedt} className="rounded-lg border border-black/10 bg-white px-2 py-1 text-[11px] text-[#424245]">{fahrtLaedt ? 'Ermittle …' : 'Strecke neu ermitteln'}</button>
                            {fahrtHinweis && <p className="w-full text-[11px]" data-testid="fahrt-hinweis">{fahrtHinweis}</p>}
                            {!anpassungen.fahrt.satzProKm && <p className="w-full text-[11px] text-amber-700">Kein Satz je km hinterlegt (Firmeneinstellungen oder Kunde) – bitte hier eintragen, sonst entsteht keine Fahrtposition.</p>}
                          </div>
                        )}
                      </div>
                    )}
                    {preisModus === 'festpreis' && (
                      <div>
                        {preisliste.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {preisliste.map((p, i) => (
                              <button
                                key={i}
                                onClick={() => setFestpreisProM2(String(p.preis_pro_m2).replace('.', ','))}
                                className="px-2.5 py-1 rounded-lg text-[11px] bg-[#f5f5f7] border border-black/10 text-[#424245] hover:border-[#e8590c] hover:text-[#e8590c] transition"
                              >
                                {p.name} · {String(p.preis_pro_m2).replace('.', ',')} €/m²
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                        <input
                          value={festpreisProM2}
                          onChange={(e) => setFestpreisProM2(e.target.value)}
                          placeholder="z.B. 18,50"
                          className={inputCls + ' w-32'}
                        />
                        <span className="text-xs text-[#86868b]">€/m² × {kiResult.totalAreaM2 ?? '–'} m² = <strong>{((parseFloat(festpreisProM2.replace(',', '.')) || 0) * (kiResult.totalAreaM2 ?? 0)).toFixed(2)} €</strong></span>
                        </div>
                      </div>
                    )}
                    <p className="text-[10px] text-[#86868b] mt-1.5">Material-/Kostenaufstellung unten zeigt weiterhin die KI-Kalkulation (für die eigene Kalkulation) – der Angebotspreis an den Kunden folgt der hier gewählten Basis.</p>
                  </div>

                  {savedProjectId && (
                    <p className="mb-3 text-xs text-[#86868b]" data-testid="aufmass-aufgabe">
                      Soll jemand anderes weitermachen? <a className="font-semibold text-[#e8590c] hover:underline" href={`/aufgaben?bezug_art=projekt&bezug_id=${savedProjectId}&bezug_label=${encodeURIComponent(String(s1.name || 'Aufmaß').slice(0, 120))}&titel=${encodeURIComponent('Angebot schreiben')}`}>Aufgabe zuweisen</a> (z. B. „Angebot schreiben“).
                    </p>
                  )}
                  {preisModus !== 'lv' && (() => {
                    const ansicht = angebotAnsicht(anpassungen);
                    const auf = kundenAufstellung({ basis: a.basis, flaecheM2: kiResult.totalAreaM2, preisModus, festpreisProM2, abschnitte: kiResult.sectionBreakdown });
                    return (
                      <div className="bg-black/10/40 rounded-xl p-3 mb-3" data-testid="angebot-ansicht">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#1d1d1f]">Darstellung im Angebot</p>
                            <p className="text-xs text-[#86868b]">Was der Kunde sieht: die Gerüstleistung je Fassade oder jedes einzelne Bauteil. Die Rechnung führt immer die Positionen je Fassade.</p>
                          </div>
                          <div className="flex gap-1.5">
                            {(['fassaden', 'material'] as const).map((x) => (
                              <button key={x} type="button" onClick={() => setAnpassungen((p) => ({ ...p, angebotAnsicht: x }))} className={toggleCls(ansicht === x)} aria-pressed={ansicht === x} data-testid={`angebot-ansicht-${x}`}>{ANSICHT_NAME[x]}</button>
                            ))}
                          </div>
                        </div>
                        {ansicht === 'fassaden' && (
                          <div className="mt-3 overflow-x-auto rounded-lg bg-white/70" data-testid="angebot-aufstellung">
                            <table className="w-full text-xs">
                              <thead><tr className="text-left text-[#86868b]"><th className="px-2 py-1.5 font-medium">Pos.</th><th className="px-2 py-1.5 font-medium">Leistung</th><th className="px-2 py-1.5 text-right font-medium">Menge</th><th className="px-2 py-1.5 font-medium">Einh.</th><th className="px-2 py-1.5 text-right font-medium">Einzelpreis</th><th className="px-2 py-1.5 text-right font-medium">Gesamt</th></tr></thead>
                              <tbody>
                                {auf.zeilen.map((z) => (
                                  <tr key={z.pos} className="border-t border-black/5 text-[#1d1d1f]"><td className="px-2 py-1.5">{z.pos}</td><td className="px-2 py-1.5">{z.leistung}</td><td className="px-2 py-1.5 text-right tabular-nums">{z.menge.toLocaleString('de-DE', { maximumFractionDigits: 2 })}</td><td className="px-2 py-1.5">{z.einheit}</td><td className="px-2 py-1.5 text-right tabular-nums">{eur(z.einzelpreis)}</td><td className="px-2 py-1.5 text-right tabular-nums">{eur(z.gesamt)}</td></tr>
                                ))}
                              </tbody>
                              {auf.aufgeteilt && <tfoot><tr className="border-t border-black/10 font-semibold text-[#1d1d1f]"><td className="px-2 py-1.5" colSpan={5}>Gerüst gesamt (netto)</td><td className="px-2 py-1.5 text-right tabular-nums" data-testid="angebot-aufstellung-summe">{eur(auf.summe)}</td></tr></tfoot>}
                            </table>
                            {!auf.aufgeteilt && <p className="px-2 pb-2 text-[11px] text-[#86868b]">Eine Aufteilung je Fassade gibt es, sobald im Aufmaß mehr als eine Fassade mit Maßen erfasst und neu berechnet ist.</p>}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="bg-black/10/40 rounded-xl p-3 mb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#1d1d1f]">Miete nach der enthaltenen Standzeit</p>
                        <p className="text-xs text-[#86868b]">Ab welcher Woche Miete berechnet wird und zu welchem Satz – steht so im Angebot</p>
                      </div>
                      <button onClick={() => setAnpassungen((p) => ({ ...p, miete: { ...p.miete, aktiv: !p.miete.aktiv } }))} className={toggleCls(anpassungen.miete.aktiv)}>
                        {anpassungen.miete.aktiv ? '✅ Aktiv' : 'Aktivieren'}
                      </button>
                    </div>
                    {anpassungen.miete.aktiv && (
                      <div className="mt-3 space-y-3" data-testid="miete-regel">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="block text-xs text-[#86868b] mb-1">Im Preis enthalten (Wochen)</label>
                            <input inputMode="numeric" value={anpassungen.miete.inklWochen ?? ''} onChange={(e) => setzeMiete({ inklWochen: e.target.value })} placeholder="z. B. 4" className={inputCls} data-testid="miete-inkl" />
                          </div>
                          <div>
                            <label className="block text-xs text-[#86868b] mb-1">Mietsatz danach (€)</label>
                            <input inputMode="decimal" value={anpassungen.miete.satz ?? ''} onChange={(e) => setzeMiete({ satz: e.target.value })} placeholder="z. B. 0,12" className={inputCls} data-testid="miete-satz" />
                          </div>
                          <div>
                            <label className="block text-xs text-[#86868b] mb-1">gerechnet</label>
                            <select value={anpassungen.miete.basis ?? 'woche'} onChange={(e) => setzeMiete({ basis: e.target.value === 'm2woche' ? 'm2woche' : 'woche' })} className={inputCls} data-testid="miete-basis">
                              <option value="woche">je Woche</option>
                              <option value="m2woche">je m² und Woche</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-[#86868b] mb-1">Geplante Standzeit (Wochen)</label>
                            <input inputMode="numeric" value={anpassungen.miete.standzeit ?? ''} onChange={(e) => setzeMiete({ standzeit: e.target.value })} placeholder="z. B. 10" className={inputCls} data-testid="miete-standzeit" />
                          </div>
                        </div>
                        {hatMietregel(anpassungen.miete) ? (
                          <div className="rounded-lg bg-white/70 p-2 text-xs text-[#1d1d1f]" data-testid="miete-ergebnis">
                            <p>{mietBedingung(anpassungen.miete, mietFlaeche)}</p>
                            <p className="mt-1 text-[#424245]">
                              {anpassungen.miete.preisProWoche === '' ? 'Die Gerüstfläche ist noch nicht berechnet – der Preis je Woche folgt nach der Berechnung.'
                                : Number(anpassungen.miete.wochen) > 0 ? <>Im Angebot: {anpassungen.miete.wochen} Mietwochen × {anpassungen.miete.preisProWoche} € = <strong>{eur(a.mieteBetrag)}</strong></>
                                : 'Ohne geplante Standzeit über die enthaltenen Wochen hinaus steht nur die Bedingung im Angebot, kein Betrag.'}
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs text-[#86868b] mb-1">Zusätzliche Wochen (ohne Regel, von Hand)</label>
                              <input type="number" min="0" value={anpassungen.miete.wochen}
                                onChange={(e) => setAnpassungen((p) => ({ ...p, miete: { ...p.miete, wochen: e.target.value } }))}
                                placeholder="z. B. 4" className={inputCls} />
                            </div>
                            <div>
                              <label className="block text-xs text-[#86868b] mb-1">Preis pro Woche (€)</label>
                              <input type="number" min="0" step="0.01" value={anpassungen.miete.preisProWoche}
                                onChange={(e) => setAnpassungen((p) => ({ ...p, miete: { ...p.miete, preisProWoche: e.target.value } }))}
                                placeholder="z. B. 180" className={inputCls} />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ─── Nachtrag ─── */}
                  <div className="bg-black/10/40 rounded-xl p-3 mb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#1d1d1f]">Nachtrag</p>
                        <p className="text-xs text-[#86868b]">Zusatzleistung mit eigenem Betrag</p>
                      </div>
                      <button onClick={() => setAnpassungen((p) => ({ ...p, nachtrag: { ...p.nachtrag, aktiv: !p.nachtrag.aktiv } }))} className={toggleCls(anpassungen.nachtrag.aktiv)}>
                        {anpassungen.nachtrag.aktiv ? '✅ Aktiv' : 'Aktivieren'}
                      </button>
                    </div>
                    {anpassungen.nachtrag.aktiv && (
                      <div className="grid grid-cols-3 gap-3 mt-3">
                        <div className="col-span-2">
                          <label className="block text-xs text-[#86868b] mb-1">Beschreibung</label>
                          <input type="text" value={anpassungen.nachtrag.text}
                            onChange={(e) => setAnpassungen((p) => ({ ...p, nachtrag: { ...p.nachtrag, text: e.target.value } }))}
                            placeholder="z. B. Fangnetz Giebelseite" className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-xs text-[#86868b] mb-1">Betrag (€)</label>
                          <input type="number" min="0" step="0.01" value={anpassungen.nachtrag.betrag}
                            onChange={(e) => setAnpassungen((p) => ({ ...p, nachtrag: { ...p.nachtrag, betrag: e.target.value } }))}
                            placeholder="z. B. 250" className={inputCls} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ─── Statik / Standsicherheitsnachweis (Fremdleistung) ─── */}
                  <div className="bg-black/10/40 rounded-xl p-3 mb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#1d1d1f]">Statik (Fremdleistung)</p>
                        <p className="text-xs text-[#86868b]">Wird von einem Statiker erstellt – hier nur den Preis als eigene Position ins Angebot setzen</p>
                      </div>
                      <button onClick={() => setAnpassungen((p) => ({ ...p, statik: { ...(p.statik ?? { text: '', betrag: '' }), aktiv: !p.statik?.aktiv } }))} className={toggleCls(!!anpassungen.statik?.aktiv)}>
                        {anpassungen.statik?.aktiv ? '✅ Aktiv' : 'Aktivieren'}
                      </button>
                    </div>
                    {anpassungen.statik?.aktiv && (
                      <div className="grid grid-cols-3 gap-3 mt-3">
                        <div className="col-span-2">
                          <label className="block text-xs text-[#86868b] mb-1">Beschreibung</label>
                          <input type="text" value={anpassungen.statik.text}
                            onChange={(e) => setAnpassungen((p) => ({ ...p, statik: { ...p.statik, text: e.target.value } }))}
                            placeholder="z. B. Statik Fassadengerüst (Fremdleistung)" className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-xs text-[#86868b] mb-1">Betrag (€)</label>
                          <input type="number" min="0" step="0.01" value={anpassungen.statik.betrag}
                            onChange={(e) => setAnpassungen((p) => ({ ...p, statik: { ...p.statik, betrag: e.target.value } }))}
                            placeholder="z. B. 450" className={inputCls} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ─── Zusätzliche Positionen (Schutzgitter, Material, Werkzeug, Baustellentoilette …) ─── */}
                  <div className="bg-black/10/40 rounded-xl p-3 mb-4" data-testid="zusatz-positionen">
                    <p className="text-sm font-semibold text-[#1d1d1f]">Zusätzliche Positionen</p>
                    <p className="text-xs text-[#86868b] mb-2">z. B. Schutzgitter, Material, Werkzeug, Baustellentoilette. Jede Zeile steht einzeln im Angebot und auf der Rechnung (netto).</p>
                    {leistungskatalog.length > 0 && (
                      <select value="" aria-label="Zusatzposition aus Leistungskatalog" onChange={(e) => { const k = leistungskatalog.find((x) => x.id === e.target.value); if (k) setAnpassungen((p) => ({ ...p, zusatz: [...(p.zusatz ?? []), { bezeichnung: k.bezeichnung, einheit: k.einheit, menge: '1', einzelpreis: k.preis === null ? '' : String(k.preis).replace('.', ',') }] })); }} className="mb-2 w-full px-3 py-2 border rounded-xl text-sm bg-white">
                        <option value="">Aus Leistungskatalog hinzufügen …</option>
                        {leistungskatalog.map((k) => <option key={k.id} value={k.id}>{k.bezeichnung} ({k.einheit}{k.preis !== null ? `, ${k.preis.toFixed(2).replace('.', ',')} €` : ', Preis eintragen'})</option>)}
                      </select>
                    )}
                    {(anpassungen.zusatz ?? []).map((z, i) => {
                      const set = (feld: keyof ZusatzPosition, wert: string) => setAnpassungen((p) => ({ ...p, zusatz: (p.zusatz ?? []).map((x, j) => (j === i ? { ...x, [feld]: wert } : x)) }));
                      const vollstaendig = gueltigeZusatzpositionen([z]).length === 1;
                      return (
                        <div key={i} className="mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <input value={z.bezeichnung} onChange={(e) => set('bezeichnung', e.target.value)} placeholder="Bezeichnung" aria-label="Bezeichnung" className="min-w-0 flex-1 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                            <input value={z.menge} onChange={(e) => set('menge', e.target.value)} placeholder="Menge" aria-label="Menge" inputMode="decimal" className="w-14 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                            <input value={z.einheit} onChange={(e) => set('einheit', e.target.value)} placeholder="Einheit" aria-label="Einheit" className="w-16 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                            <input value={z.einzelpreis} onChange={(e) => set('einzelpreis', e.target.value)} placeholder="€ netto" aria-label="Einzelpreis netto" inputMode="decimal" className="w-20 rounded-md border border-black/10 bg-white px-2 py-1.5 text-xs" />
                            <button type="button" aria-label="Position entfernen" onClick={() => setAnpassungen((p) => ({ ...p, zusatz: (p.zusatz ?? []).filter((_, j) => j !== i) }))} className="px-1.5 text-sm text-[#86868b] hover:text-red-600">✕</button>
                          </div>
                          {!vollstaendig && (z.bezeichnung || z.menge || z.einzelpreis) && <p className="text-[11px] text-amber-700">Wird erst berücksichtigt, wenn Bezeichnung, Menge und Preis ausgefüllt sind.</p>}
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => setAnpassungen((p) => ({ ...p, zusatz: [...(p.zusatz ?? []), { bezeichnung: '', einheit: 'Stk', menge: '1', einzelpreis: '' }] }))} className="text-xs font-semibold text-[#e8590c] hover:underline">+ Position hinzufügen</button>
                  </div>

                  {/* ─── Sonderrabatt ─── */}
                  <div className="bg-black/10/40 rounded-xl p-3 mb-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#1d1d1f]">Sonderrabatt</p>
                        <p className="text-xs text-[#86868b]">Händischer Nachlass in €, wird vom Preis abgezogen</p>
                      </div>
                      <button onClick={() => setAnpassungen((p) => ({ ...p, rabatt: { ...p.rabatt, aktiv: !p.rabatt.aktiv } }))} className={toggleCls(anpassungen.rabatt.aktiv)}>
                        {anpassungen.rabatt.aktiv ? '✅ Aktiv' : 'Aktivieren'}
                      </button>
                    </div>
                    {anpassungen.rabatt.aktiv && (
                      <div className="mt-3">
                        <label className="block text-xs text-[#86868b] mb-1">Rabatt (€)</label>
                        <input type="number" min="0" step="0.01" value={anpassungen.rabatt.betrag}
                          onChange={(e) => setAnpassungen((p) => ({ ...p, rabatt: { ...p.rabatt, betrag: e.target.value } }))}
                          placeholder="z. B. 500" className={inputCls} />
                      </div>
                    )}
                  </div>

                  {/* ─── Live-Endpreis ─── */}
                  <div className="rounded-xl bg-white/80 border border-black/10 p-4 space-y-1.5 text-sm">
                    <div className="flex justify-between text-[#86868b]"><span>Basispreis (KI)</span><span className="text-[#1d1d1f]">{eur(a.basis)}</span></div>
                    {a.fahrtBetrag > 0 && <div className="flex justify-between text-[#86868b]" data-testid="summe-fahrt"><span>+ {fahrtText(anpassungen.fahrt)}</span><span className="text-[#1d1d1f]">{eur(a.fahrtBetrag)}</span></div>}
                    {a.kranBetrag > 0 && <div className="flex justify-between text-[#86868b]"><span>+ Kran ({a.kranTage} T. à {eur(a.kranTagessatz)})</span><span className="text-[#1d1d1f]">{eur(a.kranBetrag)}</span></div>}
                    {a.mieteBetrag > 0 && <div className="flex justify-between text-[#86868b]"><span>+ Mietverlängerung</span><span className="text-[#1d1d1f]">{eur(a.mieteBetrag)}</span></div>}
                    {a.nachtragBetrag > 0 && <div className="flex justify-between text-[#86868b]"><span>+ Nachtrag</span><span className="text-[#1d1d1f]">{eur(a.nachtragBetrag)}</span></div>}
                    {a.statikBetrag > 0 && <div className="flex justify-between text-[#86868b]"><span>+ Statik (Fremdleistung)</span><span className="text-[#1d1d1f]">{eur(a.statikBetrag)}</span></div>}
                    {gueltigeZusatzpositionen(anpassungen.zusatz).map((z, i) => <div key={'zs' + i} className="flex justify-between text-[#86868b]"><span>+ {z.bezeichnung} ({z.menge.toLocaleString('de-DE')} {z.einheit})</span><span className="text-[#1d1d1f]">{eur(z.menge * z.einzelpreis)}</span></div>)}
                    {a.rabattBetrag > 0 && <div className="flex justify-between text-[#86868b]"><span>− Sonderrabatt</span><span className="text-red-600">−{eur(a.rabattBetrag)}</span></div>}
                    <div className="border-t border-black/10 pt-2 flex justify-between font-bold text-base">
                      <span className="text-[#e8590c]">Endpreis</span>
                      <span className="text-[#e8590c]">{eur(a.endpreis)}</span>
                    </div>
                    {anpassungen.skonto && (
                      <div className="flex justify-between text-xs text-emerald-600">
                        <span>Skonto-Preis (−2 % bei Zahlung in 14 Tagen)</span>
                        <span>{eur(a.endpreis - a.skontoBetrag)}</span>
                      </div>
                    )}
                    <p className="text-[10px] text-[#86868b] pt-1">Alle Angaben netto zzgl. MwSt. Die Anpassungen werden mit dem Projekt gespeichert und ins Angebots-PDF übernommen.</p>
                  </div>
                </div>
              );
            })()}

            {kiResult && editMode && (
              <div className="bg-[#f5f5f7] rounded-xl p-6 border border-yellow-500/30 animate-in fade-in slide-in-from-top-2">
                <h3 className="text-lg font-bold text-[#1d1d1f] mb-4">✏️ Materialliste bearbeiten</h3>
                <div className="space-y-2">
                  {editedMaterials.map((item, i) => (
                    <div key={i} className="flex items-center gap-3 bg-black/10/50 p-3 rounded-xl">
                      <div className="flex-1">
                        <p className="text-sm font-medium text-[#1d1d1f]">{item.name} {item.category === 'Sonderteil' && <span className="text-[10px] text-[#e8590c] font-normal">(Sonderteil)</span>}</p>
                        <p className="text-xs text-[#86868b]">{item.articleNumber}</p>
                        {(() => {
                          const katalog = passendeArtikelFuerKategorie(s3.system || '', item.category);
                          if (katalog.length === 0) return null;
                          const aktuell = item.vorKatalog && mjArtikelNachNr(item.articleNumber).length > 0 ? item.articleNumber : '';
                          return (
                            <select value={aktuell} onChange={(e) => handleKatalogArtikel(i, e.target.value)} aria-label={`Katalog-Artikel für ${item.name}`} className="mt-1 w-full max-w-md px-2 py-1 text-xs rounded-lg border border-black/10 bg-white text-[#1d1d1f]">
                              <option value="">{item.vorKatalog ? 'Standard-Artikel wiederherstellen' : 'Katalog-Artikel wählen …'}</option>
                              {katalog.map((a) => (<option key={a.nr} value={a.nr}>{artikelLabel(a)}</option>))}
                            </select>
                          );
                        })()}
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleQuantityChange(i, item.quantity - 1)} className="w-8 h-8 rounded bg-black/10 text-[#1d1d1f] hover:bg-black/15">-</button>
                        <input
                          type="number" min="0" step="1" inputMode="numeric" value={item.quantity}
                          onChange={(e) => handleQuantityChange(i, Number(e.target.value) || 0)}
                          onFocus={(e) => e.target.select()}
                          aria-label={`Menge ${item.name}`}
                          className="w-20 text-center text-[#1d1d1f] font-bold border border-black/10 rounded bg-white py-1"
                        />
                        <button onClick={() => handleQuantityChange(i, item.quantity + 1)} className="w-8 h-8 rounded bg-black/10 text-[#1d1d1f] hover:bg-black/15">+</button>
                      </div>
                      <div className="w-20 text-right text-sm text-[#1d1d1f]">{(item.quantity * item.unitPrice).toFixed(2)} €</div>
                      {item.category === 'Sonderteil' && (
                        <button onClick={() => sonderteilEntfernen(i)} className="text-red-600 hover:bg-red-50 rounded-lg p-1.5">✕</button>
                      )}
                    </div>
                  ))}
                </div>
                {/* NEU: Sonderteile hinzufügen – für alles, was die
                    parametrische Berechnung nicht kennt. */}
                <div className="mt-4 pt-4 border-t border-black/10">
                  <p className="text-sm font-semibold text-[#1d1d1f] mb-2">➕ Sonderteil hinzufügen</p>
                  {leistungskatalog.length > 0 && (
                    <select value="" aria-label="Aus Leistungskatalog" onChange={(e) => { const k = leistungskatalog.find((x) => x.id === e.target.value); if (k) setNeuesSonderteil({ name: k.bezeichnung, menge: '1', einzelpreis: k.preis === null ? '' : String(k.preis).replace('.', ','), einheit: k.einheit }); }} className="mb-2 w-full px-3 py-2 border rounded-xl text-sm bg-white">
                      <option value="">Aus Leistungskatalog wählen …</option>
                      {leistungskatalog.map((k) => <option key={k.id} value={k.id}>{k.bezeichnung} ({k.einheit}{k.preis !== null ? `, ${k.preis.toFixed(2).replace('.', ',')} €` : ', nach Aufwand'})</option>)}
                    </select>
                  )}
                  <div className="flex gap-2 items-end">
                    <div className="flex-1">
                      <label className="text-xs text-[#86868b]">Bezeichnung</label>
                      <input value={neuesSonderteil.name} onChange={(e) => setNeuesSonderteil({ ...neuesSonderteil, name: e.target.value })} placeholder="z.B. Sonderanfertigung Konsole" className="w-full px-3 py-2 border rounded-xl text-sm" />
                    </div>
                    <div className="w-20">
                      <label className="text-xs text-[#86868b]">Menge</label>
                      <input value={neuesSonderteil.menge} onChange={(e) => setNeuesSonderteil({ ...neuesSonderteil, menge: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                    </div>
                    <div className="w-20">
                      <label className="text-xs text-[#86868b]">Einheit</label>
                      <input value={neuesSonderteil.einheit} onChange={(e) => setNeuesSonderteil({ ...neuesSonderteil, einheit: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                    </div>
                    <div className="w-28">
                      <label className="text-xs text-[#86868b]">Einzelpreis (€)</label>
                      <input value={neuesSonderteil.einzelpreis} onChange={(e) => setNeuesSonderteil({ ...neuesSonderteil, einzelpreis: e.target.value })} placeholder="0,00" className="w-full px-3 py-2 border rounded-xl text-sm" />
                    </div>
                    <button onClick={sonderteilHinzufuegen} className="px-4 py-2 bg-[#e8590c] text-white text-sm font-semibold rounded-xl">Hinzufügen</button>
                  </div>
                </div>
              </div>
            )}

            {!kiResult && !kiLoading && !kiError && (
              <div className="rounded-xl border border-dashed border-black/10 bg-black/5 p-8 text-center">
                <p className="text-4xl mb-3">📐</p>
                <p className="text-[#424245] font-medium">Noch keine KI-Berechnung durchgeführt</p>
                <p className="text-sm text-[#86868b] mt-1">Klicke auf "KI Planung starten", um die automatische Materialliste zu erhalten.</p>
              </div>
            )}

            {kiResult && (
              <div className="space-y-6">
                <div className="bg-[#f5f5f7] rounded-xl p-6 border border-emerald-500/20">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-3xl">🚛</span>
                    <div>
                      <h3 className="text-xl font-bold text-[#1d1d1f]">KI-Disposition</h3>
                      <p className="text-sm text-[#86868b]">Prüft automatisch, ob Material von anderen Baustellen direkt geliefert werden kann, statt neu zu bestellen</p>
                    </div>
                  </div>
                  <button onClick={handleDisposition} disabled={dispLoading} className="w-full rounded-xl border border-black/10 bg-white hover:bg-black/5 disabled:opacity-50 disabled:cursor-not-allowed py-3.5 font-semibold text-[#1d1d1f] transition-colors">
                    {dispLoading ? <span className="flex items-center justify-center gap-2"><span className="h-5 w-5 animate-spin rounded-full border-2 border-[#1d1d1f] border-t-transparent"></span>Optimiere Routen...</span> : 'Disposition erneut prüfen'}
                  </button>
                  {dispError && <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4"><p className="text-sm font-medium text-red-700">Fehler: {dispError}</p></div>}
                </div>
                {dispResult && (
                  <div className="animate-in fade-in slide-in-from-top-4 duration-500">
                    <DispositionResult
                      result={dispResult}
                      loading={dispLoading}
                      onSpeichern={handleDispositionsplanSpeichern}
                      speichernLaeuft={dispSpeichernLaeuft}
                      speichernDeaktiviertGrund={savedProjectId ? undefined : 'Bitte zuerst "Projekt speichern" klicken'}
                    />
                  </div>
                )}
              </div>
            )}

            {kiResult && (
              <div className="space-y-6">
                <div className="bg-[#f5f5f7] rounded-xl p-6 border border-purple-500/20">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-3xl">🧊</span>
                    <div>
                      <h3 className="text-xl font-bold text-[#1d1d1f]">Digitaler Zwilling</h3>
                      <p className="text-sm text-[#86868b]">3D-Visualisierung des geplanten Gerüsts</p>
                    </div>
                  </div>
                  <button onClick={() => setShow3D(!show3D)} className="w-full rounded-xl bg-purple-600 hover:bg-purple-500 py-3 font-bold text-white transition-colors">{show3D ? '🧊 3D-Ansicht schließen' : '🧊 3D-Ansicht öffnen'}</button>
                </div>
                {show3D && <div className="animate-in fade-in slide-in-from-top-4 duration-500"><DigitalTwin lengthM={parseFloat(s2.laenge) || 10} heightM={parseFloat(s2.hoehe) || 8} fieldLengthM={parseFloat(s3.feldlänge) || 2.07} showMeasurements={true} /></div>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// useSearchParams braucht in Next eine Suspense-Grenze (Prerendering)
export default function Schritt6Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#fbfbfd] p-8 text-[#86868b]">Lade Angebot…</div>}>
      <Schritt6Content />
    </Suspense>
  );
}
