'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { abrechnungsZeilen, rechnungAusZeilen, type AbrechZeile, type FreiePosition } from '@/lib/freies-angebot'

// ============================================================
// SCAFFOLD OS – Abrechnung eines angenommenen freien Angebots. Feste Positionen sind vorausgewählt; Eventualpositionen (zum Beispiel
// die Miete nach der Grundstandzeit) werden erst berechnet, wenn die tatsächliche Menge (Mietzeit) eingetragen ist.
// Danach öffnet sich das Rechnungsformular mit diesen Positionen.
// ============================================================

export interface AbrechnungAngebot {
  id: string
  nummer: string
  ab_nummer?: string | null
  bestellnummer?: string | null
  objekt?: string | null
  project_id?: string | null
  positionen: FreiePosition[]
  customers?: { name: string; street?: string | null; zip?: string | null; city?: string | null } | null
}

const feld = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900'

export default function FreiesAngebotAbrechnung({ angebot, onClose }: { angebot: AbrechnungAngebot; onClose: () => void }) {
  const router = useRouter()
  const [zeilen, setZeilen] = useState<AbrechZeile[]>(() => abrechnungsZeilen(angebot.positionen))
  const [fehler, setFehler] = useState('')
  const setze = (i: number, teil: Partial<AbrechZeile>) => setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...teil } : z)))

  function weiter() {
    const r = rechnungAusZeilen(zeilen)
    if (!r.ok) { setFehler(r.fehler); return }
    const k = angebot.customers
    try {
      sessionStorage.setItem('scaffold_invoice_draft', JSON.stringify({
        customer_name: k?.name || '', customer_address: [k?.street || '', [k?.zip, k?.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
        notes: `Zu Angebot ${angebot.nummer}${angebot.ab_nummer ? `, Auftragsbestätigung ${angebot.ab_nummer}` : ''}${angebot.bestellnummer ? `, Ihre Bestellnummer ${angebot.bestellnummer}` : ''}${angebot.objekt ? `\nObjekt: ${angebot.objekt}` : ''}`,
        positions: r.positionen, project_id: angebot.project_id || null, freies_angebot_id: angebot.id,
      }))
    } catch { setFehler('Der Rechnungsentwurf konnte nicht zwischengespeichert werden.'); return }
    router.push('/rechnungen?neu=1')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Angebot abrechnen" data-testid="fa-abrechnung">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-lg bg-white text-slate-900 shadow-xl">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-semibold">Angebot {angebot.nummer} abrechnen</h2>
          <p className="text-xs text-slate-600">Feste Positionen sind vorausgewählt. Eventualpositionen, zum Beispiel die Miete, trägst du mit der tatsächlichen Menge ein (etwa die Wochen der Mietzeit); sie werden dann angekreuzt.</p>
        </div>
        <div className="space-y-3 overflow-y-auto px-4 py-3">
          {zeilen.map((z, i) => (
            <div key={i} className={`rounded-md border p-3 ${z.eventual ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`} data-testid="fa-abr-zeile">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={z.aktiv} onChange={(e) => setze(i, { aktiv: e.target.checked })} aria-label={`Position ${i + 1} berechnen`} />
                <span className="whitespace-pre-line">{z.eventual && <span className="font-semibold">Eventualposition: </span>}{z.text}</span>
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-xs">{z.eventual ? 'Tatsächliche Menge (z. B. Wochen)' : 'Menge'}<input className={feld} inputMode="decimal" value={z.menge} placeholder={z.eventual ? 'z. B. 6' : ''} onChange={(e) => setze(i, { menge: e.target.value, ...(z.eventual && e.target.value.trim() ? { aktiv: true } : {}) })} data-testid="fa-abr-menge" /></label>
                <label className="text-xs">Einheit<input className={feld} maxLength={20} value={z.einheit} onChange={(e) => setze(i, { einheit: e.target.value })} /></label>
                <label className="text-xs">Einzelpreis netto €<input className={feld} inputMode="decimal" value={z.ep} onChange={(e) => setze(i, { ep: e.target.value })} /></label>
              </div>
            </div>
          ))}
          {fehler && <p className="text-sm font-semibold text-red-700" data-testid="fa-abr-fehler">{fehler}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3">
          <button type="button" className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f]" onClick={weiter} data-testid="fa-abr-weiter">Rechnungsformular öffnen</button>
          <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" onClick={onClose}>Abbrechen</button>
          <span className="text-xs text-slate-500">Steuersatz und Steuerfall wählst du im Rechnungsformular.</span>
        </div>
      </div>
    </div>
  )
}
