'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { EINHEITEN, EINHEIT_TEXT, preisText, type PreisEinheit } from '@/lib/lieferanten-bestellung'

// ============================================================
// SCAFFOLD OS – Bestellung bestätigen (Lieferant, ohne Login)
// Zeigt die eine Bestellung zum Link: Gerät, Anzahl, Wunschtermin, Lieferadresse, Besteller.
// Der Lieferant bestätigt mit Liefertermin, Gerätenummer und Preis oder lehnt mit Grund ab.
// ============================================================

interface Sicht {
  zustand: 'offen' | 'beantwortet' | 'storniert' | 'abgelaufen'
  bestellung: { geraet: string; menge: number; wunsch_von: string; wunsch_bis: string | null; hinweis: string | null; lieferadresse: string | null }
  besteller: { name: string | null; ort: string | null; telefon: string | null }
  antwort: { status: 'bestaetigt' | 'abgelehnt'; antwort_von: string | null; antwort_am: string | null; liefertermin: string | null; geraete_nr: string | null; preis_netto: number | null; preis_einheit: PreisEinheit | null; antwort_hinweis: string | null } | null
  gueltigBis: string
}
const datum = (d?: string | null) => (d ? new Date(d.length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('de-DE') : '–')
const feld = 'mt-1 block h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-base'

export default function LieferantSeite() {
  const { token } = useParams<{ token: string }>()
  const [sicht, setSicht] = useState<Sicht | null>(null)
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [aendern, setAendern] = useState(false)
  const [form, setForm] = useState({ entscheidung: 'bestaetigt' as 'bestaetigt' | 'abgelehnt', name: '', liefertermin: '', geraete_nr: '', preis: '', einheit: 'woche' as PreisEinheit, hinweis: '' })
  const [sendet, setSendet] = useState(false)
  const [gesendet, setGesendet] = useState(false)

  useEffect(() => {
    fetch(`/api/public/lieferanten-bestellung?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((j) => { if (j.success) { setSicht(j); setForm((f) => ({ ...f, liefertermin: j.antwort?.liefertermin || j.bestellung.wunsch_von })) } else setFehler(j.error || 'Bestellung nicht gefunden.') })
      .catch(() => setFehler('Die Bestellung konnte nicht geladen werden.'))
      .finally(() => setLaedt(false))
  }, [token])

  async function absenden() {
    setFehler(''); setSendet(true)
    try {
      const r = await fetch('/api/public/lieferanten-bestellung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...form }) })
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setSicht(j); setGesendet(true); setAendern(false)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSendet(false)
  }

  if (laedt) return <div className="flex min-h-screen items-center justify-center bg-[#fbfbfd]"><p className="text-sm text-[#86868b]">Lade Bestellung…</p></div>
  if (!sicht) return <div className="flex min-h-screen items-center justify-center bg-[#fbfbfd] px-4"><p className="text-center text-sm text-[#86868b]" role="alert">{fehler}</p></div>

  const b = sicht.bestellung
  const a = sicht.antwort
  const zeigeFormular = sicht.zustand === 'offen' || (sicht.zustand === 'beantwortet' && aendern)
  const zeile = (name: string, wert: React.ReactNode) => <div className="flex flex-wrap justify-between gap-2 border-b border-black/5 py-2 text-sm last:border-0"><span className="text-[#86868b]">{name}</span><span className="text-right font-medium text-[#1d1d1f]">{wert}</span></div>

  return (
    <main className="min-h-screen bg-[#fbfbfd] px-4 py-8" data-testid="lieferant-seite">
      <div className="mx-auto max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#86868b]">Bestellung</p>
        <h1 className="mt-1 text-2xl font-semibold text-[#1d1d1f]">{b.menge} × {b.geraet}</h1>
        <p className="mt-1 text-sm text-[#424245]">Besteller: {sicht.besteller.name || '–'}{sicht.besteller.ort ? `, ${sicht.besteller.ort}` : ''}{sicht.besteller.telefon ? ` · Tel. ${sicht.besteller.telefon}` : ''}</p>

        <section className="mt-5 rounded-2xl border border-black/10 bg-white p-5">
          {zeile('Gewünschte Lieferung', datum(b.wunsch_von))}
          {zeile('Voraussichtlich bis', b.wunsch_bis ? datum(b.wunsch_bis) : 'offen')}
          {zeile('Lieferadresse', b.lieferadresse || 'bitte beim Besteller erfragen')}
          {b.hinweis && zeile('Hinweis', b.hinweis)}
        </section>

        {sicht.zustand === 'storniert' && <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" data-testid="lieferant-storniert">Diese Bestellung wurde vom Besteller storniert. Bitte nicht liefern.</p>}
        {sicht.zustand === 'abgelaufen' && <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Dieser Link ist abgelaufen. Bitte melden Sie sich beim Besteller.</p>}

        {a && sicht.zustand !== 'storniert' && (
          <section className={`mt-5 rounded-2xl border p-5 ${a.status === 'bestaetigt' ? 'border-emerald-300 bg-emerald-50' : 'border-red-200 bg-red-50'}`} data-testid="lieferant-antwort">
            <h2 className="text-base font-semibold text-[#1d1d1f]">{a.status === 'bestaetigt' ? 'Bestätigt' : 'Abgelehnt'}{gesendet ? ' – vielen Dank, Ihre Antwort ist gespeichert.' : ''}</h2>
            <p className="mt-1 text-sm text-[#424245]">von {a.antwort_von || '–'} am {datum(a.antwort_am)}</p>
            {a.status === 'bestaetigt' && <div className="mt-2">
              {zeile('Liefertermin', datum(a.liefertermin))}
              {zeile('Gerätenummer', a.geraete_nr || '–')}
              {zeile('Preis', preisText(a))}
            </div>}
            {a.antwort_hinweis && <p className="mt-2 text-sm text-[#424245]">{a.antwort_hinweis}</p>}
            {sicht.zustand === 'beantwortet' && !aendern && <button type="button" className="mt-3 text-sm font-semibold text-[#e8590c] hover:underline" onClick={() => { setAendern(true); setGesendet(false) }} data-testid="lieferant-aendern">Antwort ändern</button>}
          </section>
        )}

        {zeigeFormular && (
          <form className="mt-5 rounded-2xl border border-black/10 bg-white p-5" onSubmit={(e) => { e.preventDefault(); void absenden() }} data-testid="lieferant-formular">
            <h2 className="text-base font-semibold text-[#1d1d1f]">Ihre Antwort</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['bestaetigt', 'abgelehnt'] as const).map((x) => (
                <button key={x} type="button" onClick={() => setForm({ ...form, entscheidung: x })} aria-pressed={form.entscheidung === x} data-testid={`lieferant-${x}`}
                  className={`h-12 rounded-xl border text-sm font-semibold ${form.entscheidung === x ? (x === 'bestaetigt' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-red-600 bg-red-600 text-white') : 'border-black/15 bg-white text-[#1d1d1f]'}`}>
                  {x === 'bestaetigt' ? 'Bestätigen' : 'Ablehnen'}
                </button>
              ))}
            </div>
            <label className="mt-4 block text-sm font-medium text-[#424245]">Ihr Name *<input className={feld} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} autoComplete="name" data-testid="lieferant-name" /></label>
            {form.entscheidung === 'bestaetigt' && <>
              <label className="mt-3 block text-sm font-medium text-[#424245]">Liefertermin *<input type="date" className={feld} value={form.liefertermin} onChange={(e) => setForm({ ...form, liefertermin: e.target.value })} data-testid="lieferant-termin" /></label>
              <label className="mt-3 block text-sm font-medium text-[#424245]">Gerätenummer<input className={feld} value={form.geraete_nr} onChange={(e) => setForm({ ...form, geraete_nr: e.target.value })} maxLength={80} placeholder="falls schon bekannt" data-testid="lieferant-geraetenr" /></label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="block text-sm font-medium text-[#424245]">Preis netto (€)<input className={feld} inputMode="decimal" value={form.preis} onChange={(e) => setForm({ ...form, preis: e.target.value })} placeholder="z. B. 180,00" data-testid="lieferant-preis" /></label>
                <label className="block text-sm font-medium text-[#424245]">bezogen auf<select className={feld} value={form.einheit} onChange={(e) => setForm({ ...form, einheit: e.target.value as PreisEinheit })} data-testid="lieferant-einheit">{EINHEITEN.map((x) => <option key={x} value={x}>{EINHEIT_TEXT[x]}</option>)}</select></label>
              </div>
            </>}
            <label className="mt-3 block text-sm font-medium text-[#424245]">{form.entscheidung === 'abgelehnt' ? 'Grund *' : 'Hinweis'}<textarea className="mt-1 block min-h-[88px] w-full rounded-xl border border-black/15 bg-white p-3 text-base" value={form.hinweis} onChange={(e) => setForm({ ...form, hinweis: e.target.value })} maxLength={1000} data-testid="lieferant-hinweis" /></label>
            {fehler && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
            <button type="submit" disabled={sendet} className="mt-4 h-12 w-full rounded-xl bg-[#1d1d1f] text-sm font-semibold text-white disabled:opacity-40" data-testid="lieferant-senden">{sendet ? 'Sendet…' : 'Antwort senden'}</button>
          </form>
        )}
        <p className="mt-5 text-center text-xs text-[#86868b]">Link gültig bis {datum(sicht.gueltigBis)}</p>
      </div>
    </main>
  )
}
