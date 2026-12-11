'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL, Feldgruppe, Fehlerzeile, Seitenkopf, eur } from '@/components/fachtabelle/dicht'
import { leseAnforderung, leistungZurGeruestart, datumIso, type UnterschriftFeld } from '@/lib/rwe-anforderung'
import { zeitraumErweitern, zettelVorschlaege, type ZettelVorschlag } from '@/lib/rwe-zeiten'
import { leseIses, pruefeIses } from '@/lib/rwe-ises'
import { rechnungsEntwurf, bruttoVorschau } from '@/lib/rwe-rechnung'
import { leseGutschrift, pruefeGutschrift, findeEinsatzZurGutschrift, skontoBetraege, type Gutschrift } from '@/lib/rwe-gutschrift'
import ProjektVerknuepfung, { type AblageDatei } from '@/components/rwe/ProjektVerknuepfung'
import Terminplan, { type Pruefung, type TerminZeile } from '@/components/rwe/Terminplan'
import { RWE_ARTEN, RWE_ART_LABEL, erfassungsZeilen, leseZahl, nettoSumme, positionAusLeistung, rweHinweise, type RweArt, type RweZettel } from '@/lib/rwe'

// RWE-Modul: Rahmenpreisliste pflegen, Einsatz anlegen (Daten der Anforderung), Regiezettel erfassen, Erfassungsblatt für iSES/OPTIMUS drucken.
interface Leistung { id: string; leistungsnr: string; ises_nr?: string | null; leistungstext: string; einheit: string; einzelpreis: number | string; art: RweArt; aktiv: boolean }
interface PosEingabe { leistungsnr: string; ises_nr: string; leistungstext: string; einheit: string; einzelpreis: string; art: RweArt; menge_manuell: string }
interface Zettel { id: string; datum: string; mitarbeiter: string | null; stunden: number; anfahrten: number }
interface Einsatz {
  id?: string; ises_status?: string | null; ises_netto?: number | string | null; rechnungs_entwurf_id?: string | null
  gutschrift_nr?: string | null; gutschrift_datum?: string | null; gutschrift_netto?: number | string | null; gutschrift_brutto?: number | string | null; gutschrift_skonto_prozent?: number | string | null; gutschrift_skonto_bis?: string | null
  projekt_id: string; scaffeye: string; sachkonto: string; geruestart: string; lastklasse: string; angefordert_durch: string; angefordert_am: string
  ses_nr: string; bestellposition: string; werk: string; zeitraum_von: string; zeitraum_bis: string; kontierung: string; bemerkung: string
  status: 'offen' | 'erfasst' | 'abgerechnet'; positionen: PosEingabe[]; zettel: Zettel[]
}
const zahlText = (n: unknown) => (n === null || n === undefined || n === '' ? '' : String(n).replace('.', ','))
const leer = (): Einsatz => ({ projekt_id: '', scaffeye: '', sachkonto: '', geruestart: '', lastklasse: '', angefordert_durch: '', angefordert_am: '', ses_nr: '', bestellposition: '', werk: '', zeitraum_von: '', zeitraum_bis: '', kontierung: '', bemerkung: '', status: 'offen', positionen: [], zettel: [] })
const vonServer = (e: any): Einsatz => ({
  id: e.id, ises_status: e.ises_status ?? null, ises_netto: e.ises_netto ?? null, rechnungs_entwurf_id: e.rechnungs_entwurf_id ?? null,
  gutschrift_nr: e.gutschrift_nr ?? null, gutschrift_datum: e.gutschrift_datum ?? null, gutschrift_netto: e.gutschrift_netto ?? null, gutschrift_brutto: e.gutschrift_brutto ?? null, gutschrift_skonto_prozent: e.gutschrift_skonto_prozent ?? null, gutschrift_skonto_bis: e.gutschrift_skonto_bis ?? null,
  projekt_id: e.projekt_id || '', scaffeye: e.scaffeye || '', sachkonto: e.sachkonto || '', geruestart: e.geruestart || '', lastklasse: e.lastklasse || '', angefordert_durch: e.angefordert_durch || '', angefordert_am: e.angefordert_am || '', ses_nr: e.ses_nr || '', bestellposition: e.bestellposition || '', werk: e.werk || '', zeitraum_von: e.zeitraum_von || '', zeitraum_bis: e.zeitraum_bis || '',
  kontierung: e.kontierung || '', bemerkung: e.bemerkung || '', status: e.status || 'offen', zettel: e.zettel || [],
  positionen: (e.positionen || []).map((p: any) => ({ leistungsnr: p.leistungsnr, ises_nr: p.ises_nr || '', leistungstext: p.leistungstext, einheit: p.einheit, einzelpreis: zahlText(p.einzelpreis), art: p.art, menge_manuell: zahlText(p.menge_manuell) })),
})
const STATUS_LABEL = { offen: 'Offen', erfasst: 'In iSES erfasst', abgerechnet: 'Abgerechnet' } as const

