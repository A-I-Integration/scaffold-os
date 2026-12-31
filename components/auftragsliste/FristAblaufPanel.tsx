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
  // Nachfrage-Entwurf (Stufe 1): wird nur angezeigt, nichts wird versendet
  const [entwurf, setEntwurf] = useState<{ betreff: string; text: string; ki: boolean; hinweis?: string } | null>(null)
  const [entwurfLaedt, setEntwurfLaedt] = useState(false)
  const [entwurfFehler, setEntwurfFehler] = useState('')
  const entwerfen = async () => {
    setEntwurfLaedt(true); setEntwurfFehler('')
    try {
      const r = await fetch('/api/ki-nachfrage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, gueltigBis }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Der Entwurf konnte nicht erstellt werden.')
      setEntwurf({ betreff: j.betreff, text: j.text, ki: !!j.ki, hinweis: j.hinweis })
    } catch (e) { setEntwurfFehler(e instanceof Error ? e.message : 'Der Entwurf konnte nicht erstellt werden.') }
    finally { setEntwurfLaedt(false) }
  }
  const kopieren = async () => { if (entwurf) { try { await navigator.clipboard.writeText(`${entwurf.betreff}\n\n${entwurf.text}`) } catch { /* Zwischenablage nicht verfügbar */ } } }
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
        <Karte art="nachfassen">
          <button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt} onClick={() => onAktion('nachfassen')} data-testid="frist-nachfassen-los">Aufgabe anlegen</button>
          <button type="button" className={KNOPF + ' self-start'} disabled={beschaeftigt || entwurfLaedt} onClick={() => void entwerfen()} data-testid="frist-entwurf-los">{entwurfLaedt ? 'Entwirft …' : 'Nachfrage entwerfen'}</button>
        </Karte>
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
      {entwurfFehler && <span className="text-[11.5px] text-red-700" role="alert" data-testid="frist-entwurf-fehler">{entwurfFehler}</span>}
      {entwurf && (
        <div className="flex flex-col gap-1 border bg-white px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="frist-entwurf">
          <span className="text-[12px] font-semibold">Entwurf der Nachfrage {entwurf.ki ? '(KI-Vorschlag, bitte prüfen)' : '(feste Vorlage)'}</span>
          {entwurf.hinweis && <span className="text-[11.5px] text-slate-600">{entwurf.hinweis}</span>}
          <input className={FELD + ' w-full'} value={entwurf.betreff} onChange={(e) => setEntwurf({ ...entwurf, betreff: e.target.value })} data-testid="frist-entwurf-betreff" />
          <textarea className="min-h-[150px] w-full border bg-white p-1.5 text-[12.5px]" value={entwurf.text} onChange={(e) => setEntwurf({ ...entwurf, text: e.target.value })} data-testid="frist-entwurf-text" />
          <div className="flex gap-2">
            <button type="button" className={KNOPF} onClick={() => void kopieren()} data-testid="frist-entwurf-kopieren">Kopieren</button>
            <a className={KNOPF + ' inline-flex items-center'} href={`mailto:?subject=${encodeURIComponent(entwurf.betreff)}&body=${encodeURIComponent(entwurf.text)}`} data-testid="frist-entwurf-mail">Im Mailprogramm öffnen</a>
          </div>
          <span className="text-[11.5px] text-slate-600">Es wird nichts automatisch versendet. Bitte prüfen, bei Bedarf ändern und selbst verschicken.</span>
        </div>
      )}
    </div>
  )
}
