'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import CockpitZugriff from '@/components/CockpitZugriff'
import type { MietVorschlag, OhneRechnung, Cockpit } from '@/lib/monatsabrechnung'

// ============================================================
// SCAFFOLD OS – Monatsabrechnung (Admin + Disposition): welche Rechnungen müssen noch geschrieben werden?
//  1. Miete: Vorschlag „ganzer Monat" je Auftrag, mit OK wird die Rechnung (noch nicht versendet) angelegt.
//  2. Gerüst gestellt, noch keine Rechnung: mit Hinweis, was fehlt, und Knopf „Aufgabe zuweisen".
//  3. Cockpit (nur freigeschaltete Personen): Umsatz des Monats; die Freigabe verwalten Freigeschaltete (bei der Ersteinrichtung jeder Admin).
// ============================================================

interface Daten { monat: string; erster: string; letzter: string; miete: MietVorschlag[]; ohneRechnung: OhneRechnung[]; regieHinweis: string | null; istAdmin: boolean; cockpit?: Cockpit }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const eur = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const de = (d: string) => d.split('-').reverse().join('.')
const monatsName = (m: string) => new Date(m + '-01T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
const plusTag = (iso: string, t: number) => new Date(new Date(iso + 'T12:00:00Z').getTime() + t * 86400000).toISOString().slice(0, 10)

export default function MonatsabrechnungSeite() {
  const [d, setD] = useState<Daten | null>(null)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState<string | null>(null)

  const laden = useCallback(async () => {
    try {
      const j = await (await fetch('/api/monatsabrechnung', { cache: 'no-store' })).json()
      if (!j.success) { setFehler(j.error || 'Die Übersicht konnte nicht geladen werden.'); return }
      setD(j); setFehler('')
    } catch { setFehler('Die Übersicht konnte nicht geladen werden.') }
  }, [])
  useEffect(() => { laden() }, [laden])

  async function anlegen(m: MietVorschlag): Promise<boolean> {
    setLaeuft(m.projectId)
    try {
      const res = await fetchRechnungAnlegen('/api/invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: m.projectId, customer_name: m.kunde || m.name, customer_address: m.adresse || undefined,
          invoice_type: 'standard', positions: m.positionen,
          vorhaltung: { von: m.von, bis: m.bis, stand: m.stand, stichtag: m.stichtag },
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!j.success) { setFehler(`${m.name}: ${j.error || 'Rechnung konnte nicht angelegt werden.'}`); return false }
      setMeldung(`${m.name}: Rechnung ${j.invoice?.invoice_number || ''} angelegt (noch nicht versendet).`)
      return true
    } catch { setFehler(`${m.name}: Rechnung konnte nicht angelegt werden.`); return false }
    finally { setLaeuft(null) }
  }
  async function einzeln(m: MietVorschlag) {
    if (!window.confirm(`Miete ${m.name}: ${de(m.von)} bis ${de(plusTag(m.bis, -1))}, ${eur(m.netto)} netto.\nRechnung jetzt anlegen? (Sie wird nicht versendet.)`)) return
    setFehler(''); setMeldung('')
    await anlegen(m); await laden()
  }
  async function alle() {
    if (!d || d.miete.length === 0) return
    if (!window.confirm(`${d.miete.length} Mietrechnungen über zusammen ${eur(d.miete.reduce((s, x) => s + x.netto, 0))} netto anlegen? Sie werden nicht versendet.`)) return
    setFehler(''); setMeldung('')
    let ok = 0
    for (const m of d.miete) if (await anlegen(m)) ok++
    setMeldung(`${ok} von ${d.miete.length} Mietrechnungen angelegt.`)
    await laden()
  }

  if (!d) return <main className="mx-auto max-w-5xl p-4">{fehler ? <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div> : <p className="text-sm text-slate-500">Lädt …</p>}</main>
  const summeMiete = d.miete.reduce((s, x) => s + x.netto, 0)
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Monatsabrechnung {monatsName(d.monat)}</h1>
        <p className="text-sm text-slate-600">Rechnungen, die bis Monatsende noch geschrieben werden müssen.</p>
      </div>
      {fehler && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div>}
      {meldung && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{meldung}</div>}

      {d.istAdmin && <CockpitZugriff onGeaendert={laden} />}

      {d.cockpit && (
        <section id="cockpit" className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4" data-testid="cockpit">
          <h2 className="mb-3 font-semibold">Umsatz-Cockpit {monatsName(d.monat)} <span className="text-xs font-normal text-slate-500">(netto, nur für freigeschaltete Personen)</span></h2>
          <dl className="grid gap-3 sm:grid-cols-4 text-sm">
            <div><dt className="text-slate-500">Bereits fakturiert</dt><dd className="text-xl font-semibold">{eur(d.cockpit.fakturiert)}</dd><dd className="text-xs text-slate-500">davon Miete {eur(d.cockpit.fakturiertMiete)}</dd></div>
            <div><dt className="text-slate-500">Miete noch fällig</dt><dd className="text-xl font-semibold">{eur(d.cockpit.mieteFaellig)}</dd></div>
            <div><dt className="text-slate-500">Erwarteter Monatsumsatz</dt><dd className="text-xl font-semibold text-emerald-800">{eur(d.cockpit.erwartet)}</dd><dd className="text-xs text-slate-500">fakturiert + fällige Miete</dd></div>
            <div><dt className="text-slate-500">Mögliches Plus</dt><dd className="text-xl font-semibold">{eur(d.cockpit.potenzialOhneRechnung)}</dd><dd className="text-xs text-slate-500">Angebotswert gestellter Gerüste ohne Rechnung</dd></div>
          </dl>
        </section>
      )}

      <section aria-label="Miete" className="rounded-xl border border-slate-200 bg-white p-4" data-testid="miete-abschnitt">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Mietrechnungen ({d.miete.length}){d.miete.length > 0 && ` · ${eur(summeMiete)} netto`}</h2>
          {d.miete.length > 1 && <button type="button" className={primaer} disabled={laeuft !== null} onClick={alle}>Alle anlegen</button>}
        </div>
        {d.miete.length === 0 ? <p className="text-sm text-slate-500">Für diesen Monat ist keine Miete mehr abzurechnen.</p> : (
          <ul className="space-y-2">
            {d.miete.map((m) => (
              <li key={m.projectId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                <div className="min-w-0">
                  <div className="font-medium">{m.name}{m.kunde ? ` · ${m.kunde}` : ''}</div>
                  <div className="text-sm text-slate-600">{de(m.von)} bis {de(plusTag(m.bis, -1))} · {m.intervalle} Intervall{m.intervalle === 1 ? '' : 'e'}</div>
                </div>
                <div className="flex items-center gap-3"><strong>{eur(m.netto)}</strong>
                  <button type="button" className={knopf} disabled={laeuft !== null} onClick={() => einzeln(m)}>{laeuft === m.projectId ? 'Legt an …' : 'OK, Rechnung anlegen'}</button></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Gerüst gestellt" className="rounded-xl border border-slate-200 bg-white p-4" data-testid="ohne-rechnung-abschnitt">
        <h2 className="mb-1 font-semibold">Gerüst gestellt, noch keine Rechnung ({d.ohneRechnung.length})</h2>
        <p className="mb-3 text-xs text-slate-500">Aktive Aufträge mit erreichtem Beginn, zu denen es noch keine Rechnung gibt (reine Mietrechnungen zählen nicht).{d.regieHinweis ? ` ${d.regieHinweis}` : ''}</p>
        {d.ohneRechnung.length === 0 ? <p className="text-sm text-slate-500">Nichts offen.</p> : (
          <ul className="space-y-2">
            {d.ohneRechnung.map((o) => {
              const label = [o.name, o.kunde].filter(Boolean).join(' · ').slice(0, 120)
              const titel = o.fehlt.length ? `Rechnung vorbereiten, es fehlt: ${o.fehlt.join(', ')}` : 'Rechnung schreiben'
              return (
                <li key={o.projectId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                  <div className="min-w-0">
                    <div className="font-medium">{o.name}{o.kunde ? ` · ${o.kunde}` : ''}</div>
                    <div className="text-sm text-slate-600">Beginn {de(o.beginn)}{o.angebotNetto > 0 ? ` · Angebot ${eur(o.angebotNetto)} netto` : ''}</div>
                    <div className={`text-sm ${o.fehlt.length ? 'text-amber-800' : 'text-emerald-800'}`}>{o.fehlt.length ? `Es fehlt: ${o.fehlt.join(', ')}` : 'Alle Angaben vorhanden, Rechnung kann geschrieben werden.'}</div>
                  </div>
                  <Link className={knopf} data-testid="aufgabe-zuweisen" href={`/aufgaben?bezug_art=projekt&bezug_id=${o.projectId}&bezug_label=${encodeURIComponent(label)}&titel=${encodeURIComponent(titel)}`}>Aufgabe zuweisen</Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </main>
  )
}
