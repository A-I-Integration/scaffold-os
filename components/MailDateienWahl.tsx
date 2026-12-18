'use client'

import { useId } from 'react'
import { Paperclip, X } from 'lucide-react'
import { pruefeFreieAnhaenge, anhangName, MAX_FREIE_ANHAENGE } from '@/lib/mail-anhaenge'

// Weitere Dateien an eine Mail hängen (beliebiges Format, ausführbare Typen gesperrt). Gemeinsam für die Mail-Fenster der Auftragsbestätigung.
// Die Prüfung ist dieselbe wie in der Kunden-Mail (lib/mail-anhaenge.ts); der Server prüft noch einmal.

export async function dateiAlsBase64(f: File): Promise<string> {
  const bytes = new Uint8Array(await f.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Für den Versand: Name + Base64, oder undefined wenn keine Dateien gewählt sind. */
export async function dateienFuerVersand(dateien: File[]): Promise<{ name: string; content: string }[] | undefined> {
  if (!dateien.length) return undefined
  return Promise.all(dateien.map(async (f) => ({ name: f.name, content: await dateiAlsBase64(f) })))
}

export default function MailDateienWahl({ dateien, onChange, onFehler, disabled }: {
  dateien: File[]
  onChange: (neu: File[]) => void
  /** Text bei unzulässigen Dateien (zu groß, gesperrter Typ …), leer = Fehler weg */
  onFehler: (text: string) => void
  disabled?: boolean
}) {
  const id = useId()
  function waehle(neu: File[]) {
    const alle = [...dateien, ...neu]
    const fehler = pruefeFreieAnhaenge(alle.map((f) => ({ name: f.name, bytes: f.size })))
    if (fehler) { onFehler(fehler); return }
    onFehler(''); onChange(alle)
  }
  return (
    <div className="mt-2" data-testid="mail-dateien-wahl">
      <input id={id} type="file" multiple className="hidden" data-testid="mail-dateien"
        onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) waehle(fs) }} />
      <button type="button" disabled={disabled || dateien.length >= MAX_FREIE_ANHAENGE} onClick={() => document.getElementById(id)?.click()}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="mail-dateien-waehlen">
        <Paperclip className="h-3.5 w-3.5" /> Weitere Dateien anhängen …
      </button>
      {dateien.length > 0 && (
        <ul className="mt-2 space-y-1" data-testid="mail-dateien-liste">
          {dateien.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded bg-black/[0.03] px-2 py-1 text-sm">
              <span className="truncate">{anhangName(f.name)} <span className="text-slate-500">· {f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))} KB` : `${(f.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`}</span></span>
              <button type="button" disabled={disabled} onClick={() => onChange(dateien.filter((_, j) => j !== i))} className="rounded p-0.5 hover:bg-black/10" aria-label="Anhang entfernen"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
