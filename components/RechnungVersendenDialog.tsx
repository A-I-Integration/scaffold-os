'use client';

import { useState, useEffect, useCallback, type ReactNode } from 'react';
import AbsenderWahl from '@/components/AbsenderWahl';
import { absenderFuer, abonniereAbsender } from '@/lib/mail-absender-wahl';
import type { Befund } from '@/lib/mail-domain-pruefung';
import { X, Send, Eye, Paperclip, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { WIN } from '@/components/win/Win';
import { generateInvoicePDF, fmtDate, fmtEur, type Invoice } from '@/lib/invoice-pdf';
import { versendeRechnung, istGueltigeEmailAdresse, belegBezeichnung, FORMAT_LABEL, type VersandErgebnis } from '@/lib/rechnung-versand-dienst';
import type { VersandFormat } from '@/lib/invoice-pdf';
import type { PflichtFall } from '@/lib/e-rechnung-pflicht';

// ============================================================
// SCAFFOLD OS – ein Versand-Dialog für Rechnungen (Faktura F3)
// Ersetzt die Abfragefenster („prompt“) an allen Stellen: Empfänger prüfen, Anhang sehen, Vorschau, Versand, Ergebnis.
// ============================================================

export function RechnungVersendenDialog({ rechnung, vorschlag, onClose, onVersuch }: {
  rechnung: Invoice; vorschlag: string; onClose: () => void;
  /** nach jedem Versuch: Ergebnis bei Erfolg, null bei Fehlschlag (der Fehlversuch steht dann im Versandprotokoll) */
  onVersuch?: (ergebnis: VersandErgebnis | null) => void;
}) {
  const [an, setAn] = useState(vorschlag);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [ergebnis, setErgebnis] = useState<VersandErgebnis | null>(null);
  const [format, setFormat] = useState<VersandFormat>('zugferd');
  // E-Rechnungspflicht: darf diese Rechnung als „nur PDF“ raus? (frei / nur mit Zustimmung des Kunden / gesperrt / noch nicht festgelegt)
  const [pflicht, setPflicht] = useState<{ fall: PflichtFall; text: string; zustimmungAm: string | null } | null>(null);
  const [zustimmung, setZustimmung] = useState(false);
  const [hinweise, setHinweise] = useState<string[]>([]);
  // Echtheit des Absenders (SPF, DKIM, DMARC der Absenderdomain): nur ein Hinweis, sperrt nichts; folgt der Auswahl „Senden von“
  const [absenderBefunde, setAbsenderBefunde] = useState<Befund[]>([]);
  useEffect(() => {
    let a = true;
    let lauf = 0;
    const laden = () => {
      const mein = ++lauf;
      const w = absenderFuer('rechnung');
      fetch(`/api/mail-domain-pruefung${w ? `?absender_id=${encodeURIComponent(w)}` : ''}`)
        .then((r) => r.json())
        .then((j) => { if (a && mein === lauf) setAbsenderBefunde(j?.success && Array.isArray(j.befunde) ? j.befunde : []); })
        .catch(() => { if (a && mein === lauf) setAbsenderBefunde([]); });
    };
    laden();
    const ab = abonniereAbsender(laden);
    return () => { a = false; ab(); };
  }, []);
  const absenderProbleme = absenderBefunde.filter((b) => b.status !== 'ok');
  useEffect(() => {
    let a = true;
    fetch(`/api/e-rechnung-pflicht?invoice_number=${encodeURIComponent(rechnung.invoice_number)}`)
      .then((r) => r.json())
      .then((j) => { if (a) { setHinweise(Array.isArray(j?.hinweise) ? j.hinweise.map(String) : []); setZustimmung(j?.success === true && j.fall === 'zustimmung' && typeof j.zustimmungAm === 'string'); } return j; })
      .then((j) => { if (a) setPflicht(j?.success ? { fall: j.fall, text: String(j.text || ''), zustimmungAm: typeof j.zustimmungAm === 'string' ? j.zustimmungAm : null } : { fall: 'unbekannt', text: 'Die E-Rechnungspflicht konnte nicht geprüft werden. „Nur PDF“ ist gesperrt.', zustimmungAm: null }); })
      .catch(() => { if (a) setPflicht({ fall: 'unbekannt', text: 'Die E-Rechnungspflicht konnte nicht geprüft werden. „Nur PDF“ ist gesperrt.', zustimmungAm: null }); });
    return () => { a = false; };
  }, [rechnung.invoice_number]);
  const pdfGesperrt = !pflicht || pflicht.fall === 'verboten' || pflicht.fall === 'unbekannt';
  const zustimmungFehlt = format === 'pdf' && pflicht?.fall === 'zustimmung' && !zustimmung;
  const art = belegBezeichnung(rechnung.invoice_type);
  const gueltig = istGueltigeEmailAdresse(an);

  function vorschau() {
    try { window.open(generateInvoicePDF(rechnung).output('bloburl') as unknown as string, '_blank'); }
    catch { setFehler('Die Vorschau konnte nicht erzeugt werden.'); }
  }

  async function senden() {
    if (!gueltig || laeuft || zustimmungFehlt) return;
    setLaeuft(true); setFehler(null);
    try {
      const erg = await versendeRechnung(rechnung, an, { format, pdfZustimmung: format === 'pdf' && pflicht?.fall === 'zustimmung' && zustimmung });
      setErgebnis(erg);
      onVersuch?.(erg);
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Versand fehlgeschlagen');
      onVersuch?.(null);
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${art} versenden`}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold" style={{ color: WIN.text }}>{art} per E-Mail senden</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-black/5" aria-label="Schließen"><X className="h-4 w-4" /></button>
        </div>

        <div className="rounded-lg border p-3 text-[13px] grid grid-cols-2 gap-x-4 gap-y-1" style={{ borderColor: WIN.randHell }}>
          <span style={{ color: WIN.textGedaempft }}>Nummer</span><span className="font-medium">{rechnung.invoice_number}</span>
          <span style={{ color: WIN.textGedaempft }}>Kunde</span><span className="truncate">{rechnung.customer_name}</span>
          <span style={{ color: WIN.textGedaempft }}>Brutto</span><span className="font-medium tabular-nums">{fmtEur(Number(rechnung.gross_amount))} €</span>
          <span style={{ color: WIN.textGedaempft }}>Fällig</span><span>{rechnung.due_date ? fmtDate(rechnung.due_date) : '–'}</span>
        </div>

        {ergebnis ? (
          <div className="space-y-3" data-testid="versand-erfolg">
            <p className="flex items-start gap-2 rounded-lg p-3 text-[13px]" style={{ background: ergebnis.format !== 'pdf' ? '#e7f6ec' : '#fff4e5', color: ergebnis.format !== 'pdf' ? '#1a7f37' : '#a65300' }}>
              {ergebnis.format !== 'pdf' ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}
              <span>{art} {rechnung.invoice_number} wurde an <strong>{ergebnis.an}</strong> gesendet – {FORMAT_LABEL[ergebnis.format]}.{ergebnis.hinweis ? <><br />{ergebnis.hinweis}</> : null}</span>
            </p>
            <button onClick={onClose} className="w-full rounded-lg px-3 py-2 text-sm font-semibold text-white" style={{ background: WIN.akzent }}>Schließen</button>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="versand-an" className="block text-xs mb-1" style={{ color: WIN.textGedaempft }}>Empfänger</label>
              <input id="versand-an" type="email" value={an} onChange={(e) => setAn(e.target.value)} placeholder="name@firma.de" autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') void senden(); }}
                className="w-full px-3 py-2 bg-white border rounded-lg text-sm focus:outline-none" style={{ borderColor: an && !gueltig ? '#b42318' : WIN.rand }} />
              {an && !gueltig && <p className="mt-1 text-[12px]" style={{ color: '#b42318' }}>Bitte eine gültige E-Mail-Adresse eingeben.</p>}
            </div>
            <AbsenderWahl zweck="rechnung" />
            {absenderProbleme.length > 0 && (
              <details className="rounded-lg p-2.5 text-[12px]" style={{ background: '#fff4e5', color: '#a65300' }} data-testid="versand-absender-hinweis">
                <summary className="cursor-pointer font-medium"><AlertTriangle className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />Absender: {absenderProbleme.length === 1 ? '1 Hinweis' : `${absenderProbleme.length} Hinweise`} zur Echtheit der Mail</summary>
                <ul className="mt-2 space-y-1.5 list-disc pl-5">{absenderProbleme.map((b) => <li key={b.art + b.text}>{b.text}</li>)}</ul>
                <p className="mt-2" style={{ color: WIN.textGedaempft }}>Rechnungen per Mail werden oft gefälscht. Mit sauberem SPF, DKIM und DMARC vertrauen Empfänger Ihrer Mail eher. Der Versand wird dadurch nicht gesperrt.</p>
              </details>
            )}

            <fieldset className="rounded-lg border p-3 text-[13px] space-y-2" style={{ borderColor: WIN.randHell }}>
              <legend className="flex items-center gap-1.5 px-1 font-medium"><Paperclip className="h-3.5 w-3.5" /> Anhang und Format</legend>
              {([
                ['zugferd', 'PDF mit eingebetteter E-Rechnung. Für fast alle Kunden die richtige Wahl.'],
                ['xrechnung', 'Reine XML-Rechnung (Behörden, öffentliche Auftraggeber). Braucht die Leitweg-ID des Kunden; die PDF liegt als Lesekopie bei.'],
                ['pdf', 'Normale PDF ohne E-Rechnung-Daten. Nur wählen, wenn der Kunde keine E-Rechnung braucht.'],
              ] as [VersandFormat, string][]).map(([k, t]) => (
                <label key={k} className={`flex items-start gap-2 ${k === 'pdf' && pdfGesperrt ? 'opacity-60' : 'cursor-pointer'}`}>
                  <input type="radio" name="versand-format" value={k} checked={format === k} disabled={k === 'pdf' && pdfGesperrt} onChange={() => setFormat(k)} className="mt-1" data-testid={`versand-format-${k}`} />
                  <span><span className="font-medium">{FORMAT_LABEL[k]}</span><span className="block" style={{ color: WIN.textGedaempft }}>{t}</span></span>
                </label>
              ))}
              {pflicht && pflicht.fall !== 'frei' && (
                <div className="rounded-lg p-2.5 text-[12px] space-y-2" style={{ background: pflicht.fall === 'zustimmung' ? '#fff4e5' : '#fdecea', color: pflicht.fall === 'zustimmung' ? '#a65300' : '#b42318' }} data-testid="versand-pflicht-hinweis">
                  <p className="flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" /><span>{pflicht.text}</span></p>
                  {pflicht.fall === 'zustimmung' && (
                    <label className="flex items-start gap-2 cursor-pointer" style={{ color: WIN.text }}>
                      <input type="checkbox" className="mt-0.5" checked={zustimmung} onChange={(e) => setZustimmung(e.target.checked)} data-testid="versand-pdf-zustimmung" />
                      <span>Der Kunde hat zugestimmt, die Rechnung als PDF per E-Mail zu erhalten. (Gilt nur für „Nur PDF“.){pflicht.zustimmungAm ? <> Vermerkt in der Kundenakte am {fmtDate(pflicht.zustimmungAm)}.</> : null}</span>
                    </label>
                  )}
                </div>
              )}
              {format !== 'pdf' && hinweise.length > 0 && (
                <div className="rounded-lg p-2.5 text-[12px] space-y-1" style={{ background: '#fff4e5', color: '#a65300' }} data-testid="versand-zahlungshinweis">
                  {hinweise.map((h) => <p key={h} className="flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" /><span>{h}</span></p>)}
                </div>
              )}
              <p style={{ color: WIN.textGedaempft }}>Lässt sich die gewählte E-Rechnung nicht erzeugen, wird <strong>nichts</strong> versendet und der Grund steht hier.</p>
            </fieldset>

            {fehler && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700" role="alert">❌ {fehler}<br /><span className="text-red-600/80">Der Versuch steht im Versandprotokoll.</span></p>}

            <div className="flex gap-2">
              <button onClick={vorschau} className="flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold" style={{ borderColor: WIN.rand }}><Eye className="h-4 w-4" /> Vorschau</button>
              <button onClick={senden} disabled={!gueltig || laeuft || zustimmungFehlt} className="ml-auto flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" style={{ background: WIN.akzent }}>
                {laeuft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {laeuft ? 'Wird gesendet …' : 'Jetzt senden'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Für die Oberflächen: `starten(rechnung, vorschlag)` öffnet den Dialog, `dialog` gehört einmal ins Markup. */
export function useRechnungVersenden(onVersuch?: (rechnung: Invoice, ergebnis: VersandErgebnis | null) => void): { starten: (rechnung: Invoice, vorschlag?: string) => void; dialog: ReactNode } {
  const [offen, setOffen] = useState<{ rechnung: Invoice; vorschlag: string } | null>(null);
  const starten = useCallback((rechnung: Invoice, vorschlag = '') => setOffen({ rechnung, vorschlag }), []);
  const dialog = offen ? (
    <RechnungVersendenDialog rechnung={offen.rechnung} vorschlag={offen.vorschlag} onClose={() => setOffen(null)}
      onVersuch={(erg) => onVersuch?.(offen.rechnung, erg)} />
  ) : null;
  return { starten, dialog };
}
