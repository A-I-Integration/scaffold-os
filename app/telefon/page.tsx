'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import TelefonRegeln from '@/components/TelefonRegeln'
import { STANDARD_REGELN, type Regeln } from '@/lib/telefon-regeln'
import { ANLIEGEN, ANLIEGEN_LABEL, DRINGLICHKEIT, type Anliegen } from '@/lib/telefon-anruf'

// ============================================================
// SCAFFOLD OS – Reiter „Telefon“: Anrufe, Zuordnung, Rückrufe
// ============================================================

interface Zeile {
  id: string; begonnen_am: string; nummer: string | null; anrufer_name: string | null; firma: string | null
  anliegen: Anliegen; dringlichkeit: string; zusammenfassung: string | null; baustelle_adresse: string | null; wunschtermin: string | null
  status: 'offen' | 'zu_pruefen' | 'erledigt'; zuordnung: string; customer_id: string | null; anfrage_id: string | null; aufgabe_id: string | null
  customers: { name: string | null } | null; projects: { name: string | null; adresse: string | null } | null
}
const FILTER = [['offen', 'Offen'], ['zu_pruefen', 'Zu prüfen'], ['erledigt', 'Erledigt']] as const
const HINWEIS: Record<string, string> = {
  mehrere: 'Die Nummer passt zu mehreren Kunden.',
  aehnlich: 'Ein ähnlicher Kunde ist schon angelegt.',
  unbekannt: 'Die Nummer ist noch keinem Kunden zugeordnet.',
  ohne_nummer: 'Anruf ohne Rufnummer.',
}
const LEER = { nummer: '', name: '', firma: '', anliegen: 'anfrage', dringlichkeit: 'normal', adresse: '', wunschtermin: '', zusammenfassung: '' }
const FELD = 'w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm'
const KNOPF = 'rounded-xl bg-[#e8590c] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'

