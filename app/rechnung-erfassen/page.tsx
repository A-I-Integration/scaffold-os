'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DICHT, FELD, KNOPF, KNOPF_HAUPT, KNOPF_WARN, LABEL, TD, TH_L, TH_R, ZAHL, ZELLE_IN, Seitenkopf, eur } from '@/components/fachtabelle/dicht'
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import { kundenAnschrift } from '@/lib/land'
import { POSITION_ART_LABEL, POSITION_ARTEN } from '@/lib/rechnung-position'
import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe'
import { baueRechnungBody, einzelpreisVon, gesamtVon, istLeer, leereZeile, pruefeErfassung, summenblock, type ErfassKopf, type ErfassZeile, type RechnungsTyp } from '@/lib/rechnung-erfassung'

// Dichte Rechnungserfassung. Strg+Enter neue Position · Strg+D duplizieren · Strg+Entf löschen · Strg+S Rechnung anlegen · Enter/Pfeile bewegen.
const ENTWURF = 'scaffold_rechnung_erfassen'
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const plus = (iso: string, tage: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + tage); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const zahlText = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

const neuerKopf = (): ErfassKopf => ({ typ: 'standard', projectId: '', customerId: '', kundeName: '', kundeAnschrift: '', rechnungsdatum: heute(), faelligAm: plus(heute(), 14), leistungVon: '', leistungBis: '', steuersatz: 19, geruestNr: '', betreff: '' })

interface KundeOpt { id: string; name: string; street?: string; zip?: string; city?: string; land?: string }
interface ProjektOpt { id: string; name: string; customer_id?: string | null }

const ZAHLFELDER = ['menge', 'basispreis', 'faktorProzent', 'einzelpreis'] as const
type TextFeld = 'einheit' | 'kurztext'
type ZahlFeld = (typeof ZAHLFELDER)[number]

