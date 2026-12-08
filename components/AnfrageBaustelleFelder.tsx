'use client'

import type { AnfrageBaustelle } from '@/lib/anfrage-neu'

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'

/** Eingabefelder für die Baustelle einer neuen Anfrage (im Kunden-Formular und im Dialog „Neue Anfrage“). */
export default function AnfrageBaustelleFelder({ wert, onChange }: { wert: AnfrageBaustelle; onChange: (b: AnfrageBaustelle) => void }) {
  const set = (f: keyof AnfrageBaustelle, v: string) => onChange({ ...wert, [f]: v })
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="anfrage-baustelle-felder">
      <input value={wert.name} onChange={e => set('name', e.target.value)} placeholder="Bezeichnung der Baustelle, z. B. Neubau Musterweg 5" className={inputCls} data-testid="anfrage-name" />
      <input value={wert.adresse} onChange={e => set('adresse', e.target.value)} placeholder="Adresse der Baustelle" className={inputCls} data-testid="anfrage-adresse" />
      <textarea value={wert.beschreibung} onChange={e => set('beschreibung', e.target.value)} placeholder="Was wird angefragt? (Gewerk, Fassade, Zeitraum …)" className={inputCls + ' md:col-span-2 min-h-[70px]'} data-testid="anfrage-beschreibung" />
    </div>
  )
}