export default function TelefonSeite() {
  const [anrufe, setAnrufe] = useState<Zeile[]>([])
  const [personen, setPersonen] = useState<{ id: string; name: string }[]>([])
  const [an, setAn] = useState('')
  const [admin, setAdmin] = useState(false)
  const [regeln, setRegeln] = useState<Regeln | null>(null)
  const [firma, setFirma] = useState('')
  const [filter, setFilter] = useState<Zeile['status']>('offen')
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [sendet, setSendet] = useState(false)
  const [test, setTest] = useState(LEER)

  const laden = useCallback(async () => {
    try {
      const j = await (await fetch('/api/telefon', { cache: 'no-store' })).json()
      if (!j.success) { setFehler(j.error || 'Die Anrufe konnten nicht geladen werden.'); return }
      setAnrufe(j.anrufe); setPersonen(j.personen); setAn(j.rueckruf_an); setAdmin(j.admin); setRegeln(j.regeln ?? STANDARD_REGELN); setFirma(j.firma ?? ''); setFehler('')
    } catch { setFehler('Keine Verbindung zum Server.') } finally { setLaedt(false) }
  }, [])
  useEffect(() => { void Promise.resolve().then(laden) }, [laden])

  const sende = async (methode: 'POST' | 'PATCH', body: Record<string, unknown>): Promise<boolean> => {
    setSendet(true); setFehler('')
    try {
      const j = await (await fetch('/api/telefon', { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
      await laden()
      if (!j.success) setFehler(j.error || 'Speichern fehlgeschlagen.')
      return !!j.success
    } catch { setFehler('Keine Verbindung zum Server.'); return false } finally { setSendet(false) }
  }

  const liste = anrufe.filter((a) => a.status === filter)
  const setze = (k: keyof typeof LEER) => (e: { target: { value: string } }) => setTest((t) => ({ ...t, [k]: e.target.value }))

  return (
    <main className="mx-auto max-w-3xl p-4 space-y-4" data-testid="telefon-seite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Telefon</h1>
        <Link href="/kunden/anruf" className="text-sm font-semibold text-[#e8590c]">Anrufer suchen</Link>
      </div>
      {fehler && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
      <div className="flex gap-2">
        {FILTER.map(([wert, label]) => (
          <button key={wert} type="button" aria-pressed={filter === wert} onClick={() => setFilter(wert)} data-testid={`telefon-filter-${wert}`}
            className={`rounded-xl px-3 py-2 text-sm font-semibold ${filter === wert ? 'bg-[#1d1d1f] text-white' : 'border border-black/15 bg-white'}`}>
            {label} ({anrufe.filter((a) => a.status === wert).length})
          </button>
        ))}
      </div>
      {laedt && <p className="text-sm text-[#86868b]">Lade …</p>}
      {!laedt && !fehler && liste.length === 0 && <p className="rounded-xl border border-black/10 bg-white p-4 text-sm">Keine Anrufe in dieser Ansicht.</p>}
      {liste.length > 0 && (
        <ul className="space-y-3">
          {liste.map((a) => (
            <li key={a.id} className={`rounded-xl border bg-white p-4 text-sm space-y-2 ${a.dringlichkeit === 'notfall' ? 'border-red-500' : 'border-black/10'}`} data-testid="telefon-anruf">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{a.dringlichkeit !== 'normal' && <span className="text-red-700">{a.dringlichkeit === 'notfall' ? 'NOTFALL · ' : 'DRINGEND · '}</span>}{a.customers?.name || a.firma || a.anrufer_name || a.nummer || 'Unbekannt'}</span>
                <span className="text-[#86868b]">{new Date(a.begonnen_am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
              <p className="text-[#86868b]">{[ANLIEGEN_LABEL[a.anliegen], a.anrufer_name, a.nummer].filter(Boolean).join(' · ')}</p>
              {a.zusammenfassung && <p className="whitespace-pre-wrap">{a.zusammenfassung}</p>}
              {(a.baustelle_adresse || a.wunschtermin) && <p>{[a.baustelle_adresse && `Baustelle: ${a.baustelle_adresse}`, a.wunschtermin && `Wunschtermin: ${a.wunschtermin}`].filter(Boolean).join(' · ')}</p>}
              {a.projects && <p>Zugeordnete Baustelle: {a.projects.name || a.projects.adresse}</p>}
              {a.status === 'zu_pruefen' && HINWEIS[a.zuordnung] && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{HINWEIS[a.zuordnung]}</p>}
              <div className="flex flex-wrap items-center gap-4">
                {a.customer_id && <Link href={`/kunden/${a.customer_id}?tab=kunde`} className="font-semibold text-[#e8590c]">Kundenakte</Link>}
                {a.anfrage_id && <Link href="/externe-anfragen" className="font-semibold text-[#e8590c]">Anfrage</Link>}
                {a.aufgabe_id && <Link href="/aufgaben" className="font-semibold text-[#e8590c]">Rückrufaufgabe</Link>}
                <button type="button" disabled={sendet} onClick={() => void sende('PATCH', { id: a.id, status: a.status === 'erledigt' ? 'offen' : 'erledigt' })} className="ml-auto rounded-xl border border-black/15 px-3 py-2 font-semibold">
                  {a.status === 'erledigt' ? 'Wieder öffnen' : 'Erledigt'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <>
          <section className="rounded-xl border border-black/10 bg-white p-4 space-y-2">
            <label className="block text-sm font-semibold" htmlFor="rueckruf-an">Rückrufe gehen an</label>
            <select id="rueckruf-an" className={FELD} value={an} disabled={sendet} onChange={(e) => void sende('POST', { aktion: 'einstellung', rueckruf_an: e.target.value })} data-testid="telefon-rueckruf-an">
              <option value="">Niemand (Aufgabe ohne Zuständigen)</option>
              {personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </section>
          {regeln && <TelefonRegeln start={regeln} firma={firma} sendet={sendet} speichern={(r) => sende('POST', { aktion: 'regeln', regeln: r })} />}
          <details className="rounded-xl border border-black/10 bg-white p-4" data-testid="telefon-test">
            <summary className="cursor-pointer text-sm font-semibold">Testanruf erfassen</summary>
            <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); void sende('POST', { aktion: 'testanruf', ...test }).then((ok) => { if (ok) setTest(LEER) }) }}>
              <p className="text-sm text-amber-900">Legt echte Einträge an (Anfrage, Aufgabe, Kunde) und kann eine Benachrichtigungs-Mail an das Büro auslösen.</p>
              <input className={FELD} placeholder="Rufnummer" value={test.nummer} onChange={setze('nummer')} data-testid="test-nummer" />
              <input className={FELD} placeholder="Name" value={test.name} onChange={setze('name')} data-testid="test-name" />
              <input className={FELD} placeholder="Firma" value={test.firma} onChange={setze('firma')} />
              <select className={FELD} aria-label="Anliegen" value={test.anliegen} onChange={setze('anliegen')}>{ANLIEGEN.map((x) => <option key={x} value={x}>{ANLIEGEN_LABEL[x]}</option>)}</select>
              <select className={FELD} aria-label="Dringlichkeit" value={test.dringlichkeit} onChange={setze('dringlichkeit')}>{DRINGLICHKEIT.map((x) => <option key={x} value={x}>{x === 'normal' ? 'Normal' : x === 'dringend' ? 'Dringend' : 'Notfall'}</option>)}</select>
              <input className={FELD} placeholder="Baustellenadresse" value={test.adresse} onChange={setze('adresse')} />
              <input className={FELD} placeholder="Wunschtermin" value={test.wunschtermin} onChange={setze('wunschtermin')} />
              <textarea className={FELD} placeholder="Anliegen in Stichworten" value={test.zusammenfassung} onChange={setze('zusammenfassung')} />
              <button type="submit" className={KNOPF} disabled={sendet} data-testid="test-senden">{sendet ? 'Wird verarbeitet …' : 'Testanruf verarbeiten'}</button>
            </form>
          </details>
        </>
      )}
    </main>
  )
}
