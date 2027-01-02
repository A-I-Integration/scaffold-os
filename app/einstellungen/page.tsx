'use client';

import NummernkreiseEinstellungen from '@/components/NummernkreiseEinstellungen';
import AngebotEinstellungen from '@/components/einstellungen/AngebotEinstellungen';
import BranchenEinstellungen from '@/components/einstellungen/BranchenEinstellungen';
import BonitaetEinstellungenForm from '@/components/einstellungen/BonitaetEinstellungenForm';
import KiEinstellungen from '@/components/einstellungen/KiEinstellungen';
import ExterneDiensteEinstellungen from '@/components/einstellungen/ExterneDiensteEinstellungen';
import SichtbarkeitEinstellungen from '@/components/einstellungen/SichtbarkeitEinstellungen';
import ERechnungEinstellungen from '@/components/einstellungen/ERechnungEinstellungen';
import ZahlungsbedingungenEinstellungen from '@/components/ZahlungsbedingungenEinstellungen';
import BetriebsferienEinstellungen from '@/components/BetriebsferienEinstellungen';
import ZuschlaegeEinstellungen from '@/components/einstellungen/ZuschlaegeEinstellungen';

import { useState, useEffect } from 'react';
import { Settings, Save } from 'lucide-react';
import { ALLE_GERUESTTYPEN, leseAngeboteneTypen } from '@/lib/geruesttypen';
import { BUNDESLAENDER } from '@/lib/feiertage';

// ============================================================
// SCAFFOLD OS – Einstellungen: Firmenprofil (Phase 14)
//
// Hier richtet JEDES Unternehmen (jede Instanz) seine eigenen
// Daten ein – sie werden überall in der Software benutzt:
//   • Rechnungs-PDF (§ 14 UStG Fußzeile)
//   • Routenoptimierung (Depot = Startpunkt der Touren)
//
// Schreiben: nur Admin (wird in /api/company erzwungen).
// ============================================================

interface Company {
  company_name: string;
  street: string;
  zip: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  ansprechpartner: string;
  steuer_nr: string;
  ust_id: string;
  bank_name: string;
  iban: string;
  bic: string;
  bank2_name: string;
  bank2_iban: string;
  bank2_bic: string;
  steuer_zusatz_label: string;
  steuer_zusatz_nr: string;
  fax: string;
  handelsregister: string;
  geschaeftsfuehrer: string;
  depot_address: string;
  // Kalkulations-Grundlagen (als String im Formular, Komma erlaubt)
  calc_hourly_rate: string;
  calc_hours_per_sqm: string;
  calc_transport_per_kg: string;
  calc_transport_min: string;
  calc_trip_flat: string;
  calc_permit_low: string;
  calc_permit_high: string;
  calc_crane_day: string;
  calc_festpreis_pro_m2: string;
  calc_km_satz: string;
  mahnung_pauschale: string;
  mahnung_verzugszinssatz: string;
}

const EMPTY: Company = {
  company_name: '', street: '', zip: '', city: '', phone: '', email: '',
  website: '', ansprechpartner: '', steuer_nr: '', ust_id: '', bank_name: '', iban: '', bic: '', bank2_name: '', bank2_iban: '', bank2_bic: '', steuer_zusatz_label: '', steuer_zusatz_nr: '', fax: '', handelsregister: '', geschaeftsfuehrer: '',
  depot_address: '',
  calc_hourly_rate: '', calc_hours_per_sqm: '', calc_transport_per_kg: '',
  calc_transport_min: '', calc_trip_flat: '', calc_permit_low: '',
  calc_permit_high: '', calc_crane_day: '', calc_festpreis_pro_m2: '', calc_km_satz: '',
  mahnung_pauschale: '', mahnung_verzugszinssatz: '',
};

