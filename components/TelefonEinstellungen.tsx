'use client'

import { useState, type ReactNode } from 'react'
import { FESTE_REGELN, MENUE, NOTRUF_ANSAGE, STIMMEN, WOCHENTAGE, ansageFuer, baueAnweisung, pruefeRegeln, type MenueArt, type Menuepunkt, type Nummern, type Regeln } from '@/lib/telefon-regeln'

// SCAFFOLD OS – Telefon: Einstellungen in Reitern (nur Admin). Ein gemeinsamer Stand, ein Speichern-Knopf.
const FELD = 'mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm font-normal'
const HILFE = 'block text-xs font-normal text-[#86868b]'
const REITER = [['nummern', 'Nummern'], ['texte', 'Texte'], ['stimme', 'Stimme'], ['ablauf', 'Ablauf'], ['team', 'Team']] as const
const ANSCHLUSS = [
  { nr: 'handy', anbieter: 'handy_anbieter', titel: 'Handynummer', beispiel: '0170 …' },
  { nr: 'festnetz', anbieter: 'festnetz_anbieter', titel: 'Festnetznummer', beispiel: '02564 …' },
] as const

interface Props {
  start: Regeln; firma: string; sendet: boolean; speichern: (r: Regeln) => Promise<boolean>
  personen: { id: string; name: string }[]; rueckrufAn: string; setzeRueckrufAn: (id: string) => void
  probe: ReactNode
}

