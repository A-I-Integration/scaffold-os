'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFuer } from '@/lib/mail-absender-wahl'
import { kategorieLabel, pruefeVollstaendigkeit, type VollstaendigkeitsStatus } from '@/lib/firmen-dokumente'
import { NACHWEIS_TEXT, nachweisStatus, versendbar, vorauswahl } from '@/lib/nachweise-mappe'
import { faelligkeitText } from '@/lib/personal-dokumente'

// ============================================================
// SCAFFOLD OS – Nachweise zu einer Anfrage/Ausschreibung per Mail senden
// Pflicht-Nachweise sind vorangehakt; Abgelaufenes ist gesperrt; was vor dem Abgabetermin abläuft, wird gewarnt.
// ============================================================

interface Dok { id: string; kategorie: string; bezeichnung: string; aussteller: string | null; gueltig_bis: string | null; file_name: string | null }
export interface NachweiseAnfrage { id: string; nummer: string | null; absender_email: string | null; absender_firma: string | null; absender_name: string; baustelle_name: string | null; abgabedatum?: string | null }

const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const eingabe = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const LUECKE: Record<VollstaendigkeitsStatus, string> = { fehlt: 'fehlt', abgelaufen: 'abgelaufen', bald: 'läuft bald ab', gueltig: '' }

export default function NachweiseSendenDialog({ anfrage, onClose, onGesendet }: { anfrage: NachweiseAnfrage; onClose: () => void; onGesendet: (text: string) => void }) {
  const [dokumente, setDokumente] = useState<Dok[] | null>(null)
  const [fehlerLaden, setFehlerLaden] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [to, setTo] = useState(anfrage.absender_email || '')
  const [betreff, setBetreff] = useState(`Nachweise${anfrage.baustelle_name ? ` – ${anfrage.baustelle_name}` : anfrage.nummer ? ` – ${anfrage.nummer}` : ''}`)
  const [nachricht, setNachricht] = useState('Guten Tag,\n\nanbei unsere Nachweise zur Ausschreibung.\n\nMit freundlichen Grüßen')
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState('')
  const [frage, setFrage] = useState('')
  const heute = heuteIso()
  const bezug = anfrage.abgabedatum || null

  useEffect(() => {
    let aktiv = true
    fetch('/api/firmen-dokumente', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktiv) return
      if (!j?.success) { setFehlerLaden(j?.error || 'Dokumente konnten nicht geladen werden.'); return }
      setDokumente(j.dokumente || [])
      setGewaehlt(new Set(vorauswahl(j.dokumente || [], heuteIso(), bezug)))
    }).catch(() => aktiv && setFehlerLaden('Dokumente konnten nicht geladen werden.'))
    return () => { aktiv = false }
  }, [bezug])

  const luecken = useMemo(() => (dokumente ? pruefeVollstaendigkeit(dokumente, heute).filter((c) => c.status === 'fehlt' || c.status === 'abgelaufen') : []), [dokumente, heute])

  function umschalten(id: string) { setGewaehlt((alt) => { const n = new Set(alt); if (n.has(id)) n.delete(id); else n.add(id); return n }) }

  async function senden(bewusst: boolean) {
    setBusy(true); setFehler(''); setFrage('')
    try {
      const res = await fetch('/api/firmen-dokumente/versand', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...gewaehlt], to, betreff, nachricht, anfrage_id: anfrage.id, bewusst, absender_id: absenderFuer('sonstiges') }),
      })
      const j = await res.json().catch(() => ({}))
      if (j.braucht_bestaetigung) { setFrage(j.error); return }
      if (!res.ok || !j.success) { setFehler(j.error || 'Versand fehlgeschlagen'); return }
      onGesendet(`${j.anzahl} Nachweis(e) an ${to} gesendet.`)
      onClose()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Versand fehlgeschlagen') }
    finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" data-testid="nachweise-dialog">
      <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Nachweise senden</h2>
            <p className="text-sm text-slate-500">{[anfrage.nummer, anfrage.absender_firma || anfrage.absender_name].filter(Boolean).join(' · ')}{bezug ? ` · Abgabe ${bezug.split('-').reverse().join('.')}` : ' · kein Abgabetermin eingetragen'}</p>
          </div>
          <button onClick={onClose} className="text-sm text-slate-500 underline">Schließen</button>
        </div>

        {fehlerLaden && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800" data-testid="nachweise-ladefehler">{fehlerLaden}</p>}
        {dokumente && (
          <>
            {luecken.length > 0 && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="nachweise-luecken">
                Es fehlen oder sind abgelaufen: {luecken.map((c) => `${c.label} (${LUECKE[c.status]})`).join(', ')}. <Link href="/unternehmensdokumente" className="underline">Unternehmensdokumente öffnen</Link>
              </p>
            )}
            <ul className="space-y-1.5" data-testid="nachweise-liste">
              {dokumente.length === 0 && <li className="text-sm text-slate-500">Noch keine Unternehmensdokumente eingetragen.</li>}
              {dokumente.map((d) => {
                const s = nachweisStatus(d, heute, bezug)
                const ok = versendbar(s)
                return (
                  <li key={d.id} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${!ok ? 'border-red-200 bg-red-50 text-red-800' : s === 'laeuft_vor_abgabe_ab' ? 'border-amber-200 bg-amber-50' : 'border-slate-200'}`}>
                    <input type="checkbox" className="mt-1" disabled={!ok} checked={gewaehlt.has(d.id)} onChange={() => umschalten(d.id)} data-testid={`nachweis-${d.id}`} aria-label={d.bezeichnung} />
                    <span>
                      <b>{d.bezeichnung}</b> <span className="opacity-70">({kategorieLabel(d.kategorie)})</span> – {faelligkeitText(d.gueltig_bis, heute)}
                      {NACHWEIS_TEXT[s] && <span className="ml-1 font-medium">· {NACHWEIS_TEXT[s]}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <div className="grid gap-3">
          <label className="text-xs text-slate-500">An (E-Mail) *<input className={eingabe} value={to} onChange={(e) => setTo(e.target.value)} data-testid="nachweise-an" /></label>
          <label className="text-xs text-slate-500">Betreff *<input className={eingabe} value={betreff} onChange={(e) => setBetreff(e.target.value)} /></label>
          <label className="text-xs text-slate-500">Text<textarea rows={4} className={eingabe} value={nachricht} onChange={(e) => setNachricht(e.target.value)} /></label>
          <AbsenderWahl zweck="sonstiges" />
        </div>

        {frage && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="nachweise-frage">
            <p>{frage}</p>
            <div className="flex gap-2">
              <button onClick={() => senden(true)} disabled={busy} className="rounded-lg bg-amber-600 px-3 py-1.5 text-white" data-testid="nachweise-trotzdem">Trotzdem senden</button>
              <button onClick={() => setFrage('')} className="rounded-lg border border-amber-400 px-3 py-1.5">Zurück</button>
            </div>
          </div>
        )}
        {fehler && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800" data-testid="nachweise-fehler">{fehler}</p>}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">Es wird erst nach deinem Klick gesendet. {gewaehlt.size} ausgewählt.</p>
          <button onClick={() => senden(false)} disabled={busy || gewaehlt.size === 0 || !to.trim() || !!frage} data-testid="nachweise-senden" className="rounded-xl bg-[#e8590c] px-5 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? 'Sendet …' : 'Senden'}</button>
        </div>
      </div>
    </div>
  )
}