// Kalkulations-Grundlagen: Diese Werte nutzt die Angebots-Kalkulation.
// Leer lassen = Standardwert (steht jeweils im Hinweis).
const KALK_FIELDS: { key: keyof Company; label: string; hint: string }[] = [
  { key: 'calc_hourly_rate', label: 'Stundensatz (€/h)', hint: 'Standard: 65 – ein Mitarbeiter-Stundensatz (Planung) hat Vorrang' },
  { key: 'calc_hours_per_sqm', label: 'Montagestunden pro m²', hint: 'Standard: 2 – Auf- und Abbau zusammen' },
  { key: 'calc_transport_per_kg', label: 'Transport (€ pro kg)', hint: 'Standard: 0,80 – Grundlage ist das Materialgewicht' },
  { key: 'calc_transport_min', label: 'Transport-Mindestpauschale (€)', hint: 'Standard: 250 – gilt, wenn die kg-Rechnung darunter bleibt' },
  { key: 'calc_trip_flat', label: 'Fahrtkosten-Pauschale (€ pro Baustelle)', hint: 'Standard: 0 = aus – deckt Sprit und Fuhrpark-Nutzung ab' },
  { key: 'calc_permit_low', label: 'Genehmigung bis 12 m Höhe (€)', hint: 'Standard: 250' },
  { key: 'calc_permit_high', label: 'Genehmigung über 12 m Höhe (€)', hint: 'Standard: 450' },
  { key: 'calc_crane_day', label: 'Kran-Tagessatz (€)', hint: 'Standard: 850 – wird berechnet, wenn im Aufmaß „Kran nötig" gewählt ist' },
  { key: 'calc_festpreis_pro_m2', label: 'Festpreis pro m² (€, optional)', hint: 'Leer = KI-Kalkulation bleibt Standard. Kann in Aufmaß Schritt 6 als Angebotsbasis gewählt werden.' },
  { key: 'calc_km_satz', label: 'Fahrt je Kilometer (€/km, optional)', hint: 'Für Kunden mit festem Preis: Die Fahrt wird zusätzlich nach Kilometern abgerechnet (Strecke vom Lager zur Baustelle). Kunden können einen eigenen Satz haben. Leer = keine Fahrt-Berechnung.' },
];

// Mahnwesen: Verzugszinsen + Mahnpauschale (§ 288 BGB). Der Zinssatz ändert
// sich zum 1.1./1.7. jeden Jahres (Basiszinssatz nach § 247 BGB) – deshalb
// hier einstellbar statt fest im Code.
const MAHNUNG_FIELDS: { key: keyof Company; label: string; hint: string }[] = [
  { key: 'mahnung_pauschale', label: 'Mahnpauschale je Mahnung (€)', hint: 'Standard: 5,00 € – angemessene Pauschale je Mahnstufe (§ 288 Abs. 5 BGB)' },
  { key: 'mahnung_verzugszinssatz', label: 'Verzugszinssatz % p.a. (B2B)', hint: 'Basiszinssatz + 9 Prozentpunkte, § 288 Abs. 2 BGB. Aktueller Basiszinssatz: bundesbank.de/de/bundesbank/basiszinssatz – bitte halbjährlich (1.1./1.7.) aktualisieren.' },
];

const FIELDS: { key: keyof Company; label: string; hint?: string; span?: boolean }[] = [
  { key: 'company_name', label: 'Firmenname *', hint: 'Genau wie im Handelsregister / auf Briefpapier' },
  { key: 'street', label: 'Straße und Hausnummer' },
  { key: 'zip', label: 'PLZ' },
  { key: 'city', label: 'Ort' },
  { key: 'phone', label: 'Telefon' },
  { key: 'fax', label: 'Fax', hint: 'Freiwillig – steht in der Fußzeile' },
  { key: 'email', label: 'E-Mail (auf der Rechnung)' },
  { key: 'ansprechpartner', label: 'Ansprechpartner für Rechnungen', hint: 'Name; wird für XRechnung benötigt' },
  { key: 'website', label: 'Webseite' },
  { key: 'steuer_nr', label: 'Steuernummer', hint: 'Vom Finanzamt – Pflicht auf Rechnungen (§ 14 UStG)' },
  { key: 'ust_id', label: 'USt-IdNr.', hint: 'Alternativ zur Steuernummer (DE…)' },
  { key: 'handelsregister', label: 'Handelsregister', hint: 'Freiwillig, z. B. „Amtsgericht Wittlich HRB 45152“ – steht in der Fußzeile (Anordnung „mit Registerzeile“ unter Einstellungen → Dokumente)' },
  { key: 'geschaeftsfuehrer', label: 'Geschäftsführer', hint: 'Freiwillig, mehrere mit „u.“ oder Komma trennen – steht in der letzten Fußzeile' },
  { key: 'bank_name', label: 'Bank' },
  { key: 'iban', label: 'IBAN', hint: 'Für den Zahlungshinweis auf Rechnungen' },
  { key: 'bic', label: 'BIC' },
  { key: 'bank2_name', label: 'Zweite Bank', hint: 'Freiwillig – steht zusätzlich in der Fußzeile von Rechnung und Angebot' },
  { key: 'bank2_iban', label: 'IBAN der zweiten Bank' },
  { key: 'bank2_bic', label: 'BIC der zweiten Bank' },
  { key: 'steuer_zusatz_label', label: 'Weitere Steuernummer: Bezeichnung', hint: 'z. B. USt-IdNr. Luxemburg' },
  { key: 'steuer_zusatz_nr', label: 'Weitere Steuernummer', hint: 'Freiwillig – steht hinter Steuernummer und USt-IdNr. in der Fußzeile' },
  { key: 'depot_address', label: 'Lager / Depot (Startpunkt der Touren)', hint: 'Wird in der Routenoptimierung als Startadresse voreingestellt', span: true },
];


