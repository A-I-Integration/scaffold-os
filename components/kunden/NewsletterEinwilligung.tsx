'use client'

import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Kundenakte → Weitere Angaben: Einwilligung in den Newsletter (Datum).
// Ohne vermerkte Einwilligung bekommt der Kunde keinen Newsletter. Meldet sich ein Kunde über den Link ab,
// steht das hier; erneut anmelden geht nur bewusst mit neuer Einwilligung des Kunden.
// Speichert sofort und unabhängig vom Speichern der übrigen Kundendaten.
// ============================================================

export default function NewsletterEinwilligung({ kundeId, inputCls }: { kundeId: string; inputCls: string }) {
  const [datum, setDatum] = useState('')
  const [gespeichert, setGespeichert] = useState('')
  const [abgemeldet, setAbgemeldet] = useState<string | null>(null)
  const [neuAnmelden, setNeuAnmelden] = useState(false)
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    setLaedt(true)
    fetch(`/api/newsletter-einwilligung?customer_id=${encodeURIComponent(kundeId)}`).then((r) => r.json()).then((j) => {
      if (!a || !j?.success) return
      const d = typeof j.einwilligung_am === 'string' ? j.einwilligung_am : ''
      setDatum(d); setGespeichert(d); setAbgemeldet(typeof j.abgemeldet_am === 'string' ? j.abgemeldet_am : null)
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [kundeId])

  async function speichern(neu: string) {
    setSpeichert(true); setMeldung(null)
    try {
      const res = await fetch('/api/newsletter-einwilligung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: kundeId, einwilligung_am: neu || null, wieder_anmelden: neuAnmelden }) })
      const j = await res.json().catch(() => null)
      if (!res.ok || !j?.success) { setMeldung({ art: 'fehler', text: String(j?.error || 'Speichern fehlgeschlagen.') }); return }
      setDatum(neu); setGespeichert(neu); setAbgemeldet(typeof j.abgemeldet_am === 'string' ? j.abgemeldet_am : null); setNeuAnmelden(false)
      setMeldung({ art: 'ok', text: neu ? 'Einwilligung gespeichert.' : 'Einwilligung entfernt.' })
    } catch {
      setMeldung({ art: 'fehler', text: 'Speichern fehlgeschlagen. Bitte erneut versuchen.' })
    } finally { setSpeichert(false) }
  }

  const abgemeldetDe = abgemeldet ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(new Date(abgemeldet)) : ''

  return (
    <div className="sm:col-span-2 border-t border-black/10 pt-3 mt-1" data-testid="kunde-newsletter-einwilligung">
      <label className="block text-xs text-[#86868b] mb-1">Newsletter: Einwilligung des Kunden am</label>
      {abgemeldet && (
        <p className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="kunde-newsletter-abgemeldet">
          Hat sich am {abgemeldetDe} vom Newsletter abgemeldet und bekommt keine Newsletter mehr.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={datum} disabled={laedt || speichert} onChange={(e) => setDatum(e.target.value)} className={`${inputCls} max-w-[12rem]`} data-testid="kunde-newsletter-datum" />
        <button type="button" disabled={laedt || speichert || !datum || datum === gespeichert || (!!abgemeldet && !neuAnmelden)} onClick={() => speichern(datum)}
          className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium disabled:opacity-40" data-testid="kunde-newsletter-speichern">Speichern</button>
        {gespeichert && (
          <button type="button" disabled={laedt || speichert} onClick={() => speichern('')}
            className="rounded-lg border border-black/15 px-3 py-1.5 text-xs disabled:opacity-40" data-testid="kunde-newsletter-entfernen">Entfernen</button>
        )}
      </div>
      {abgemeldet && (
        <label className="mt-2 flex items-start gap-2 text-xs text-[#6e6e73]">
          <input type="checkbox" checked={neuAnmelden} onChange={(e) => setNeuAnmelden(e.target.checked)} className="mt-0.5" data-testid="kunde-newsletter-wieder" />
          <span>Der Kunde hat mir ausdrücklich eine neue Einwilligung gegeben (nur dann wieder anmelden).</span>
        </label>
      )}
      <p className="mt-1 text-[11px] text-[#86868b]">Ohne vermerkte Einwilligung bekommt der Kunde keinen Newsletter. Rechnungen und Angebote sind davon nicht betroffen.</p>
      {meldung && <p className={`mt-1 text-xs ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} data-testid="kunde-newsletter-meldung">{meldung.text}</p>}
    </div>
  )
}
