'use client'

import { useRef, useState, type ReactNode } from 'react'
import { filtereDateien } from '@/lib/dateien-drop'

// ============================================================
// SCAFFOLD OS – Ablagefläche: Dateien per Drag and Drop auf einen Bereich ziehen.
// Umschließt das bestehende Auswahlfeld (das bleibt unverändert nutzbar). Nur erlaubte Dateien (accept) werden übergeben;
// abgelehnte Namen werden kurz gemeldet. Rein im Browser, nichts wird hier hochgeladen.
// ============================================================

export default function DateiDrop({ onFiles, accept, mehrere = true, disabled = false, children, className = '', testId = 'datei-drop' }: {
  onFiles: (dateien: File[]) => void; accept?: string; mehrere?: boolean; disabled?: boolean; children: ReactNode; className?: string; testId?: string
}) {
  const [drueber, setDrueber] = useState(false)
  const [hinweis, setHinweis] = useState<string | null>(null)
  const zaehler = useRef(0) // dragenter/dragleave feuern auch für Kindelemente

  const nurDateien = (e: React.DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files')

  function ablegen(e: React.DragEvent) {
    if (!nurDateien(e)) return
    e.preventDefault(); zaehler.current = 0; setDrueber(false)
    if (disabled) return
    const alle = Array.from(e.dataTransfer.files || [])
    const { angenommen, abgelehnt } = filtereDateien(alle, accept, mehrere)
    setHinweis(abgelehnt.length ? `Nicht übernommen (falscher Dateityp${!mehrere && angenommen.length ? ' oder mehr als eine Datei' : ''}): ${abgelehnt.join(', ')}` : null)
    if (angenommen.length) onFiles(angenommen.map(i => alle[i]))
  }

  return (
    <div
      data-testid={testId}
      onDragEnter={e => { if (!nurDateien(e) || disabled) return; e.preventDefault(); zaehler.current++; setDrueber(true) }}
      onDragOver={e => { if (!nurDateien(e) || disabled) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
      onDragLeave={e => { if (!nurDateien(e)) return; zaehler.current = Math.max(0, zaehler.current - 1); if (zaehler.current === 0) setDrueber(false) }}
      onDrop={ablegen}
      className={`relative rounded-xl border-2 border-dashed p-3 transition-colors ${drueber ? 'border-[#e8590c] bg-orange-50' : 'border-black/15'} ${className}`}
    >
      {children}
      {drueber && <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-orange-50/90 text-sm font-semibold text-[#e8590c]" data-testid={`${testId}-aktiv`}>Datei hier ablegen</div>}
      {hinweis && <p className="mt-1 text-xs text-red-700" data-testid={`${testId}-hinweis`}>{hinweis}</p>}
      {!hinweis && !drueber && <p className="mt-1 text-[11px] text-[#86868b]">Oder Datei hierher ziehen.</p>}
    </div>
  )
}
