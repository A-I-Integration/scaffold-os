'use client'

import { useState, type DragEvent, type ReactNode } from 'react'
import { dateienAusDrop } from '@/lib/datei-ablage'

// Ablagefläche: Dateien hierher ziehen oder per Klick auswählen. Beides liefert dieselben Dateien an onDateien.
// Die Prüfung (erlaubte Typen, Dubletten, Höchstzahl) macht der Aufrufer mit lib/datei-ablage, damit Drop und Auswahl gleich behandelt werden.
export default function DateiAblage({ accept, mehrere = true, deaktiviert = false, onDateien, children, className = '', testId = 'datei-ablage' }: {
  accept: string
  mehrere?: boolean
  deaktiviert?: boolean
  onDateien: (dateien: File[]) => void
  /** Beschriftung in der Fläche, z. B. „PDFs hierher ziehen oder auswählen“ */
  children: ReactNode
  className?: string
  testId?: string
}) {
  const [ueber, setUeber] = useState(false)
  const drop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault(); setUeber(false)
    if (deaktiviert) return
    const dateien = dateienAusDrop(e.dataTransfer)
    if (dateien.length) onDateien(mehrere ? dateien : dateien.slice(0, 1))
  }
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); if (!deaktiviert) setUeber(true) }}
      onDragLeave={() => setUeber(false)}
      onDrop={drop}
      className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 py-3 text-center text-sm transition ${ueber ? 'border-[#e8590c] bg-[#fdeee5]' : 'border-black/15 bg-white hover:bg-[#fafafa]'} ${deaktiviert ? 'cursor-not-allowed opacity-50' : ''} ${className}`}
      data-testid={testId}
      data-ueber={ueber ? 'ja' : 'nein'}
    >
      {children}
      <input type="file" multiple={mehrere} accept={accept} className="hidden" disabled={deaktiviert} data-testid={`${testId}-eingabe`} onChange={(e) => { const neu = Array.from(e.target.files || []); if (neu.length) onDateien(neu); e.target.value = '' }} />
    </label>
  )
}
