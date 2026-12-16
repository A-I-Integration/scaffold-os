'use client'

import { useEffect, useMemo, useState } from 'react'
import { leseZahl } from '@/lib/freies-angebot'
import { useRouter } from 'next/navigation'
import { normalisiereKatalog, type LeistungKatalogEintrag } from '@/lib/leistungskatalog'
import { ZEILEN_ARTEN, MAX_ZEILEN, artAusEinheit, einheitVon, leseZeilen, mengeVon, pruefeZeilen, setzeFehlendeHoehen, summeFlaeche, zeilenAusFassaden, zuAngebotsPositionen, type FassadeFuerListe, type ZeilenArt } from '@/lib/schnellaufmass'

// Aufmaß als Positionsliste im Projekt: Leistung, Maße, Menge – so wie bisher von Hand aufgeschrieben.
// Die Liste liegt im Projekt; „Angebot aus diesen Positionen“ übernimmt Mengen und Einheiten ins Angebot, dort kommen die Preise dazu.
const AKZENT = '#e8590c'
interface Eingabe { text: string; art: ZeilenArt; laenge: string; hoehe: string; hoehe2: string; breite: string; anzahl: string; ep: string }
const leer = (): Eingabe => ({ text: '', art: 'flaeche', laenge: '', hoehe: '', hoehe2: '', breite: '', anzahl: '', ep: '' })
const alsEingabe = (x: ReturnType<typeof leseZeilen>[number]): Eingabe => ({ text: x.text, art: x.art, laenge: alsText(x.laenge), hoehe: alsText(x.hoehe), hoehe2: alsText(x.hoehe2 ?? null), breite: alsText(x.breite ?? null), anzahl: alsText(x.anzahl), ep: alsText(x.ep ?? null) })
const alsText = (n: number | null) => (n === null ? '' : String(n).replace('.', ','))
const de = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const FELD = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 disabled:bg-slate-100'

