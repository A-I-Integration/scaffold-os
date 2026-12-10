'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { gaebAngebotDatei, gaebAusschreibungDatei, type GaebDatei } from '@/lib/gaeb-projekt'

// GAEB-Dateien eines Angebots, das aus einer Ausschreibung entstanden ist: die Angebotsdatei (X84) für die Vergabestelle und die ausgeschriebene Datei.
function lade(d: GaebDatei) {
  const url = URL.createObjectURL(new Blob([d.daten as unknown as BlobPart], { type: d.typ }))
  const a = document.createElement('a'); a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function GaebDateien({ data, klein = false }: { data: any; klein?: boolean }) {
  const [fehler, setFehler] = useState('')
  const [hinweis, setHinweis] = useState('')
  if (!data?.gaeb?.quelle_xml) return null
  const knopf = `inline-flex items-center gap-1 border border-[#b8b8b8] bg-white hover:bg-[#f3f5f7] text-[#1d1d1f] ${klein ? 'h-[24px] px-2 text-[12px]' : 'h-[28px] px-3 text-[12.5px]'}`
  const x84 = () => {
    setFehler(''); setHinweis('')
    try {
      const r = gaebAngebotDatei(data)
      if (r.offen > 0 && !window.confirm(`${r.offen} Position(en) haben noch keinen Preis. Das Angebot ist dann für die Vergabestelle unvollständig. Trotzdem herunterladen?`)) { setHinweis(`${r.offen} Position(en) ohne Preis: bitte in der Tabelle „Preise aus dem Leistungsverzeichnis“ eintragen.`); return }
      lade(r.datei)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Datei konnte nicht erstellt werden.') }
  }
  const x83 = () => { setFehler(''); try { lade(gaebAusschreibungDatei(data)) } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Datei konnte nicht erstellt werden.') } }
  return (
    <div className="space-y-1" data-testid="gaeb-dateien">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={knopf} onClick={x84} data-testid="gaeb-x84"><Download className="h-3.5 w-3.5" /> GAEB-Angebot (X84) herunterladen</button>
        <button type="button" className={knopf} onClick={x83} data-testid="gaeb-x83"><Download className="h-3.5 w-3.5" /> Ausschreibung (X83)</button>
        <span className="text-[11.5px] text-[#86868b]">aus „{String(data.gaeb.dateiname || 'GAEB-Datei')}“</span>
      </div>
      {hinweis && <p className="text-[12px] text-amber-700">{hinweis}</p>}
      {fehler && <p className="text-[12px] text-red-600">{fehler}</p>}
    </div>
  )
}
