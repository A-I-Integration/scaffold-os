'use client'

import { absageHinweis, ABSAGE_MIN_ENTSCHIEDEN, type AbsageKennzahlen } from '@/lib/absage-kunde'

/** Kennzahlen zu Angeboten dieses Kunden: Aufträge, Absagen, Absagequote, Preisabstand, häufigster Grund. */
export default function KundenAbsagenKarte({ k }: { k: AbsageKennzahlen }) {
  const hinweis = absageHinweis(k)
  return (
    <div className="bg-white border border-[#b8b8b8] p-4 space-y-2" data-testid="kunde-absagen">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Angebote und Absagen</h3>
      {k.entschieden === 0 ? (
        <p className="text-xs text-[#86868b]" data-testid="kunde-absagen-leer">Noch keine entschiedenen Angebote (angenommen oder abgesagt).</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div><dt className="text-[#86868b]">Aufträge</dt><dd className="text-base font-semibold tabular-nums" data-testid="kunde-absagen-auftraege">{k.auftraege}</dd></div>
            <div><dt className="text-[#86868b]">Absagen</dt><dd className="text-base font-semibold tabular-nums" data-testid="kunde-absagen-anzahl">{k.absagen}</dd></div>
            <div><dt className="text-[#86868b]">Absagequote</dt><dd className="text-base font-semibold tabular-nums" data-testid="kunde-absagen-quote">{k.quote === null ? '–' : `${Math.round(k.quote * 100)} %`}</dd></div>
            <div><dt className="text-[#86868b]">Ø Preisabstand</dt><dd className="text-base font-semibold tabular-nums" data-testid="kunde-absagen-abstand">{k.preisabstandMittel === null ? '–' : `${k.preisabstandMittel > 0 ? '+' : ''}${k.preisabstandMittel.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`}</dd></div>
          </dl>
          {k.haeufigsterGrund && <p className="text-xs text-[#515154]" data-testid="kunde-absagen-grund">Häufigster Absagegrund: {k.haeufigsterGrund.text} ({k.haeufigsterGrund.anzahl}×)</p>}
          {k.preisabstandMittel !== null && <p className="text-[11px] text-[#86868b]">Preisabstand: positiv = wir waren teurer; nur über Absagen mit eingetragenem Abstand ({k.preisabstandAnzahl}).</p>}
          {!k.belastbar && <p className="text-[11px] text-[#86868b]">Erst ab {ABSAGE_MIN_ENTSCHIEDEN} entschiedenen Angeboten fließt die Quote in Score und Angebotshinweis ein.</p>}
          {hinweis && <p className="text-[11px] text-[#86868b]" data-testid="kunde-absagen-hinweis">{hinweis}</p>}
        </>
      )}
    </div>
  )
}