export default function Schnellaufmass({ projektId, projektName, customerId, gespeichert, darfAngebot, fassaden, onGespeichert }: {
  /** Fassaden aus dem Aufmaß nach Fassaden (z. B. aus einem Plan gelesen): lassen sich als Positionen übernehmen */
  fassaden?: FassadeFuerListe[]
  projektId: string
  projektName: string
  customerId?: string | null
  /** `projects.data.schnellaufmass` */
  gespeichert: unknown
  /** Büro (Chef, Disposition): darf ein Angebot anlegen */
  darfAngebot: boolean
  onGespeichert: (wert: { zeilen: unknown[] }) => void
}) {
  const router = useRouter()
  const [zeilen, setZeilen] = useState<Eingabe[]>(() => {
    const z = leseZeilen(gespeichert).map(alsEingabe)
    return z.length ? z : [leer()]
  })
  const [offen, setOffen] = useState(() => leseZeilen(gespeichert).length > 0)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const sauber = useMemo(() => leseZeilen(zeilen), [zeilen])
  // Leistungskatalog der Firma: eine Auswahl legt eine Zeile mit Leistung, passender Art und Preis an
  const [katalog, setKatalog] = useState<LeistungKatalogEintrag[]>([])
  useEffect(() => {
    let aktuell = true
    fetch('/api/leistungskatalog', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j?.success) setKatalog(normalisiereKatalog(j.eintraege).filter((k) => k.is_active !== false)) }).catch(() => {})
    return () => { aktuell = false }
  }, [])
  const ausKatalog = (id: string) => {
    const k = katalog.find((x) => x.id === id)
    if (!k) return
    setMeldung(null)
    const neu: Eingabe = { ...leer(), text: k.bezeichnung, art: artAusEinheit(k.einheit), ep: alsText(k.preis) }
    // eine leere Zeile am Ende wird gefüllt, sonst kommt eine Zeile dazu
    setZeilen((l) => { const letzte = l[l.length - 1]; const leerLetzte = letzte && !letzte.text.trim() && !letzte.laenge && !letzte.hoehe && !letzte.anzahl; return leerLetzte ? [...l.slice(0, -1), neu] : [...l, neu] })
  }
  const aendern = (i: number, teil: Partial<Eingabe>) => { setMeldung(null); setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...teil } : z))) }

  const speichern = async (): Promise<boolean> => {
    const wert = { zeilen: sauber }
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { schnellaufmass: wert } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Das Aufmaß konnte nicht gespeichert werden.')
    onGespeichert(wert)
    return true
  }
  const nurSpeichern = async () => {
    setLaeuft(true); setMeldung(null)
    try { await speichern(); setMeldung({ ok: true, text: 'Aufmaß gespeichert.' }) }
    catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setLaeuft(false) }
  }
  const angebot = async () => {
    const luecke = pruefeZeilen(sauber)
    if (luecke) { setMeldung({ ok: false, text: luecke }); return }
    setLaeuft(true); setMeldung(null)
    try {
      await speichern()
      const r = await fetch('/api/freie-angebote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projektId, ...(customerId ? { customer_id: customerId } : {}), objekt: projektName, positionen: zuAngebotsPositionen(sauber) }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success || !j.angebot?.id) throw new Error(j.error || 'Das Angebot konnte nicht angelegt werden.')
      router.push(`/freies-angebot/${j.angebot.id}`)
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Das Angebot konnte nicht angelegt werden.' }); setLaeuft(false) }
  }
  const flaeche = summeFlaeche(sauber)
  // Eine Höhe für alle Flächenpositionen ohne Höhe (z. B. nach der Übernahme aus einem Grundriss)
  const [hoeheAlle, setHoeheAlle] = useState('')
  const ohneHoehe = zeilen.filter((z) => (z.art === 'flaeche' || z.art === 'volumen') && z.laenge.trim() !== '' && z.hoehe.trim() === '').length
  const hoeheSetzen = () => {
    const h = leseZahl(hoeheAlle)
    if (h === null || h <= 0 || h > 200) { setMeldung({ ok: false, text: 'Bitte eine Höhe in Metern eintragen, zum Beispiel 9,50.' }); return }
    const r = setzeFehlendeHoehen(leseZeilen(zeilen), h)
    setZeilen(r.zeilen.map(alsEingabe))
    setMeldung({ ok: true, text: `Höhe bei ${r.gesetzt} ${r.gesetzt === 1 ? 'Position' : 'Positionen'} eingetragen. Mit „Aufmaß speichern“ sichern.` })
  }
  const mitLaenge = (fassaden ?? []).filter((f) => f.laengeM !== null && f.laengeM > 0)
  const fassadenHolen = () => {
    const r = zeilenAusFassaden(fassaden ?? [], sauber)
    if (r.neu === 0) { setMeldung({ ok: true, text: 'Alle Fassaden aus dem Aufmaß stehen schon in der Liste.' }); return }
    setZeilen(r.zeilen.map(alsEingabe))
    setMeldung({ ok: true, text: `${r.neu} ${r.neu === 1 ? 'Fassade' : 'Fassaden'} übernommen.${r.ohneHoehe > 0 ? ` Bei ${r.ohneHoehe} fehlt die Höhe, bitte eintragen.` : ''} Mit „Aufmaß speichern“ sichern.` })
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="schnellaufmass">
      <div className="flex flex-wrap items-center gap-3 px-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900">Aufmaß als Positionsliste</h2>
          <p className="text-xs text-slate-600">Leistung und Maße eintragen, die Menge wird gerechnet. Daraus entsteht das Angebot, ohne die Mengen noch einmal zu tippen. Auch für „1 Psch.“. Zwei Höhen (z. B. Giebel) und Kubikmeter gehen auch. Ein Angebot nur nach angefragten Mengen, ohne Aufmaß, geht direkt über „Freies Angebot“.</p>
        </div>
        <button type="button" onClick={() => setOffen(!offen)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" aria-expanded={offen} data-testid="sa-umschalten">{offen ? 'Zuklappen' : sauber.length ? `Öffnen (${sauber.length} ${sauber.length === 1 ? 'Position' : 'Positionen'})` : 'Positionsliste öffnen'}</button>
      </div>
      {offen && (
        <div className="mt-3 space-y-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm text-slate-900">
              <thead><tr className="text-left text-xs text-slate-500"><th className="w-8 px-1 py-1">Pos.</th><th className="px-1 py-1">Leistung</th><th className="w-48 px-1 py-1">Art</th><th className="w-24 px-1 py-1 text-right">Länge m</th><th className="w-24 px-1 py-1 text-right">Höhe m</th><th className="w-24 px-1 py-1 text-right">2. Höhe m</th><th className="w-24 px-1 py-1 text-right">Breite m</th><th className="w-20 px-1 py-1 text-right">Anzahl</th><th className="w-32 px-1 py-1 text-right">Menge</th><th className="w-8" /></tr></thead>
              <tbody>
                {zeilen.map((z, i) => {
                  const m = mengeVon(leseZeilen([{ ...z, text: z.text || '-' }])[0] ?? { text: '', art: z.art, laenge: null, hoehe: null, anzahl: null })
                  const ohneLaenge = z.art === 'stueck' || z.art === 'pauschal'
                  return (
                    <tr key={i} className="border-t border-slate-100 align-top" data-testid="sa-zeile">
                      <td className="px-1 py-1.5 text-slate-500">{i + 1}</td>
                      <td className="px-1 py-1"><input className={FELD} value={z.text} onChange={(e) => aendern(i, { text: e.target.value })} placeholder="z. B. Fassadengerüst Nordseite" aria-label={`Leistung Zeile ${i + 1}`} maxLength={1000} /></td>
                      <td className="px-1 py-1"><select className={FELD} value={z.art} onChange={(e) => aendern(i, { art: e.target.value as ZeilenArt })} aria-label={`Art Zeile ${i + 1}`}>{ZEILEN_ARTEN.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                      <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" disabled={ohneLaenge} value={ohneLaenge ? '' : z.laenge} onChange={(e) => aendern(i, { laenge: e.target.value })} aria-label={`Länge Zeile ${i + 1}`} /></td>
                      <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" disabled={z.art !== 'flaeche' && z.art !== 'volumen'} value={z.art === 'flaeche' || z.art === 'volumen' ? z.hoehe : ''} onChange={(e) => aendern(i, { hoehe: e.target.value })} aria-label={`Höhe Zeile ${i + 1}`} /></td>
                      <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" disabled={z.art !== 'flaeche' && z.art !== 'volumen'} value={z.art === 'flaeche' || z.art === 'volumen' ? z.hoehe2 : ''} onChange={(e) => aendern(i, { hoehe2: e.target.value })} placeholder="optional" aria-label={`2. Höhe Zeile ${i + 1}`} /></td>
                      <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" disabled={z.art !== 'volumen'} value={z.art === 'volumen' ? z.breite : ''} onChange={(e) => aendern(i, { breite: e.target.value })} aria-label={`Breite Zeile ${i + 1}`} /></td>
                      <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" disabled={z.art === 'pauschal'} value={z.art === 'pauschal' ? '' : z.anzahl} onChange={(e) => aendern(i, { anzahl: e.target.value })} placeholder={z.art === 'stueck' ? '' : '1'} aria-label={`Anzahl Zeile ${i + 1}`} /></td>
                      <td className="px-1 py-1.5 text-right tabular-nums" data-testid="sa-menge">{m === null ? <span className="text-slate-400">–</span> : `${de(m)} ${einheitVon(z.art)}`}</td>
                      <td className="px-1 py-1.5 text-right"><button type="button" onClick={() => { setMeldung(null); setZeilen((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [leer()])) }} className="text-xs text-slate-500 underline" aria-label={`Zeile ${i + 1} entfernen`}>×</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-2">
            {katalog.length > 0 && (
              <select className={`${FELD} w-auto max-w-xs`} value="" disabled={zeilen.length >= MAX_ZEILEN} aria-label="Leistung aus dem Katalog hinzufügen" onChange={(e) => { ausKatalog(e.target.value); e.target.value = '' }} data-testid="sa-katalog">
                <option value="">Leistung aus dem Katalog …</option>
                {[...new Set(katalog.map((k) => k.kategorie || 'Sonstiges'))].map((kat) => (
                  <optgroup key={kat} label={kat}>{katalog.filter((k) => (k.kategorie || 'Sonstiges') === kat).map((k) => <option key={k.id} value={k.id}>{k.bezeichnung}{k.einheit ? ` (${k.einheit})` : ''}</option>)}</optgroup>
                ))}
              </select>
            )}
            <button type="button" disabled={zeilen.length >= MAX_ZEILEN} onClick={() => setZeilen((l) => [...l, leer()])} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="sa-neu">Position hinzufügen</button>
            {mitLaenge.length > 0 && <button type="button" onClick={fassadenHolen} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="sa-fassaden">Fassaden aus dem Aufmaß übernehmen ({mitLaenge.length})</button>}
            {ohneHoehe > 0 && <span className="flex items-center gap-1.5 text-xs text-slate-600" data-testid="sa-hoehe-alle">Höhe für {ohneHoehe} {ohneHoehe === 1 ? 'Position' : 'Positionen'} ohne Höhe<input className="h-9 w-20 rounded-md border border-slate-300 bg-white px-2 text-right text-sm text-slate-900" inputMode="decimal" value={hoeheAlle} onChange={(e) => setHoeheAlle(e.target.value)} placeholder="m" aria-label="Höhe für alle Positionen ohne Höhe" /><button type="button" onClick={hoeheSetzen} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">eintragen</button></span>}
            {flaeche > 0 && <span className="text-sm text-slate-700">Fläche gesamt: <b>{de(flaeche)} m²</b></span>}
            <span className="flex-1" />
            <button type="button" onClick={nurSpeichern} disabled={laeuft} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="sa-speichern">Aufmaß speichern</button>
            {darfAngebot && <button type="button" onClick={angebot} disabled={laeuft} className="h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50" style={{ background: AKZENT }} data-testid="sa-angebot">Angebot aus diesen Positionen</button>}
          </div>
          {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`px-2 text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</p>}
        </div>
      )}
    </section>
  )
}
