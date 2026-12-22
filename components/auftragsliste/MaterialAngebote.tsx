'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ART_LABEL, filtereAngebote, kundenLink, standText, type MaterialAngebotArt, type MaterialAngebotZeile } from '@/lib/material-angebote'
import { FELD, KNOPF, TD_TEXT, TH_L, TH_R, Fehlerzeile } from '@/components/fachtabelle/dicht'

// Liste aller Material-Angebote (Verkauf und Miete) unter „Anfragen & Angebote“. Öffnen führt zum Angebot beim Kunden.
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const dat = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '')

export default function MaterialAngebote() {
  const [zeilen, setZeilen] = useState<MaterialAngebotZeile[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState('')
  const [q, setQ] = useState('')
  const [art, setArt] = useState<MaterialAngebotArt | 'alle'>('alle')
  const [arbeitet, setArbeitet] = useState<string | null>(null)

  const laden = useCallback(async () => {
    try {
      const j = await fetch('/api/material-angebote', { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Die Material-Angebote konnten nicht geladen werden.')
      setZeilen(j.angebote); setFehler('')
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)) } finally { setLaedt(false) }
  }, [])
  useEffect(() => { Promise.resolve().then(laden) }, [laden])

  async function setze(z: MaterialAngebotZeile, aktion: 'versendet' | 'zurueck') {
    setArbeitet(z.id); setFehler('')
    try {
      const j = await fetch('/api/material-angebote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ art: z.art, id: z.id, aktion }) }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Der Stand konnte nicht geändert werden.')
      await laden()
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)) } finally { setArbeitet(null) }
  }

  const sichtbar = filtereAngebote(zeilen, q, art)
  return (
    <section className="px-3 pb-6 text-[12.5px]" data-testid="material-angebote">
      <div className="flex flex-wrap items-center gap-2 border-t border-[#b8b8b8] pt-3 pb-2">
        <h2 className="text-sm font-semibold">Material-Angebote (Verkauf und Miete)</h2>
        <select className={FELD} value={art} onChange={(e) => setArt(e.target.value as MaterialAngebotArt | 'alle')} aria-label="Art" data-testid="ma-art">
          <option value="alle">Alle</option><option value="verkauf">Verkauf</option><option value="miete">Miete</option>
        </select>
        <input className={`${FELD} w-56`} placeholder="Nummer oder Kunde suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Suche" data-testid="ma-suche" />
        <button type="button" className={KNOPF} onClick={() => void laden()} data-testid="ma-neu-laden">Aktualisieren</button>
      </div>
      {fehler && <Fehlerzeile>{fehler}</Fehlerzeile>}
      {laedt ? <p className="py-2 text-[#86868b]">Lädt…</p> : sichtbar.length === 0 ? (
        <p className="py-2 text-[#86868b]" data-testid="ma-leer">Keine Material-Angebote{q || art !== 'alle' ? ' zu dieser Auswahl' : ''}.</p>
      ) : (
        <table className="w-full border-collapse" data-testid="ma-tabelle">
          <thead><tr><th className={TH_L}>Nummer</th><th className={TH_L}>Art</th><th className={TH_L}>Kunde</th><th className={TH_L}>Datum</th><th className={TH_R}>Netto</th><th className={TH_L}>Stand</th><th className={TH_L}>Aktion</th></tr></thead>
          <tbody>
            {sichtbar.map((z) => {
              const link = kundenLink(z)
              return (
                <tr key={`${z.art}-${z.id}`} data-testid="ma-zeile">
                  <td className={TD_TEXT}>{z.nummer}</td>
                  <td className={TD_TEXT}>{ART_LABEL[z.art]}</td>
                  <td className={TD_TEXT}>{z.kunde}</td>
                  <td className={TD_TEXT}>{dat(z.datum)}</td>
                  <td className={`${TD_TEXT} text-right tabular-nums`}>{eur(z.netto)}</td>
                  <td className={TD_TEXT} data-testid="ma-stand">{standText(z)}{z.versendetAm && !z.entscheidung ? ` am ${dat(z.versendetAm)}` : ''}</td>
                  <td className={TD_TEXT}>
                    {link && <Link href={link} className="underline mr-3" data-testid="ma-oeffnen">Beim Kunden öffnen</Link>}
                    {!z.versendetAm && <button type="button" className="underline mr-3 disabled:opacity-50" disabled={arbeitet === z.id} onClick={() => void setze(z, 'versendet')} data-testid="ma-versendet">Als versendet eintragen</button>}
                    {z.versendetAm && !z.entscheidung && <button type="button" className="underline disabled:opacity-50" disabled={arbeitet === z.id} onClick={() => void setze(z, 'zurueck')} data-testid="ma-zurueck">Versendet zurücknehmen</button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
