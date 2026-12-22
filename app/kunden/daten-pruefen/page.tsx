'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { aenderungenJeKunde, pruefeAlle, type Befund, type DatenKunde } from '@/lib/kunden-datenpruefung'

// Kundenstamm prüfen: Vorschläge mit „Übernehmen“, Hinweise mit Link zur Kundenakte.
// Es wird nichts automatisch geändert.

const KNOPF = 'border border-black/20 bg-white px-3 py-1 text-xs hover:bg-black/[0.04] disabled:opacity-50'

export default function KundenDatenPruefenPage() {
  const [kunden, setKunden] = useState<DatenKunde[]>([])
  const [laed, setLaed] = useState(true)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [arbeitet, setArbeitet] = useState(false)

  const laden = useCallback(async () => {
    setLaed(true); setFehler('')
    try {
      const res = await fetch('/api/kunden')
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Kunden konnten nicht geladen werden')
      setKunden((json.kunden ?? []) as DatenKunde[])
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Kunden konnten nicht geladen werden')
    } finally { setLaed(false) }
  }, [])

  useEffect(() => { Promise.resolve().then(laden) }, [laden])

  const befunde = useMemo(() => pruefeAlle(kunden), [kunden])
  const vorschlaege = befunde.filter((b) => b.vorschlag !== undefined)

  const speichere = async (je: Map<string, Record<string, string>>) => {
    setArbeitet(true); setMeldung('')
    let ok = 0; let schlecht = 0
    for (const [id, updates] of je) {
      try {
        const res = await fetch('/api/kunden', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, updates }) })
        const json = await res.json()
        if (json.success) ok++; else schlecht++
      } catch { schlecht++ }
    }
    setArbeitet(false)
    setMeldung(schlecht ? `${ok} Kunde(n) geändert, ${schlecht} konnten nicht gespeichert werden.` : `${ok} Kunde(n) geändert.`)
    await laden()
  }

  const eine = (b: Befund) => speichere(aenderungenJeKunde([b]))
  const alle = () => {
    if (!window.confirm(`${vorschlaege.length} Vorschläge bei ${aenderungenJeKunde(vorschlaege).size} Kunden übernehmen?`)) return
    void speichere(aenderungenJeKunde(vorschlaege))
  }

  return (
    <div className="p-6 max-w-5xl space-y-4" data-testid="daten-pruefen">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold text-[#1d1d1f]">Kundendaten prüfen</h1>
        <Link href="/kunden" className={`${KNOPF} ml-auto inline-flex items-center`}>Zurück zu den Kunden</Link>
      </div>
      <p className="text-xs text-[#6e6e73]">Geprüft wird, ob Telefon, E-Mail und PLZ formal stimmig sind. Ob eine Adresse oder Nummer wirklich existiert, wird nicht geprüft. Geändert wird nur, was du übernimmst.</p>
      {laed && <p className="text-xs text-[#86868b]">Kunden werden geprüft …</p>}
      {fehler && <p className="text-xs text-red-600" data-testid="daten-fehler">{fehler}</p>}
      {meldung && <p className="text-xs text-green-700" data-testid="daten-meldung">{meldung}</p>}
      {!laed && !fehler && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span data-testid="daten-zaehler">{befunde.length === 0 ? 'Keine Auffälligkeiten.' : `${befunde.length} Auffälligkeit(en), davon ${vorschlaege.length} mit Vorschlag.`}</span>
            {vorschlaege.length > 0 && <button type="button" className={KNOPF} disabled={arbeitet} onClick={alle} data-testid="daten-alle">Alle Vorschläge übernehmen</button>}
          </div>
          {befunde.length > 0 && (
            <table className="w-full text-xs bg-white border border-black/10">
              <thead><tr className="text-left bg-black/[0.03]"><th className="px-3 py-2">Kunde</th><th className="px-3 py-2">Feld</th><th className="px-3 py-2">Jetzt</th><th className="px-3 py-2">Vorschlag / Hinweis</th><th className="px-3 py-2" /></tr></thead>
              <tbody className="divide-y divide-black/5">
                {befunde.map((b) => (
                  <tr key={b.id} data-testid="daten-zeile">
                    <td className="px-3 py-2"><Link className="underline" href={`/kunden/${b.kundeId}?tab=kunde`}>{b.kundeName}</Link></td>
                    <td className="px-3 py-2">{b.label}</td>
                    <td className="px-3 py-2 text-[#6e6e73]">{b.aktuell || '(leer)'}</td>
                    <td className="px-3 py-2">{b.vorschlag !== undefined ? <><span className="font-medium">{b.vorschlag}</span> <span className="text-[#86868b]">· {b.grund}</span></> : <span className="text-[#b45309]">{b.grund}</span>}</td>
                    <td className="px-3 py-2 text-right">{b.vorschlag !== undefined && <button type="button" className={KNOPF} disabled={arbeitet} onClick={() => eine(b)} data-testid="daten-uebernehmen">Übernehmen</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}
