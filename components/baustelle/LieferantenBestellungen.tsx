'use client'

import { useCallback, useEffect, useState } from 'react'
import { STATUS_TEXT, preisText, rechnungVorbelegung, type Bestellung, type LinkZustand } from '@/lib/lieferanten-bestellung'

// ============================================================
// SCAFFOLD OS – Fremdgeräte beim Lieferanten bestellen (Reiter „Belege“ der Baustelle)
// Bestellung anlegen, Link für den Lieferanten kopieren, Antwort (Liefertermin, Gerätenummer, Preis) sehen, stornieren.
// Es wird nichts verschickt: der Link wird kopiert und vom Büro selbst weitergegeben.
// ============================================================

type Zeile = Bestellung & { zustand: LinkZustand }
const datum = (d?: string | null) => (d ? new Date(d.length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('de-DE') : '–')
const heute = () => new Date().toISOString().slice(0, 10)
const LEER = { lieferant: '', geraet: '', menge: '1', wunsch_von: heute(), wunsch_bis: '', hinweis: '' }
const feld = 'mt-1 block h-10 w-full rounded-lg border border-black/15 px-3 text-sm'
const FARBE: Record<string, string> = { angefragt: 'bg-amber-100 text-amber-800', bestaetigt: 'bg-green-100 text-green-800', abgelehnt: 'bg-red-100 text-red-800', storniert: 'bg-slate-100 text-slate-600' }

export default function LieferantenBestellungen({ projectId, onRechnungErfassen }: { projectId: string; /** Bestätigte Bestellung: Formular „externe Rechnung“ mit Lieferant und Notiz vorbelegen */ onRechnungErfassen?: (v: { lieferant: string; notiz: string }) => void }) {
  const [liste, setListe] = useState<Zeile[]>([])
  const [laedt, setLaedt] = useState(true)
  const [hinweis, setHinweis] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [offen, setOffen] = useState(false)
  const [form, setForm] = useState(LEER)
  const [busy, setBusy] = useState(false)
  const [kopiert, setKopiert] = useState<string | null>(null)

  const hole = useCallback(async (): Promise<{ liste: Zeile[]; hinweis: string | null }> => {
    const r = await fetch(`/api/lieferanten-bestellungen?project_id=${projectId}`, { cache: 'no-store' })
    const j = await r.json()
    if (!j.success) throw new Error(j.error || 'Die Bestellungen konnten nicht geladen werden.')
    return { liste: j.bestellungen || [], hinweis: j.tabelleFehlt ? j.hinweis : null }
  }, [projectId])
  const zeige = (e: { liste: Zeile[]; hinweis: string | null }) => { setListe(e.liste); setHinweis(e.hinweis) }
  const laden = async () => zeige(await hole())
  useEffect(() => {
    let aktiv = true
    hole().then((e) => { if (aktiv) zeige(e) })
      .catch((e) => { if (aktiv) setFehler(e instanceof Error ? e.message : 'Die Bestellungen konnten nicht geladen werden.') })
      .finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [hole])

  async function anlegen() {
    setFehler(null); setBusy(true)
    try {
      const r = await fetch('/api/lieferanten-bestellungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, ...form }) })
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setForm(LEER); setOffen(false); await laden()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setBusy(false)
  }
  async function aktion(b: Zeile, a: 'stornieren' | 'verlaengern') {
    setFehler(null); setBusy(true)
    try {
      const r = await fetch('/api/lieferanten-bestellungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.id, aktion: a }) })
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      await laden()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setBusy(false)
  }
  async function linkKopieren(b: Zeile) {
    const link = `${window.location.origin}/lieferant/${b.token}`
    try { await navigator.clipboard.writeText(link); setKopiert(b.id); setTimeout(() => setKopiert(null), 2500) }
    catch { setFehler(`Der Link ließ sich nicht kopieren: ${link}`) }
  }

  return (
    <section className="mt-6 rounded-2xl border border-black/10 bg-white" data-testid="lieferanten-bestellungen">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1d1d1f]">Bestellungen beim Lieferanten ({laedt ? '…' : liste.length})</h3>
          <p className="text-[12px] text-[#86868b]">Fremdgeräte wie Bauaufzüge bestellen. Der Lieferant bestätigt über einen Link und trägt Liefertermin, Gerätenummer und Preis selbst ein.</p>
        </div>
        {!hinweis && <button type="button" className="rounded-lg bg-[#e8590c] px-3 py-2 text-xs font-semibold text-white" onClick={() => setOffen((v) => !v)} data-testid="bestellung-neu">{offen ? 'Schließen' : 'Neue Bestellung'}</button>}
      </div>
      {hinweis && <p className="mx-5 mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{hinweis}</p>}
      {fehler && <p role="alert" className="mx-5 mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
      {offen && (
        <form className="grid gap-3 border-t border-black/5 bg-[#fdfaf6] px-5 py-4 sm:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void anlegen() }} data-testid="bestellung-formular">
          <label className="text-[12px] text-black/60 sm:col-span-3">Lieferant *<input className={feld} value={form.lieferant} onChange={(e) => setForm({ ...form, lieferant: e.target.value })} maxLength={200} data-testid="bestellung-lieferant" /></label>
          <label className="text-[12px] text-black/60 sm:col-span-2">Was wird bestellt? *<input className={feld} value={form.geraet} onChange={(e) => setForm({ ...form, geraet: e.target.value })} maxLength={200} placeholder="z. B. Bauaufzug 500 kg" data-testid="bestellung-geraet" /></label>
          <label className="text-[12px] text-black/60">Anzahl<input className={feld} inputMode="numeric" value={form.menge} onChange={(e) => setForm({ ...form, menge: e.target.value })} data-testid="bestellung-menge" /></label>
          <label className="text-[12px] text-black/60 sm:col-span-2">Gewünschte Lieferung *<input type="date" className={feld} value={form.wunsch_von} onChange={(e) => setForm({ ...form, wunsch_von: e.target.value })} data-testid="bestellung-von" /></label>
          <label className="text-[12px] text-black/60 sm:col-span-2">Voraussichtlich bis<input type="date" className={feld} value={form.wunsch_bis} onChange={(e) => setForm({ ...form, wunsch_bis: e.target.value })} data-testid="bestellung-bis" /></label>
          <label className="text-[12px] text-black/60 sm:col-span-6">Hinweis für den Lieferanten<input className={feld} value={form.hinweis} onChange={(e) => setForm({ ...form, hinweis: e.target.value })} maxLength={1000} placeholder="z. B. Aufstellort, Förderhöhe, Ansprechpartner vor Ort" data-testid="bestellung-hinweis" /></label>
          <p className="text-[12px] text-[#86868b] sm:col-span-4">Der Lieferant sieht über den Link nur diese Angaben, die Adresse der Baustelle und euren Firmennamen – keinen Kundennamen und keine Preise.</p>
          <div className="flex items-end justify-end sm:col-span-2"><button type="submit" disabled={busy} className="h-10 rounded-lg bg-[#e8590c] px-4 text-sm font-semibold text-white disabled:opacity-40" data-testid="bestellung-speichern">Bestellung anlegen</button></div>
        </form>
      )}
      {!laedt && liste.length === 0 && !hinweis && <p className="border-t border-black/5 px-5 py-4 text-sm text-[#86868b]">Noch keine Bestellung für diese Baustelle.</p>}
      <ul className="divide-y divide-black/5 border-t border-black/5">
        {liste.map((b) => (
          <li key={b.id} className="px-5 py-3 text-sm" data-testid="bestellung-zeile">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="font-semibold text-[#1d1d1f]">{b.menge} × {b.geraet}</span> <span className="text-[#86868b]">· {b.lieferant}</span>
                <span className="block text-[12px] text-[#86868b]">Wunsch: ab {datum(b.wunsch_von)}{b.wunsch_bis ? ` bis ${datum(b.wunsch_bis)}` : ''}{b.hinweis ? ` · ${b.hinweis}` : ''}</span>
              </div>
              <span className={`rounded px-2 py-0.5 text-xs ${FARBE[b.status]}`} data-testid="bestellung-status">{STATUS_TEXT[b.status]}</span>
            </div>
            {b.status === 'bestaetigt' && <p className="mt-1 text-[13px] text-[#2c6e45]">Liefertermin {datum(b.liefertermin)}{b.geraete_nr ? ` · Gerät ${b.geraete_nr}` : ''} · {preisText(b)} · bestätigt von {b.antwort_von || '–'} am {datum(b.antwort_am)}{b.antwort_hinweis ? ` · ${b.antwort_hinweis}` : ''}</p>}
            {b.status === 'bestaetigt' && onRechnungErfassen && <button type="button" className="mt-1 text-xs font-semibold text-[#e8590c] hover:underline" onClick={() => onRechnungErfassen(rechnungVorbelegung(b))} data-testid="bestellung-rechnung">Rechnung des Lieferanten erfassen</button>}
            {b.status === 'abgelehnt' && <p className="mt-1 text-[13px] text-[#a02626]">Abgelehnt von {b.antwort_von || '–'} am {datum(b.antwort_am)}{b.antwort_hinweis ? `: ${b.antwort_hinweis}` : ''}</p>}
            {b.status !== 'storniert' && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                {b.zustand === 'abgelaufen'
                  ? <><span className="text-[#a02626]">Link abgelaufen</span><button type="button" disabled={busy} className="font-semibold text-[#e8590c] hover:underline" onClick={() => void aktion(b, 'verlaengern')}>Link verlängern</button></>
                  : <button type="button" className="font-semibold text-[#e8590c] hover:underline" onClick={() => void linkKopieren(b)} data-testid="bestellung-link">{kopiert === b.id ? 'Link kopiert' : 'Link für den Lieferanten kopieren'}</button>}
                <span className="text-[#86868b]">gültig bis {datum(b.expires_at)}</span>
                <button type="button" disabled={busy} className="text-red-600 hover:underline" onClick={() => { if (confirm('Bestellung stornieren? Der Lieferant sieht über den Link, dass storniert wurde.')) void aktion(b, 'stornieren') }} data-testid="bestellung-stornieren">Stornieren</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
