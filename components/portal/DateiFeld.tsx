'use client'

import { useRef, useState } from 'react'
import { DATEI_ACCEPT, MAX_DATEI_BYTES } from '@/lib/anfragen'

// Datei-Auswahl für das Kundenportal: große Fläche zum Hineinziehen (Drag and Drop) plus gut sichtbarer Button.
const mb = (n: number) => (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB'

export default function DateiFeld({ dateien, onHinzu, onEntfernen, hinweis, disabled }: { dateien: File[]; onHinzu: (liste: FileList | File[]) => void; onEntfernen: (index: number) => void; hinweis: string; disabled?: boolean }) {
  const eingabe = useRef<HTMLInputElement>(null)
  const [drueber, setDrueber] = useState(false)
  return (
    <div className="text-sm">
      <div className="mb-1">Dateien <span className="text-slate-500">({hinweis})</span></div>
      <div
        data-testid="portal-dropzone"
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDrueber(true) }}
        onDragLeave={() => setDrueber(false)}
        onDrop={(e) => { e.preventDefault(); setDrueber(false); if (!disabled && e.dataTransfer.files?.length) onHinzu(e.dataTransfer.files) }}
        className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${drueber ? 'border-amber-500 bg-amber-50' : 'border-slate-300 bg-white'}`}
      >
        <p className="text-slate-600">Dateien hierher ziehen und loslassen</p>
        <p className="text-xs text-slate-500">oder</p>
        <button type="button" disabled={disabled} onClick={() => eingabe.current?.click()} className="rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-slate-900 disabled:opacity-60" data-testid="portal-dateien-waehlen">Dateien auswählen</button>
        <p className="text-xs text-slate-500">PDF, Bilder, DWG/DXF, TXT · je Datei bis {MAX_DATEI_BYTES / 1024 / 1024} MB</p>
        <input ref={eingabe} type="file" multiple accept={DATEI_ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) onHinzu(e.target.files); e.target.value = '' }} />
      </div>
      {dateien.length > 0 && (
        <ul className="mt-2 space-y-1">{dateien.map((d, i) => (
          <li key={i} className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-1.5"><span className="truncate">{d.name} <span className="text-slate-500">({mb(d.size)})</span></span>
            <button type="button" disabled={disabled} onClick={() => onEntfernen(i)} className="ml-3 text-red-700">Entfernen</button></li>))}</ul>
      )}
    </div>
  )
}
