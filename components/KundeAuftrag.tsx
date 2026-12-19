'use client';

import { speichereDokument } from '@/lib/dokument-layout-pdf';
import { rechnungsEmail } from '@/lib/kunden-stammdaten'
import RegieberichtBlock from '@/components/RegieberichtBlock';
import { kundenAnschrift, adresseMitLand } from '@/lib/land';
import LandAuswahl from '@/components/LandAuswahl';
import { berechneForderung, mitBezugsGutschriften } from '@/lib/forderung';
import { useState, useCallback } from 'react';
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import { FileText, Download, Mail, Check, RotateCcw, Image as ImageIcon, ClipboardList, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import NachtraegeBlock from '@/components/NachtraegeBlock';
import ZwischenaufmassBlock from '@/components/ZwischenaufmassBlock';
import PositionsstatusBlock from '@/components/PositionsstatusBlock';
import VorhaltungBlock from '@/components/VorhaltungBlock';
import LagerAutomatikHinweis from '@/components/LagerAutomatikHinweis';
import SchlussrechnungDialog from '@/components/SchlussrechnungDialog';
import EmailVerlaufDialog, { type EmailVerlaufEintrag } from '@/components/EmailVerlaufDialog';
import MailAblegenDialog from '@/components/MailAblegenDialog';
import ProjektVermittler from '@/components/ProjektVermittler';
import { RICHTUNG_LABEL } from '@/lib/mail-ablegen';
import { useRechnungVersenden } from '@/components/RechnungVersendenDialog';
import { generateInvoicePDF, fmtEur, fmtDate, type Invoice } from '@/lib/invoice-pdf';

// ============================================================
// SCAFFOLD OS – Auftrags-Karte für die Kunden-Seite (Phase 20)
//
// Pro Projekt/Auftrag eines Kunden:
//   • Angebotsstatus + Link zum Angebot (Aufmaß Schritt 6)
//   • Alle Rechnungen zu diesem Auftrag (PDF, erneut senden, bezahlt)
//   • "+ Zusatzrechnung" – z.B. für Standzeit-Überschreitung,
//     Nachträge o.ä. – wird sofort angelegt und kann direkt
//     per E-Mail versendet werden
//   • Fotos (project_media) und Dokumentation (project_events,
//     Phase 18) – Prüfung/Freigabe, Standzeit, Gerüständerung,
//     Demontage, Rücktransport
// ============================================================

interface Project { id: string; name: string | null; adresse: string | null; land?: string | null; data: any; }
interface Kunde { id: string; name: string; email: string | null; rechnungs_email?: string | null; street: string | null; zip: string | null; city: string | null; land?: string | null; }
interface Media { id: string; file_name: string; url: string; created_at: string }
interface DokEvent { id: string; type: string; text_note: string | null; photos: { url: string; file_name: string }[]; status: string; created_at: string }
interface EmailLogEintrag { id: string; type: string; to_email: string; subject: string; invoice_number: string | null; sent_at: string; body_html?: string | null; attachment_path?: string | null; attachment_name?: string | null; richtung?: string | null; gegenseite?: string | null; text_inhalt?: string | null }

const EMAIL_TYPE_LABEL: Record<string, string> = {
  angebot: '📄 Angebot', rechnung: '🧾 Rechnung', mahnung: '⏰ Mahnung',
};

const ANGEBOT_LABEL: Record<string, string> = {
  erstellt: '✏️ Angebot erstellt', versendet: '📧 Angebot versendet',
  gelesen: '👁️ Angebot gelesen', angenommen: '✅ Angebot angenommen',
  korrektur: '✍️ Korrektur gewünscht', abgelehnt: '❌ Angebot abgelehnt',
};
const DOK_TYPE_LABEL: Record<string, string> = {
  pruefung_freigabe: 'Prüfung / Freigabe', standzeit: 'Standzeit / Nutzung',
  geruest_aenderung: 'Gerüständerung', demontage: 'Demontage',
  ruecktransport: 'Rücktransport', sonstiges: 'Sonstiges',
};

const LEER_POSITION = { bezeichnung: '', menge: '1', einheit: 'Stk.', einzelpreis: '' };

export default function KundeAuftrag({
  project, kunde, invoices, onInvoiceCreated, rechnungenBereit = true,
}: {
  project: Project;
  kunde: Kunde;
  invoices: Invoice[];
  onInvoiceCreated: () => void;
  /** false, solange Rechnungen laden bzw. das Laden fehlschlug: kein offener Betrag */
  rechnungenBereit?: boolean;
}) {
  const [zusatzOffen, setZusatzOffen] = useState(false);
  // Land der Baustelle: eigene Angabe, unabhängig vom Land des Kunden (z. B. deutscher Kunde, Baustelle in Luxemburg)
  const [baustellenLand, setBaustellenLand] = useState<string>(project.land || project.data?.step1?.land || 'Deutschland');
  const [landMeldung, setLandMeldung] = useState('');
  async function speichereBaustellenLand(l: string) {
    setBaustellenLand(l); setLandMeldung('');
    try {
      const r = await fetch('/api/projekt-land', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: project.id, land: l }) });
      const j = await r.json().catch(() => ({}));
      setLandMeldung(r.ok && j.success ? 'Land gespeichert.' : (j.error || 'Land konnte nicht gespeichert werden (bitte SQL phase-139 ausführen).'));
    } catch { setLandMeldung('Land konnte nicht gespeichert werden.'); }
  }
  const [pos, setPos] = useState({ ...LEER_POSITION });
  const [notiz, setNotiz] = useState('');
  const [speichern, setSpeichern] = useState(false);

  const [medienOffen, setMedienOffen] = useState(false);
  const [medienGeladen, setMedienGeladen] = useState(false);
  const [ladeMedien, setLadeMedien] = useState(false);
  const [fotos, setFotos] = useState<Media[]>([]);
  const [dokEintraege, setDokEintraege] = useState<DokEvent[]>([]);
  const [emails, setEmails] = useState<EmailLogEintrag[]>([]);
  const [offeneMail, setOffeneMail] = useState<EmailVerlaufEintrag | null>(null);
  const [mailAblegen, setMailAblegen] = useState(false);
  const [schlussOffen, setSchlussOffen] = useState(false);

  const rechnungen = invoices.filter((i) => i.project_id === project.id);
  // Gutschriften gehören zu ihrer Bezugsrechnung, auch wenn sie keiner Baustelle zugeordnet sind
  const offen = berechneForderung(mitBezugsGutschriften(rechnungen, invoices) as never[]).offen;
  const angebotsStatus = project.data?.angebotsStatus || null;
  const abNummer = project.data?.auftragsbestaetigungNr || null;
  const [bestellnummer, setBestellnummer] = useState<string>((project as any).bestellnummer || '');
  const [bestellnrMeldung, setBestellnrMeldung] = useState('');
  const [abLaeuft, setAbLaeuft] = useState(false);
  const [abFehler, setAbFehler] = useState<string | null>(null);

  async function speichereBestellnummer(b: string) {
    setBestellnummer(b); setBestellnrMeldung('');
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: project.id, bestellnummer: b }) });
      const j = await r.json().catch(() => ({}));
      setBestellnrMeldung(r.ok && j.success ? 'Gespeichert.' : (j.error || 'Fehler beim Speichern.'));
      setTimeout(() => setBestellnrMeldung(''), 2500);
    } catch { setBestellnrMeldung('Speichern fehlgeschlagen.'); }
  }

  async function erstelleAuftragsbestaetigung() {
    setAbLaeuft(true); setAbFehler(null);
    try {
      const r = await fetch(`/api/auftragsbestaetigung/${project.id}`, { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Auftragsbestätigung konnte nicht erstellt werden.');
      const [{ generateAbPdf }, { stelleLayoutSicher }] = await Promise.all([import('@/lib/ab-pdf'), import('@/lib/dokument-layout-client')]);
      await stelleLayoutSicher();
      generateAbPdf(j.daten).save(`Auftragsbestaetigung_${String(j.daten.abNummer).replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`);
      void fetch(`/api/auftragsbestaetigung/${project.id}`, { method: 'POST' }).catch(() => undefined);
    } catch (e: any) { setAbFehler(e.message); }
    finally { setAbLaeuft(false); }
  }

  const ladeMedienUndDoku = useCallback(async () => {
    setLadeMedien(true);
    try {
      const [mRes, dRes, eRes] = await Promise.all([
        fetch(`/api/project-media?project_id=${project.id}`),
        fetch(`/api/project-events?project_id=${project.id}`),
        fetch(`/api/email-log?project_id=${project.id}`),
      ]);
      const mJson = await mRes.json();
      const dJson = await dRes.json();
      const eJson = await eRes.json();
      if (mJson.success) setFotos(mJson.media || []);
      if (dJson.success) setDokEintraege(dJson.events || []);
      if (eJson.success) setEmails(eJson.emails || []);
      setMedienGeladen(true);
    } catch { /* still, keine Blockade der Seite */ }
    setLadeMedien(false);
  }, [project.id]);

  function toggleMedien() {
    const neu = !medienOffen;
    setMedienOffen(neu);
    if (neu && !medienGeladen) ladeMedienUndDoku();
  }

  async function zusatzrechnungAnlegen() {
    const menge = Number(String(pos.menge).replace(',', '.'));
    const einzelpreis = Number(String(pos.einzelpreis).replace(',', '.'));
    if (!pos.bezeichnung.trim()) { alert('Bitte eine Bezeichnung eingeben.'); return; }
    if (!menge || !einzelpreis) { alert('Bitte Menge und Einzelpreis eingeben.'); return; }

    setSpeichern(true);
    try {
      const res = await fetchRechnungAnlegen('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: project.id,
          customer_name: kunde.name,
          customer_address: kundenAnschrift(kunde) || undefined,
          notes: notiz.trim() || undefined,
          positions: [{ bezeichnung: pos.bezeichnung.trim(), menge, einheit: pos.einheit || 'Stk.', einzelpreis }],
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Rechnung konnte nicht angelegt werden.');
      alert(`✅ Rechnung ${json.invoice?.invoice_number || ''} angelegt (${fmtEur(menge * einzelpreis)} € netto). Du findest sie unten in der Liste – von dort aus per Mail-Symbol versenden.`);
      setPos({ ...LEER_POSITION });
      setNotiz('');
      setZusatzOffen(false);
      onInvoiceCreated();
    } catch (err: any) {
      alert('❌ ' + err.message);
    }
    setSpeichern(false);
  }

  function handlePDF(inv: Invoice) {
    const doc = generateInvoicePDF(inv);
    void speichereDokument(doc, 'rechnung', `Rechnung_${inv.invoice_number}.pdf`);
  }

  const versand = useRechnungVersenden();
  function handleMail(inv: Invoice) {
    versand.starten(inv, rechnungsEmail(kunde));
  }

  async function handleBezahlt(inv: Invoice) {
    const neuerStatus = inv.status === 'bezahlt' ? 'offen' : 'bezahlt';
    try {
      const res = await fetch('/api/invoices', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: inv.id, status: neuerStatus }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      onInvoiceCreated();
    } catch (err: any) { alert('❌ ' + err.message); }
  }

  const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';

  return (
    <div className="bg-white rounded-xl border border-black/10 overflow-hidden">
      {/* ─── Kopf: Projekt + Angebotsstatus ─── */}
      <div className="px-5 py-4 border-b border-black/5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-[#1d1d1f]">{project.name || 'Unbenanntes Projekt'}</p>
          {project.adresse && <p className="text-xs text-[#86868b]">{adresseMitLand(project.adresse, baustellenLand)}</p>}
          <div className="mt-1 max-w-[16rem]">
            <LandAuswahl label="Land der Baustelle" value={baustellenLand} onChange={(l) => void speichereBaustellenLand(l)} testId="baustelle-land"
              className="w-full px-2 py-1 bg-white border border-black/10 rounded-lg text-xs text-[#1d1d1f]" />
            {landMeldung && <p className="text-xs text-[#86868b] mt-0.5">{landMeldung}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {angebotsStatus && (
            <span className="text-xs px-2 py-1 rounded-full bg-black/5 text-[#1d1d1f]">
              {ANGEBOT_LABEL[angebotsStatus] || angebotsStatus}
            </span>
          )}
          <a
            href={`/aufmass/schritt6?id=${project.id}`}
            className="text-xs px-3 py-1.5 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] text-white font-medium transition-colors"
          >
            Zum Angebot
          </a>
        </div>
      </div>

      {/* ─── Lager und Fahrt nach Angebots-Annahme (Ergebnis der Automatik) ─── */}
      <LagerAutomatikHinweis ergebnis={project.data?.lagerAutomatikErgebnis} />

      {/* ─── Auftragsbestätigung + Bestellnummer (sichtbar, sobald Angebot angenommen) ─── */}
      {angebotsStatus === 'angenommen' && (
        <div className="px-5 py-3 border-t border-black/5 bg-black/[0.015]">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[12rem]">
              <label className="block text-xs font-medium text-[#1d1d1f] mb-1">Bestellnummer des Kunden (optional)</label>
              <input
                type="text"
                value={bestellnummer}
                onChange={(e) => setBestellnummer(e.target.value)}
                onBlur={(e) => { if (e.target.value !== ((project as any).bestellnummer || '')) void speichereBestellnummer(e.target.value); }}
                placeholder="z. B. B-2026/0042"
                className={inputCls}
                data-testid="ab-bestellnummer"
              />
              {bestellnrMeldung && <p className="text-[11px] text-[#86868b] mt-0.5">{bestellnrMeldung}</p>}
            </div>
            <div className="flex items-center gap-2">
              {abNummer && <span className="text-xs text-[#86868b]">AB-Nr. {abNummer}</span>}
              <button
                type="button"
                onClick={erstelleAuftragsbestaetigung}
                disabled={abLaeuft}
                className="text-xs px-3 py-2 rounded-lg bg-[#1d1d1f] hover:bg-black text-white font-medium disabled:opacity-60"
                data-testid="ab-erstellen"
              >
                {abLaeuft ? 'Erstelle …' : 'Auftragsbestätigung erstellen'}
              </button>
            </div>
          </div>
          {abFehler && <p className="text-xs text-red-600 mt-2">{abFehler}</p>}
          <p className="text-[11px] text-[#86868b] mt-1">
            Mit Bestellnummer gilt die Vorlage „Auftragsbestätigung – mit Bestellnummer“, sonst die Vorlage ohne. Die Vorlagen stehen unter Einstellungen → Belegvorlagen.
          </p>
        </div>
      )}

      {/* ─── Rechnungen dieses Auftrags ─── */}
      <div className="px-5 py-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-[#e8590c]" /> Rechnungen ({rechnungen.length})
          </p>
          {!rechnungenBereit ? <span className="text-xs text-[#86868b]">Offen: …</span> : offen > 0 && <span className="text-xs text-[#e8590c] font-semibold">{fmtEur(offen)} € offen</span>}
        </div>

        {rechnungen.length === 0 ? (
          <p className="text-xs text-[#86868b] mb-2">Noch keine Rechnung zu diesem Auftrag.</p>
        ) : (
          <ul className="divide-y divide-black/5 mb-2">
            {rechnungen.map((inv) => (
              <li key={inv.id} className="py-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-[#1d1d1f]">{inv.invoice_number}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded border ${
                  inv.status === 'bezahlt' ? 'bg-emerald-500/20 text-emerald-700 border-emerald-500/40' :
                  inv.status === 'ueberfaellig' ? 'bg-red-500/20 text-red-700 border-red-500/40' :
                  inv.status === 'storniert' ? 'bg-black/5 text-[#86868b] border-black/20' :
                  'bg-amber-500/20 text-[#e8590c] border-amber-500/40'
                }`}>{inv.status}</span>
                <span className="text-[#86868b]">{fmtDate(inv.invoice_date)}</span>
                <span className="ml-auto font-bold text-[#1d1d1f]">{fmtEur(Number(inv.gross_amount))} €</span>
                <div className="flex gap-1">
                  <button onClick={() => handlePDF(inv)} title="PDF" className="p-1.5 rounded-lg bg-black/5 hover:bg-black/10 text-[#1d1d1f]"><Download className="h-3.5 w-3.5" /></button>
                  <button onClick={() => handleMail(inv)} title="Erneut senden" className="p-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-700"><Mail className="h-3.5 w-3.5" /></button>
                  {inv.status !== 'storniert' && (
                    <button onClick={() => handleBezahlt(inv)} title={inv.status === 'bezahlt' ? 'Auf offen setzen' : 'Als bezahlt markieren'} className={`p-1.5 rounded-lg ${inv.status === 'bezahlt' ? 'bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-700' : 'bg-black/5 hover:bg-emerald-600/30 text-[#86868b]'}`}>
                      {inv.status === 'bezahlt' ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* ─── Nachträge (Grund, Datum, Fotos, Betrag, Status, PDF) ─── */}
        <NachtraegeBlock project={project} kunde={kunde} />

        {/* ─── Zwischenaufmaß (kumuliert je Stichtag) ─── */}
        <ZwischenaufmassBlock project={project} />
        <PositionsstatusBlock project={project} />

        {/* ─── Vorhaltung nach Vereinbarung ─── */}
        <VorhaltungBlock project={project} kunde={{ name: kunde.name, adresse: kundenAnschrift(kunde as any) || (kunde as any).adresse }} />
        <RegieberichtBlock projectId={project.id} kundeEmail={kunde.email || ''} />

        {/* ─── Schlussrechnung (Angebotspreis oder Aufmaß, inkl. bestätigter Nachträge) ─── */}
        <button onClick={() => setSchlussOffen(true)} className="flex items-center gap-1.5 text-xs text-[#e8590c] font-semibold hover:underline">
          <FileText className="h-3.5 w-3.5" /> Schlussrechnung erstellen (nach Angebot oder Aufmaß, mit Nachträgen)
        </button>

        {/* ─── Zusatzrechnung (z.B. Standzeit-Überschreitung, Nachtrag) ─── */}
        {!zusatzOffen ? (
          <button onClick={() => setZusatzOffen(true)} className="flex items-center gap-1.5 text-xs text-[#e8590c] font-semibold hover:underline">
            <Plus className="h-3.5 w-3.5" /> Zusatzrechnung erstellen (z. B. Standzeit-Überschreitung, Nachtrag)
          </button>
        ) : (
          <div className="bg-[#f5f5f7] rounded-xl p-3 space-y-2 mt-1">
            <input value={pos.bezeichnung} onChange={(e) => setPos({ ...pos, bezeichnung: e.target.value })} placeholder="Bezeichnung, z. B. „Mietverlängerung 3 Wochen über Standzeit”" className={inputCls} />
            <div className="grid grid-cols-3 gap-2">
              <input value={pos.menge} onChange={(e) => setPos({ ...pos, menge: e.target.value })} placeholder="Menge" className={inputCls} />
              <input value={pos.einheit} onChange={(e) => setPos({ ...pos, einheit: e.target.value })} placeholder="Einheit" className={inputCls} />
              <input value={pos.einzelpreis} onChange={(e) => setPos({ ...pos, einzelpreis: e.target.value })} placeholder="Einzelpreis €" className={inputCls} />
            </div>
            <input value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="Notiz (optional)" className={inputCls} />
            <div className="flex gap-2">
              <button onClick={zusatzrechnungAnlegen} disabled={speichern} className="flex-1 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-2 text-sm font-semibold text-white">
                {speichern ? 'Speichert…' : 'Rechnung anlegen'}
              </button>
              <button onClick={() => setZusatzOffen(false)} className="rounded-lg bg-black/10 hover:bg-black/20 px-3 py-2 text-sm text-[#1d1d1f]">Abbrechen</button>
            </div>
            <p className="text-[10px] text-[#86868b]">
              Für automatische Standzeit-Nachberechnung nach Wochen gibt es auch die Seite „Mietabrechnung” – dort wird die Wochenzahl selbst berechnet.
            </p>
          </div>
        )}
      </div>

      {/* ─── Angefragt über Architekt / Behörde ─── */}
      <ProjektVermittler projectId={project.id} />

      {/* ─── Fotos & Dokumentation ─── */}
      <button onClick={toggleMedien} className="w-full px-5 py-3 border-t border-black/5 flex items-center justify-between text-sm font-semibold text-[#1d1d1f] hover:bg-black/5 transition-colors">
        <span className="flex items-center gap-1.5">
          <ImageIcon className="h-4 w-4 text-[#e8590c]" /> Fotos, Dokumentation &amp; E-Mail-Verlauf
          {medienGeladen && <span className="text-xs font-normal text-[#86868b]">({fotos.length} Fotos · {dokEintraege.length} Einträge · {emails.length} Mails)</span>}
        </span>
        {medienOffen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {medienOffen && (
        <div className="px-5 pb-4 space-y-4">
          {ladeMedien ? (
            <p className="text-xs text-[#86868b]">Lade…</p>
          ) : (
            <>
              {fotos.length > 0 && (
                <div>
                  <p className="text-xs text-[#86868b] mb-1.5">Fotos (Aufmaß, Unterschrift, o. ä.)</p>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {fotos.map((f) => (
                      <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
                        <img src={f.url} alt={f.file_name} className="w-full h-16 object-cover rounded-lg border border-black/10" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {dokEintraege.length > 0 && (
                <div>
                  <p className="text-xs text-[#86868b] mb-1.5 flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" /> Dokumentation (Prüfung, Standzeit, Demontage, …)</p>
                  <ul className="space-y-2">
                    {dokEintraege.map((ev) => (
                      <li key={ev.id} className="text-xs bg-[#f5f5f7] rounded-lg p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{DOK_TYPE_LABEL[ev.type] || ev.type}</span>
                          <span className={`px-1.5 py-0.5 rounded-full ${ev.status === 'erledigt' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {ev.status === 'erledigt' ? 'Fertig' : 'Offen'}
                          </span>
                        </div>
                        {ev.text_note && <p className="text-[#424245] mt-1">{ev.text_note}</p>}
                        {ev.photos?.length > 0 && (
                          <div className="flex gap-1.5 mt-1.5 flex-wrap">
                            {ev.photos.map((p) => (
                              <a key={p.url} href={p.url} target="_blank" rel="noreferrer">
                                <img src={p.url} alt={p.file_name} className="w-12 h-12 object-cover rounded border border-black/10" />
                              </a>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div data-testid="email-verlauf-block">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <p className="text-xs text-[#86868b]">E-Mail-Verlauf{emails.length > 0 ? ' (aus der App gesendet und abgelegt)' : ''}</p>
                  <button onClick={() => setMailAblegen(true)} data-testid="mail-ablegen-knopf" className="rounded-lg border border-black/10 px-2.5 py-1 text-xs font-semibold text-[#1d1d1f] hover:bg-black/5">+ Mail ablegen</button>
                </div>
                {emails.length > 0 && (
                  <ul className="divide-y divide-black/5 rounded-lg border border-black/10 overflow-hidden">
                    {emails.map((m) => (
                      <li key={m.id} onClick={() => setOffeneMail(m)} title={m.type === 'abgelegt' ? 'Mail ansehen' : 'Mail ansehen / erneut senden'} className="text-xs bg-white px-2.5 py-2 flex flex-wrap items-center gap-2 cursor-pointer hover:bg-black/5">
                        <span>{m.type === 'abgelegt' ? (RICHTUNG_LABEL[m.richtung || ''] || 'Abgelegt') : (EMAIL_TYPE_LABEL[m.type] || m.type)}</span>
                        {m.attachment_path && <span title="Mit Anhang">📎</span>}
                        <span className="text-[#1d1d1f] font-medium">{m.type === 'abgelegt' ? (m.gegenseite || m.to_email) : m.to_email}</span>
                        <span className="text-[#86868b] truncate flex-1 min-w-[120px]">{m.subject}</span>
                        <span className="text-[#86868b] whitespace-nowrap">{new Date(m.sent_at).toLocaleString('de-DE')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {fotos.length === 0 && dokEintraege.length === 0 && emails.length === 0 && (
                <p className="text-xs text-[#86868b]">Noch keine Fotos, Dokumentation oder E-Mails zu diesem Auftrag.</p>
              )}
            </>
          )}
        </div>
      )}
      {schlussOffen && (
        <SchlussrechnungDialog
          projectId={project.id}
          customerName={kunde.name}
          customerAddress={kundenAnschrift(kunde) || undefined}
          onClose={() => setSchlussOffen(false)}
          onCreated={() => onInvoiceCreated()}
        />
      )}
      {offeneMail && <EmailVerlaufDialog mail={offeneMail} onClose={() => setOffeneMail(null)} onEntfernt={() => { setOffeneMail(null); void ladeMedienUndDoku(); }} />}
      {mailAblegen && <MailAblegenDialog projectId={project.id} customerId={kunde.id} kontext={{ kundeEmail: kunde.email, kundeName: kunde.name, projektName: project.name, adresse: project.adresse }} onClose={() => setMailAblegen(false)} onGespeichert={() => void ladeMedienUndDoku()} />}
      {versand.dialog}
    </div>
  );
}
