'use client'

import { ANFRAGE_DATEI_ENDUNGEN, type AnfrageBaustelle } from '@/lib/anfrage-neu'

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'

/** Eingabefelder für die Baustelle einer neuen Anfrage (im Kunden-Formular und im Dialog „Neue Anfrage“). */
export default function AnfrageBaustelleFelder({ wert, onChange, dateien, onDateien }: { wert: AnfrageBaustelle; onChange: (b: AnfrageBaustelle) => void; dateien?: File[]; onDateien?: (d: File[]) => void }) {
  const set = (f: keyof AnfrageBaustelle, v: string) => onChange({ ...wert, [f]: v })
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="anfrage-baustelle-felder">
      <input value={wert.name} onChange={e => set('name', e.target.value)} placeholder="Bezeichnung der Baustelle, z. B. Neubau Musterweg 5" className={inputCls} data-testid="anfrage-name" />
      <input value={wert.adresse} onChange={e => set('adresse', e.target.value)} placeholder="Adresse der Baustelle" className={inputCls} data-testid="anfrage-adresse" />
      <textarea value={wert.beschreibung} onChange={e => set('beschreibung', e.target.value)} placeholder="Was wird angefragt? (Gewerk, Fassade, Zeitraum …)" className={inputCls + ' md:col-span-2 min-h-[70px]'} data-testid="anfrage-beschreibung" />
      {onDateien && (
        <div className="md:col-span-2 space-y-1" data-testid="anfrage-unterlagen">
          <label className="inline-block cursor-pointer rounded-lg border border-black/10 px-3 py-2 text-sm font-semibold text-[#e8590c] hover:bg-[#fdeee5]">
            + Unterlagen anhängen (PDF, Pläne, Bilder)
            <input type="file" multiple accept={ANFRAGE_DATEI_ENDUNGEN} className="hidden" data-testid="anfrage-dateien" onChange={e => { const neu = Array.from(e.target.files || []); if (neu.length) onDateien([...(dateien || []), ...neu.filter(n => !(dateien || []).some(d => d.name === n.name && d.size === n.size))]); e.target.value = '' }} />
          </label>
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
