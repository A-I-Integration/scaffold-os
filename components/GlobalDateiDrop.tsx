'use client'

import { useEffect } from 'react'
import { filtereDateien } from '@/lib/dateien-drop'
import { waehleDropZiel, type BereichLike } from '@/lib/datei-drop-ziel'

// ============================================================
// SCAFFOLD OS – Dateien überall per Drag and Drop ablegen
// Jedes Dateifeld der App nimmt Dateien an, die über den Bereich mit dem Feld gezogen und losgelassen werden.
// Das normale Auswahlfeld bleibt unverändert. Bereiche mit eigener Ablagefläche (DateiDrop) bleiben, wie sie sind.
// Erlaubte Dateitypen (accept) und „mehrere Dateien“ werden vom Feld übernommen; was nicht passt, wird kurz gemeldet.
// Rein im Browser: Die Datei wird ins Feld gesetzt, als hätte sie jemand ausgewählt.
// ============================================================

const RAHMEN = '2px dashed #e8590c'

export default function GlobalDateiDrop() {
  useEffect(() => {
    let aktiv: HTMLElement | null = null
    let vorher: { outline: string; offset: string } | null = null

    const aufraeumen = () => {
      if (aktiv && vorher) { aktiv.style.outline = vorher.outline; aktiv.style.outlineOffset = vorher.offset }
      aktiv = null; vorher = null
    }
    const markiere = (zone: HTMLElement) => {
      if (aktiv === zone) return
      aufraeumen()
      aktiv = zone; vorher = { outline: zone.style.outline, offset: zone.style.outlineOffset }
      zone.style.outline = RAHMEN; zone.style.outlineOffset = '2px'
    }
    const hinweis = (text: string) => {
      const d = document.createElement('div')
      d.setAttribute('role', 'status'); d.setAttribute('data-testid', 'datei-drop-hinweis')
      d.textContent = text
      d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#1d1d1f;color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;max-width:90vw'
      document.body.appendChild(d)
      setTimeout(() => d.remove(), 4500)
    }
    const nurDateien = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files')
    const ziel = (e: DragEvent) => waehleDropZiel<HTMLInputElement, HTMLElement & BereichLike<HTMLInputElement>>(e.target instanceof HTMLElement ? (e.target as HTMLElement & BereichLike<HTMLInputElement>) : null)

    const ueber = (e: DragEvent) => {
      if (!nurDateien(e) || e.defaultPrevented) return // Bereiche mit eigener Ablagefläche kümmern sich selbst
      const z = ziel(e)
      if (!z) { aufraeumen(); return }
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      markiere(z.zone)
    }
    const ablegen = (e: DragEvent) => {
      if (!nurDateien(e) || e.defaultPrevented) { aufraeumen(); return }
      const z = ziel(e)
      aufraeumen()
      if (!z) return
      e.preventDefault()
      const alle = Array.from(e.dataTransfer?.files || [])
      const feld = z.feld
      const { angenommen, abgelehnt } = filtereDateien(alle, feld.accept, feld.multiple)
      if (abgelehnt.length) hinweis(`Nicht übernommen (passt nicht zum Feld): ${abgelehnt.join(', ')}`)
      if (!angenommen.length) return
      const dt = new DataTransfer()
      angenommen.forEach((i) => dt.items.add(alle[i]))
      feld.files = dt.files
      feld.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const verlassen = (e: DragEvent) => { if (!e.relatedTarget) aufraeumen() }

    document.addEventListener('dragover', ueber)
    document.addEventListener('drop', ablegen)
    document.addEventListener('dragleave', verlassen)
    document.addEventListener('dragend', aufraeumen)
    return () => {
      document.removeEventListener('dragover', ueber); document.removeEventListener('drop', ablegen)
      document.removeEventListener('dragleave', verlassen); document.removeEventListener('dragend', aufraeumen)
      aufraeumen()
    }
  }, [])
  return null
}