const EINSTELLUNGS_REITER = [
  { id: 'firma', label: 'Firmenprofil', hinweis: 'Firmendaten, Anschrift, Steuer und Bank – stehen auf Rechnungen und Angeboten.' },
  { id: 'zahlungen', label: 'Zahlungen & Mahnwesen', hinweis: 'Zahlungsbedingungen, Verzugszinsen, Mahnpauschale, Zahlungserinnerung und Kundenbewertung.' },
  { id: 'kalkulation', label: 'Kalkulation & Preise', hinweis: 'Alle Werte, aus denen Angebote berechnet werden: Lohn, Transport, Kran, Genehmigung, Preisliste je Gerüst-Typ.' },
  { id: 'angebote', label: 'Angebote & Nummern', hinweis: 'Angebotstexte, Haltefrist und Nummernkreise für Belege.' },
  { id: 'leistungen', label: 'Leistungen & Branche', hinweis: 'Welche Gerüsttypen der Betrieb anbietet und in welcher Branche er arbeitet.' },
  { id: 'planung', label: 'Planung & Betrieb', hinweis: 'Betriebsferien, Tourenplanung und Standort bei Touren.' },
  { id: 'ki', label: 'KI', hinweis: 'KI-Funktionen ein- oder ausschalten und einstellen.' },
  { id: 'sicherheit', label: 'Sicherheit & Daten', hinweis: 'Zwei-Faktor-Anmeldung, Änderungsprotokoll und Datenexport.' },
] as const;
type EinstellungsReiter = (typeof EINSTELLUNGS_REITER)[number]['id'];