export default function RweSeite() {
  const [leistungen, setLeistungen] = useState<Leistung[]>([])
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([])
  const [bereich, setBereich] = useState<'einsaetze' | 'preise' | 'termine'>('einsaetze')
  const [termine, setTermine] = useState<TerminZeile[]>([]); const [pruefungen, setPruefungen] = useState<Pruefung[]>([]); const [terminBereit, setTerminBereit] = useState(true)
  const [terminFuerEinsatz, setTerminFuerEinsatz] = useState<string | null>(null)
  const [aktiv, setAktiv] = useState<Einsatz | null>(null)
  const [fehler, setFehler] = useState(''); const [meldung, setMeldung] = useState(''); const [laedt, setLaedt] = useState(true); const [arbeitet, setArbeitet] = useState(false)
  const [neuZettel, setNeuZettel] = useState({ datum: new Date().toISOString().slice(0, 10), mitarbeiter: '', stunden: '', anfahrten: '1' })
  const [neuL, setNeuL] = useState({ leistungsnr: '', ises_nr: '', leistungstext: '', einheit: 'STD', einzelpreis: '', art: 'sonstige' as RweArt })

  const aufruf = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/rwe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
    return j
  }
  const lade = useCallback(async (waehle?: string) => {
    setLaedt(true); setFehler('')
    try {
      const r = await fetch('/api/rwe', { cache: 'no-store' }); const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.error || 'Laden fehlgeschlagen.')
      setLeistungen(j.leistungen); setTermine(j.termine || []); setPruefungen(j.pruefungen || []); setTerminBereit(j.terminplanBereit !== false); const liste = (j.einsaetze as any[]).map(vonServer); setEinsaetze(liste)
      setAktiv((a) => { const id = waehle || a?.id; return id ? liste.find((e) => e.id === id) || null : a })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.') } finally { setLaedt(false) }
  }, [])
  useEffect(() => { void lade() }, [lade])

  const zeilenFuer = (e: Einsatz) => erfassungsZeilen(e.positionen.map((p) => ({ ...p, einzelpreis: leseZahl(p.einzelpreis) ?? 0, menge_manuell: p.menge_manuell.trim() === '' ? null : leseZahl(p.menge_manuell) })), e.zettel as RweZettel[])
  const zeilen = useMemo(() => (aktiv ? zeilenFuer(aktiv) : []), [aktiv])
  const hinweise = aktiv ? rweHinweise(aktiv, zeilen) : []
  const setze = (patch: Partial<Einsatz>) => setAktiv((a) => (a ? { ...a, ...patch } : a))
  const setzePos = (i: number, patch: Partial<PosEingabe>) => setAktiv((a) => (a ? { ...a, positionen: a.positionen.map((p, j) => (j === i ? { ...p, ...patch } : p)) } : a))

  const speichern = async () => {
    if (!aktiv) return; setArbeitet(true); setFehler(''); setMeldung('')
    try {
      const j = await aufruf({ aktion: 'einsatz_speichern', ...aktiv, positionen: aktiv.positionen })
      if (terminFuerEinsatz && j.id) { await aufruf({ aktion: 'termin_speichern', id: terminFuerEinsatz, einsatz_id: j.id }); setTerminFuerEinsatz(null) }
      if (isesInfo && j.id) { try { await aufruf({ aktion: 'einsatz_ises', id: j.id, ises_status: isesInfo.status, ises_netto: isesInfo.netto }) } catch (e) { setFehler(e instanceof Error ? e.message : 'iSES-Angaben konnten nicht gespeichert werden.') } }
      let zusatz = ''
      if (aktiv.projekt_id && (aktiv.zeitraum_von || aktiv.zeitraum_bis)) {
        try { zusatz = await projektZeitraumAbgleichen(aktiv.projekt_id, [...einsaetze.filter((x) => x.id !== j.id && x.projekt_id === aktiv.projekt_id), aktiv]) } catch { zusatz = 'Der Projektzeitraum konnte nicht gesetzt werden. Bitte im Aufmaß (Schritt 1) Projektbeginn und -ende eintragen, sonst lässt sich das Projekt in der Disposition nicht planen.' }
      }
      setMeldung(`Gespeichert.${zusatz ? ' ' + zusatz : ''}`); await lade(j.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  /** Die Disposition plant nur innerhalb von Projektbeginn und -ende. Der Zeitraum der RWE-Einsätze wird dort eingetragen, nur erweitert, nie verkürzt. */
  const projektZeitraumAbgleichen = async (projektId: string, liste: { zeitraum_von: string; zeitraum_bis: string }[]): Promise<string> => {
    const pj = await fetch(`/api/projects?id=${projektId}`, { cache: 'no-store' }).then((r) => r.json())
    if (!pj?.project) throw new Error('Projekt nicht gefunden.')
    const step1 = (pj.project.data?.step1 && typeof pj.project.data.step1 === 'object' ? pj.project.data.step1 : {}) as Record<string, unknown>
    const z = zeitraumErweitern(step1, liste.map((e) => ({ von: e.zeitraum_von, bis: e.zeitraum_bis })))
    if (!z.geaendert) return ''
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { step1: { ...step1, projektbeginn: z.beginn, projektende: z.ende } } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.success === false) throw new Error(j.error || 'Fehler')
    const de = (t: string | null) => (t ? t.split('-').reverse().join('.') : '')
    return `Projektzeitraum für die Disposition: ${de(z.beginn)} bis ${de(z.ende)}.`
  }
  const [zeitVorschlag, setZeitVorschlag] = useState<{ items: (ZettelVorschlag & { an: boolean })[]; offen: number; meldung: string } | null>(null)
  useEffect(() => { setZeitVorschlag(null) }, [aktiv?.id])
  const zeitenLaden = async () => {
    if (!aktiv?.id || !aktiv.projekt_id) { setFehler('Bitte den Einsatz speichern und mit einem Projekt verknüpfen.'); return }
    if (!aktiv.zeitraum_von && !aktiv.zeitraum_bis) { setFehler('Bitte zuerst den Zeitraum des Einsatzes eintragen.'); return }
    setFehler('')
    try {
      const von = aktiv.zeitraum_von || aktiv.zeitraum_bis, bis = aktiv.zeitraum_bis || aktiv.zeitraum_von
      const j = await fetch(`/api/time-entries?from=${von}&to=${bis}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Zeiten konnten nicht geladen werden.')
      const r = zettelVorschlaege(j.entries || [], aktiv.projekt_id, von, bis, aktiv.zettel)
      setZeitVorschlag({ items: r.vorschlaege.map((v) => ({ ...v, an: true })), offen: r.offen, meldung: r.vorschlaege.length ? '' : 'Keine neuen Stunden mit diesem Projekt im Zeitraum gefunden. Stunden zählen nur, wenn beim Stempeln dieses Projekt gewählt war.' })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const zeitenUebernehmen = async () => {
    if (!aktiv?.id || !zeitVorschlag) return
    try {
      for (const v of zeitVorschlag.items.filter((x) => x.an)) await aufruf({ aktion: 'zettel_speichern', einsatz_id: aktiv.id, datum: v.datum, mitarbeiter: v.mitarbeiter, stunden: String(v.stunden), anfahrten: '0' })
      setZeitVorschlag(null); setMeldung('Stunden aus der Zeiterfassung als Regiezettel übernommen. Die An-/Abfahrten bitte selbst eintragen.'); await lade(aktiv.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const loeschen = async () => {
    if (!aktiv?.id || !window.confirm('Diesen Einsatz mit allen Regiezetteln löschen?')) return
    try { await aufruf({ aktion: 'einsatz_loeschen', id: aktiv.id }); setAktiv(null); await lade() } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const zettelSpeichern = async () => {
    if (!aktiv?.id) { setFehler('Bitte den Einsatz zuerst speichern.'); return }
    try {
      await aufruf({ aktion: 'zettel_speichern', einsatz_id: aktiv.id, datum: neuZettel.datum, mitarbeiter: neuZettel.mitarbeiter, stunden: neuZettel.stunden || '0', anfahrten: neuZettel.anfahrten || '0' })
      setNeuZettel({ ...neuZettel, mitarbeiter: '', stunden: '' }); setFehler(''); await lade(aktiv.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const zettelLoeschen = async (id: string) => { try { await aufruf({ aktion: 'zettel_loeschen', id }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } }
  const [anf, setAnf] = useState<{ bytes: Uint8Array; name: string; feld: UnterschriftFeld | null } | null>(null)
  const [anfInfo, setAnfInfo] = useState('')
  const [signiert, setSigniert] = useState<{ bytes: Uint8Array; name: string } | null>(null)
  const [dateien, setDateien] = useState<AblageDatei[]>([]); const [ablageMeldung, setAblageMeldung] = useState('')
  const ladeDateien = useCallback(async (einsatzId?: string) => {
    if (!einsatzId) { setDateien([]); return }
    try { const j = await fetch(`/api/rwe/anforderung?einsatz_id=${einsatzId}`, { cache: 'no-store' }).then((r) => r.json()); setDateien(j.success ? j.dateien : []) } catch { setDateien([]) }
  }, [])
  useEffect(() => { setAblageMeldung(''); void ladeDateien(aktiv?.id) }, [aktiv?.id, ladeDateien])
  const ablegen = async (art: 'anforderung' | 'unterschrieben') => {
    const quelle = art === 'anforderung' ? anf && { bytes: anf.bytes, name: anf.name } : signiert
    if (!aktiv?.id || !quelle) return
    setAblageMeldung('')
    try {
      const f = new FormData(); f.append('einsatz_id', aktiv.id); f.append('art', art); f.append('datei', new Blob([quelle.bytes as unknown as BlobPart], { type: 'application/pdf' }), quelle.name)
      const r = await fetch('/api/rwe/anforderung', { method: 'POST', body: f }); const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Ablegen fehlgeschlagen.')
      setAblageMeldung('Am Projekt abgelegt.'); await ladeDateien(aktiv.id)
    } catch (e) { setAblageMeldung(e instanceof Error ? e.message : 'Ablegen fehlgeschlagen.') }
  }
  const [gezeichnet, setGezeichnet] = useState(false)
  const pad = useRef<HTMLCanvasElement>(null)
  const malt = useRef(false)

  const einlesen = async (datei: File) => {
    setFehler(''); setMeldung(''); setAnfInfo('')
    try {
      const bytes = new Uint8Array(await datei.arrayBuffer())
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
      const dok = await pdfjs.getDocument({ data: bytes.slice() }).promise
      const inhalt = await (await dok.getPage(1)).getTextContent()
      const items = (inhalt.items as unknown as { str?: string; transform?: number[] }[]).filter((i) => typeof i.str === 'string' && i.transform).map((i) => ({ str: i.str as string, x: i.transform![4], y: i.transform![5] }))
      const { daten, erkannt, feld } = leseAnforderung(items)
      if (!erkannt) { setFehler('Das ist keine RWE-Anforderung (Gerüstbauarbeiten). Es wurde nichts übernommen.'); return }
      const l = leistungZurGeruestart(daten.geruestart, leistungen.filter((x) => x.aktiv))
      const e: Einsatz = {
        ...leer(), scaffeye: daten.scaffeye, werk: daten.baustelle, zeitraum_von: datumIso(daten.aufbaudatum), kontierung: daten.kontierung, sachkonto: daten.sachkonto,
        geruestart: daten.geruestart, lastklasse: daten.lastklasse, angefordert_durch: daten.angefordert_durch, angefordert_am: datumIso(daten.angefordert_am),
        bemerkung: [daten.breiten ? `Breiten: ${daten.breiten}` : '', daten.bemerkung].filter(Boolean).join(' | '),
        positionen: l ? [{ ...(({ menge_manuell: _m, ...rest }) => rest)(positionAusLeistung({ ...l, einzelpreis: Number(l.einzelpreis) })), ises_nr: l.ises_nr || '', einzelpreis: zahlText(l.einzelpreis), menge_manuell: '1' }] : [],
      }
      setAktiv(e); setTerminFuerEinsatz(null); setBereich('einsaetze'); setAnf({ bytes, name: datei.name, feld }); setSigniert(null); setGezeichnet(false)
      setAnfInfo(l ? `Vorgeschlagene Leistung: ${l.leistungsnr} ${l.leistungstext} (Menge 1). Bitte prüfen.` : 'Zur Gerüstart wurde keine eindeutige Leistung gefunden. Bitte die Positionen von Hand wählen.')
    } catch (err) { setFehler(err instanceof Error ? `PDF konnte nicht gelesen werden: ${err.message}` : 'PDF konnte nicht gelesen werden.') }
  }
  const punkt = (ev: React.PointerEvent<HTMLCanvasElement>) => { const c = pad.current!; const r = c.getBoundingClientRect(); return { x: (ev.clientX - r.left) * (c.width / r.width), y: (ev.clientY - r.top) * (c.height / r.height) } }
  const padStart = (ev: React.PointerEvent<HTMLCanvasElement>) => { const c = pad.current!; c.setPointerCapture(ev.pointerId); malt.current = true; const ctx = c.getContext('2d')!; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#0a0f1e'; const p = punkt(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y) }
  const padZug = (ev: React.PointerEvent<HTMLCanvasElement>) => { if (!malt.current) return; const ctx = pad.current!.getContext('2d')!; const p = punkt(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); setGezeichnet(true) }
  const padEnde = () => { malt.current = false }
  const padLeeren = () => { const c = pad.current; if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setGezeichnet(false) }
  const unterschreiben = async () => {
    if (!anf?.feld || !pad.current) return
    try {
      const blob: Blob | null = await new Promise((res) => pad.current!.toBlob(res, 'image/png'))
      if (!blob) throw new Error('Unterschrift konnte nicht gelesen werden.')
      const { unterschreibeAnforderung } = await import('@/lib/rwe-signatur')
      const heute = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
      const aus = await unterschreibeAnforderung(anf.bytes, new Uint8Array(await blob.arrayBuffer()), anf.feld, heute)
      setSigniert({ bytes: aus as unknown as Uint8Array, name: anf.name.replace(/\.pdf$/i, '') + '-unterschrieben.pdf' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([aus as unknown as BlobPart], { type: 'application/pdf' }))
      a.download = anf.name.replace(/\.pdf$/i, '') + '-unterschrieben.pdf'; a.click(); URL.revokeObjectURL(a.href)
      setMeldung('Die unterschriebene Anforderung wurde heruntergeladen. Sie ist noch nicht an RWE versendet.')
    } catch (err) { setFehler(err instanceof Error ? err.message : 'Unterschreiben fehlgeschlagen.') }
  }
  const [isesInfo, setIsesInfo] = useState<{ status: string; netto: number | null; hinweise: string[] } | null>(null)
  const [rechnungMeldung, setRechnungMeldung] = useState('')
  useEffect(() => { setIsesInfo(null); setRechnungMeldung('') }, [aktiv?.id])
  const isesEinlesen = async (datei: File) => {
    setFehler(''); setMeldung(''); setRechnungMeldung('')
    try {
      const bytes = new Uint8Array(await datei.arrayBuffer())
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
      const dok = await pdfjs.getDocument({ data: bytes.slice() }).promise
      const seiten = []
      for (let i = 1; i <= Math.min(dok.numPages, 20); i++) {
        const inhalt = await (await dok.getPage(i)).getTextContent()
        seiten.push((inhalt.items as unknown as { str?: string; transform?: number[] }[]).filter((t) => typeof t.str === 'string' && t.transform).map((t) => ({ str: t.str as string, x: t.transform![4], y: t.transform![5] })))
      }
      const b = leseIses(seiten)
      if (!b.erkannt) { setFehler('Das ist kein iSES-Beleg. Es wurde nichts übernommen.'); return }
      const hinweise = pruefeIses(b, leistungen)
      const basis = aktiv || leer()
      const positionen: PosEingabe[] = b.positionen.map((p) => {
        const l = leistungen.find((x) => x.ises_nr === p.leistungsnr || x.leistungsnr === p.leistungsnr)
        return { leistungsnr: l?.leistungsnr || p.leistungsnr, ises_nr: l?.ises_nr || p.leistungsnr, leistungstext: p.leistungstext, einheit: p.einheit, einzelpreis: zahlText(p.einzelpreis), art: l?.art || (/std/i.test(p.einheit) ? 'stunden' : 'sonstige'), menge_manuell: zahlText(p.menge) }
      })
      setAktiv({ ...basis, ses_nr: b.sesNr, bestellposition: b.bestellposition || basis.bestellposition, werk: basis.werk || b.werk, zeitraum_von: b.zeitraumVon || basis.zeitraum_von, zeitraum_bis: b.zeitraumBis || basis.zeitraum_bis,
        kontierung: b.positionen[0]?.kontierung || basis.kontierung, positionen: positionen.length ? positionen : basis.positionen })
      setIsesInfo({ status: b.status, netto: b.nettowert, hinweise })
      setMeldung('Der iSES-Beleg wurde übernommen. Bitte die Hinweise prüfen und den Einsatz speichern.')
    } catch (err) { setFehler(err instanceof Error ? `PDF konnte nicht gelesen werden: ${err.message}` : 'PDF konnte nicht gelesen werden.') }
  }
  const [gutschriftInfo, setGutschriftInfo] = useState<{ einsatzId: string | undefined; g: Gutschrift; hinweise: string[] } | null>(null)
  const gutschriftEinlesen = async (datei: File) => {
    setFehler(''); setMeldung('')
    try {
      const bytes = new Uint8Array(await datei.arrayBuffer())
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
      const dok = await pdfjs.getDocument({ data: bytes.slice() }).promise
      const seiten = []
      for (let i = 1; i <= Math.min(dok.numPages, 20); i++) {
        const inhalt = await (await dok.getPage(i)).getTextContent()
        seiten.push((inhalt.items as unknown as { str?: string; transform?: number[] }[]).filter((t) => typeof t.str === 'string' && t.transform).map((t) => ({ str: t.str as string, x: t.transform![4], y: t.transform![5] })))
      }
      const g = leseGutschrift(seiten)
      if (!g.erkannt) { setFehler('Das ist keine RWE-Gutschrift. Es wurde nichts übernommen.'); return }
      // Offener Einsatz mit passender SES-Nr. gilt zuerst, sonst wird der Einsatz zur SES-Nr. aus der Referenz geöffnet
      const passend = aktiv && aktiv.ses_nr.trim() === g.sesNr ? aktiv : findeEinsatzZurGutschrift(g, einsaetze)
      const ziel = passend || aktiv
      if (!ziel) { setFehler(`Zu dieser Gutschrift (Referenz ${g.referenz || 'nicht gefunden'}) gibt es keinen Einsatz mit SES-Nr. ${g.sesNr || '?'}. Bitte zuerst den iSES-Beleg einlesen und den Einsatz speichern.`); return }
      if (ziel !== aktiv) { setAktiv(ziel); setTerminFuerEinsatz(null); setAnf(null); setSigniert(null); setAnfInfo('') }
      const hinweise = pruefeGutschrift(g, { ses_nr: ziel.ses_nr, zeilen: zeilenFuer(ziel) })
      setGutschriftInfo({ einsatzId: ziel.id, g, hinweise })
      setMeldung(passend ? `Die Gutschrift ${g.belegNr} wurde dem Einsatz mit SES-Nr. ${g.sesNr} zugeordnet. Bitte die Hinweise prüfen und die Gutschrift speichern.` : `Die Gutschrift ${g.belegNr} wurde eingelesen, aber nicht automatisch zugeordnet. Sie wird mit dem offenen Einsatz verglichen. Bitte die Hinweise prüfen.`)
    } catch (err) { setFehler(err instanceof Error ? `PDF konnte nicht gelesen werden: ${err.message}` : 'PDF konnte nicht gelesen werden.') }
  }
  const gutschriftSpeichern = async () => {
    if (!aktiv?.id || !gutschriftInfo || gutschriftInfo.einsatzId !== aktiv.id) return
    const g = gutschriftInfo.g; setArbeitet(true); setFehler('')
    try {
      await aufruf({ aktion: 'einsatz_gutschrift', id: aktiv.id, gutschrift_nr: g.belegNr, gutschrift_datum: g.datum || g.buchungsdatum || null, gutschrift_netto: g.nettowert, gutschrift_brutto: g.endbetrag, gutschrift_skonto_prozent: g.skontoProzent, gutschrift_skonto_bis: g.skontoBis || null })
      setGutschriftInfo(null); setMeldung('Die Gutschrift wurde am Einsatz gespeichert.'); await lade(aktiv.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  const rechnungAnlegen = async () => {
    if (!aktiv?.id || !aktiv.projekt_id) { setFehler('Bitte den Einsatz speichern und mit einem Projekt verknüpfen.'); return }
    const status = isesInfo?.status ?? aktiv.ises_status ?? ''
    if (/anstehend|offen|entwurf/i.test(status) && !window.confirm(`Der iSES-Beleg hat den Status „${status}“ und ist noch nicht freigegeben. Trotzdem einen Rechnungsentwurf anlegen?`)) return
    if (aktiv.rechnungs_entwurf_id && !window.confirm('Zu diesem Einsatz gibt es schon einen Rechnungsentwurf. Einen weiteren anlegen?')) return
    setArbeitet(true); setFehler(''); setRechnungMeldung('')
    try {
      const pj = await fetch(`/api/projects?id=${aktiv.projekt_id}`, { cache: 'no-store' }).then((r) => r.json())
      const kid: string | undefined = pj?.project?.customer_id
      if (!kid) throw new Error('Das Projekt hat keinen Kunden. Bitte im Block „Projekt“ den Kunden RWE wählen.')
      const kj = await fetch(`/api/kunden?id=${kid}`, { cache: 'no-store' }).then((r) => r.json())
      const kunde = kj?.kunden?.[0]; if (!kunde) throw new Error('Kunde nicht gefunden.')
      const d = rechnungsEntwurf(aktiv, zeilen, { id: kunde.id, name: kunde.name, street: kunde.street, zip: kunde.zip, city: kunde.city }, aktiv.projekt_id, (nr) => leistungen.find((l) => l.leistungsnr === nr)?.art)
      if (!d.positions.length) throw new Error('Es gibt keine Position mit Menge. Bitte zuerst Mengen erfassen.')
      const r = await fetch('/api/invoice-drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }); const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Entwurf konnte nicht angelegt werden.')
      const entwurfId = j.entwurf.id as string
      await aufruf({ aktion: 'einsatz_ises', id: aktiv.id, rechnungs_entwurf_id: entwurfId })
      setRechnungMeldung(`Rechnungsentwurf angelegt: /rechnungen?entwurf=${entwurfId}`); await lade(aktiv.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  const pdf = async () => {
    if (!aktiv) return
    const { erzeugeErfassungsblatt } = await import('@/lib/rwe-pdf')
    erzeugeErfassungsblatt(aktiv, zeilen, aktiv.zettel as RweZettel[]).save(`RWE-Erfassungsblatt-${aktiv.ses_nr || 'Einsatz'}.pdf`)
  }
  const leistungSpeichern = async () => {
    try { await aufruf({ aktion: 'leistung_speichern', ...neuL }); setNeuL({ leistungsnr: '', ises_nr: '', leistungstext: '', einheit: 'STD', einzelpreis: '', art: 'sonstige' }); setFehler(''); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const leistungAendern = async (l: Leistung, patch: Partial<Leistung>) => {
    try { await aufruf({ aktion: 'leistung_speichern', ...l, ...patch }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const leistungLoeschen = async (id: string) => { if (!window.confirm('Leistung aus der Preisliste entfernen? Bestehende Einsätze behalten ihre Preise.')) return; try { await aufruf({ aktion: 'leistung_loeschen', id }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } }

  const einsatzAusTermin = (t: TerminZeile) => {
    const nummern = (t.leistungsnr || '').split(/[\s,;]+/).filter(Boolean)
    const positionen: PosEingabe[] = nummern.map((nr) => leistungen.find((l) => l.leistungsnr === nr)).filter((l): l is Leistung => !!l)
      .map((l) => ({ ...(({ menge_manuell: _m, ...rest }) => rest)(positionAusLeistung({ ...l, einzelpreis: Number(l.einzelpreis) })), ises_nr: l.ises_nr || '', einzelpreis: zahlText(l.einzelpreis), menge_manuell: '' }))
    const unbekannt = nummern.filter((nr) => !leistungen.some((l) => l.leistungsnr === nr))
    setSigniert(null); setAktiv({ ...leer(), werk: t.kraftwerk || '', zeitraum_von: t.aufbau_start || '', zeitraum_bis: t.aufbau_ende || t.aufbau_start || '', bemerkung: [t.massnahme, t.bezeichnung, t.geruest_id && `Gerüst-ID ${t.geruest_id}`].filter(Boolean).join(' | '), positionen })
    setTerminFuerEinsatz(t.id); setAnf(null); setAnfInfo(''); setBereich('einsaetze'); setFehler('')
    setMeldung(`Einsatz aus Termin ${t.lfd_nr} vorbereitet.${positionen.length ? ` ${positionen.length} Position(en) aus der Preisliste übernommen, die Mengen kommen aus den Regiezetteln.` : ' Es wurde keine Position übernommen.'}${unbekannt.length ? ` Nicht in der Preisliste: ${unbekannt.join(', ')}.` : ''} Bitte prüfen und speichern.`)
  }

  return (
    <div className="p-4 space-y-3 text-[12.5px]" data-testid="rwe-seite">
      <Seitenkopf titel="RWE" hinweis="Rahmenpreise, Einsätze und Regiezettel. Das Erfassungsblatt dient zum Abtippen in iSES und OPTIMUS." />
      <div className="flex gap-2">
        {(['einsaetze', 'termine', 'preise'] as const).map((b) => (
          <button key={b} className={`${KNOPF} ${bereich === b ? 'font-semibold bg-[#e9ecef]' : ''}`} onClick={() => setBereich(b)}>{b === 'einsaetze' ? 'Einsätze' : b === 'termine' ? `Terminplan${pruefungen.length ? ` (${pruefungen.length} zu prüfen)` : ''}` : 'Rahmenpreisliste'}</button>
        ))}
      </div>
      {fehler && <Fehlerzeile>{fehler}</Fehlerzeile>}
      {meldung && <div className="border border-green-300 bg-green-50 px-3 py-1.5">{meldung}</div>}
      {laedt && <div>Lädt …</div>}

      {bereich === 'termine' && (
        <Terminplan termine={termine} pruefungen={pruefungen} bereit={terminBereit} aufruf={aufruf} neuLaden={() => lade(aktiv?.id)} onFehler={setFehler} onMeldung={setMeldung}
          onEinsatzAnlegen={einsatzAusTermin} onEinsatzOeffnen={(id) => { const e = einsaetze.find((x) => x.id === id); if (e) { setAktiv(e); setBereich('einsaetze'); setAnf(null); setSigniert(null); setAnfInfo(''); setTerminFuerEinsatz(null) } else setFehler('Der verknüpfte Einsatz wurde nicht gefunden.') }} />
      )}

      {bereich === 'preise' && (
        <Feldgruppe className="space-y-2">
          <table className="w-full border-collapse" data-testid="rwe-preisliste">
            <thead><tr className="text-left"><th className="p-1">Leistungsnr.</th><th className="p-1">iSES-Nr.</th><th className="p-1">Leistungstext</th><th className="p-1">ME</th><th className="p-1">Art</th><th className="p-1 text-right">Einzelpreis</th><th /></tr></thead>
            <tbody>
              {leistungen.map((l) => (
                <tr key={l.id} className="border-t"><td className="p-1">{l.leistungsnr}</td><td className="p-1">{l.ises_nr || ''}</td><td className="p-1">{l.leistungstext}</td><td className="p-1">{l.einheit}</td>
                  <td className="p-1">{RWE_ART_LABEL[l.art]}</td>
                  <td className="p-1 text-right"><input className={`${FELD} w-24 text-right`} defaultValue={zahlText(Number(l.einzelpreis).toFixed(2))} inputMode="decimal" aria-label={`Preis ${l.leistungsnr}`}
                    onBlur={(e) => { if (e.target.value !== zahlText(Number(l.einzelpreis).toFixed(2))) void leistungAendern(l, { einzelpreis: e.target.value }) }} /></td>
                  <td className="p-1"><button className={KNOPF} onClick={() => leistungLoeschen(l.id)}>Entfernen</button></td></tr>
              ))}
              {!leistungen.length && !laedt && <tr><td colSpan={7} className="p-2 text-slate-500">Noch keine Leistungen. Unten die erste anlegen.</td></tr>}
            </tbody>
          </table>
          <div className="flex flex-wrap items-end gap-2 border-t pt-2">
            <label className={LABEL}>Leistungsnr.<input className={`${FELD} w-32`} value={neuL.leistungsnr} onChange={(e) => setNeuL({ ...neuL, leistungsnr: e.target.value })} /></label>
            <label className={LABEL}>iSES-Nr. (falls anders)<input className={`${FELD} w-32`} value={neuL.ises_nr} onChange={(e) => setNeuL({ ...neuL, ises_nr: e.target.value })} /></label>
            <label className={LABEL}>Leistungstext<input className={`${FELD} w-64`} value={neuL.leistungstext} onChange={(e) => setNeuL({ ...neuL, leistungstext: e.target.value })} /></label>
            <label className={LABEL}>ME<input className={`${FELD} w-16`} value={neuL.einheit} onChange={(e) => setNeuL({ ...neuL, einheit: e.target.value })} /></label>
            <label className={LABEL}>Art<select className={FELD} value={neuL.art} onChange={(e) => setNeuL({ ...neuL, art: e.target.value as RweArt })}>{RWE_ARTEN.map((a) => <option key={a} value={a}>{RWE_ART_LABEL[a]}</option>)}</select></label>
            <label className={LABEL}>Einzelpreis<input className={`${FELD} w-24 text-right`} inputMode="decimal" value={neuL.einzelpreis} onChange={(e) => setNeuL({ ...neuL, einzelpreis: e.target.value })} /></label>
            <button className={KNOPF} onClick={leistungSpeichern}>Leistung anlegen</button>
          </div>
        </Feldgruppe>
      )}

      {bereich === 'einsaetze' && (
        <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
          <Feldgruppe className="space-y-1">
            <label className={`${KNOPF} w-full text-center cursor-pointer inline-flex items-center justify-center`}>Anforderung (PDF) einlesen<input type="file" accept="application/pdf" className="hidden" data-testid="rwe-anforderung-datei" onChange={(e) => { const f = e.target.files?.[0]; if (f) void einlesen(f); e.target.value = '' }} /></label>
            <label className={`${KNOPF} w-full text-center cursor-pointer inline-flex items-center justify-center`}>iSES-Beleg (PDF) einlesen<input type="file" accept="application/pdf" className="hidden" data-testid="rwe-ises-datei" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void isesEinlesen(f) }} /></label>
            <label className={`${KNOPF} w-full text-center cursor-pointer inline-flex items-center justify-center`}>RWE-Gutschrift (PDF) einlesen<input type="file" accept="application/pdf" className="hidden" data-testid="rwe-gutschrift-datei" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void gutschriftEinlesen(f) }} /></label>
            <button className={`${KNOPF_HAUPT} w-full`} style={{ background: '#d9622b' }} onClick={() => { setAktiv(leer()); setTerminFuerEinsatz(null); setAnf(null); setSigniert(null); setAnfInfo(''); setMeldung('') }}>Neuer Einsatz</button>
            {einsaetze.map((e) => (
              <button key={e.id} className={`${KNOPF} w-full text-left ${aktiv?.id === e.id ? 'bg-[#fdeee5]' : ''}`} onClick={() => { setAktiv(e); setTerminFuerEinsatz(null); setMeldung(''); setAnf(null); setSigniert(null); setAnfInfo('') }}>
                {e.ses_nr || e.bestellposition || 'Ohne Nummer'} · {e.werk || '-'}<br /><span className="text-slate-500">{STATUS_LABEL[e.status]}</span>
              </button>
            ))}
          </Feldgruppe>

          {aktiv && (
            <div className="space-y-3" data-testid="rwe-einsatz">
              {anfInfo && <div className="border px-3 py-2" style={{ background: '#e8efff', borderColor: '#d0d3d6' }} data-testid="rwe-anf-info">Aus der Anforderung übernommen. {anfInfo} Der Einsatz ist noch nicht gespeichert.</div>}
              {anf && (
                <Feldgruppe className="space-y-2" >
                  <div className="font-semibold">Anforderung unterschreiben (Feld „Für AN“)</div>
                  {anf.feld ? (
                    <>
                      <canvas ref={pad} width={540} height={120} data-testid="rwe-unterschrift" className="border bg-white touch-none w-full max-w-[540px]" style={{ borderColor: '#b8b8b8' }}
                        onPointerDown={padStart} onPointerMove={padZug} onPointerUp={padEnde} onPointerLeave={padEnde} />
                      <div className="flex gap-2">
                        <button className={KNOPF} onClick={padLeeren}>Löschen</button>
                        <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={!gezeichnet} onClick={unterschreiben}>Unterschrift einsetzen und PDF herunterladen</button>
                      </div>
                      <div className="text-slate-500">Datum: heute. Die Datei wird nur auf deinen Rechner geladen und nicht automatisch versendet.</div>
                    </>
                  ) : <div>Das Unterschriftsfeld „Für AN“ wurde in dieser PDF nicht gefunden. Bitte von Hand unterschreiben.</div>}
                </Feldgruppe>
              )}
              <Feldgruppe className="grid gap-2 sm:grid-cols-3">
                <label className={LABEL}>SES-Nr.<input className={FELD} value={aktiv.ses_nr} onChange={(e) => setze({ ses_nr: e.target.value })} /></label>
                <label className={LABEL}>Bestellposition<input className={FELD} value={aktiv.bestellposition} onChange={(e) => setze({ bestellposition: e.target.value })} /></label>
                <label className={LABEL}>Werk<input className={FELD} value={aktiv.werk} onChange={(e) => setze({ werk: e.target.value })} /></label>
                <label className={LABEL}>Zeitraum von<input type="date" className={FELD} value={aktiv.zeitraum_von} onChange={(e) => setze({ zeitraum_von: e.target.value })} /></label>
                <label className={LABEL}>Zeitraum bis<input type="date" className={FELD} value={aktiv.zeitraum_bis} onChange={(e) => setze({ zeitraum_bis: e.target.value })} /></label>
                <label className={LABEL}>Kontierung<input className={FELD} value={aktiv.kontierung} onChange={(e) => setze({ kontierung: e.target.value })} /></label>
                <label className={LABEL}>Status<select className={FELD} value={aktiv.status} onChange={(e) => setze({ status: e.target.value as Einsatz['status'] })}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label className={LABEL}>Scaffeye-Bezeichnung<input className={FELD} value={aktiv.scaffeye} onChange={(e) => setze({ scaffeye: e.target.value })} /></label>
                <label className={LABEL}>Sachkonto<input className={FELD} value={aktiv.sachkonto} onChange={(e) => setze({ sachkonto: e.target.value })} /></label>
                <label className={LABEL}>Gerüstart<input className={FELD} value={aktiv.geruestart} onChange={(e) => setze({ geruestart: e.target.value })} /></label>
                <label className={LABEL}>Lastklasse<input className={FELD} value={aktiv.lastklasse} onChange={(e) => setze({ lastklasse: e.target.value })} /></label>
                <label className={LABEL}>Angefordert durch<input className={FELD} value={aktiv.angefordert_durch} onChange={(e) => setze({ angefordert_durch: e.target.value })} /></label>
                <label className={LABEL}>Angefordert am<input type="date" className={FELD} value={aktiv.angefordert_am} onChange={(e) => setze({ angefordert_am: e.target.value })} /></label>
                <label className={`${LABEL} sm:col-span-3`}>Bemerkung (nur intern)<input className={FELD} value={aktiv.bemerkung} onChange={(e) => setze({ bemerkung: e.target.value })} /></label>
              </Feldgruppe>

              <ProjektVerknuepfung einsatzId={aktiv.id} projektId={aktiv.projekt_id} werk={aktiv.werk} bezeichnung={aktiv.scaffeye} gespeichert={!!aktiv.id}
                onProjekt={(id) => setze({ projekt_id: id })} kannAblegen={{ anforderung: !!anf, unterschrieben: !!signiert }} onAblegen={ablegen} dateien={dateien} meldung={ablageMeldung} />
              <Feldgruppe className="space-y-2">
                <div className="font-semibold">Positionen der Anforderung</div>
                <table className="w-full border-collapse" data-testid="rwe-positionen">
                  <thead><tr className="text-left"><th className="p-1">Pos.</th><th className="p-1">Leistungsnr.</th><th className="p-1">Text</th><th className="p-1 text-right">Menge</th><th className="p-1">ME</th><th className="p-1 text-right">Einzelpreis</th><th className="p-1 text-right">Wert</th><th /></tr></thead>
                  <tbody>
                    {aktiv.positionen.map((p, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-1">{zeilen[i]?.pos}</td><td className="p-1">{p.leistungsnr}</td><td className="p-1">{p.leistungstext}</td>
                        <td className="p-1 text-right"><input className={`${FELD} w-20 text-right`} inputMode="decimal" aria-label={`Menge ${p.leistungsnr}`} placeholder={zahlText(zeilen[i]?.menge)} value={p.menge_manuell} onChange={(e) => setzePos(i, { menge_manuell: e.target.value })} /></td>
                        <td className="p-1">{p.einheit}</td>
                        <td className="p-1 text-right"><input className={`${FELD} w-20 text-right`} inputMode="decimal" aria-label={`Einzelpreis ${p.leistungsnr}`} value={p.einzelpreis} onChange={(e) => setzePos(i, { einzelpreis: e.target.value })} /></td>
                        <td className="p-1 text-right tabular-nums">{eur(zeilen[i]?.wert ?? 0)}</td>
                        <td className="p-1"><button className={KNOPF} onClick={() => setze({ positionen: aktiv.positionen.filter((_, j) => j !== i) })}>Entfernen</button></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t font-semibold"><td colSpan={6} className="p-1 text-right">Nettowert EUR</td><td className="p-1 text-right tabular-nums" data-testid="rwe-netto">{eur(nettoSumme(zeilen))}</td><td /></tr></tfoot>
                </table>
                <div className="text-slate-500">Leere Menge: wird aus den Regiezetteln berechnet (Stunden bzw. An-/Abfahrten). Eine eingetragene Menge hat Vorrang.</div>
                <select className={FELD} aria-label="Leistung hinzufügen" value="" onChange={(e) => { const l = leistungen.find((x) => x.id === e.target.value); if (l) { const p = positionAusLeistung({ ...l, einzelpreis: Number(l.einzelpreis) }); setze({ positionen: [...aktiv.positionen, { ...p, ises_nr: p.ises_nr || '', einzelpreis: zahlText(p.einzelpreis), menge_manuell: '' }] }) } }}>
                  <option value="">+ Leistung aus Rahmenpreisliste hinzufügen</option>
                  {leistungen.filter((l) => l.aktiv).map((l) => <option key={l.id} value={l.id}>{l.leistungsnr} {l.leistungstext}</option>)}
                </select>
              </Feldgruppe>

              <Feldgruppe className="space-y-2">
                <div className="font-semibold">Regiezettel</div>
                <table className="w-full border-collapse" data-testid="rwe-zettel">
                  <thead><tr className="text-left"><th className="p-1">Datum</th><th className="p-1">Mitarbeiter</th><th className="p-1 text-right">Stunden</th><th className="p-1 text-right">An-/Abfahrten</th><th /></tr></thead>
                  <tbody>{aktiv.zettel.map((z) => (
                    <tr key={z.id} className="border-t"><td className="p-1">{z.datum.split('-').reverse().join('.')}</td><td className="p-1">{z.mitarbeiter}</td><td className="p-1 text-right">{zahlText(z.stunden)}</td><td className="p-1 text-right">{zahlText(z.anfahrten)}</td>
                      <td className="p-1"><button className={KNOPF} onClick={() => zettelLoeschen(z.id)}>Entfernen</button></td></tr>
                  ))}</tbody>
                </table>
                <div className="flex flex-wrap items-end gap-2">
                  <label className={LABEL}>Datum<input type="date" className={FELD} value={neuZettel.datum} onChange={(e) => setNeuZettel({ ...neuZettel, datum: e.target.value })} /></label>
                  <label className={LABEL}>Mitarbeiter<input className={FELD} value={neuZettel.mitarbeiter} onChange={(e) => setNeuZettel({ ...neuZettel, mitarbeiter: e.target.value })} /></label>
                  <label className={LABEL}>Stunden<input className={`${FELD} w-20 text-right`} inputMode="decimal" value={neuZettel.stunden} onChange={(e) => setNeuZettel({ ...neuZettel, stunden: e.target.value })} /></label>
                  <label className={LABEL}>An-/Abfahrten<input className={`${FELD} w-20 text-right`} inputMode="decimal" value={neuZettel.anfahrten} onChange={(e) => setNeuZettel({ ...neuZettel, anfahrten: e.target.value })} /></label>
                  <button className={KNOPF} onClick={zettelSpeichern}>Zettel hinzufügen</button>
                </div>
                <div className="space-y-1" data-testid="rwe-zeiten">
                  <button className={KNOPF} disabled={!aktiv.id || !aktiv.projekt_id} data-testid="rwe-zeiten-laden" onClick={zeitenLaden}>Stunden aus der Zeiterfassung vorschlagen</button>
                  {zeitVorschlag && (
                    <div className="border px-3 py-2 space-y-1" style={{ borderColor: '#d0d3d6' }}>
                      {zeitVorschlag.meldung && <div>{zeitVorschlag.meldung}</div>}
                      {zeitVorschlag.items.map((v, i) => (
                        <label key={`${v.datum}${v.mitarbeiter}`} className="flex items-center gap-2"><input type="checkbox" checked={v.an} onChange={(e) => setZeitVorschlag({ ...zeitVorschlag, items: zeitVorschlag.items.map((x, j) => (j === i ? { ...x, an: e.target.checked } : x)) })} />{v.datum.split('-').reverse().join('.')} · {v.mitarbeiter} · {zahlText(v.stunden)} Std.</label>
                      ))}
                      {zeitVorschlag.offen > 0 && <div className="text-slate-600">{zeitVorschlag.offen} Eintrag/Einträge sind noch nicht ausgestempelt und fehlen hier.</div>}
                      {zeitVorschlag.items.length > 0 && <><div className="text-slate-600">Die An-/Abfahrten werden mit 0 übernommen und müssen von Hand eingetragen werden.</div><button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} data-testid="rwe-zeiten-uebernehmen" onClick={zeitenUebernehmen}>Ausgewählte als Regiezettel übernehmen</button></>}
                    </div>
                  )}
                  {aktiv.projekt_id && <div className="text-slate-500">Mitarbeiter und Fahrzeuge für diesen Einsatz planst du in der <a className="underline" href="/disposition">Disposition</a>; Material wird im Lager auf das Projekt gebucht.</div>}
                </div>
              </Feldgruppe>

              <Feldgruppe className="space-y-2">
                <div className="font-semibold">iSES-Beleg und Rechnung an RWE</div>
                {!aktiv.ses_nr && !isesInfo && <div className="text-slate-600">Noch kein iSES-Beleg eingelesen. Links „iSES-Beleg (PDF) einlesen“ wählen. Er übernimmt SES-Nr., Bestellposition, Zeitraum, Kontierung und die Positionen mit Mengen.</div>}
                {isesInfo && (
                  <div data-testid="rwe-ises-info" className="space-y-1">
                    <div>Status im Beleg: <b>{isesInfo.status || 'nicht gefunden'}</b>{isesInfo.netto !== null && <> · Netto laut Beleg: <b>{eur(isesInfo.netto)}</b></>}</div>
                    {isesInfo.hinweise.length > 0 ? <div className="border px-3 py-2" style={{ background: '#fffbe6', borderColor: '#d0d3d6' }} data-testid="rwe-ises-hinweise">{isesInfo.hinweise.map((h) => <div key={h}>{h}</div>)}</div> : <div className="text-slate-600">Keine Auffälligkeit beim Einlesen gefunden.</div>}
                  </div>
                )}
                {!isesInfo && aktiv.ises_status && <div>Status im Beleg (beim Einlesen): <b>{aktiv.ises_status}</b>{aktiv.ises_netto != null && <> · Netto laut Beleg: <b>{eur(Number(aktiv.ises_netto))}</b></>}</div>}
                {zeilen.length > 0 && (() => { const v = bruttoVorschau(nettoSumme(zeilen)); return <div data-testid="rwe-brutto">Netto {eur(v.netto)} · 19 % USt. {eur(v.ust)} · Brutto {eur(v.brutto)} <span className="text-slate-500">(Vorschau, die Rechnung rechnet selbst)</span></div> })()}
                <div className="flex gap-2 flex-wrap items-center">
                  <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet || !aktiv.id || !aktiv.projekt_id || !zeilen.some((z) => z.menge > 0)} data-testid="rwe-rechnung-anlegen" onClick={rechnungAnlegen}>Rechnungsentwurf an RWE anlegen</button>
                  {aktiv.rechnungs_entwurf_id && <a className="underline" href={`/rechnungen?entwurf=${aktiv.rechnungs_entwurf_id}`} data-testid="rwe-entwurf-link">Rechnungsentwurf öffnen</a>}
                </div>
                {(!aktiv.id || !aktiv.projekt_id) && <div className="text-slate-500">Voraussetzung: Einsatz gespeichert und mit einem Projekt (Kunde RWE) verknüpft.</div>}
                {gutschriftInfo && gutschriftInfo.einsatzId === aktiv.id && (() => { const { g, hinweise: gh } = gutschriftInfo; return (
                  <div className="border-t pt-2 space-y-1" data-testid="rwe-gutschrift-info">
                    <div className="font-semibold">Gutschrift von RWE (eingelesen, noch nicht gespeichert)</div>
                    <div>Beleg <b>{g.belegNr}</b>{g.datum && <> vom {g.datum.split('-').reverse().join('.')}</>}{g.referenz && <> · Referenz {g.referenz}</>}</div>
                    {g.positionen.map((p) => <div key={p.pos} className="tabular-nums">{p.pos}. {p.text} · {zahlText(p.menge)} {p.einheit} × {eur(p.einzelpreis)} = {eur(p.wert)}</div>)}
                    <div>Netto <b>{g.nettowert !== null ? eur(g.nettowert) : '-'}</b> · USt. {g.steuerbetrag !== null ? eur(g.steuerbetrag) : '-'}{g.steuersatz !== null && <> ({zahlText(g.steuersatz)} %)</>} · Endbetrag <b>{g.endbetrag !== null ? eur(g.endbetrag) : '-'}</b></div>
                    {g.skontoProzent !== null && <div>Skonto {zahlText(g.skontoProzent)} % innerhalb von {g.skontoTage} Tagen{g.bezugsdatum && <>, bezogen auf den {g.bezugsdatum.split('-').reverse().join('.')}</>}{g.skontoBis && <>: bis <b>{g.skontoBis.split('-').reverse().join('.')}</b></>}. Die Frist ist aus dem Bezugsdatum berechnet.{(() => { const sb = skontoBetraege(g.endbetrag, g.skontoProzent); return sb ? <> Skonto vom Bruttobetrag: <b>{eur(sb.skonto)}</b>, Zahlbetrag nach Abzug: <b>{eur(sb.zahlbetrag)}</b>.</> : null })()}</div>}
                    {gh.length > 0 ? <div className="border px-3 py-2" style={{ background: '#fffbe6', borderColor: '#d0d3d6' }} data-testid="rwe-gutschrift-hinweise">{gh.map((h) => <div key={h}>{h}</div>)}</div> : <div className="text-slate-600" data-testid="rwe-gutschrift-ok">Keine Auffälligkeit beim Abgleich mit dem Einsatz gefunden.</div>}
                    <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet || !aktiv.id} data-testid="rwe-gutschrift-speichern" onClick={gutschriftSpeichern}>Gutschrift am Einsatz speichern</button>
                  </div>) })()}
                {aktiv.gutschrift_nr && <div data-testid="rwe-gutschrift-gespeichert">Gutschrift von RWE: <b>{aktiv.gutschrift_nr}</b>{aktiv.gutschrift_datum && <> vom {aktiv.gutschrift_datum.split('-').reverse().join('.')}</>}{aktiv.gutschrift_netto != null && <> · Netto {eur(Number(aktiv.gutschrift_netto))}</>}{aktiv.gutschrift_brutto != null && <> · Endbetrag {eur(Number(aktiv.gutschrift_brutto))}</>}{aktiv.gutschrift_skonto_bis && <> · Skonto {zahlText(aktiv.gutschrift_skonto_prozent)} % bis {aktiv.gutschrift_skonto_bis.split('-').reverse().join('.')}</>}{(() => { const sb = skontoBetraege(Number(aktiv.gutschrift_brutto), Number(aktiv.gutschrift_skonto_prozent)); return sb && aktiv.gutschrift_skonto_bis ? <> · Zahlbetrag mit Skonto {eur(sb.zahlbetrag)} (Skonto {eur(sb.skonto)})</> : null })()}</div>}
                {rechnungMeldung && <div data-testid="rwe-rechnung-meldung">{rechnungMeldung.startsWith('Rechnungsentwurf angelegt') ? <>Rechnungsentwurf angelegt. <a className="underline" href={rechnungMeldung.split(': ')[1]}>Jetzt öffnen, prüfen und festschreiben</a></> : rechnungMeldung}</div>}
              </Feldgruppe>
              {hinweise.length > 0 && <div className="border px-3 py-2" style={{ background: '#fffbe6', borderColor: '#d0d3d6' }} data-testid="rwe-hinweise">{hinweise.map((h) => <div key={h}>{h}</div>)}</div>}
              <div className="flex flex-wrap gap-2">
                <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet} onClick={speichern}>Einsatz speichern</button>
                <button className={KNOPF} onClick={pdf} disabled={!zeilen.length}>Erfassungsblatt als PDF</button>
                {aktiv.id && <button className={KNOPF} onClick={loeschen}>Einsatz löschen</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
