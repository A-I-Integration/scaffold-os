'use client'
import { useState } from 'react'
import { KNOPF, FELD } from '@/components/fachtabelle/dicht'
import { FRIST_AKTION_TEXT, pruefeVerlaengerung, verlaengertBis, type FristAktion } from '@/lib/angebot-frist-aktion'
import { datumDe } from '@/lib/angebot-haltefrist'

function Karte({ art, children }: { art: FristAktion; children?: React.ReactNode }) {
  return (
    <div className="flex w-64 flex-col gap-1 border bg-white px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid={`frist-${art}`}>
      <span className="text-[13px] font-semibold text-slate-900">{FRIST_AKTION_TEXT[art].titel}</span>
      <span className="text-[11.5px] text-slate-600">{FRIST_AKTION_TEXT[art].text}</span>
      {children}
    </div>
  )
}

// Auswahl nach Ablauf der Angebotsfrist: nachfassen, verlängern, neu kalkulieren oder abschließen.
// Die Seite führt die Aktion aus; dieses Feld sammelt nur die Eingabe (bei „Verlängern“ die Tage).
export default function FristAblaufPanel({ name, gueltigBis, heute, standardTage, beschaeftigt, onAktion, onSchliessen }: {
  name: string
  gueltigBis: string
  heute: string
  standardTage: number
  beschaeftigt: boolean
  onAktion: (a: FristAktion, tage?: number) => void
  onSchliessen: () => void
}) {
  const [tage, setTage] = useState(String(standardTage))
  const [fehler, setFehler] = useState('')
  const pruefung = pruefeVerlaengerung(tage)
  const vorschau = pruefung.ok ? verlaengertBis(heute, gueltigBis, pruefung.tage) : ''
  const verlaengern = () => {
    if (!pruefung.ok) { setFehler(pruefung.fehler); return }
    setFehler(''); onAktion('verlaengern', pruefung.tage)
  }
  return (
    <div className="flex flex-col gap-2 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="frist-ablauf">
      <span className="text-[12px] font-semibold">Angebot „{name}“{gueltigBis ? ` (gültig bis ${datumDe(gueltigBis)})` : ''}: wie geht es weiter?</span>
      <div className="flex flex-wrap items-start gap-2">
        <Karte art="nachfassen"><button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={() => onAktion('nachfassen')} data-testid="frist-nachfassen-los">Aufgabe anlegen</button></Karte>
        <Karte art="verlaengern">
          <label className="flex items-center gap-1 text-[12px]">um <input className={FELD + ' w-16'} inputMode="numeric" value={tage} onChange={(e) => { setTage(e.target.value); setFehler('') }} data-testid="frist-tage" /> Tage</label>
          {vorschau && <span className="text-[11.5px] text-slate-600">neu gültig bis {datumDe(vorschau)}</span>}
          {fehler && <span className="text-[11.5px] text-red-700" data-testid="frist-fehler">{fehler}</span>}
          <button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={verlaengern} data-testid="frist-verlaengern-los">Verlängern</button>
        </Karte>
        <Karte art="neu_kalkulieren"><button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={() => onAktion('neu_kalkulieren')} data-testid="frist-neu-los">Wege zeigen</button></Karte>
        <Karte art="abgelaufen"><button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={() => onAktion('abgelaufen')} data-testid="frist-abgelaufen-los">Kennzeichnen</button></Karte>
        <Karte art="abschliessen"><button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={() => onAktion('abschliessen')} data-testid="frist-abschliessen-los">Grund wählen</button></Karte>
        <button type="button" className={KNOPF + ' self-start'} onClick={onSchliessen}>Schließen</button>
      </div>
    </div>
  )
}
