'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { FileText, AlertTriangle, CheckCircle2, BarChart3, FilePlus2, ClipboardList, Layers, ReceiptText, Undo2, Mail, BellRing } from 'lucide-react';
import { WIN } from '@/components/win/Win';
import { fmtDate } from '@/lib/invoice-pdf';
import { berechneKennzahlen, ueberfaelligeRechnungen, baldFaellig, offenJeRechnung, umsatzJeJahr } from '@/lib/faktura-kennzahlen';
import { versandStandFuer } from '@/lib/versand-status';
import { type FakturaDaten, eur } from './daten';
import { Kachel, Karte, BereichLink, type BereichSprung } from './ui';

export default function FakturaUebersicht({ daten, onBereich, imKundenordner = false, onSchnell }: { daten: FakturaDaten; onBereich?: BereichSprung; imKundenordner?: boolean; onSchnell?: (art: 'rechnung' | 'abschlag' | 'schluss' | 'gutschrift') => void }) {
  const { heute, forderungBereit, rechnungen, zahlungenMonat, entwuerfe, versandKarte, versandHinweis } = daten;
  const kz = useMemo(() => berechneKennzahlen(rechnungen, zahlungenMonat, heute), [rechnungen, zahlungenMonat, heute]);
  const offenJe = useMemo(() => offenJeRechnung(rechnungen), [rechnungen]);
  const ueberfaellig = useMemo(() => (forderungBereit ? ueberfaelligeRechnungen(rechnungen, heute) : []), [forderungBereit, rechnungen, heute]);
  const bald = useMemo(() => (forderungBereit ? baldFaellig(rechnungen, heute, 7) : []), [forderungBereit, rechnungen, heute]);
  // Umsatz je Jahr und gesamt (nur in der Kundenakte): dieselbe Regel wie die Kachel „Umsatz <Jahr>“, für alle Jahre
  const jahre = useMemo(() => (imKundenordner ? umsatzJeJahr(rechnungen) : null), [imKundenordner, rechnungen]);

  // Versandstand aus dem Versandprotokoll (nur Rechnungen, die noch gelten)
  const versand = useMemo(() => {
    const gueltig = rechnungen.filter((r) => r.status !== 'storniert');
    const stand = gueltig.map((r) => ({ r, v: versandStandFuer(versandKarte, r) }));
    return {
      versendet: stand.filter((x) => x.v.stand === 'versendet').length,
      fehlgeschlagen: stand.filter((x) => x.v.stand === 'fehlgeschlagen').map((x) => x.r),
      keiner: stand.filter((x) => x.v.stand === 'keiner').length,
      zugferd: stand.filter((x) => x.v.stand === 'versendet' && x.v.format === 'zugferd').length,
      xrechnung: stand.filter((x) => x.v.stand === 'versendet' && x.v.format === 'xrechnung').length,
      nurPdf: stand.filter((x) => x.v.stand === 'versendet' && x.v.format === 'pdf').length,
    };
  }, [rechnungen, versandKarte]);

  const zeile = (r: (typeof rechnungen)[number]) => (
    <li key={r.id}>
      <Link href={`/rechnungen/${r.id}`} className="flex items-center gap-2 rounded-sm px-2 py-0.5 text-[12.5px] hover:bg-black/5">
        <span className="font-medium whitespace-nowrap">{r.invoice_number}</span>
        <span className="truncate" style={{ color: WIN.textGedaempft }}>{r.customer_name}</span>
        <span className="ml-auto tabular-nums whitespace-nowrap">{eur(offenJe.get(String(r.id)) ?? 0)}</span>
        <span className="w-20 text-right whitespace-nowrap" style={{ color: WIN.textGedaempft }}>{r.due_date ? fmtDate(r.due_date) : '–'}</span>
      </Link>
    </li>
  );

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2" data-testid="faktura-kennzahlen">
        <Kachel ton="#2563eb" icon={<FileText className="h-5 w-5" />} titel="Offene Rechnungen" wert={forderungBereit ? String(kz.offenAnzahl) : '…'} unten={forderungBereit ? eur(kz.offenBetrag) + ' offen' : 'wird geladen'} />
        <Kachel ton="#d97706" icon={<AlertTriangle className="h-5 w-5" />} titel="Überfällig" wert={forderungBereit ? String(kz.ueberfaelligAnzahl) : '…'} unten={forderungBereit ? eur(kz.ueberfaelligBetrag) : 'wird geladen'} />
        <Kachel ton="#16a34a" icon={<CheckCircle2 className="h-5 w-5" />} titel="Zahlungseingänge (Monat)" wert={eur(kz.bezahltMonatBetrag)} unten={`${kz.bezahltMonatAnzahl} Rechnung${kz.bezahltMonatAnzahl === 1 ? '' : 'en'}`} />
        <Kachel ton="#e8590c" icon={<BarChart3 className="h-5 w-5" />} titel={`Umsatz ${heute.slice(0, 4)} (netto)`} wert={eur(kz.umsatzJahr)}
          unten={kz.umsatzVeraenderungProzent === null ? 'kein Vorjahresvergleich' : `${kz.umsatzVeraenderungProzent >= 0 ? '+' : ''}${String(kz.umsatzVeraenderungProzent).replace('.', ',')} % zum Vorjahr`} />
      </div>

      {jahre && (
        <Karte titel="Umsatz je Jahr (netto)" icon={<BarChart3 className="h-4 w-4" style={{ color: WIN.akzent }} />}>
          {jahre.jahre.length === 0 ? (
            <p className="text-[13px]" style={{ color: WIN.textGedaempft }}>Noch keine Rechnungen.</p>
          ) : (
            <table className="w-full text-[12.5px]" data-testid="umsatz-je-jahr">
              <thead>
                <tr style={{ color: WIN.textGedaempft }}>
                  <th className="text-left font-medium py-0.5">Jahr</th>
                  <th className="text-right font-medium py-0.5">Rechnungen</th>
                  <th className="text-right font-medium py-0.5">Umsatz netto</th>
                </tr>
              </thead>
              <tbody>
                {jahre.jahre.map((j) => (
                  <tr key={j.jahr}>
                    <td className="py-0.5">{j.jahr}</td>
                    <td className="py-0.5 text-right tabular-nums">{j.anzahl}</td>
                    <td className="py-0.5 text-right tabular-nums">{eur(j.netto)}</td>
                  </tr>
                ))}
                <tr className="font-semibold border-t" style={{ borderColor: WIN.randHell }}>
                  <td className="py-0.5">Gesamt seit Beginn</td>
                  <td className="py-0.5 text-right tabular-nums">{jahre.anzahl}</td>
                  <td className="py-0.5 text-right tabular-nums" data-testid="umsatz-gesamt">{eur(jahre.gesamt)}</td>
                </tr>
              </tbody>
            </table>
          )}
          <p className="text-[11.5px] mt-1" style={{ color: WIN.textGedaempft }}>Nach Rechnungsdatum. Stornierte Rechnungen zählen nicht, Gutschriften mindern den Umsatz.</p>
        </Karte>
      )}

      <Karte titel="Braucht Aufmerksamkeit" icon={<BellRing className="h-4 w-4" style={{ color: WIN.akzent }} />}>
        <div data-testid="aufmerksamkeit" className="space-y-3">
          {!forderungBereit && <p data-testid="forderung-ladezustand" className="text-[13px]" style={{ color: WIN.textGedaempft }}>Offene und überfällige Beträge werden geladen …</p>}
          {forderungBereit && ueberfaellig.length === 0 && bald.length === 0 && entwuerfe.length === 0 && versand.fehlgeschlagen.length === 0 && (
            <p className="text-[13px]" style={{ color: WIN.textGedaempft }}>Nichts Dringendes: keine überfälligen Rechnungen, nichts in den nächsten 7 Tagen fällig, keine offenen Entwürfe.</p>
          )}
          {versand.fehlgeschlagen.length > 0 && (
            <div data-testid="versand-fehlgeschlagen">
              <p className="text-[12px] font-semibold uppercase tracking-wide mb-1" style={{ color: '#b42318' }}>Versand fehlgeschlagen ({versand.fehlgeschlagen.length})</p>
              <ul>{versand.fehlgeschlagen.slice(0, 5).map(zeile)}</ul>
              <p className="px-2 text-[12px]" style={{ color: WIN.textGedaempft }}>Die Rechnung ist nicht beim Kunden angekommen. Im Rechnungsdetail steht der Fehler im Versandprotokoll; dort lässt sich erneut senden.</p>
            </div>
          )}
          {ueberfaellig.length > 0 && (
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide mb-1" style={{ color: '#b42318' }}>Überfällig ({ueberfaellig.length})</p>
              <ul>{ueberfaellig.slice(0, 5).map(zeile)}</ul>
              {ueberfaellig.length > 5 && <BereichLink bereich="zahlungen" onBereich={onBereich} className="text-[13px] underline px-2" style={{ color: WIN.akzent }}>alle {ueberfaellig.length} ansehen</BereichLink>}
            </div>
          )}
          {bald.length > 0 && (
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide mb-1" style={{ color: WIN.textGedaempft }}>In den nächsten 7 Tagen fällig ({bald.length})</p>
              <ul>{bald.slice(0, 5).map(zeile)}</ul>
            </div>
          )}
          {entwuerfe.length > 0 && (
            <p className="text-[13px]">
              <BereichLink bereich="rechnungen" extra={{ reiter: 'entwuerfe' }} onBereich={onBereich} className="underline" style={{ color: WIN.akzent }}>{entwuerfe.length} Entwurf{entwuerfe.length === 1 ? '' : 'e'}</BereichLink>
              {' '}warten auf das Anlegen als Rechnung.
            </p>
          )}
        </div>
      </Karte>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-2">
        <Karte className="lg:col-span-3" titel="Schnell erstellen" icon={<FilePlus2 className="h-4 w-4" style={{ color: WIN.akzent }} />}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { href: '/rechnungen?neu=1', icon: <ReceiptText className="h-5 w-5" />, t: 'Rechnung', s: 'frei', ziel: 'rechnung' as const },
              { href: '/kunden', icon: <Layers className="h-5 w-5" />, t: 'Abschlag', s: 'Teilleistung, am Auftrag', ziel: 'abschlag' as const },
              { href: '/kunden', icon: <ClipboardList className="h-5 w-5" />, t: 'Schlussrechnung', s: 'Gesamtleistung, am Auftrag', ziel: 'schluss' as const },
              { href: '/kunden', icon: <Undo2 className="h-5 w-5" />, t: 'Gutschrift', s: 'Korrektur, am Auftrag', ziel: 'gutschrift' as const },
            ].map((a) => {
              const inhalt = (
                <>
                  <span className="block text-[12.5px] font-semibold">{a.t}</span>
                  <span className="block text-[11.5px]" style={{ color: WIN.textGedaempft }}>{a.s}</span>
                </>
              );
              const kl = 'rounded-sm border px-3 py-2 text-left hover:bg-black/5';
              // Im Kundenordner öffnet sich alles an Ort und Stelle: Rechnung (Formular), Abschlag/Schluss (Dialog), Gutschrift (Aufträge abrechnen).
              if (imKundenordner && a.ziel) return <button key={a.t} type="button" onClick={() => onSchnell?.(a.ziel)} className={kl} style={{ borderColor: WIN.randHell }}>{inhalt}</button>;
              return <Link key={a.t} href={a.ziel === 'rechnung' ? a.href : '/kunden'} className={kl} style={{ borderColor: WIN.randHell }}>{inhalt}</Link>;
            })}
          </div>
        </Karte>
        <Karte className="lg:col-span-2" titel="Versand & E-Rechnung" icon={<Mail className="h-4 w-4" style={{ color: WIN.akzent }} />}>
          <ul className="space-y-1.5 text-[13px]" style={{ color: WIN.text }} data-testid="versand-stand">
            <li>{versand.versendet} versendet{versand.versendet > 0 ? ` (${versand.zugferd} ZUGFeRD, ${versand.xrechnung} XRechnung, ${versand.nurPdf} nur als normale PDF)` : ''}</li>
            <li style={{ color: versand.fehlgeschlagen.length ? '#b42318' : undefined }}>{versand.fehlgeschlagen.length} Versand fehlgeschlagen</li>
            <li style={{ color: WIN.textGedaempft }}>{versand.keiner} ohne Eintrag im Versandprotokoll (vor dem Protokoll oder außerhalb von SCAFFOLD OS verschickt – das ist nicht erkennbar)</li>
            <li style={{ color: WIN.textGedaempft }}>Format wählst du beim Senden: ZUGFeRD, XRechnung oder nur PDF. Geht die E-Rechnung nicht, wird nichts versendet.</li>
            {versandHinweis && <li className="text-amber-800">Hinweis: {versandHinweis}</li>}
          </ul>
        </Karte>
      </div>
    </div>
  );
}