export default function TelefonEinstellungen({ start, firma, sendet, speichern, personen, rueckrufAn, setzeRueckrufAn, probe }: Props) {
  const [r, setR] = useState<Regeln>(start)
  const [reiter, setReiter] = useState<(typeof REITER)[number][0]>('nummern')
  const [meldung, setMeldung] = useState('')
  const [ton, setTon] = useState('')
  const [tonLaedt, setTonLaedt] = useState(false)
  const [tonFehler, setTonFehler] = useState('')
  const hoeren = async () => {
    setTonLaedt(true); setTonFehler(''); setTon('')
    try {
      const res = await fetch('/api/telefon/stimme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regeln: r }) })
      const j = await res.json()
      if (j.success) setTon(`data:audio/mpeg;base64,${j.audio}`)
      else setTonFehler(j.error || 'Die Hörprobe ist fehlgeschlagen.')
    } catch { setTonFehler('Keine Verbindung zum Server.') } finally { setTonLaedt(false) }
  }
  const setze = <K extends keyof Regeln>(k: K, v: Regeln[K]) => { setTon(''); setTonFehler(''); setMeldung(''); setR((alt) => ({ ...alt, [k]: v })) }
  const nummer = (k: keyof Nummern, v: string) => setze('nummern', { ...r.nummern, [k]: v })
  const punkt = (art: MenueArt, k: keyof Menuepunkt, v: string) => setze('menue', { ...r.menue, [art]: { ...r.menue[art], [k]: v } })
  const ab = async () => {
    const p = pruefeRegeln(r)
    if ('fehler' in p) { setMeldung(p.fehler); return }
    setMeldung((await speichern(p.wert)) ? 'Gespeichert.' : 'Nicht gespeichert. Die Meldung steht oben auf der Seite.')
  }

  return (
    <section className="rounded-xl border border-black/10 bg-white p-4 text-sm space-y-3" data-testid="telefon-einstellungen">
      <h2 className="font-semibold">Einstellungen</h2>
      <div className="flex flex-wrap gap-2" role="tablist">
        {REITER.map(([wert, label]) => (
          <button key={wert} type="button" role="tab" aria-selected={reiter === wert} onClick={() => setReiter(wert)} data-testid={`telefon-reiter-${wert}`}
            className={`rounded-xl px-3 py-2 font-semibold ${reiter === wert ? 'bg-[#1d1d1f] text-white' : 'border border-black/15 bg-white'}`}>{label}</button>
        ))}
      </div>

      {reiter === 'nummern' && (
        <div className="space-y-3">
          <p className="text-amber-900">Noch nicht angebunden: Die Nummern werden nur gespeichert. Bitte noch keine Rufumleitung einrichten.</p>
          {ANSCHLUSS.map((a) => (
            <fieldset key={a.nr} className="space-y-2">
              <legend className="font-semibold">{a.titel}</legend>
              <input className={FELD} type="tel" aria-label={a.titel} placeholder={a.beispiel} value={r.nummern[a.nr]} onChange={(e) => nummer(a.nr, e.target.value)} data-testid={`telefon-nummer-${a.nr}`} />
              <input className={FELD} aria-label={`Anbieter ${a.titel}`} placeholder="Anbieter, z. B. Telekom" value={r.nummern[a.anbieter]} onChange={(e) => nummer(a.anbieter, e.target.value)} />
            </fieldset>
          ))}
          <label className="block font-semibold">KI geht dran nach (Sekunden)
            <input type="number" min={5} max={60} className={`${FELD} !w-32`} value={r.klingeln_sek} onChange={(e) => setze('klingeln_sek', Number(e.target.value))} />
            <span className={HILFE}>Merkwert. Die Rufumleitung selbst wird beim Anbieter eingestellt; im Mobilfunk sind dort oft höchstens 30 Sekunden möglich.</span>
          </label>
        </div>
      )}

      {reiter === 'texte' && (
        <div className="space-y-3">
          <label className="block font-semibold">Begrüßung
            <textarea className={FELD} rows={2} value={r.begruessung} onChange={(e) => setze('begruessung', e.target.value)} data-testid="regel-begruessung" />
            <span className={HILFE}>{'{firma}'} wird durch den Firmennamen ersetzt.</span>
          </label>
          <label className="block font-semibold">Datenschutz-Ansage
            <textarea className={FELD} rows={3} value={r.datenschutz} onChange={(e) => setze('datenschutz', e.target.value)} data-testid="regel-datenschutz" />
            <span className={HILFE}>Bitte rechtlich prüfen lassen. Ob wirklich kein Ton gespeichert wird, ist mit dem Telefondienst zu prüfen.</span>
          </label>
          <div>
            <p className="font-semibold">Das hört der Anrufer</p>
            <p className="mt-1 rounded-lg bg-[#fafafa] p-3" data-testid="telefon-ansage">{ansageFuer(r, firma)}</p>
          </div>
          <label className="block font-semibold">Hinweise an die KI (optional)
            <textarea className={FELD} rows={3} placeholder="z. B. Wir arbeiten im Umkreis von 50 km." value={r.zusatz} onChange={(e) => setze('zusatz', e.target.value)} />
          </label>
          <details>
            <summary className="cursor-pointer font-semibold">Feste Regeln und Anweisung an die KI</summary>
            <ul className="mt-2 list-disc pl-5 text-[#424245]">{FESTE_REGELN.map((x) => <li key={x}>{x}</li>)}</ul>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#fafafa] p-3 text-xs" data-testid="regel-vorschau">{baueAnweisung(r, firma, new Date())}</pre>
          </details>
        </div>
      )}

      {reiter === 'stimme' && (
        <div className="space-y-3">
          <fieldset>
            <legend className="font-semibold">Stimme der KI</legend>
            {STIMMEN.map((s) => (
              <label key={s.id} className="mt-2 flex items-center gap-2 rounded-xl border border-black/10 p-3">
                <input type="radio" name="telefon-stimme" checked={r.stimme === s.id} onChange={() => setze('stimme', s.id)} data-testid={`telefon-stimme-${s.name}`} />
                <span className="font-semibold">{s.name}</span><span className="text-[#86868b]">{s.art}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" disabled={tonLaedt} onClick={() => void hoeren()} className="rounded-xl border border-black/15 bg-white px-4 py-2.5 font-semibold disabled:opacity-50" data-testid="telefon-anhoeren">{tonLaedt ? 'Wird erzeugt …' : 'Ansage anhören'}</button>
          {ton && <audio controls autoPlay src={ton} className="w-full" data-testid="telefon-ton" />}
          {tonFehler && <p role="alert" className="text-red-700">{tonFehler}</p>}
          <p className={HILFE}>Gesprochen wird die Ansage aus dem Reiter „Texte“ und „Ablauf“, auch wenn noch nicht gespeichert ist. Jede Hörprobe kostet etwas auf dem KI-Konto. Die Wahl gilt erst nach „Einstellungen speichern“.</p>
        </div>
      )}

      {reiter === 'ablauf' && (
        <div className="space-y-2">
          {MENUE.map((p) => (
            <details key={p.art} name="telefon-taste" className="rounded-xl border border-black/10 p-3" data-testid={`telefon-taste-${p.taste}`}>
              <summary className="cursor-pointer font-semibold">{p.taste} · {p.titel}</summary>
              <label className="mt-2 block font-semibold">Ansage: „Für … drücken Sie die {p.taste}“
                <input className={FELD} value={r.menue[p.art].ansage} onChange={(e) => punkt(p.art, 'ansage', e.target.value)} />
              </label>
              <label className="mt-2 block font-semibold">Das fragt die KI
                <textarea className={FELD} rows={2} value={r.menue[p.art].fragen} onChange={(e) => punkt(p.art, 'fragen', e.target.value)} />
              </label>
              <p className="mt-2"><span className="font-semibold">Danach passiert:</span> {p.danach}</p>
            </details>
          ))}
          <details name="telefon-taste" className="rounded-xl border border-red-200 p-3" data-testid="telefon-taste-0">
            <summary className="cursor-pointer font-semibold">0 · Notfall</summary>
            <p className="mt-2">„{NOTRUF_ANSAGE}“</p>
            <p className="mt-2"><span className="font-semibold">Danach passiert:</span> Rückrufaufgabe mit NOTFALL. {r.notfall_nummer ? `Die KI soll an ${r.notfall_nummer} weiterleiten (erst mit Telefonanbindung).` : 'Ohne Notfallnummer (Reiter „Team“) wird nicht weitergeleitet.'}</p>
          </details>
        </div>
      )}

      {reiter === 'team' && (
        <div className="space-y-3">
          <label className="block font-semibold">Rückrufe gehen an
            <select className={FELD} value={rueckrufAn} disabled={sendet} onChange={(e) => setzeRueckrufAn(e.target.value)} data-testid="telefon-rueckruf-an">
              <option value="">Niemand (Aufgabe ohne Zuständigen)</option>
              {personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <span className={HILFE}>Wird sofort gespeichert.</span>
          </label>
          <fieldset>
            <legend className="font-semibold">Bürozeiten</legend>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {WOCHENTAGE.map((t, i) => (
                <label key={t} className="flex items-center gap-1">
                  <input type="checkbox" checked={r.tage.includes(i)} onChange={(e) => setze('tage', e.target.checked ? [...r.tage, i].sort() : r.tage.filter((x) => x !== i))} />{t}
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input type="time" aria-label="Bürozeit von" className={`${FELD} !w-32`} value={r.von} onChange={(e) => setze('von', e.target.value)} />
              <span>bis</span>
              <input type="time" aria-label="Bürozeit bis" className={`${FELD} !w-32`} value={r.bis} onChange={(e) => setze('bis', e.target.value)} />
            </div>
          </fieldset>
          <label className="block font-semibold">Notfallnummer
            <input className={FELD} type="tel" placeholder="Bereitschaftshandy, nicht die umgeleitete Nummer" value={r.notfall_nummer} onChange={(e) => setze('notfall_nummer', e.target.value)} data-testid="regel-notfall" />
          </label>
        </div>
      )}

      <button type="button" disabled={sendet} onClick={() => void ab()} className="rounded-xl bg-[#e8590c] px-4 py-2.5 font-semibold text-white disabled:opacity-50" data-testid="regel-speichern">Einstellungen speichern</button>
      {meldung && <p role="status">{meldung}</p>}
      {reiter === 'ablauf' && probe}
    </section>
  )
}
