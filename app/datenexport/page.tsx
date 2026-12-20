'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { EXPORT_BEREICHE } from '@/lib/datenexport'

// ============================================================
// SCAFFOLD OS – Datenexport (Phase 224)
// Admin lädt die Daten je Bereich oder komplett als ZIP herunter (eine CSV-Datei je Tabelle).
// ============================================================

export default function DatenexportPage() {
  const [laeuft, setLaeuft] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  async function laden(key: string) {
    setLaeuft(key); setFehler(null)
    try {
      const r = await fetch(`/api/datenexport?bereich=${encodeURIComponent(key)}`)
      if (!r.ok) {
        const j = await r.json().catch(() => null)
        throw new Error(j?.error || `Fehler ${r.status}`)
      }
      const blob = await r.blob()
      const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || `scaffold-os-export-${key}.zip`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = name; a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Export fehlgeschlagen')
    } finally {
      setLaeuft(null)
    }
  }

  return (
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1d1d1f]">Datenexport</h1>
          <p className="text-sm text-[#86868b]">Ihre Daten gehören Ihnen. Hier laden Sie sie jederzeit selbst herunter: eine CSV-Datei je Tabelle, in einem ZIP. Excel öffnet die Dateien direkt.</p>
        </div>

        {fehler && <p className="text-sm text-red-600">Fehler: {fehler}</p>}

        <button
          onClick={() => laden('alles')}
          disabled={laeuft !== null}
          className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2"
        >
          <Download className="h-4 w-4" />
          {laeuft === 'alles' ? 'Export läuft … (kann bei vielen Daten dauern)' : 'Alle Daten herunterladen'}
        </button>

        <div className="space-y-3">
          {EXPORT_BEREICHE.map((b) => (
            <div key={b.key} className="bg-[#f5f5f7] rounded-xl px-6 py-4 border border-black/10 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#1d1d1f]">{b.label}</p>
                <p className="text-xs text-[#86868b]">{b.beschreibung}</p>
              </div>
              <button
                onClick={() => laden(b.key)}
                disabled={laeuft !== null}
                className="shrink-0 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm text-[#1d1d1f] hover:border-[#e8590c]/40 disabled:opacity-50"
              >
                {laeuft === b.key ? 'Läuft …' : 'Herunterladen'}
              </button>
            </div>
          ))}
        </div>

        <p className="text-xs text-[#86868b]">Rechnungen sind zusätzlich als PDF enthalten. Nicht enthalten: Zugangsschlüssel und Zugriffs-Links, Fotos und hochgeladene Dateien sowie weitere PDF-Dokumente (z. B. Angebote, Lieferscheine).</p>
      </div>
    </div>
  )
}