export default function EinstellungenPage() {
  // Reiter: Sprung per Adresse (z. B. /einstellungen#kalkulation) wird unterstützt
  const [tab, setTab] = useState<EinstellungsReiter>('firma');
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (EINSTELLUNGS_REITER.some((r) => r.id === h)) setTab(h as EinstellungsReiter);
  }, []);
  function waehleReiter(id: EinstellungsReiter) {
    setTab(id);
    try { window.history.replaceState(null, '', `#${id}`); } catch { /* Adresse bleibt */ }
  }
  const [company, setCompany] = useState<Company>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // NEU: Preisliste je Gerüst-Typ (Arbeitsgerüst, Hängegerüst, Traggerüst
  // usw. – frei benennbar) für den schnellen Festpreis-Modus im Aufmaß.
  const [preisliste, setPreisliste] = useState<{ name: string; preis_pro_m2: string }[]>([])
  // Welche Gerüsttypen bietet der Betrieb an? ([] = alle). Wird nur gespeichert,
  // wenn der Nutzer die Auswahl angefasst hat (schützt vor Fehlern, solange die
  // DB-Spalte aus Phase 96 noch fehlt).
  const [angeboten, setAngeboten] = useState<string[]>([])
  const [angebotenGeaendert, setAngebotenGeaendert] = useState(false)
  // Standort bei Touren erfassen (Datenschutz-Schalter). Wird nur gespeichert,
  // wenn der Nutzer ihn angefasst hat (schützt, solange die DB-Spalte aus
  // Phase 101 noch fehlt).
  const [standortAn, setStandortAn] = useState(true)
  const [standortGeaendert, setStandortGeaendert] = useState(false)
  // Tourenplanung: Fahrtdauer (Std) und späteste Abfahrt (HH:MM). Wird nur
  // gespeichert, wenn angefasst (DB-Spalten aus Phase 102 können noch fehlen).
  const [fahrtDauerStd, setFahrtDauerStd] = useState('3')
  const [letzterStart, setLetzterStart] = useState('15:00')
  const [planungGeaendert, setPlanungGeaendert] = useState(false)
  // Zahlungserinnerung: Tage nach Fälligkeit (leer = aus). Wird nur gespeichert, wenn angefasst (DB-Spalte kommt per SQL).
  const [erinnerungTage, setErinnerungTage] = useState('')
  const [erinnerungGeaendert, setErinnerungGeaendert] = useState(false)
  // Bundesland für die Feiertage ('' = automatisch nach PLZ). Wird nur gespeichert, wenn angefasst (DB-Spalte kommt per SQL, phase-251).
  const [bundesland, setBundesland] = useState('')
  const [bundeslandGeaendert, setBundeslandGeaendert] = useState(false)

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/company');
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Laden fehlgeschlagen');
        if (json.company) {
          const c = { ...EMPTY };
          for (const k of Object.keys(EMPTY) as (keyof Company)[]) {
            const v = json.company[k];
            c[k] = v === null || v === undefined ? '' : String(v);
          }
          setCompany(c);
          setAngeboten(leseAngeboteneTypen(json.company.angebotene_geruesttypen) || [])
          setStandortAn(json.company.tour_standort_erfassen !== false)
          setBundesland(typeof json.company.bundesland === 'string' ? json.company.bundesland : '')
          if (json.company.mahnung_erinnerung_tage != null) setErinnerungTage(String(json.company.mahnung_erinnerung_tage))
          const dm = Number(json.company.tour_fahrt_dauer_min)
          if (Number.isFinite(dm) && dm >= 30) setFahrtDauerStd(String(Math.round((dm / 60) * 100) / 100).replace('.', ','))
          const lm = Number(json.company.tour_letzter_start_min)
          if (json.company.tour_letzter_start_min != null && Number.isFinite(lm) && lm >= 0) {
            setLetzterStart(`${String(Math.floor(lm / 60)).padStart(2, '0')}:${String(lm % 60).padStart(2, '0')}`)
          }
          if (Array.isArray(json.company.preisliste_geruesttypen)) {
            setPreisliste(json.company.preisliste_geruesttypen.map((p: any) => ({ name: p.name || '', preis_pro_m2: String(p.preis_pro_m2 ?? '') })))
          }
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSave() {
    if (!company.company_name.trim()) { alert('Bitte mindestens den Firmennamen eintragen!'); return; }
    setSaving(true);
    try {
      // Kalkulations-Felder: deutsches Komma in Punkt umwandeln ("0,8" → "0.8"),
      // damit die numeric-Spalten den Wert sauber speichern.
      const payload: any = { ...company };
      for (const f of KALK_FIELDS) {
        payload[f.key] = payload[f.key].replace(',', '.').trim();
      }
      for (const f of MAHNUNG_FIELDS) {
        payload[f.key] = payload[f.key].replace(',', '.').trim();
      }
      payload.preisliste_geruesttypen = preisliste
        .filter((p) => p.name.trim() && p.preis_pro_m2.trim())
        .map((p) => ({ name: p.name.trim(), preis_pro_m2: parseFloat(p.preis_pro_m2.replace(',', '.')) || 0 }));
      if (angebotenGeaendert) {
        // Alle angehakt = keine Einschränkung → NULL speichern
        payload.angebotene_geruesttypen = angeboten.length === 0 || angeboten.length === ALLE_GERUESTTYPEN.length ? null : angeboten;
      } else {
        delete payload.angebotene_geruesttypen;
      }
      if (standortGeaendert) payload.tour_standort_erfassen = standortAn;
      if (bundeslandGeaendert) payload.bundesland = bundesland || null;
      if (erinnerungGeaendert) {
        const t = erinnerungTage.trim() === '' ? null : parseInt(erinnerungTage, 10);
        if (t !== null && (!Number.isFinite(t) || t < 1 || t > 13)) {
          alert('Bitte für die Zahlungserinnerung 1 bis 13 Tage eintragen (die 1. Mahnung folgt nach 14 Tagen) oder das Feld leer lassen.'); setSaving(false); return;
        }
        payload.mahnung_erinnerung_tage = t;
      }
      if (planungGeaendert) {
        const std = parseFloat(fahrtDauerStd.replace(',', '.'));
        const lm = /^(\d{1,2}):(\d{2})$/.exec(letzterStart);
        const letzterMin = lm ? Number(lm[1]) * 60 + Number(lm[2]) : NaN;
        if (!Number.isFinite(std) || std < 0.5 || std > 12) {
          alert('Bitte eine Fahrtdauer zwischen 0,5 und 12 Stunden eintragen.'); setSaving(false); return;
        }
        if (!Number.isFinite(letzterMin) || letzterMin < 7 * 60 || letzterMin > 23 * 60) {
          alert('Bitte eine späteste Abfahrt zwischen 07:00 und 23:00 Uhr eintragen.'); setSaving(false); return;
        }
        payload.tour_fahrt_dauer_min = Math.round(std * 60);
        payload.tour_letzter_start_min = letzterMin;
      }
      const res = await fetch('/api/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Speichern fehlgeschlagen');
      alert(json.hinweis ? `Firmenprofil gespeichert.\n\n${json.hinweis}` : '✅ Firmenprofil gespeichert! Es wird ab sofort auf Rechnungen und bei der Routenplanung benutzt.');
    } catch (err: any) {
      alert('❌ ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Settings className="h-8 w-8 text-[#e8590c]" />
          <div>
            <h1 className="text-2xl font-bold text-[#1d1d1f]">Einstellungen</h1>
            <p className="text-sm text-[#86868b]">Firmenprofil – wird auf Rechnungen und bei der Routenplanung benutzt</p>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1.5 border-b border-black/10 pb-3" role="tablist" aria-label="Einstellungen" data-testid="einstellungen-reiter">
          {EINSTELLUNGS_REITER.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={tab === r.id}
              onClick={() => waehleReiter(r.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${tab === r.id ? 'bg-[#e8590c] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/10'}`}
              data-testid={`einstellungen-reiter-${r.id}`}
            >
              {r.label}
            </button>
          ))}
        </nav>
        <p className="text-sm text-[#86868b]" data-testid="einstellungen-reiter-hinweis">{EINSTELLUNGS_REITER.find((r) => r.id === tab)?.hinweis}</p>

        <div className={tab === 'sicherheit' ? '' : 'hidden'} data-testid="einstellungen-bereich-sicherheit">
          <a href="/konto-sicherheit" className="block bg-[#f5f5f7] rounded-xl px-6 py-4 border border-black/10 hover:border-[#e8590c]/40 transition">
            <p className="text-sm font-medium text-[#1d1d1f]">Zwei-Faktor-Anmeldung</p>
            <p className="text-xs text-[#86868b]">Konto zusätzlich mit einer Authenticator-App schützen</p>
          </a>
        </div>

        <div className={tab === 'firma' ? '' : 'hidden'} data-testid="einstellungen-bereich-firma">
          <div className="bg-[#f5f5f7] rounded-xl p-6 border border-blue-500/20 space-y-4">
            {loading ? (
              <p className="text-[#86868b]">Lade Firmenprofil…</p>
            ) : error ? (
              <p className="text-red-600">Fehler: {error}</p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {FIELDS.map((f) => (
                    <div key={f.key} className={f.span ? 'md:col-span-2' : ''}>
                      <label className="block text-xs text-[#86868b] mb-1">{f.label}</label>
                      <input
                        value={company[f.key]}
                        onChange={(e) => setCompany({ ...company, [f.key]: e.target.value })}
                        className="w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
                      />
                      {f.hint && <p className="text-[11px] text-[#86868b] mt-1">{f.hint}</p>}
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs text-[#86868b] mb-1">Bundesland (für gesetzliche Feiertage)</label>
                    <select
                      value={bundesland}
                      onChange={(e) => { setBundesland(e.target.value); setBundeslandGeaendert(true); }}
                      className="w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
                      data-testid="firma-bundesland"
                    >
                      <option value="">Automatisch nach PLZ</option>
                      {BUNDESLAENDER.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
                    </select>
                    <p className="text-[11px] text-[#86868b] mt-1">Wirkt auf Urlaub, Zeitkonto, Bautagebuch und Brutto-Vorschau. Leer: wird aus der PLZ erkannt.</p>
                  </div>
                </div>

                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Speichert…' : 'Firmenprofil speichern'}
                </button>

                <p className="text-xs text-[#86868b]">
                  Nur Admin kann diese Daten ändern. Bereits erstellte Rechnungen behalten ihre damaligen
                  Firmendaten (gesetzlich vorgeschrieben, GoBD) – neue Rechnungen nutzen automatisch die
                  aktuellen Daten.
                </p>
              </>
            )}
          </div>
        </div>

        {/* ─── Nummernkreise ─── */}
        <div className={tab === 'zahlungen' ? '' : 'hidden'} data-testid="einstellungen-bereich-zahlungen">
          {!loading && !error && <ZahlungsbedingungenEinstellungen />}
          {!loading && !error && <ERechnungEinstellungen />}
        </div>
        <div className={tab === 'angebote' ? '' : 'hidden'} data-testid="einstellungen-bereich-angebote">
          {!loading && !error && <NummernkreiseEinstellungen />}
        </div>
        <div className={tab === 'planung' ? '' : 'hidden'} data-testid="einstellungen-bereich-planung">
          {!loading && !error && <BetriebsferienEinstellungen />}
          {!loading && !error && <div className="mt-4"><ZuschlaegeEinstellungen /></div>}
        </div>

        {/* ─── Kalkulations-Grundlagen (Angebots-Kalkulation) ─── */}
        <div className={tab === 'kalkulation' ? '' : 'hidden'} data-testid="einstellungen-bereich-kalkulation">
          {!loading && !error && (
            <div id="kalkulation" className="scroll-mt-4 bg-[#f5f5f7] rounded-xl p-6 border border-[#e8590c]/30 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Kalkulations-Grundlagen</h2>
                <p className="text-sm text-[#86868b]">
                  Diese Werte nutzt die Kalkulation im Aufmaß für Lohn, Transport, Fahrtkosten,
                  Genehmigung und Kran. Leere Felder = Standardwert. Materialpreise kommen aus
                  dem Lager (Stückpreis und Gewicht pro Artikel).
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {KALK_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs text-[#86868b] mb-1">{f.label}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={company[f.key]}
                      onChange={(e) => setCompany({ ...company, [f.key]: e.target.value })}
                      className="w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
                    />
                    <p className="text-[11px] text-[#86868b] mt-1">{f.hint}</p>
                  </div>
                ))}
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Speichert…' : 'Alles speichern'}
              </button>
            </div>
          )}
        </div>

        {/* ─── Leistungen: welche Gerüsttypen bietet der Betrieb an? ─── */}
        <div className={tab === 'leistungen' ? '' : 'hidden'} data-testid="einstellungen-bereich-leistungen">
          {!loading && !error && (
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Was bieten wir an?</h2>
                <p className="text-sm text-[#86868b]">
                  Nur die angehakten Gerüsttypen stehen im Aufmaß (Schritt 3) zur Auswahl.
                  Ist nichts angehakt, werden alle angezeigt. Danach unten „Änderungen speichern“.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALLE_GERUESTTYPEN.map((t) => {
                  const an = angeboten.length === 0 || angeboten.includes(t.id);
                  return (
                    <label key={t.id} className="flex items-center gap-2 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={an}
                        onChange={() => {
                          setAngebotenGeaendert(true);
                          setAngeboten((prev) => {
                            const basis = prev.length === 0 ? ALLE_GERUESTTYPEN.map((x) => x.id) : prev;
                            return basis.includes(t.id) ? basis.filter((x) => x !== t.id) : [...basis, t.id];
                          });
                        }}
                      />
                      <span>{t.icon} {t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <button onClick={handleSave} disabled={saving} className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="einstellungen-speichern">
            <Save className="h-4 w-4" />
            {saving ? 'Speichert…' : 'Änderungen speichern'}
          </button>
        </div>

        {/* ─── Tourenplanung: Fahrtdauer und späteste Abfahrt ─── */}
        <div className={tab === 'planung' ? '' : 'hidden'} data-testid="einstellungen-bereich-planung">
          {!loading && !error && (
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-3">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Tourenplanung</h2>
                <p className="text-sm text-[#86868b]">
                  Damit plant die Software mehrere Fahrten pro Tag nacheinander. Schätzt eine normale Fahrt
                  (Beladen, Fahren, Abladen, Rückfahrt) und legt fest, bis wann eine Fahrt spätestens losfahren darf,
                  damit alle pünktlich wieder auf dem Hof sind. Danach unten „Änderungen speichern“.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-sm">
                  <span className="block text-[#1d1d1f] mb-1">Dauer einer Fahrt (Stunden)</span>
                  <input
                    type="text" inputMode="decimal" value={fahrtDauerStd}
                    onChange={(e) => { setFahrtDauerStd(e.target.value); setPlanungGeaendert(true); }}
                    className="w-full rounded-lg border border-black/10 bg-white px-3 py-2"
                  />
                  <span className="block text-xs text-[#86868b] mt-1">Standard: 3 – z. B. 2, 3,5 oder 4</span>
                </label>
                <label className="text-sm">
                  <span className="block text-[#1d1d1f] mb-1">Späteste Abfahrt vom Hof</span>
                  <input
                    type="time" value={letzterStart}
                    onChange={(e) => { setLetzterStart(e.target.value); setPlanungGeaendert(true); }}
                    className="w-full rounded-lg border border-black/10 bg-white px-3 py-2"
                  />
                  <span className="block text-xs text-[#86868b] mt-1">Standard: 15:00</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* ─── Datenschutz: Standort bei Touren ─── */}
        <div className={tab === 'planung' ? '' : 'hidden'} data-testid="einstellungen-bereich-planung">
          {!loading && !error && (
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-3">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Standort bei Touren</h2>
                <p className="text-sm text-[#86868b]">
                  Mitarbeiter drücken in „Meine Touren“ beim Losfahren „Vom Hof gefahren“ und bei der Rückkehr „Zurück auf dem Hof“.
                  Ist der Standort an, wird dabei die Handy-Position gespeichert und unterwegs alle 30 Sekunden übertragen (nur solange die Seite offen ist).
                  Sehen können das nur Admin und Disposition. Positionen und Koordinaten werden nach 90 Tagen automatisch gelöscht.
                  Ist der Standort aus, werden nur die Uhrzeiten gespeichert. Danach unten „Änderungen speichern“.
                </p>
              </div>
              <label className="flex items-center gap-2 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={standortAn}
                  onChange={() => { setStandortGeaendert(true); setStandortAn((v) => !v); }}
                />
                <span>📍 Standort bei Touren erfassen</span>
              </label>
              <p className="text-xs text-[#86868b]">
                Hinweis: Ob und wie ihr Standortdaten von Beschäftigten erfassen dürft (Information der Mitarbeiter, ggf. Betriebsrat), klärt ihr bitte in eurem Betrieb, z. B. mit eurem Datenschutzbeauftragten.
              </p>
            </div>
          )}

          <button onClick={handleSave} disabled={saving} className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="einstellungen-speichern">
            <Save className="h-4 w-4" />
            {saving ? 'Speichert…' : 'Änderungen speichern'}
          </button>
        </div>

        {/* ─── NEU (Phase 46): Preisliste je Gerüst-Typ – schneller Festpreis-Modus im Aufmaß ─── */}
        <div className={tab === 'kalkulation' ? '' : 'hidden'} data-testid="einstellungen-bereich-kalkulation">
          {!loading && !error && (
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Preisliste je Gerüst-Typ</h2>
                <p className="text-sm text-[#86868b]">
                  Feste €/m²-Preise für eure Standard-Gerüsttypen (z. B. Arbeits-/Schutzgerüst,
                  Hängegerüst, Fahrgerüst, Traggerüst) – im Aufmaß Schritt 6 im Festpreis-Modus per
                  Klick wählbar, statt jedes Mal neu einzutippen. Namen frei wählbar.
                </p>
              </div>
              <div className="space-y-2">
                {preisliste.map((p, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <input
                      value={p.name}
                      onChange={(e) => setPreisliste((prev) => prev.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                      placeholder="z.B. Arbeits-/Schutzgerüst"
                      className="flex-1 px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
                    />
                    <input
                      type="number" step="0.01" min="0"
                      value={p.preis_pro_m2}
                      onChange={(e) => setPreisliste((prev) => prev.map((x, j) => j === i ? { ...x, preis_pro_m2: e.target.value } : x))}
                      placeholder="€/m²"
                      className="w-28 px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]"
                    />
                    <button onClick={() => setPreisliste((prev) => prev.filter((_, j) => j !== i))} className="px-2 py-2 text-red-600 hover:bg-red-50 rounded-lg text-sm">✕</button>
                  </div>
                ))}
                <button
                  onClick={() => setPreisliste((prev) => [...prev, { name: '', preis_pro_m2: '' }])}
                  className="text-sm text-[#e8590c] font-medium hover:underline"
                >
                  + Gerüst-Typ hinzufügen
                </button>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Speichert…' : 'Alles speichern'}
              </button>
            </div>
          )}
        </div>

        {/* ─── NEU (Phase 36): Mahnwesen – Verzugszinsen + Mahnpauschale ─── */}
        <div className={tab === 'zahlungen' ? '' : 'hidden'} data-testid="einstellungen-bereich-zahlungen">
          {!loading && !error && (
            <div className="bg-[#f5f5f7] rounded-xl p-6 border border-amber-500/30 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">Mahnwesen: Verzugszinsen & Pauschale</h2>
                <p className="text-sm text-[#86868b]">
                  Wird automatisch auf jede 1./2. Mahnung gerechnet und dort ausgewiesen. Der
                  Zinssatz basiert auf dem gesetzlichen Basiszinssatz (§ 247 BGB) + 9 Prozentpunkte
                  für Geschäftskunden (B2B, § 288 Abs. 2 BGB) – ändert sich zum 1. Januar und
                  1. Juli. Bitte dann kurz hier nachtragen.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MAHNUNG_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs text-[#86868b] mb-1">{f.label}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={company[f.key]}
                      onChange={(e) => setCompany({ ...company, [f.key]: e.target.value })}
                      className="w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-amber-500"
                    />
                    <p className="text-[11px] text-[#86868b] mt-1">{f.hint}</p>
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs text-[#86868b] mb-1">Freundliche Zahlungserinnerung nach (Tagen nach Fälligkeit)</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="13"
                  value={erinnerungTage}
                  onChange={(e) => { setErinnerungTage(e.target.value); setErinnerungGeaendert(true) }}
                  placeholder="leer = aus"
                  className="w-full md:w-1/2 px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-[#86868b] mt-1">Ist hier eine Zahl eingetragen, bekommt der Kunde automatisch einmal eine Zahlungserinnerung ohne Gebühren, bevor nach 14 Tagen die 1. Mahnung folgt. Leer lassen schaltet sie aus. Setzt voraus, dass die SQL „phase-mahnung-steuerung" ausgeführt wurde.</p>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Speichert…' : 'Alles speichern'}
              </button>
            </div>
          )}
        </div>

        <div className={tab === 'angebote' ? '' : 'hidden'} data-testid="einstellungen-bereich-angebote">
          {!loading && !error && <AngebotEinstellungen />}
        </div>
        <div className={tab === 'leistungen' ? '' : 'hidden'} data-testid="einstellungen-bereich-leistungen">
          {!loading && !error && <BranchenEinstellungen />}
        </div>
        <div className={tab === 'zahlungen' ? '' : 'hidden'} data-testid="einstellungen-bereich-zahlungen">
          {!loading && !error && <BonitaetEinstellungenForm />}
        </div>
        <div className={tab === 'ki' ? '' : 'hidden'} data-testid="einstellungen-bereich-ki">
          {!loading && !error && <KiEinstellungen />}
        </div>

        <div className={tab === 'sicherheit' ? '' : 'hidden'} data-testid="einstellungen-bereich-sicherheit">
          <a href="/einstellungen/aenderungsprotokoll" className="block bg-[#f5f5f7] rounded-xl px-6 py-4 border border-black/10 hover:border-[#e8590c]/40 transition" data-testid="link-aenderungsprotokoll">
            <p className="text-sm font-medium text-[#1d1d1f]">Änderungsprotokoll</p>
            <p className="text-xs text-[#86868b]">Wer hat wann was geändert: Kunden, Baustellen, Angebote, Rechnungen (nur Admin)</p>
          </a>
        </div>

        <div className={tab === 'sicherheit' ? '' : 'hidden'} data-testid="einstellungen-bereich-sicherheit">
          <a href="/datenexport" className="block bg-[#f5f5f7] rounded-xl px-6 py-4 border border-black/10 hover:border-[#e8590c]/40 transition">
            <p className="text-sm font-medium text-[#1d1d1f]">Datenexport</p>
            <p className="text-xs text-[#86868b]">Alle Daten je Bereich oder komplett als ZIP herunterladen</p>
          </a>
          {!loading && !error && <SichtbarkeitEinstellungen />}
          {!loading && !error && <ExterneDiensteEinstellungen />}
        </div>
      </div>
    </div>
  );
}
