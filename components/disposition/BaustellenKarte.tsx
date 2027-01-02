'use client'

import { useEffect, useState } from 'react'
import { dienstAktivAusWert } from '@/lib/externe-dienste'
import { KARTE_QUELLE, karteEinbettungUrl, karteGrossUrl, koordinaten, type Koordinaten } from '@/lib/karte'

// ============================================================
// SCAFFOLD OS – Karte zu einer Baustelle (eingebettetes OpenStreetMap). Wird erst beim Aufklappen geladen.
// Hat die Baustelle gespeicherte Koordinaten, werden sie genommen, sonst wird die Adresse einmal gesucht (Adresssuche der App).
// Ist der Dienst „OpenStreetMap“ in den Einstellungen aus, wird weder gesucht noch eine Karte geladen.
// ============================================================

type Zustand = { art: 'laedt' } | { art: 'karte'; k: Koordinaten; genau: boolean } | { art: 'hinweis'; text: string }

export default function BaustellenKarte({ adresse, lat, lng }: { adresse: string | null; lat?: number | string | null; lng?: number | string | null }) {
  const [z, setZ] = useState<Zustand>({ art: 'laedt' })

  useEffect(() => {
    let aktiv = true
    const setze = (n: Zustand) => { if (aktiv) setZ(n) }
    ;(async () => {
      try {
        const firma = await fetch('/api/company').then((r) => r.json()).catch(() => null)
        if (firma?.success && firma.company && !dienstAktivAusWert(firma.company.externe_dienste, 'osm_dienste')) {
          return setze({ art: 'hinweis', text: 'Die OpenStreetMap-Dienste sind ausgeschaltet (Einstellungen → Sicherheit & Daten). Darum wird keine Karte geladen.' })
        }
        const gespeichert = koordinaten(lat, lng)
        if (gespeichert) return setze({ art: 'karte', k: gespeichert, genau: true })
        if (!adresse || !adresse.trim()) return setze({ art: 'hinweis', text: 'Für diese Baustelle ist keine Adresse hinterlegt.' })
        const r = await fetch('/api/cad/geodaten/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: adresse }) }).then((x) => x.json()).catch(() => null)
        if (!r?.success) return setze({ art: 'hinweis', text: r?.error || 'Die Adresse konnte gerade nicht gesucht werden.' })
        const t = Array.isArray(r.treffer) ? r.treffer[0] : null
        const k = t ? koordinaten(t.lat, t.lon) : null
        if (!k) return setze({ art: 'hinweis', text: 'Zu dieser Adresse wurde kein Ort gefunden. Bitte die Adresse prüfen.' })
        setze({ art: 'karte', k, genau: t.genauigkeit === 'haus' })
      } catch {
        setze({ art: 'hinweis', text: 'Die Karte konnte nicht geladen werden.' })
      }
    })()
    return () => { aktiv = false }
  }, [adresse, lat, lng])

  if (z.art === 'laedt') return <p className="mt-2 text-xs text-[#6e6e73]" data-testid="baustellenkarte-laedt">Karte wird geladen …</p>
  if (z.art === 'hinweis') return <p className="mt-2 text-xs text-[#6e6e73]" data-testid="baustellenkarte-hinweis">{z.text}</p>
  return (
    <div className="mt-2" data-testid="baustellenkarte">
      <iframe title={`Karte: ${adresse ?? 'Baustelle'}`} src={karteEinbettungUrl(z.k)} className="w-full h-[260px] rounded-lg border border-black/10" loading="lazy" referrerPolicy="no-referrer" data-testid="baustellenkarte-rahmen" />
      <div className="mt-1 text-[11px] text-[#6e6e73] flex gap-3 flex-wrap">
        <span>{KARTE_QUELLE}</span>
        <a href={karteGrossUrl(z.k)} target="_blank" rel="noopener noreferrer" className="underline" data-testid="baustellenkarte-gross">Große Karte öffnen ↗</a>
        {!z.genau && <span data-testid="baustellenkarte-ungenau">Ungefähre Lage – die Hausnummer wurde nicht gefunden.</span>}
      </div>
    </div>
  )
}
