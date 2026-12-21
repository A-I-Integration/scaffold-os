'use client'

import { useState } from 'react'
import { ANFRAGE_DATEI_ENDUNGEN, type AnfrageBaustelle } from '@/lib/anfrage-neu'
import { dateienAnhaengen } from '@/lib/datei-ablage'
import DateiAblage from '@/components/DateiAblage'
import { adresseBauen, adresseZerlegen, type AdresseTeile } from '@/lib/adresse-teile'
import { OBJEKTARTEN, OBJEKTART_LABEL } from '@/lib/objektart'

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'

/** Eingabefelder für die Baustelle einer neuen Anfrage (im Kunden-Formular und im Dialog „Neue Anfrage“). */
export default function AnfrageBaustelleFelder({ wert, onChange, dateien, onDateien }: { wert: AnfrageBaustelle; onChange: (b: AnfrageBaustelle) => void; dateien?: File[]; onDateien?: (d: File[]) => void }) {
  const set = (f: keyof AnfrageBaustelle, v: string) => onChange({ ...wert, [f]: v })
  const [abgelehnt, setAbgelehnt] = useState<string[]>([])
  // Adresse als PLZ / Ort / Straße eingeben, gespeichert wird weiter ein Text. Ändert sich die Adresse von außen (z. B. Formular geleert), werden die Felder neu gefüllt.
  const [teile, setTeile] = useState<AdresseTeile>(() => adresseZerlegen(wert.adresse))
  if (adresseBauen(teile) !== wert.adresse) setTeile(adresseZerlegen(wert.adresse))
  const setTeil = (f: keyof AdresseTeile, v: string) => { const n = { ...teile, [f]: v }; setTeile(n); onChange({ ...wert, adresse: adresseBauen(n) }) }
  // Drop und Auswahl laufen über denselben Weg: erlaubte Typen, keine Dubletten
  const anhaengen = (neu: File[]) => { if (!onDateien) return; const r = dateienAnhaengen(dateien || [], neu, ANFRAGE_DATEI_ENDUNGEN); setAbgelehnt(r.abgelehnt); onDateien(r.dateien) }
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="anfrage-baustelle-felder">
      <input value={wert.name} onChange={e => set('name', e.target.value)} placeholder="Bezeichnung der Baustelle, z. B. Neubau Musterweg 5" className={inputCls} data-testid="anfrage-name" />
      <div className="grid grid-cols-[6rem_1fr] gap-2 md:col-span-2" data-testid="anfrage-adresse">
        <input value={teile.plz} onChange={e => setTeil('plz', e.target.value)} placeholder="PLZ" inputMode="numeric" autoComplete="postal-code" className={inputCls} data-testid="anfrage-plz" />
        <input value={teile.ort} onChange={e => setTeil('ort', e.target.value)} placeholder="Ort" className={inputCls} data-testid="anfrage-ort" />
        <input value={teile.strasse} onChange={e => setTeil('strasse', e.target.value)} placeholder="Straße und Hausnummer" className={inputCls + ' col-span-2'} data-testid="anfrage-strasse" />
      </div>
      <select value={wert.objektart || ''} onChange={e => set('objektart', e.target.value)} className={inputCls} aria-label="Objektart" data-testid="anfrage-objektart">
        <option value="">Objektart (optional)</option>
        {OBJEKTARTEN.map(o => <option key={o} value={o}>{OBJEKTART_LABEL[o]}</option>)}
      </select>
      <textarea value={wert.beschreibung} onChange={e => set('beschreibung', e.target.value)} placeholder="Was wird angefragt? (Gewerk, Fassade, Zeitraum …)" className={inputCls + ' md:col-span-2 min-h-[70px]'} data-testid="anfrage-beschreibung" />
      {onDateien && (
        <div className="md:col-span-2 space-y-1" data-testid="anfrage-unterlagen">
          <DateiAblage accept={ANFRAGE_DATEI_ENDUNGEN} onDateien={anhaengen} testId="anfrage-dateien">
            <span className="font-semibold text-[#e8590c]">+ Unterlagen anhängen (PDF, Pläne, Bilder)</span>
            <span className="text-xs text-[#86868b]">Dateien hierher ziehen oder klicken und auswählen</span>
          </DateiAblage>
          {abgelehnt.length > 0 && <p role="alert" className="text-xs text-red-700" data-testid="anfrage-dateien-abgelehnt">Nicht angehängt (Typ nicht erlaubt): {abgelehnt.join(', ')}</p>}
          {(dateien || []).length > 0 && (
            <ul className="space-y-1 text-sm">
              {(dateien || []).map((d, i) => (
                <li key={`${d.name}${i}`} className="flex items-center justify-between rounded bg-[#f5f5f7] px-3 py-1.5"><span className="truncate">{d.name} <span className="text-[#86868b]">· {(d.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB</span></span>
                  <button type="button" className="ml-2 shrink-0 text-xs text-red-700 underline" onClick={() => onDateien((dateien || []).filter((_, j) => j !== i))}>Entfernen</button></li>
              ))}
            </ul>
          )}
          <p className="text-xs text-[#86868b]">Die Unterlagen werden mit der Anfrage gespeichert und liegen danach in der Baustelle im Reiter „Dokumente“.</p>
        </div>
      )}
    </div>
  )
}
