'use client'

import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Kundenakte → Weitere Angaben: Zustimmung des Kunden zum PDF-Versand.
// Erlaubt im Rechnungsversand „Nur PDF“ an diesen Kunden (2027, Betrieb bis 800.000 € Vorjahresumsatz), ohne jedes Mal den Haken zu setzen.
// Speichert sofort und unabhängig vom Speichern der übrigen Kundendaten. ZUGFeRD und XRechnung brauchen keine Zustimmung.
// ============================================================

export default function ERechnungZustimmung({ kundeId, inputCls }: { kundeId: string; inputCls: string }) {
  const [datum, setDatum] = useState('')
  const [gespeichert, setGespeichert] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    setLaedt(true)
    fetch(`/api/kunden-erechnung?customer_id=${encodeURIComponent(kundeId)}`).then((r) => r.json()).then((j) => {
      if (a && j?.success) { const d = typeof j.zustimmung_am === 'string' ? j.zustimmung_am : ''; setDatum(d); setGespeichert(d) }
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [kundeId])

  async function speichern(neu: string) {
    setSpeichert(true); setMeldung(null)
    try {
      const res = await fetch('/api/kunden-erechnung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: kundeId, zustimmung_am: neu || null }) })
      const j = await res.json().catch(() => null)
      if (!res.ok || !j?.success) { setMeldung({ art: 'fehler', text: String(j?.error || 'Speichern fehlgeschlagen.') }); return }
      setDatum(neu); setGespeichert(neu)
      setMeldung({ art: 'ok', text: neu ? 'Zustimmung gespeichert.' : 'Zustimmung entfernt.' })
    } catch {
      setMeldung({ art: 'fehler', text: 'Speichern fehlgeschlagen. Bitte erneut versuchen.' })
    } finally { setSpeichert(false) }
  }

  return (
    <div className="sm:col-span-2" data-testid="kunde-erechnung-zustimmung">
      <label className="block text-xs text-[#86868b] mb-1">E-Rechnung: Kunde hat dem Versand als einfache PDF per E-Mail zugestimmt am</label>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} disabled={laedt || speichert} className={inputCls} style={{ maxWidth: 200 }} data-testid="kunde-pdf-zustimmung-datum" />
        <button type="button" onClick={() => speichern(datum)} disabled={laedt || speichert || datum === gespeichert || !datum} className="rounded border border-black/20 px-3 py-1.5 text-xs font-semibold disabled:opacity-50" data-testid="kunde-pdf-zustimmung-speichern">Zustimmung speichern</button>
        {gespeichert && <button type="button" onClick={() => speichern('')} disabled={speichert} className="rounded border border-black/20 px-3 py-1.5 text-xs disabled:opacity-50" data-testid="kunde-pdf-zustimmung-entfernen">Entfernen</button>}
      </div>
      <p className="text-[11px] text-[#86868b] mt-1">Nur nötig für „Nur PDF“. ZUGFeRD und XRechnung gehen immer ohne Zustimmung.</p>
      {meldung && <p className={`text-[11px] mt-1 ${meldung.art === 'ok' ? 'text-green-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : 'status'} data-testid="kunde-pdf-zustimmung-meldung">{meldung.text}</p>}
    </div>
  )
}