export default function RechnungErfassenSeite() {
  const router = useRouter()
  // Datum und Zeilen-IDs erst nach dem Laden im Browser setzen (sonst weichen Server- und Browser-Ausgabe voneinander ab)
  const [kopf, setKopf] = useState<ErfassKopf>(() => ({ ...neuerKopf(), rechnungsdatum: '', faelligAm: '' }))
  const [zeilen, setZeilen] = useState<ErfassZeile[]>([])
  const [kunden, setKunden] = useState<KundeOpt[]>([])
  const [projekte, setProjekte] = useState<ProjektOpt[]>([])
  const [geladen, setGeladen] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState('')
  const wurzel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let kopfStart = neuerKopf()
    let zeilenStart: ErfassZeile[] = [leereZeile()]
    try { const roh = localStorage.getItem(ENTWURF); if (roh) { const o = JSON.parse(roh); if (o?.kopf) kopfStart = { ...neuerKopf(), ...o.kopf }; if (Array.isArray(o?.zeilen) && o.zeilen.length) zeilenStart = o.zeilen.map((z: Partial<ErfassZeile>) => leereZeile(z)) } } catch { /* leer starten */ }
    setKopf(kopfStart); setZeilen(zeilenStart)
    setGeladen(true)
    fetch('/api/kunden').then((r) => r.json()).then((j) => { if (j.success) setKunden(j.kunden || j.customers || []) }).catch(() => {})
    fetch('/api/projects').then((r) => r.json()).then((j) => { if (j.success) setProjekte((j.projects || []).map((p: any) => ({ id: p.id, name: p.name || 'Unbenannt', customer_id: p.customer_id }))) }).catch(() => {})
  }, [])
  // Aus dem Kundenordner: ?kunde=<id>&projekt=<id> wählt Kunde und Projekt vor (sobald die Listen geladen sind, nur einmal)
  const vorbelegt = useRef(false)
  useEffect(() => {
    if (vorbelegt.current || !geladen || kunden.length === 0) return
    const q = new URLSearchParams(window.location.search)
    const kid = q.get('kunde'), pid = q.get('projekt')
    if (!kid && !pid) { vorbelegt.current = true; return }
    const k = kid ? kunden.find((x) => x.id === kid) : undefined
    if (kid && !k) return
    vorbelegt.current = true
    setKopf((alt) => ({ ...alt, ...(k ? { customerId: k.id, kundeName: k.name, kundeAnschrift: kundenAnschrift(k) } : {}), ...(pid ? { projectId: pid } : {}) }))
  }, [geladen, kunden])
  useEffect(() => {
    if (!geladen) return
    try { localStorage.setItem(ENTWURF, JSON.stringify({ kopf, zeilen })) } catch { /* Speicher gesperrt */ }
  }, [kopf, zeilen, geladen])

  const block = useMemo(() => summenblock(zeilen, kopf.steuersatz), [zeilen, kopf.steuersatz])
  const pruefung = useMemo(() => pruefeErfassung(kopf, zeilen), [kopf, zeilen])

  const setK = (p: Partial<ErfassKopf>) => setKopf((k) => ({ ...k, ...p }))
  const waehleKunde = (id: string) => {
    const k = kunden.find((x) => x.id === id)
    setK(k ? { customerId: k.id, kundeName: k.name, kundeAnschrift: kundenAnschrift(k) } : { customerId: '', kundeName: '', kundeAnschrift: '' })
  }
  const waehleProjekt = (id: string) => {
    const p = projekte.find((x) => x.id === id)
    setK({ projectId: id })
    if (p?.customer_id && kunden.some((k) => k.id === p.customer_id)) waehleKunde(p.customer_id)
  }

  const aendere = (id: string, patch: Partial<ErfassZeile>) => setZeilen((z) => z.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  const fokus = (id: string, feld: string) => requestAnimationFrame(() => (wurzel.current?.querySelector(`[data-z="${id}"][data-f="${feld}"]`) as HTMLInputElement | null)?.focus())
  const nachbar = (id: string, feld: string, r: 1 | -1) => {
    const i = zeilen.findIndex((z) => z.id === id) + r
    if (i >= 0 && i < zeilen.length) fokus(zeilen[i].id, feld)
  }

  const taste = (e: React.KeyboardEvent<HTMLElement>, z: ErfassZeile, feld: string) => {
    const i = zeilen.findIndex((x) => x.id === z.id)
    const strg = e.ctrlKey || e.metaKey
    if (strg && e.key === 'Enter') { e.preventDefault(); const n = leereZeile({ einheit: z.einheit }); setZeilen((a) => { const b = [...a]; b.splice(i + 1, 0, n); return b }); fokus(n.id, 'kurztext') }
    else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); nachbar(z.id, feld, 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nachbar(z.id, feld, -1) }
    else if (strg && e.key.toLowerCase() === 'd') { e.preventDefault(); const k = { ...z, id: leereZeile().id }; setZeilen((a) => { const b = [...a]; b.splice(i + 1, 0, k); return b }); fokus(k.id, feld) }
    else if (strg && e.key === 'Delete') { e.preventDefault(); setZeilen((a) => (a.length > 1 ? a.filter((x) => x.id !== z.id) : [leereZeile()])) }
  }

  const speichern = useCallback(async () => {
    setMeldung('')
    if (pruefung.fehler.length) { setMeldung(pruefung.fehler.join(' ')); return }
    setSpeichert(true)
    try {
      const body = baueRechnungBody(kopf, zeilen)
      let res = await fetchRechnungAnlegen('/api/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      let json = await res.json()
      if (!json.success && json.code === 'FREIGABE_FEHLT_OVERRIDE_MOEGLICH') {
        const grund = window.prompt(json.error + '\n\nBegründung für die Überschreibung eingeben:')
        if (!grund || !grund.trim()) { setSpeichert(false); return }
        res = await fetchRechnungAnlegen('/api/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, override_grund: grund.trim() }) })
        json = await res.json()
      }
      if (!json.success) throw new Error(json.error || `Fehler ${res.status}`)
      try { localStorage.removeItem(ENTWURF) } catch { /* egal */ }
      router.push(json.invoice?.id ? `/rechnungen/${json.invoice.id}` : '/rechnungen')
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }, [kopf, zeilen, pruefung, router])

  const speichernRef = useRef(speichern)
  speichernRef.current = speichern
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); speichernRef.current() } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])

  const textZelle = (z: ErfassZeile, feld: TextFeld, breite?: number) => (
    <td className={TD} style={breite ? { width: breite } : undefined}>
      <input data-z={z.id} data-f={feld} className={ZELLE_IN} defaultValue={z[feld]} key={`${z.id}-${feld}-${z[feld]}`}
        onKeyDown={(e) => taste(e, z, feld)} onBlur={(e) => { const v = e.currentTarget.value; if (v !== z[feld]) aendere(z.id, { [feld]: v } as Partial<ErfassZeile>) }} />
    </td>
  )
  const zahlZelle = (z: ErfassZeile, feld: ZahlFeld, breite: number, platzhalter?: string) => (
    <td className={TD} style={{ width: breite }}>
      <input data-z={z.id} data-f={feld} inputMode="decimal" placeholder={platzhalter} className={`${ZELLE_IN} ${ZAHL}`} defaultValue={zahlText(z[feld])} key={`${z.id}-${feld}-${z[feld]}`}
        onKeyDown={(e) => taste(e, z, feld)}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim()
          const n = v === '' ? null : zahlAusEingabeStreng(v)
          if (n != null && !Number.isFinite(n)) { e.currentTarget.value = zahlText(z[feld]); return }
          if (n !== z[feld]) aendere(z.id, { [feld]: n } as Partial<ErfassZeile>)
        }} />
    </td>
  )

  const typen: { w: RechnungsTyp; l: string }[] = [{ w: 'standard', l: 'Einzelrechnung' }, { w: 'abschlag', l: 'Abschlagsrechnung' }, { w: 'schluss', l: 'Schlussrechnung' }]

  return (
    <div ref={wurzel} className="p-3 flex flex-col gap-2">
      <Seitenkopf titel="Rechnung erfassen" hinweis="Strg+Enter neue Position · Strg+D duplizieren · Strg+Entf löschen · Strg+S anlegen · Enter/Pfeile bewegen" />

      <div className="grid gap-2" style={{ gridTemplateColumns: 'minmax(0,1fr) 270px' }}>
        <div className="border bg-white px-3 py-2 flex flex-wrap items-end gap-x-3 gap-y-2" style={{ borderColor: '#b8b8b8' }}>
          <label className={LABEL}>Rechnungstyp
            <select className={FELD} value={kopf.typ} onChange={(e) => setK({ typ: e.target.value as RechnungsTyp })}>{typen.map((t) => <option key={t.w} value={t.w}>{t.l}</option>)}</select>
          </label>
          <label className={LABEL}>Rechnungsdatum<input type="date" className={`${FELD} w-[130px]`} value={kopf.rechnungsdatum} onChange={(e) => setK({ rechnungsdatum: e.target.value })} /></label>
          <label className={LABEL}>Fällig am<input type="date" className={`${FELD} w-[130px]`} value={kopf.faelligAm} onChange={(e) => setK({ faelligAm: e.target.value })} /></label>
          <label className={LABEL}>Leistungszeitraum von<input type="date" className={`${FELD} w-[130px]`} value={kopf.leistungVon} onChange={(e) => setK({ leistungVon: e.target.value })} /></label>
          <label className={LABEL}>bis<input type="date" className={`${FELD} w-[130px]`} value={kopf.leistungBis} onChange={(e) => setK({ leistungBis: e.target.value })} /></label>
          <label className={LABEL}>Steuersatz %<input className={`${FELD} w-[64px] text-right`} value={String(kopf.steuersatz).replace('.', ',')} onChange={(e) => { const n = zahlAusEingabeStreng(e.target.value); if (Number.isFinite(n)) setK({ steuersatz: n }); else if (e.target.value === '') setK({ steuersatz: 0 }) }} /></label>
          <label className={LABEL}>Gerüst-Nr.<input className={`${FELD} w-[110px]`} value={kopf.geruestNr} onChange={(e) => setK({ geruestNr: e.target.value })} /></label>
          <label className={LABEL}>Projekt (optional)
            <select className={`${FELD} w-[260px]`} value={kopf.projectId} onChange={(e) => waehleProjekt(e.target.value)}>
              <option value="">ohne Projekt</option>{projekte.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className={LABEL}>Kunde
            <select className={`${FELD} w-[260px]`} value={kopf.customerId} onChange={(e) => waehleKunde(e.target.value)}>
              <option value="">Kunde wählen …</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </label>
          <label className={`${LABEL} grow`} style={{ minWidth: 260 }}>Anschrift<input className={`${FELD} w-full`} value={kopf.kundeAnschrift} onChange={(e) => setK({ kundeAnschrift: e.target.value })} /></label>
          <label className={`${LABEL} w-full`}>Betreff / Bemerkung (steht auf der Rechnung)
            <textarea className={`${FELD} w-full h-[44px] py-1`} value={kopf.betreff} onChange={(e) => setK({ betreff: e.target.value })} />
          </label>
        </div>

        <div className="border bg-white px-3 py-2 text-[12.5px] tabular-nums flex flex-col gap-1" style={{ borderColor: '#b8b8b8' }}>
          <div className="font-semibold">Summenaufgliederung</div>
          <div className="flex justify-between"><span>Positionen</span><span>{block.positionen}</span></div>
          <div className="flex justify-between"><span>Gesamtleistung netto</span><span>{eur(block.netto)}</span></div>
          <div className="flex justify-between"><span>+ {String(kopf.steuersatz).replace('.', ',')} % Steuer</span><span>{eur(block.steuer)}</span></div>
          <div className="flex justify-between border-t pt-1 font-bold" style={{ borderColor: '#b8b8b8' }}><span>Rechnungsbetrag brutto</span><span>{eur(block.brutto)}</span></div>
        </div>
      </div>

      <div className="border bg-white" style={{ borderColor: '#b8b8b8' }}>
        <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 430px)', minHeight: 140 }}>
          <table className="border-collapse text-[12.5px] w-full">
            <thead>
              <tr>
                <th className={TH_L} style={{ width: 52 }}>Pos.</th>
                <th className={TH_L} style={{ width: 150 }}>Art</th>
                <th className={`${TH_R}`} style={{ width: 82 }}>Menge</th>
                <th className={TH_L} style={{ width: 62 }}>Einheit</th>
                <th className={TH_L}>Kurztext</th>
                <th className={`${TH_R}`} style={{ width: 100 }}>Basispreis</th>
                <th className={`${TH_R}`} style={{ width: 80 }}>Auf/Ab %</th>
                <th className={`${TH_R}`} style={{ width: 100 }}>Einzel</th>
                <th className={`${TH_R}`} style={{ width: 108 }}>Gesamt</th>
                <th className={TH_L} style={{ width: 24 }} />
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z, i) => {
                const fehler = pruefung.zeilenFehler.get(z.id)
                const hatBasis = z.basispreis != null
                return (
                  <tr key={z.id} title={fehler} style={fehler ? { background: '#fffbe6' } : undefined}>
                    <td className={`${TD} px-1.5 tabular-nums`}>{String(i + 1).padStart(3, '0')}</td>
                    <td className={TD}>
                      <select data-z={z.id} data-f="art" className={ZELLE_IN} value={z.art} onChange={(e) => aendere(z.id, { art: e.target.value as ErfassZeile['art'] })} onKeyDown={(e) => taste(e, z, 'art')}>
                        <option value="">–</option>{POSITION_ARTEN.map((a) => <option key={a} value={a}>{POSITION_ART_LABEL[a]}</option>)}
                      </select>
                    </td>
                    {zahlZelle(z, 'menge', 82)}
                    {textZelle(z, 'einheit', 62)}
                    {textZelle(z, 'kurztext')}
                    {zahlZelle(z, 'basispreis', 100)}
                    {zahlZelle(z, 'faktorProzent', 80, hatBasis ? '100' : '')}
                    {hatBasis
                      ? <td className={`${TD} px-1.5 text-right tabular-nums`} style={{ background: '#f1f3f5' }}>{eur(einzelpreisVon(z))}</td>
                      : zahlZelle(z, 'einzelpreis', 100)}
                    <td className={`${TD} px-1.5 text-right tabular-nums`}>{istLeer(z) ? '' : eur(gesamtVon(z))}</td>
                    <td className={`${TD} text-center`}><button type="button" tabIndex={-1} aria-label="Position löschen" className="w-5 h-5 leading-none hover:bg-[#f3d6d6]" onClick={() => setZeilen((a) => (a.length > 1 ? a.filter((x) => x.id !== z.id) : [leereZeile()]))}>×</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-t text-[12.5px]" style={{ background: '#e9ecef', borderColor: '#b8b8b8' }}>
          <button type="button" className={KNOPF} onClick={() => { const n = leereZeile(); setZeilen((a) => [...a, n]); fokus(n.id, 'kurztext') }}>Position anfügen</button>
          <button type="button" className={KNOPF_WARN} onClick={() => { if (window.confirm('Alle Eingaben dieser Rechnung verwerfen?')) { setKopf(neuerKopf()); setZeilen([leereZeile()]); try { localStorage.removeItem(ENTWURF) } catch { /* egal */ } } }}>Verwerfen</button>
          <span className="ml-auto flex items-center gap-3">
            {meldung && <span className="max-w-[560px]" style={{ color: '#b42318' }}>{meldung}</span>}
            <button type="button" disabled={speichert} onClick={speichern} className={KNOPF_HAUPT} style={{ background: DICHT.hauptknopf }}>{speichert ? 'Speichert …' : 'Rechnung anlegen (Strg+S)'}</button>
          </span>
        </div>
      </div>
    </div>
  )
}
