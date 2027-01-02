'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AUFTRAGGEBERARTEN, AUFTRAGGEBERART_LABEL } from '@/lib/kunden-dubletten'
import { AUSSCHLUSS_TEXT, MAX_BATCH, type AusschlussGrund } from '@/lib/newsletter'

// ============================================================
// SCAFFOLD OS – Newsletter an Kunden: Text schreiben, Empfänger wählen, senden, Protokoll.
// Nur Administrator und Disposition. Empfänger sind nur Kunden mit vermerkter Einwilligung (Kundenakte → Weitere Angaben).
// ============================================================

interface Empfaenger { id: string; name: string; email: string | null; auftraggeberart: string | null }
interface Kampagne { id: string; betreff: string; geplant_an: number; created_at: string; gesendet: number; fehler: number; uebersprungen: number }
interface VersandZeile { email: string; status: string; fehler: string | null; created_at: string }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const zeit = (iso: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(new Date(iso))

export default function NewsletterSeite() {
  const [reiter, setReiter] = useState<'neu' | 'protokoll'>('neu')
  return (
    <div className="mx-auto max-w-4xl p-4 md:p-6" data-testid="newsletter-seite">
      <h1 className="text-xl font-bold text-slate-900">Newsletter</h1>
      <p className="text-sm text-slate-500">Nachricht an Kunden, die dem zugestimmt haben. Jede Mail enthält einen Abmeldelink.</p>
      <div className="mt-4 flex gap-2">
        <button className={`${knopf} ${reiter === 'neu' ? 'border-amber-500 bg-amber-50 font-semibold' : ''}`} onClick={() => setReiter('neu')} data-testid="newsletter-reiter-neu">Neuer Newsletter</button>
        <button className={`${knopf} ${reiter === 'protokoll' ? 'border-amber-500 bg-amber-50 font-semibold' : ''}`} onClick={() => setReiter('protokoll')} data-testid="newsletter-reiter-protokoll">Protokoll</button>
      </div>
      {reiter === 'neu' ? <NeuerNewsletter onGesendet={() => setReiter('protokoll')} /> : <Protokoll />}
    </div>
  )
}

function NeuerNewsletter({ onGesendet }: { onGesendet: () => void }) {
  const [betreff, setBetreff] = useState('')
  const [text, setText] = useState('')
  const [empfaenger, setEmpfaenger] = useState<Empfaenger[]>([])
  const [ausgeschlossen, setAusgeschlossen] = useState<Partial<Record<AusschlussGrund, number>>>({})
  const [hinweis, setHinweis] = useState('')
  const [art, setArt] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [testAn, setTestAn] = useState('')
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [bestaetigen, setBestaetigen] = useState(false)
  const [fortschritt, setFortschritt] = useState<{ fertig: number; gesamt: number; gesendet: number; fehler: number; uebersprungen: number } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch('/api/newsletter?empfaenger=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j?.success) { setMeldung({ art: 'fehler', text: j?.error || 'Die Empfänger konnten nicht geladen werden.' }); return }
      setEmpfaenger(j.empfaenger || []); setAusgeschlossen(j.ausgeschlossen || {}); setHinweis(j.hinweis || '')
      setGewaehlt(new Set((j.empfaenger || []).map((e: Empfaenger) => e.id)))
    }).catch(() => setMeldung({ art: 'fehler', text: 'Verbindungsfehler.' }))
  }, [])

  const sichtbar = useMemo(() => empfaenger.filter((e) => !art || e.auftraggeberart === art), [empfaenger, art])
  const ausgewaehlt = useMemo(() => sichtbar.filter((e) => gewaehlt.has(e.id)), [sichtbar, gewaehlt])
  const ausgeschlossenZeilen = (Object.keys(AUSSCHLUSS_TEXT) as AusschlussGrund[]).filter((g) => (ausgeschlossen[g] || 0) > 0)

  function umschalten(id: string) {
    setGewaehlt((alt) => { const n = new Set(alt); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return (await res.json().catch(() => ({}))) as Record<string, any>
  }

  async function testmail() {
    setBusy(true); setMeldung(null)
    try {
      const j = await post({ aktion: 'test', betreff, text, an: testAn })
      setMeldung(j.success ? { art: 'ok', text: `Testmail an ${testAn} ist unterwegs.` } : { art: 'fehler', text: j.error || 'Testmail fehlgeschlagen.' })
    } catch { setMeldung({ art: 'fehler', text: 'Verbindungsfehler.' }) } finally { setBusy(false) }
  }

  async function senden() {
    setBusy(true); setMeldung(null); setBestaetigen(false)
    const ids = ausgewaehlt.map((e) => e.id)
    try {
      const a = await post({ aktion: 'anlegen', betreff, text, customer_ids: ids })
      if (!a.success || !a.kampagne_id) { setMeldung({ art: 'fehler', text: a.error || 'Die Kampagne konnte nicht angelegt werden.' }); return }
      const f = { fertig: 0, gesamt: ids.length, gesendet: 0, fehler: 0, uebersprungen: 0 }
      setFortschritt({ ...f })
      for (let i = 0; i < ids.length; i += MAX_BATCH) {
        const j = await post({ aktion: 'senden', kampagne_id: a.kampagne_id, customer_ids: ids.slice(i, i + MAX_BATCH) })
        if (!j.success) { setMeldung({ art: 'fehler', text: `${j.error || 'Versand abgebrochen.'} Schon gesendete Mails stehen im Protokoll; ein erneuter Versand würde diese Kampagne nicht doppelt senden.` }); return }
        f.fertig += Math.min(MAX_BATCH, ids.length - i); f.gesendet += j.gesendet || 0; f.fehler += j.fehler || 0; f.uebersprungen += j.uebersprungen || 0
        setFortschritt({ ...f })
      }
      setMeldung({ art: f.fehler ? 'fehler' : 'ok', text: `Fertig: ${f.gesendet} gesendet${f.fehler ? `, ${f.fehler} mit Fehler` : ''}${f.uebersprungen ? `, ${f.uebersprungen} übersprungen` : ''}. Details im Protokoll.` })
    } catch { setMeldung({ art: 'fehler', text: 'Verbindungsfehler. Schon gesendete Mails stehen im Protokoll.' }) } finally { setBusy(false) }
  }

  const bereit = betreff.trim().length >= 3 && text.trim().length >= 10 && ausgewaehlt.length > 0

  return (
    <div className="mt-4 space-y-4">
      {hinweis && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="newsletter-migration">{hinweis}</p>}

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <input className={feld} placeholder="Betreff*" value={betreff} onChange={(e) => setBetreff(e.target.value)} maxLength={150} data-testid="newsletter-betreff" />
        <textarea className={feld} rows={9} placeholder="Text* (Leerzeile = neuer Absatz). Abmeldelink und Firmenangaben kommen automatisch darunter." value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} data-testid="newsletter-text" />
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${feld} max-w-xs`} type="email" placeholder="Testmail an (z. B. deine Adresse)" value={testAn} onChange={(e) => setTestAn(e.target.value)} data-testid="newsletter-test-an" />
          <button className={knopf} disabled={busy || !betreff.trim() || !text.trim() || !testAn.trim()} onClick={testmail} data-testid="newsletter-test-senden">Testmail senden</button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Empfänger</h2>
          <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" value={art} onChange={(e) => setArt(e.target.value)} aria-label="Nach Art filtern">
            <option value="">Alle Arten</option>
            {AUFTRAGGEBERARTEN.map((a) => <option key={a} value={a}>{AUFTRAGGEBERART_LABEL[a]}</option>)}
          </select>
        </div>
        <p className="mt-1 text-sm text-slate-600" data-testid="newsletter-zahl">
          {ausgewaehlt.length} von {sichtbar.length} ausgewählt.
          {ausgeschlossenZeilen.length > 0 && <span className="text-slate-400"> Nicht dabei: {ausgeschlossenZeilen.map((g) => `${ausgeschlossen[g]} ${AUSSCHLUSS_TEXT[g]}`).join(', ')}.</span>}
        </p>
        <div className="mt-2 flex gap-2">
          <button className={knopf} onClick={() => setGewaehlt((alt) => new Set([...alt, ...sichtbar.map((e) => e.id)]))}>Alle wählen</button>
          <button className={knopf} onClick={() => setGewaehlt((alt) => { const n = new Set(alt); sichtbar.forEach((e) => n.delete(e.id)); return n })}>Keine</button>
        </div>
        <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200" data-testid="newsletter-empfaenger">
          {sichtbar.length === 0 && <li className="p-4 text-sm text-slate-500">Noch keine Kunden mit vermerkter Einwilligung. Die Einwilligung trägst du in der Kundenakte ein (Weitere Angaben).</li>}
          {sichtbar.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={gewaehlt.has(e.id)} onChange={() => umschalten(e.id)} />
                <span className="font-medium text-slate-900">{e.name}</span>
                <span className="text-slate-400">{e.email}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      {meldung && <p className={`rounded-lg border p-3 text-sm ${meldung.art === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`} data-testid="newsletter-meldung">{meldung.text}</p>}
      {fortschritt && <p className="text-sm text-slate-600" data-testid="newsletter-fortschritt">{fortschritt.fertig} von {fortschritt.gesamt} verarbeitet</p>}

      {!bestaetigen ? (
        <button className={primaer} disabled={busy || !bereit} onClick={() => setBestaetigen(true)} data-testid="newsletter-senden">
          {ausgewaehlt.length > 0 ? `An ${ausgewaehlt.length} Empfänger senden` : 'Empfänger wählen'}
        </button>
      ) : (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3" data-testid="newsletter-bestaetigung">
          <p className="text-sm text-amber-900">Wirklich an {ausgewaehlt.length} Kunden senden? Das lässt sich nicht zurücknehmen.</p>
          <div className="mt-2 flex gap-2">
            <button className={primaer} disabled={busy} onClick={senden} data-testid="newsletter-senden-ja">Ja, jetzt senden</button>
            <button className={knopf} onClick={() => setBestaetigen(false)}>Abbrechen</button>
          </div>
        </div>
      )}
      {fortschritt && !busy && <button className={knopf} onClick={onGesendet}>Zum Protokoll</button>}
    </div>
  )
}

function Protokoll() {
  const [liste, setListe] = useState<Kampagne[]>([])
  const [offen, setOffen] = useState<string | null>(null)
  const [zeilen, setZeilen] = useState<VersandZeile[]>([])
  const [laedt, setLaedt] = useState(true)
  const [hinweis, setHinweis] = useState('')

  const laden = useCallback(async () => {
    try {
      const j = await (await fetch('/api/newsletter?kampagnen=1', { cache: 'no-store' })).json()
      if (j?.success) { setListe(j.kampagnen || []); setHinweis(j.hinweis || '') }
    } catch { /* bleibt leer */ } finally { setLaedt(false) }
  }, [])
  useEffect(() => { laden() }, [laden])

  async function oeffnen(id: string) {
    if (offen === id) { setOffen(null); return }
    setOffen(id); setZeilen([])
    const j = await (await fetch(`/api/newsletter?kampagne_id=${id}`, { cache: 'no-store' })).json().catch(() => null)
    if (j?.success) setZeilen(j.versand || [])
  }

  return (
    <div className="mt-4 space-y-2" data-testid="newsletter-protokoll">
      {hinweis && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{hinweis}</p>}
      {!laedt && liste.length === 0 && !hinweis && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Noch kein Newsletter gesendet.</p>}
      {liste.map((k) => (
        <div key={k.id} className="rounded-lg border border-slate-200 bg-white">
          <button className="w-full p-3 text-left" onClick={() => oeffnen(k.id)}>
            <p className="font-medium text-slate-900">{k.betreff}</p>
            <p className="text-xs text-slate-500">{zeit(k.created_at)} · {k.gesendet} gesendet{k.fehler ? ` · ${k.fehler} Fehler` : ''}{k.uebersprungen ? ` · ${k.uebersprungen} übersprungen` : ''} · geplant {k.geplant_an}</p>
          </button>
          {offen === k.id && (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-auto border-t border-slate-100 text-sm">
              {zeilen.map((z, i) => (
                <li key={i} className="flex justify-between gap-3 px-3 py-1.5">
                  <span className="text-slate-700">{z.email}</span>
                  <span className={z.status === 'gesendet' ? 'text-emerald-700' : z.status === 'fehler' ? 'text-red-700' : 'text-slate-500'}>{z.status}{z.fehler ? `: ${z.fehler}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
