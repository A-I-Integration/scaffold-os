'use client'

import { EINHEITEN, EINHEIT_TEXT, VARIANTEN, VARIANTE_INFO, type Einheit, type Variante } from '@/lib/auftrag-termin'

// Felder zur Einplanung eines Auftrags im Terminplan (siehe lib/auftrag-termin.ts). Die Dauer ist bei allen Varianten Pflicht.

export interface EinplanungWert { an: boolean; variante: Variante; von: string; von_zeit: string; dauer: string; einheit: Einheit; regie: boolean; sub: string }
export const leereEinplanung = (heute: string): EinplanungWert => ({ an: true, variante: 'fix', von: heute, von_zeit: '', dauer: '', einheit: 'tage', regie: false, sub: '' })

const feld = 'mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm'

export default function EinplanungFelder({ wert, onChange, ohneBaustelle }: { wert: EinplanungWert; onChange: (w: EinplanungWert) => void; ohneBaustelle: boolean }) {
  const set = (t: Partial<EinplanungWert>) => onChange({ ...wert, ...t })
  const info = VARIANTE_INFO[wert.variante]
  return (
    <fieldset className="mb-3 rounded-md border border-slate-200 p-3" data-testid="einplanung">
      <legend className="px-1 text-sm font-semibold">Im Terminplan einplanen</legend>
      {ohneBaustelle ? <p className="text-sm text-slate-600">Zum Einplanen braucht das Angebot eine Baustelle. Bitte oben die Baustelle wählen und speichern.</p> : (
        <>
          <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={wert.an} onChange={(e) => set({ an: e.target.checked })} data-testid="einplanung-an" />Auftrag jetzt im Terminplan eintragen</label>
          {wert.an && (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <label className="block text-sm md:col-span-2">Art des Auftrags
                <select className={feld} value={wert.variante} onChange={(e) => set({ variante: e.target.value as Variante, regie: false })} data-testid="einplanung-variante">
                  {VARIANTEN.map((v) => <option key={v} value={v}>{VARIANTE_INFO[v].label} – {VARIANTE_INFO[v].farbName}</option>)}
                </select>
              </label>
              <label className="block text-sm">{info.datum}<input type="date" className={feld} value={wert.von} onChange={(e) => set({ von: e.target.value })} data-testid="einplanung-datum" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-sm">Dauer (Pflicht)<input inputMode="decimal" className={feld} value={wert.dauer} onChange={(e) => set({ dauer: e.target.value })} placeholder="z. B. 2" data-testid="einplanung-dauer" /></label>
                <label className="block text-sm">Einheit
                  <select className={feld} value={wert.einheit} onChange={(e) => set({ einheit: e.target.value as Einheit })} data-testid="einplanung-einheit">
                    {EINHEITEN.map((x) => <option key={x} value={x}>{EINHEIT_TEXT[x][1]}</option>)}
                  </select>
                </label>
              </div>
              {wert.einheit === 'stunden' && <label className="block text-sm">Uhrzeit (optional)<input type="time" className={feld} value={wert.von_zeit} onChange={(e) => set({ von_zeit: e.target.value })} /></label>}
              {wert.variante === 'umbau' && <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={wert.regie} onChange={(e) => set({ regie: e.target.checked })} data-testid="einplanung-regie" />Regiearbeit (Zeiten festhalten, ohne Berechnung an den Kunden)</label>}
              {wert.variante === 'sub' && <label className="block text-sm md:col-span-2">Leistung / Subunternehmer (z. B. Lieferung, Montage, Demontage)<input className={feld} maxLength={120} value={wert.sub} onChange={(e) => set({ sub: e.target.value })} data-testid="einplanung-sub" /></label>}
              {wert.variante === 'abruf' && <p className="text-xs text-slate-600 md:col-span-2">Auf Abruf: Der Termin ist nur ein voraussichtliches Datum und wird entsprechend im Terminplan markiert.</p>}
            </div>
          )}
        </>
      )}
    </fieldset>
  )
}
