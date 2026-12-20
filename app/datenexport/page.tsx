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

  // Direkter Download: der Browser schreibt das ZIP selbst auf die Platte (auch bei sehr vielen Dateien).
  function laden(key: string) {
    setLaeuft(key); setFehler(null)
    const a = document.createElement('a')
    a.href = `/api/datenexport?bereich=${encodeURIComponent(key)}`
    a.download = ''
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => setLaeuft(null), 4000)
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
          {laeuft === 'alles' ? 'Download startet … (kann bei vielen Dateien dauern)' : 'Alle Daten herunterladen'}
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

        <p className="text-xs text-[#86868b]">Enthalten sind die Tabellen als CSV, die Rechnungen als PDF und alle hochgeladenen Dateien (Fotos, Dokumente, Anhänge). Nicht enthalten: Zugangsschlüssel und Zugriffs-Links sowie PDFs, die die Software nur bei Bedarf aus den Daten erzeugt (z. B. Angebote, Lieferscheine) – deren Daten stehen in den CSV-Dateien. Bei sehr vielen Dateien kann der Download einige Minuten dauern, die Datei erscheint erst, wenn der Browser sie fertig empfangen hat.</p>
      </div>
    </div>
  )
}
