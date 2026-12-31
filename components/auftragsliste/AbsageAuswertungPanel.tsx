'use client'
import { useMemo, useState } from 'react'
import { FELD, KNOPF, TD_TEXT, TH_L, TH_R, eur } from '@/components/fachtabelle/dicht'
import { absageJahre, wertAbsagenAus, type AbsageGruppe, type AbsageZeile } from '@/lib/absage-auswertung'

// Auswertung der als „nicht beauftragt“ abgelegten Anfragen: nach Grund, Kunde und Volumen, wahlweise je Jahr.
function Tabelle({ titel, gruppen, testId }: { titel: string; gruppen: AbsageGruppe[]; testId: string }) {
  return (
    <table className="border-collapse text-[12.5px]" data-testid={testId}>
      <thead><tr><th className={TH_L}>{titel}</th><th className={TH_R}>Anzahl</th><th className={TH_R}>Angebotssumme netto (€)</th></tr></thead>
      <tbody>
        {gruppen.map((g) => <tr key={g.schluessel}><td className={TD_TEXT} style={{ maxWidth: 260 }} title={g.schluessel}>{g.schluessel}</td><td className={`${TD_TEXT} text-right tabular-nums`}>{g.anzahl}</td><td className={`${TD_TEXT} text-right tabular-nums`}>{eur(g.summeNetto)}</td></tr>)}
      </tbody>
    </table>
  )
}

export default function AbsageAuswertungPanel({ zeilen, onSchliessen }: { zeilen: AbsageZeile[]; onSchliessen: () => void }) {
  const jahre = useMemo(() => absageJahre(zeilen), [zeilen])
  const [jahr, setJahr] = useState('')
  const a = useMemo(() => wertAbsagenAus(zeilen, jahr || null), [zeilen, jahr])
  return (
    <div className="flex flex-col gap-2 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="absage-auswertung">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12.5px] font-semibold">Absagen auswerten</span>
        <label className="text-[12px] flex items-center gap-1">Jahr der Ablage
          <select className={FELD} value={jahr} onChange={(e) => setJahr(e.target.value)} data-testid="absage-jahr">
            <option value="">alle</option>{jahre.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
        </label>
        <button type="button" className={KNOPF} onClick={onSchliessen}>Schließen</button>
      </div>
      {a.anzahl === 0 ? <p className="text-[12.5px]" data-testid="absage-leer">Noch keine Anfrage als „nicht beauftragt“ abgelegt{jahr ? ` (${jahr})` : ''}.</p> : (
        <>
          <p className="text-[12.5px]" data-testid="absage-summe">{a.anzahl} {a.anzahl === 1 ? 'Absage' : 'Absagen'}, Angebotssumme netto {eur(a.summeNetto)} €.{a.preisabstandMittel !== null && ` Mittlerer Preisabstand ${String(a.preisabstandMittel).replace('.', ',')} % (aus ${a.preisabstandAnzahl} Angabe${a.preisabstandAnzahl === 1 ? '' : 'n'}; positiv = wir waren teurer).`}</p>
          <div className="flex flex-wrap items-start gap-4">
            <Tabelle titel="Grund" gruppen={a.nachGrund} testId="absage-grund" />
            <Tabelle titel="Objektart" gruppen={a.nachObjektart} testId="absage-objektart" />
            <Tabelle titel="Volumen" gruppen={a.nachVolumen} testId="absage-volumen" />
            <Tabelle titel="Kunde" gruppen={a.nachKunde} testId="absage-kunde" />
            <Tabelle titel="Ansprechpartner" gruppen={a.nachAnsprechpartner} testId="absage-ansprechpartner" />
          </div>
        </>
      )}
    </div>
  )
}
