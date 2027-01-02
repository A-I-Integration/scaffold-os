'use client'

import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  angebot, berechneAufmass, datumKurz, entfernbar, ereignisTexte, haltStandFest, leistungsstand, letzterStand, naechsteKennung, rechnungHinweis, rechnungsPositionen, rechnungsPositionenZuwachs, zuwachs, normalisiereStand, ohneBereich, ohneEreignis, ohnePosition, ohneZeile, vergleicheOz,
  LEERER_STAND, type AmBereich, type AmEreignis, type AmPosition, type AmPositionArt, type AmZeile, type Aufmass, type AufmassStand,
} from '@/lib/aufmass-kern'
import { erzeugeZusammenstellungPdf } from '@/lib/aufmass-zusammenstellung-pdf'
import { erzeugeAufmassAngebotPdf } from '@/lib/aufmass-angebot-pdf'
import { positionenAusLv } from '@/lib/aufmass-lv'
import { abschnitteVorOrt, uebernimmVorOrt, zeileAusEingabe, type SchnellEingabe } from '@/lib/aufmass-vorort'
import { LV_ART_LABEL, type ProjektLv } from '@/lib/projekt-lv'
import { DICHT, FELD, KNOPF, KNOPF_HAUPT, KNOPF_WARN, LABEL, TD, TD_TEXT, TH_L, TH_R, ZAHL, ZELLE_IN, Fehlerzeile, Feldgruppe, Seitenkopf, eur } from '@/components/fachtabelle/dicht'

// ============================================================
// SCAFFOLD OS – Aufmaß eines Auftrags erfassen (Bereiche, Aufbau/Abbau, LV-Positionen, Maßzeilen, Teilabbau)
// und als Zusammenstellung drucken. Gerechnet wird ausschließlich in lib/aufmass-kern.ts.
// Gespeichert wird auf Knopfdruck im Auftrag (projects.data.aufmassStand) über die bestehende Auftragsroute.
// ============================================================

interface Projekt { id: string; name: string | null; adresse: string | null; customer_id: string | null; data?: Record<string, unknown> | null }
interface Adresse { name?: string | null; company_name?: string | null; street?: string | null; zip?: string | null; city?: string | null; kundennummer?: string | number | null }

const zahl = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const heute = () => new Date().toLocaleDateString('sv-SE')
const neueId = () => crypto.randomUUID()
const SCHNELL = 'h-[44px] border px-2 bg-white text-[16px] w-full'
const zeileText = (teile: (string | null | undefined)[]) => teile.map((t) => (t ?? '').trim()).filter(Boolean).join(' · ')
const ART_NAME: Record<AmPositionArt, string> = { titel: 'Titel', leistung: 'Leistung', miete: 'Vorhaltung' }

/** Abschnitt mit Titelzeile ÜBER der Tabelle: Titel, Knöpfe, kurzer Hinweis. */
function Abschnitt({ titel, knoepfe, hinweis, children }: { titel: string; knoepfe?: ReactNode; hinweis?: ReactNode; children: ReactNode }) {
  return (
    <section className="border bg-white" style={{ borderColor: DICHT.rand }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-b text-[12.5px]" style={{ background: DICHT.kopfFlaeche, borderColor: DICHT.rand }}>
        <h2 className="font-bold">{titel}</h2>{knoepfe}{hinweis && <span className="text-[12px]">{hinweis}</span>}
      </div>
      {children}
    </section>
  )
}

export default function AufmassErfassung({ projectId }: { projectId: string }) {
  const [projekt, setProjekt] = useState<Projekt | null>(null)
  const [firma, setFirma] = useState<Adresse | null>(null)
  const [kunde, setKunde] = useState<Adresse | null>(null)
  const [projektnummer, setProjektnummer] = useState('')
  const [stand, setStand] = useState<AufmassStand>(LEERER_STAND)
  const [geaendert, setGeaendert] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [langtextOffen, setLangtextOffen] = useState<string | null>(null)
  const router = useRouter()
  // Gespeicherte Leistungsverzeichnisse des Auftrags (erst auf Wunsch geladen)
  const [lvListe, setLvListe] = useState<ProjektLv[] | null>(null)
  const [lvWahl, setLvWahl] = useState('')
  // Abrechnen (Übergabe an die Rechnung) ist Sache des Büros; die Bauleitung erfasst nur
  const [rolle, setRolle] = useState('')
  useEffect(() => { fetch('/api/me', { cache: 'no-store' }).then((r) => r.json()).then((j) => setRolle(typeof j?.role === 'string' ? j.role : '')).catch(() => {}) }, [])
  const darfAbrechnen = rolle === 'admin' || rolle === 'disponent'
  // Schnellerfassung: eine Maßzeile aus wenigen großen Feldern (Tablet); auf schmalem Bildschirm immer sichtbar
  const [schnellOffen, setSchnellOffen] = useState(false)
  const [schnell, setSchnell] = useState<SchnellEingabe>({ positionId: '', bereichId: '', bezeichnung: '', anzahl: '', laenge: '', hoehe: '' })

  const laden = useCallback(() => fetch(`/api/projects?id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    if (!j.success) throw new Error(j.error || 'Der Auftrag konnte nicht geladen werden.')
    const p = j.project as Projekt
    setProjekt(p); setStand(normalisiereStand(p.data?.aufmassStand)); setGeaendert(false); setFehler('')
    // Kopfdaten für den Druck: fehlen sie, bleibt die Zeile im PDF leer – das Aufmaß funktioniert trotzdem
    fetch('/api/company').then((r) => r.json()).then((c) => setFirma(c?.success ? c.company ?? null : null)).catch(() => {})
    if (p.customer_id) fetch(`/api/kunden?id=${encodeURIComponent(p.customer_id)}`).then((r) => r.json()).then((k) => setKunde(k?.success && Array.isArray(k.kunden) ? k.kunden[0] ?? null : null)).catch(() => {})
    fetch(`/api/cad/projektnummer?project_id=${encodeURIComponent(projectId)}`).then((r) => r.json()).then((n) => { if (n?.success && typeof n.projektnummer === 'string') setProjektnummer(n.projektnummer) }).catch(() => {})
  }).catch((e) => { setFehler(e instanceof Error ? e.message : 'Der Auftrag konnte nicht geladen werden.') }), [projectId])
  useEffect(() => { void laden() }, [laden])

  // Ungespeicherte Änderungen: beim Schließen des Fensters nachfragen
  useEffect(() => {
    if (!geaendert) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [geaendert])

  const a = stand.aufmass
  const setze = (neu: Aufmass) => { setStand((s) => ({ ...s, aufmass: neu })); setGeaendert(true); setMeldung('') }
  const setzeKopf = (p: Partial<AufmassStand>) => { setStand((s) => ({ ...s, ...p })); setGeaendert(true); setMeldung('') }

  const ergebnis = useMemo(() => berechneAufmass(a, { abrechnungsende: stand.abrechnungsende || null }), [a, stand.abrechnungsende])
  const texte = useMemo(() => ereignisTexte(a), [a])
  const mengeVon = useMemo(() => { const m = new Map<string, { menge: number; abgebaut: number }>(); for (const p of ergebnis.positionen) for (const z of p.zeilen) m.set(z.zeile.id, { menge: z.menge, abgebaut: z.abgebaut }); return m }, [ergebnis])
  const stand_ = useMemo(() => leistungsstand(ergebnis), [ergebnis])
  const betragVon = useMemo(() => new Map(stand_.zeilen.map((z) => [z.positionId, z])), [stand_])
  const letzter = useMemo(() => letzterStand(stand.abrechnungen), [stand.abrechnungen])
  const zuwachs_ = useMemo(() => zuwachs(ergebnis, letzter), [ergebnis, letzter])
  const zuwachsVon = useMemo(() => new Map(zuwachs_.zeilen.map((z) => [z.positionId, z])), [zuwachs_])
  const hinweisZeilen = useMemo(() => new Set(ergebnis.hinweise.map((h) => h.zeileId).filter(Boolean)), [ergebnis])
  const positionen = useMemo(() => [...a.positionen].sort((x, y) => vergleicheOz(x.oz, y.oz)), [a.positionen])
  const leistungen = positionen.filter((p) => p.art === 'leistung')
  const mieten = positionen.filter((p) => p.art === 'miete')
  const bereiche = useMemo(() => [...a.bereiche].sort((x, y) => x.nr - y.nr), [a.bereiche])

  async function speichern() {
    setLaeuft(true); setFehler(''); setMeldung('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projectId, data: { aufmassStand: normalisiereStand(stand) } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.success === false) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setGeaendert(false); setMeldung('Gespeichert.')
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') } finally { setLaeuft(false) }
  }

  function drucken() {
    if (!a.zeilen.length) { setFehler('Es gibt noch keine Maßzeile.'); return }
    const doc = erzeugeZusammenstellungPdf(ergebnis, {
      absender: zeileText([firma?.company_name ?? firma?.name, firma?.street, zeileText([firma?.zip, firma?.city]).replace(' · ', ' ')]),
      empfaenger: zeileText([kunde?.name, kunde?.street, zeileText([kunde?.zip, kunde?.city]).replace(' · ', ' ')]),
      bauvorhaben: projekt?.name || '', baustellenAnschrift: projekt?.adresse || undefined,
      rechnungNr: stand.rechnungNr || undefined, datum: heute(), projektnummer: projektnummer || undefined,
      kundennummer: kunde?.kundennummer != null && kunde.kundennummer !== '' ? String(kunde.kundennummer) : undefined,
    })
    doc.save(dateiName('Zusammenstellung'))
  }

  const dateiName = (art: string) => `${art}_${(projekt?.name || 'Auftrag').replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 60) || 'Auftrag'}_${heute()}.pdf`
  function angebotDrucken() {
    const an = angebot(a)
    if (!an.zeilen.some((z) => z.art !== 'titel')) { setFehler('Es gibt noch keine Position für ein Angebot.'); return }
    if (!an.zeilen.some((z) => z.einheitspreis !== null)) { setFehler('Für ein Angebot braucht mindestens eine Position einen Einheitspreis.'); return }
    setFehler('')
    erzeugeAufmassAngebotPdf(an, {
      firma: (firma as Record<string, unknown> | null) ?? null,
      empfaenger: [kunde?.name ?? '', kunde?.street ?? '', zeileText([kunde?.zip, kunde?.city]).replace(' · ', ' ')].filter(Boolean),
      bauvorhaben: projekt?.name || '', baustellenAnschrift: projekt?.adresse || undefined, angebotNr: stand.angebotNr || undefined, datum: heute(),
      projektnummer: projektnummer || undefined, kundennummer: kunde?.kundennummer != null && kunde.kundennummer !== '' ? String(kunde.kundennummer) : undefined,
    }).save(dateiName('Angebot'))
  }

  // Übergabe an das Rechnungsformular (dort gelten alle Rechnungsregeln; angelegt wird erst dort auf Knopfdruck)
  function rechnungVorbereiten(nurZuwachs: boolean) {
    setFehler('')
    if (geaendert) { setFehler('Bitte zuerst speichern, dann die Rechnung vorbereiten.'); return }
    const r = nurZuwachs ? rechnungsPositionenZuwachs(ergebnis, letzter) : { ...rechnungsPositionen(ergebnis), minderungen: [] as string[] }
    if (!r.positionen.length) { setFehler(nurZuwachs ? 'Seit dem letzten festgehaltenen Stand ist nichts dazugekommen.' : 'Keine Position mit Menge und Einheitspreis – nichts abzurechnen.'); return }
    const bis = stand.abrechnungsende ? ` bis ${datumKurz(stand.abrechnungsende)}` : ''
    const notiz = [
      nurZuwachs && letzter
        ? `Zuwachs laut Aufmaß${bis} seit dem Stand vom ${datumKurz(letzter.stichtag)}${letzter.rechnungNr ? ` (Rechnung ${letzter.rechnungNr})` : ''}.`
        : `Leistungsstand laut Aufmaß${bis} (aufgelaufene Mengen). Bereits gestellte Abschlagsrechnungen bitte abziehen.`,
      'Anlage: Zusammenstellung zum Aufmaß.',
      r.minderungen.length ? `Minderung gegenüber dem letzten Stand: ${r.minderungen.join('; ')}` : '',
      r.uebersprungen.length ? `Nicht übernommen: ${r.uebersprungen.join('; ')}` : '',
    ].filter(Boolean).join('\n')
    try {
      sessionStorage.setItem('scaffold_invoice_draft', JSON.stringify({
        customer_name: kunde?.name || '', customer_address: zeileText([kunde?.street, zeileText([kunde?.zip, kunde?.city]).replace(' · ', ' ')]).replace(' · ', ', '),
        notes: notiz, positions: r.positionen, project_id: projectId,
        // Nach dem Anlegen hält das Rechnungsformular den Abrechnungsstand mit der Rechnungsnummer fest (Anlage „Zusammenstellung“)
        aufmass_stand: true,
      }))
    } catch { setFehler('Der Rechnungsentwurf konnte nicht zwischengespeichert werden.'); return }
    router.push('/rechnungen?neu=1')
  }

  // Abrechnungsstand festhalten: merkt sich die bis zum Abrechnungsende aufgelaufenen Mengen als abgerechnet
  function standFesthalten() {
    const r = haltStandFest(ergebnis, stand.abrechnungen, { id: neueId(), rechnungNr: stand.rechnungNr, heute: heute() })
    if (!r.ok) { setFehler(r.grund); return }
    if (!window.confirm(`Den Leistungsstand bis ${datumKurz(r.stand.stichtag)}${r.stand.rechnungNr ? ` als mit Rechnung ${r.stand.rechnungNr} abgerechnet` : ' als abgerechnet'} festhalten?\n\nDanach zeigt das Ergebnis nur noch, was seither dazukommt.`)) return
    setFehler('')
    setzeKopf({ abrechnungen: [...stand.abrechnungen, r.stand] })
  }

  // ── Bereiche und Ereignisse ──
  const neuerBereich = () => setze({ ...a, bereiche: [...a.bereiche, { id: neueId(), nr: Math.max(0, ...a.bereiche.map((b) => b.nr)) + 1, bezeichnung: '' }] })
  const aendereBereich = (id: string, p: Partial<AmBereich>) => setze({ ...a, bereiche: a.bereiche.map((b) => (b.id === id ? { ...b, ...p } : b)) })
  const neuesEreignis = (bereichId: string, art: AmEreignis['art']) => setze({ ...a, ereignisse: [...a.ereignisse, { id: neueId(), bereichId, art, datum: heute() }] })
  const aendereEreignis = (id: string, p: Partial<AmEreignis>) => setze({ ...a, ereignisse: a.ereignisse.map((e) => (e.id === id ? { ...e, ...p } : e)) })

  // ── Positionen ──
  const neuePosition = (art: AmPositionArt) => setze({ ...a, positionen: [...a.positionen, { id: neueId(), oz: '', art, kurztext: '', langtext: '', ...(art === 'leistung' ? { einheit: 'm²', grundvorhaltungWochen: 0 } : {}) }] })
  const aenderePosition = (id: string, p: Partial<AmPosition>) => setze({ ...a, positionen: a.positionen.map((x) => (x.id === id ? { ...x, ...p } : x)) })

  // ── Positionen aus einem gespeicherten Leistungsverzeichnis übernehmen ──
  function lvLaden() {
    setFehler(''); setMeldung('')
    fetch(`/api/projekt-lv?project_id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      const liste: ProjektLv[] = j?.success && Array.isArray(j.versionen) ? j.versionen : []
      setLvListe(liste); setLvWahl(liste[0]?.id ?? '')
      if (!liste.length) setFehler('Zu diesem Auftrag ist kein Leistungsverzeichnis gespeichert (Kundenordner, Reiter „Leistungsverzeichnis“).')
    }).catch(() => setFehler('Die Leistungsverzeichnisse konnten nicht geladen werden.'))
  }
  function lvUebernehmen() {
    const v = lvListe?.find((x) => x.id === lvWahl)
    if (!v) return
    const r = positionenAusLv(v.lv, a.positionen.map((p) => p.oz), neueId)
    if (!r.positionen.length) { setFehler(`Nichts übernommen${r.uebersprungen.length ? `: ${r.uebersprungen.join('; ')}` : '.'}`); return }
    setFehler('')
    setze({ ...a, positionen: [...a.positionen, ...r.positionen] })
    const n = r.positionen.filter((p) => p.art !== 'titel').length
    setMeldung(`${n} ${n === 1 ? 'Position' : 'Positionen'} übernommen${r.zugeordnet ? `, ${r.zugeordnet} ${r.zugeordnet === 1 ? 'Vorhalteposition' : 'Vorhaltepositionen'} zugeordnet` : ''}${r.uebersprungen.length ? `; nicht übernommen: ${r.uebersprungen.join('; ')}` : ''}. Bitte Zuordnung und Grundvorhaltezeit prüfen.`)
    setLvListe(null)
  }

  // ── Maßzeilen ──
  const letzte = a.zeilen.filter((z) => !z.teilabbauVon).at(-1)
  function neueZeile() {
    const positionId = letzte?.positionId ?? leistungen[0]?.id
    const bereichId = letzte?.bereichId ?? bereiche[0]?.id
    if (!positionId || !bereichId) { setFehler('Bitte zuerst einen Bereich und eine Leistungsposition anlegen.'); return }
    const ersterAufbau = a.ereignisse.filter((e) => e.bereichId === bereichId && e.art === 'aufbau').sort((x, y) => x.datum.localeCompare(y.datum))[0]
    setFehler('')
    setze({ ...a, zeilen: [...a.zeilen, { id: neueId(), kennung: naechsteKennung(a, bereichId), positionId, bereichId, bezeichnung: '', aufbauEreignisId: letzte?.bereichId === bereichId ? letzte.aufbauEreignisId : ersterAufbau?.id ?? null }] })
  }
  // Maße aus dem Aufmaß vor Ort (Hauptfassade und Abschnitte) als Maßzeilen übernehmen
  const vorOrt = abschnitteVorOrt(projekt?.data?.step2)
  function vorOrtUebernehmen() {
    const positionId = letzte?.positionId ?? leistungen[0]?.id
    const bereichId = letzte?.bereichId ?? bereiche[0]?.id
    if (!positionId || !bereichId) { setFehler('Bitte zuerst einen Bereich und eine Leistungsposition anlegen.'); return }
    const ersterAufbau = a.ereignisse.filter((e) => e.bereichId === bereichId && e.art === 'aufbau').sort((x, y) => x.datum.localeCompare(y.datum))[0]
    const r = uebernimmVorOrt(a, projekt?.data?.step2, { positionId, bereichId, aufbauEreignisId: ersterAufbau?.id ?? null }, neueId)
    setFehler('')
    if (r.neu > 0) setze(r.aufmass)
    setMeldung([
      r.neu > 0 ? `${r.neu} Maßzeile${r.neu === 1 ? '' : 'n'} aus dem Aufmaß vor Ort übernommen – Position und Bereich bitte prüfen.` : 'Keine neuen Maße vor Ort.',
      r.unveraendert > 0 ? `${r.unveraendert} schon übernommen.` : '',
      r.abweichend.length > 0 ? `Vor Ort geändert, hier nicht überschrieben: ${r.abweichend.join('; ')}` : '',
    ].filter(Boolean).join(' '))
  }
  const schnellZiel = { positionId: schnell.positionId || letzte?.positionId || leistungen[0]?.id || '', bereichId: schnell.bereichId || letzte?.bereichId || bereiche[0]?.id || '' }
  function schnellHinzu() {
    const r = zeileAusEingabe(a, { ...schnell, ...schnellZiel }, neueId)
    if ('fehler' in r) { setFehler(r.fehler); return }
    setFehler(''); setze(r.aufmass)
    setSchnell({ ...schnell, ...schnellZiel, bezeichnung: '', anzahl: '', laenge: '', hoehe: '' })
  }
  function neuerTeilabbau(mutter: AmZeile) {
    const z: AmZeile = { id: neueId(), kennung: naechsteKennung(a, mutter.bereichId), positionId: mutter.positionId, bereichId: mutter.bereichId, bezeichnung: 'Teilabbau', anzahl: mutter.anzahl ?? null, hoehe: mutter.hoehe ?? null, teilabbauVon: mutter.id }
    const i = a.zeilen.findLastIndex((x) => x.id === mutter.id || x.teilabbauVon === mutter.id)
    setze({ ...a, zeilen: [...a.zeilen.slice(0, i + 1), z, ...a.zeilen.slice(i + 1)] })
  }
  const aendereZeile = (id: string, p: Partial<AmZeile>) => setze({
    ...a, zeilen: a.zeilen.map((z) => {
      if (z.id === id) return { ...z, ...p, ...(p.bereichId && p.bereichId !== z.bereichId ? { aufbauEreignisId: null, abbauEreignisId: null } : {}) }
      // Teilabbau folgt Bereich und Position seiner Maßzeile
      if (z.teilabbauVon === id && (p.bereichId || p.positionId)) return { ...z, ...(p.bereichId ? { bereichId: p.bereichId, abbauEreignisId: null } : {}), ...(p.positionId ? { positionId: p.positionId } : {}) }
      return z
    }),
  })
  const ereignisWahl = (bereichId: string, art: AmEreignis['art']) => a.ereignisse.filter((e) => e.bereichId === bereichId && e.art === art).map((e) => texte.get(e.id)).filter((e): e is NonNullable<typeof e> => !!e).sort((x, y) => x.datum.localeCompare(y.datum))

  const zelle = (wert: string | number | null | undefined, onChange: (v: string) => void, extra = '', platz = '') =>
    <input className={`${ZELLE_IN} ${extra} ${rechnungHinweis(wert) === 'Nicht lesbar' ? 'text-[#b91c1c]' : ''}`} value={wert ?? ''} placeholder={platz} title={rechnungHinweis(wert) || undefined} onChange={(e) => onChange(e.target.value)} />
  const wahl = (wert: string, onChange: (v: string) => void, optionen: { id: string; text: string }[], leer = '–') => (
    <select className={`${ZELLE_IN} pr-0`} value={wert} onChange={(e) => onChange(e.target.value)}>
      <option value="">{leer}</option>
      {optionen.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
    </select>
  )
  const loeschen = (titel: string, onClick: () => void, aus = false) => <button type="button" title={titel} aria-label={titel} disabled={aus} onClick={onClick} className="h-[22px] w-full text-[13px] hover:bg-[#f3d6d6] disabled:opacity-30">✕</button>

  if (fehler && !projekt) return <div className="p-3"><Fehlerzeile>{fehler}</Fehlerzeile></div>
  if (!projekt) return <div className="p-3 text-[12.5px]">Lade…</div>

  return (
    <div className="p-3 flex flex-col gap-2 text-[12.5px]" data-testid="aufmass-erfassung">
      <Seitenkopf titel={`Aufmaß · ${projekt.name || 'Auftrag'}`} hinweis={geaendert ? 'Ungespeicherte Änderungen' : 'Bereiche und Ereignisse anlegen, Positionen anlegen, dann Maßzeilen erfassen'} />
      <Feldgruppe className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>Abrechnungsende<input type="date" className={`${FELD} w-[130px]`} value={stand.abrechnungsende} onChange={(e) => setzeKopf({ abrechnungsende: e.target.value })} data-testid="aufmass-abrechnungsende" /></label>
        <label className={LABEL}>Rechnungs-Nr. (leer = Probedruck)<input className={`${FELD} w-[170px]`} value={stand.rechnungNr} onChange={(e) => setzeKopf({ rechnungNr: e.target.value })} /></label>
        <label className={LABEL}>Angebots-Nr.<input className={`${FELD} w-[140px]`} value={stand.angebotNr} onChange={(e) => setzeKopf({ angebotNr: e.target.value })} data-testid="aufmass-angebotnr" /></label>
        <span className="text-[12px] self-center">{projekt.adresse || ''}</span>
        <span className="ml-auto flex items-center gap-2">
          {meldung && <span role="status" className="text-[12px]" style={{ color: '#17663a' }}>{meldung}</span>}
          <Link href="/aufmass/massenermittlung" className={`${KNOPF} inline-flex items-center`}>Zur Übersicht</Link>
          <button type="button" className={KNOPF} onClick={angebotDrucken} data-testid="aufmass-angebot">Angebot (PDF)</button>
          <button type="button" className={KNOPF} onClick={drucken} data-testid="aufmass-drucken">Zusammenstellung (PDF)</button>
          <button type="button" className={KNOPF_HAUPT} style={{ background: DICHT.hauptknopf }} disabled={laeuft || !geaendert} onClick={speichern} data-testid="aufmass-speichern">{laeuft ? 'Speichert …' : 'Speichern'}</button>
        </span>
      </Feldgruppe>
      {fehler && <Fehlerzeile>{fehler}</Fehlerzeile>}

      {/* ── 1. Bereiche ── */}
      <Abschnitt titel="1. Aufmaßbereiche" knoepfe={<><button type="button" className={KNOPF} onClick={neuerBereich} data-testid="aufmass-bereich-neu">+ Bereich</button></>} hinweis="Aufbau und Abbau je Bereich mit Datum eintragen; die Nummern (Erstaufbau, 2. Teilaufbau, 1. Teilabbau …) ergeben sich aus der Datumsfolge.">
        <table className="w-full border-collapse">
          <thead><tr><th className={`${TH_R} w-[50px]`}>Nr.</th><th className={`${TH_L} w-[260px]`}>Bezeichnung</th><th className={TH_L}>Montagen und Demontagen</th><th className={`${TH_L} w-[30px]`} /></tr></thead>
          <tbody>
            {bereiche.length === 0 && <tr><td colSpan={4} className={TD_TEXT}>Noch kein Bereich. Ein Bereich ist z. B. ein Gebäudeteil oder eine Fassadenseite.</td></tr>}
            {bereiche.map((b) => (
              <tr key={b.id} data-testid="aufmass-bereich">
                <td className={TD}>{zelle(b.nr, (v) => aendereBereich(b.id, { nr: Math.max(1, Math.floor(Number(v)) || 1) }), ZAHL)}</td>
                <td className={TD}>{zelle(b.bezeichnung, (v) => aendereBereich(b.id, { bezeichnung: v }), '', 'z. B. Haus West')}</td>
                <td className="border-b border-r border-[#c9ced3] px-1.5 py-0.5">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {(['aufbau', 'abbau'] as const).map((art) => (
                      <span key={art} className="flex flex-wrap items-center gap-1">
                        {ereignisWahl(b.id, art).map((e) => (
                          <span key={e.id} className="inline-flex items-center gap-1 border px-1" style={{ borderColor: DICHT.randHell, background: art === 'aufbau' ? '#eef6ee' : '#fbeeee' }} title={e.titel}>
                            <b>{e.kuerzel}.{art === 'aufbau' ? '▲' : '▼'}</b>
                            <input type="date" className="h-[20px] bg-transparent text-[12px] outline-none" value={e.datum} onChange={(ev) => aendereEreignis(e.id, { datum: ev.target.value })} aria-label={`Datum ${e.titel}`} />
                            {art === 'abbau' && <label className="inline-flex items-center gap-0.5 text-[11px]" title="Schlussabbau: der Bereich ist damit vollständig abgebaut"><input type="checkbox" checked={!!e.schluss} onChange={(ev) => aendereEreignis(e.id, { schluss: ev.target.checked })} />Schluss</label>}
                            <button type="button" title={`${e.titel} entfernen`} aria-label={`${e.titel} entfernen`} className="px-0.5 hover:bg-[#f3d6d6]" onClick={() => setze(ohneEreignis(a, e.id))}>✕</button>
                          </span>
                        ))}
                        <button type="button" className={KNOPF} onClick={() => neuesEreignis(b.id, art)} data-testid={`aufmass-${art}-neu`}>+ {art === 'aufbau' ? 'Aufbau' : 'Abbau'}</button>
                      </span>
                    ))}
                  </span>
                </td>
                <td className={TD}>{loeschen(entfernbar(a, 'bereich', b.id) ?? 'Bereich entfernen', () => setze(ohneBereich(a, b.id)), !!entfernbar(a, 'bereich', b.id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Abschnitt>

      {/* ── 2. Positionen ── */}
      <Abschnitt titel="2. LV-Positionen" knoepfe={<><button type="button" className={KNOPF} onClick={() => neuePosition('titel')}>+ Titel</button><button type="button" className={KNOPF} onClick={() => neuePosition('leistung')} data-testid="aufmass-leistung-neu">+ Leistung</button><button type="button" className={KNOPF} onClick={() => neuePosition('miete')} data-testid="aufmass-miete-neu">+ Vorhaltung</button>{lvListe && lvListe.length > 0
        ? <><select className={`${FELD} max-w-[300px]`} value={lvWahl} onChange={(e) => setLvWahl(e.target.value)} data-testid="aufmass-lv-wahl" aria-label="Leistungsverzeichnis wählen">{lvListe.map((v) => <option key={v.id} value={v.id}>{`Version ${v.version} · ${LV_ART_LABEL[v.art] ?? v.art}${v.titel ? ` · ${v.titel}` : ''}`}</option>)}</select><button type="button" className={KNOPF} onClick={lvUebernehmen} data-testid="aufmass-lv-uebernehmen">Übernehmen</button><button type="button" className={KNOPF} onClick={() => setLvListe(null)}>Abbrechen</button></>
        : <button type="button" className={KNOPF} onClick={lvLaden} data-testid="aufmass-lv-laden">Aus Leistungsverzeichnis übernehmen</button>}</>} hinweis="Zur Leistung gehört ihre Vorhalteposition; dort entstehen die Mietzeilen von selbst. Preis der Vorhaltung je Einheit und Woche.">
        <table className="w-full border-collapse">
          <thead><tr><th className={`${TH_L} w-[80px]`}>OZ</th><th className={`${TH_L} w-[100px]`}>Art</th><th className={TH_L}>Kurztext</th><th className={`${TH_L} w-[70px]`}>Einheit</th><th className={`${TH_R} w-[110px]`} title="Freie Vorhaltezeit in Wochen ab Aufbau; 0 = Miete ab dem Aufbautag">Grundvorh. (Wo)</th><th className={`${TH_L} w-[220px]`}>Vorhalteposition</th><th className={`${TH_R} w-[100px]`} title="Menge laut Leistungsverzeichnis: Grundlage für das Angebot. Abgerechnet wird die Menge aus dem Aufmaß.">LV-Menge</th><th className={`${TH_R} w-[100px]`} title="Einheitspreis netto je Einheit; bei Vorhaltung je Einheit und Woche">EP netto (€)</th><th className={`${TH_L} w-[80px]`}>Langtext</th><th className={`${TH_L} w-[30px]`} /></tr></thead>
          <tbody>
            {positionen.length === 0 && <tr><td colSpan={10} className={TD_TEXT}>Noch keine Position.</td></tr>}
            {positionen.map((p) => (
              <Fragment key={p.id}>
                <tr data-testid="aufmass-position" style={p.art === 'titel' ? { background: DICHT.gruppeFlaeche, fontWeight: 600 } : undefined}>
                  <td className={TD}>{zelle(p.oz, (v) => aenderePosition(p.id, { oz: v }), '', '1.1.1')}</td>
                  <td className={TD_TEXT}>{ART_NAME[p.art]}</td>
                  <td className={TD}>{zelle(p.kurztext, (v) => aenderePosition(p.id, { kurztext: v }))}</td>
                  <td className={TD}>{p.art === 'leistung' ? zelle(p.einheit, (v) => aenderePosition(p.id, { einheit: v })) : <span className="px-1.5">{p.art === 'miete' ? (ergebnis.positionen.find((x) => x.position.id === p.id)?.einheit ?? '') : ''}</span>}</td>
                  <td className={TD}>{p.art === 'leistung' ? zelle(p.grundvorhaltungWochen ?? 0, (v) => aenderePosition(p.id, { grundvorhaltungWochen: Math.max(0, Math.floor(Number(v)) || 0) }), ZAHL) : null}</td>
                  <td className={TD}>{p.art === 'leistung' ? wahl(p.mietPositionId ?? '', (v) => aenderePosition(p.id, { mietPositionId: v || undefined }), mieten.map((m) => ({ id: m.id, text: `${m.oz} ${m.kurztext}`.trim() })), 'keine Miete') : null}</td>
                  <td className={TD}>{p.art !== 'titel' && <input type="number" min={0} step="0.001" inputMode="decimal" className={`${ZELLE_IN} ${ZAHL}`} value={p.lvMenge ?? ''} onChange={(e) => aenderePosition(p.id, { lvMenge: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} aria-label={`LV-Menge ${p.oz}`} data-testid="aufmass-lvmenge" />}</td>
                  <td className={TD}>{p.art !== 'titel' && <input type="number" min={0} step="0.01" inputMode="decimal" className={`${ZELLE_IN} ${ZAHL}`} value={p.einheitspreis ?? ''} onChange={(e) => aenderePosition(p.id, { einheitspreis: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} aria-label={`Einheitspreis ${p.oz}`} data-testid="aufmass-preis" />}</td>
                  <td className={TD}>{p.art !== 'titel' && <button type="button" className="h-[22px] w-full hover:bg-[#f3f5f7]" onClick={() => setLangtextOffen(langtextOffen === p.id ? null : p.id)}>{p.langtext ? 'ändern' : 'erfassen'}</button>}</td>
                  <td className={TD}>{loeschen(entfernbar(a, 'position', p.id) ?? 'Position entfernen', () => setze(ohnePosition(a, p.id)), !!entfernbar(a, 'position', p.id))}</td>
                </tr>
                {langtextOffen === p.id && <tr><td colSpan={10} className="border-b border-[#c9ced3] p-1"><textarea className="w-full border p-1.5 text-[12.5px]" rows={6} value={p.langtext ?? ''} placeholder="Langtext der Position (erscheint in der Zusammenstellung unter dem Kurztext)" onChange={(e) => aenderePosition(p.id, { langtext: e.target.value })} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Abschnitt>

      {/* ── 3. Maßzeilen ── */}
      <Abschnitt titel="3. Maßzeilen" knoepfe={<><button type="button" className={KNOPF} onClick={neueZeile} data-testid="aufmass-zeile-neu">+ Maßzeile</button><button type="button" className={`${KNOPF} max-lg:hidden`} onClick={() => setSchnellOffen(!schnellOffen)} aria-pressed={schnellOffen} data-testid="aufmass-schnell-umschalten">Schnellerfassung</button>{vorOrt.length > 0 && <button type="button" className={KNOPF} onClick={vorOrtUebernehmen} data-testid="aufmass-vorort" title="Hauptfassade und Abschnitte aus dem Aufmaß vor Ort als Maßzeilen anlegen; schon übernommene werden nicht doppelt angelegt">{`Maße vor Ort übernehmen (${vorOrt.length})`}</button>}</>} hinweis="Ein Maß darf eine Rechnung sein, z. B. 2,65+2,5+2,65 oder 2*9,0. Abzug: Anzahl −1.">
        <form className={`${schnellOffen ? 'grid' : 'hidden max-lg:grid'} grid-cols-2 sm:grid-cols-6 gap-2 p-3 border-b text-[15px]`} style={{ borderColor: DICHT.rand }} onSubmit={(e) => { e.preventDefault(); schnellHinzu() }} data-testid="aufmass-schnell">
          <label className="col-span-2 sm:col-span-3 flex flex-col gap-1">Position<select className={SCHNELL} value={schnellZiel.positionId} onChange={(e) => setSchnell({ ...schnell, positionId: e.target.value })} data-testid="aufmass-schnell-position">{leistungen.map((p) => <option key={p.id} value={p.id}>{`${p.oz} ${p.kurztext}`.trim()}</option>)}</select></label>
          <label className="col-span-2 sm:col-span-3 flex flex-col gap-1">Bereich<select className={SCHNELL} value={schnellZiel.bereichId} onChange={(e) => setSchnell({ ...schnell, bereichId: e.target.value })} data-testid="aufmass-schnell-bereich">{bereiche.map((b) => <option key={b.id} value={b.id}>{`${b.nr} ${b.bezeichnung}`.trim()}</option>)}</select></label>
          <label className="col-span-2 sm:col-span-6 flex flex-col gap-1">Bezeichnung<input className={SCHNELL} value={schnell.bezeichnung} onChange={(e) => setSchnell({ ...schnell, bezeichnung: e.target.value })} placeholder="z. B. Achse A / 1-14" data-testid="aufmass-schnell-bezeichnung" /></label>
          <label className="flex flex-col gap-1 sm:col-span-1">Anzahl<input className={`${SCHNELL} text-right`} inputMode="decimal" value={schnell.anzahl} onChange={(e) => setSchnell({ ...schnell, anzahl: e.target.value })} placeholder="1" data-testid="aufmass-schnell-anzahl" />{rechnungHinweis(schnell.anzahl) && <span className={`text-right text-[12px] ${rechnungHinweis(schnell.anzahl) === 'Nicht lesbar' ? 'text-[#b91c1c]' : 'text-[#555]'}`} data-testid="aufmass-schnell-anzahl-ergebnis">{rechnungHinweis(schnell.anzahl)}</span>}</label>
          <label className="flex flex-col gap-1 sm:col-span-2">Länge (m)<input className={`${SCHNELL} text-right`} inputMode="decimal" value={schnell.laenge} onChange={(e) => setSchnell({ ...schnell, laenge: e.target.value })} data-testid="aufmass-schnell-laenge" />{rechnungHinweis(schnell.laenge) && <span className={`text-right text-[12px] ${rechnungHinweis(schnell.laenge) === 'Nicht lesbar' ? 'text-[#b91c1c]' : 'text-[#555]'}`} data-testid="aufmass-schnell-laenge-ergebnis">{rechnungHinweis(schnell.laenge)}</span>}</label>
          <label className="flex flex-col gap-1 sm:col-span-2">Höhe (m)<input className={`${SCHNELL} text-right`} inputMode="decimal" value={schnell.hoehe} onChange={(e) => setSchnell({ ...schnell, hoehe: e.target.value })} data-testid="aufmass-schnell-hoehe" />{rechnungHinweis(schnell.hoehe) && <span className={`text-right text-[12px] ${rechnungHinweis(schnell.hoehe) === 'Nicht lesbar' ? 'text-[#b91c1c]' : 'text-[#555]'}`} data-testid="aufmass-schnell-hoehe-ergebnis">{rechnungHinweis(schnell.hoehe)}</span>}</label>
          <button type="submit" className="h-[44px] self-end px-3 font-semibold text-white sm:col-span-1" style={{ background: DICHT.hauptknopf }} data-testid="aufmass-schnell-hinzu">Hinzufügen</button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[1180px]">
            <thead><tr>
              <th className={`${TH_L} w-[86px]`}>Kennung</th><th className={`${TH_L} w-[150px]`}>Position</th><th className={`${TH_L} w-[130px]`}>Bereich</th><th className={TH_L}>Bezeichnung</th>
              <th className={`${TH_R} w-[60px]`}>Anzahl</th><th className={`${TH_R} w-[90px]`}>Länge</th><th className={`${TH_R} w-[90px]`}>Höhe</th>
              <th className={`${TH_L} w-[112px]`}>Beginn</th><th className={`${TH_L} w-[112px]`}>Ende</th><th className={`${TH_R} w-[96px]`}>abgebaut</th><th className={`${TH_R} w-[96px]`}>Menge</th><th className={`${TH_L} w-[78px]`} /><th className={`${TH_L} w-[30px]`} />
            </tr></thead>
            <tbody>
              {a.zeilen.length === 0 && <tr><td colSpan={13} className={TD_TEXT}>Noch keine Maßzeile.</td></tr>}
              {a.zeilen.map((z) => {
                const teil = !!z.teilabbauVon
                const w = mengeVon.get(z.id)
                const einheit = a.positionen.find((p) => p.id === z.positionId)?.einheit ?? ''
                return (
                  <tr key={z.id} data-testid={teil ? 'aufmass-teilabbau' : 'aufmass-zeile'} style={hinweisZeilen.has(z.id) ? { background: DICHT.fehlerFlaeche } : teil ? { background: '#fbf7f2' } : undefined}>
                    <td className={TD}>{zelle(z.kennung, (v) => aendereZeile(z.id, { kennung: v }), teil ? 'pl-4 italic' : '')}</td>
                    <td className={TD}>{teil ? null : wahl(z.positionId, (v) => v && aendereZeile(z.id, { positionId: v }), leistungen.map((p) => ({ id: p.id, text: `${p.oz} ${p.kurztext}`.trim() })))}</td>
                    <td className={TD}>{teil ? null : wahl(z.bereichId, (v) => v && aendereZeile(z.id, { bereichId: v }), bereiche.map((b) => ({ id: b.id, text: `${b.nr} ${b.bezeichnung}`.trim() })))}</td>
                    <td className={TD}>{zelle(z.bezeichnung, (v) => aendereZeile(z.id, { bezeichnung: v }), teil ? 'italic' : '', 'z. B. Achse A / 1-14')}</td>
                    <td className={TD}>{zelle(z.anzahl, (v) => aendereZeile(z.id, { anzahl: v }), ZAHL)}</td>
                    <td className={TD}>{zelle(z.laenge, (v) => aendereZeile(z.id, { laenge: v }), ZAHL)}</td>
                    <td className={TD}>{zelle(z.hoehe, (v) => aendereZeile(z.id, { hoehe: v }), ZAHL)}</td>
                    <td className={TD}>{teil ? <span className="px-1.5 italic">Teilabbau</span> : wahl(z.aufbauEreignisId ?? '', (v) => aendereZeile(z.id, { aufbauEreignisId: v || null }), ereignisWahl(z.bereichId, 'aufbau').map((e) => ({ id: e.id, text: `${e.kuerzel}.▲ ${datumKurz(e.datum)}` })))}</td>
                    <td className={TD}>{wahl(z.abbauEreignisId ?? '', (v) => aendereZeile(z.id, { abbauEreignisId: v || null }), ereignisWahl(z.bereichId, 'abbau').map((e) => ({ id: e.id, text: `${e.kuerzel}.▼ ${datumKurz(e.datum)}` })), teil ? 'wählen' : 'steht')}</td>
                    <td className={`${TD_TEXT} ${ZAHL}`}>{w && w.abgebaut !== 0 ? `${zahl(w.abgebaut)} ${einheit}` : ''}</td>
                    <td className={`${TD_TEXT} ${ZAHL}`}>{w && !teil ? `${zahl(w.menge)} ${einheit}` : ''}</td>
                    <td className={TD}>{!teil && <button type="button" className="h-[22px] w-full hover:bg-[#f3f5f7]" title="Einen Teil dieser Zeile zu einem früheren Abbau herausnehmen" onClick={() => neuerTeilabbau(z)} data-testid="aufmass-teilabbau-neu">Teilabbau</button>}</td>
                    <td className={TD}>{loeschen(teil ? 'Teilabbau entfernen' : 'Maßzeile entfernen (mit ihren Teilabbauten)', () => setze(ohneZeile(a, z.id)))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Abschnitt>

      {/* ── 4. Ergebnis ── */}
      {ergebnis.hinweise.length > 0 && <Fehlerzeile><b>Bitte prüfen:</b><ul className="list-disc pl-5">{ergebnis.hinweise.map((h, i) => <li key={i}>{h.text}</li>)}</ul></Fehlerzeile>}
      <Abschnitt titel="4. Ergebnis" knoepfe={darfAbrechnen && <><button type="button" className={KNOPF} onClick={() => rechnungVorbereiten(false)} data-testid="aufmass-rechnung">Rechnung vorbereiten</button>{letzter && <button type="button" className={KNOPF} onClick={() => rechnungVorbereiten(true)} data-testid="aufmass-rechnung-zuwachs" title="Nur die Mengen übergeben, die seit dem letzten festgehaltenen Stand dazugekommen sind">Nur Zuwachs abrechnen</button>}<button type="button" className={KNOPF} onClick={standFesthalten} data-testid="aufmass-stand-festhalten" title="Die bis zum Abrechnungsende aufgelaufenen Mengen als abgerechnet merken">Stand als abgerechnet festhalten</button></>} hinweis={stand.abrechnungsende ? `Leistungsstand bis ${datumKurz(stand.abrechnungsende)}; stehendes Gerüst zählt mit vollen Wochen (vorläufig)` : 'Ohne Abrechnungsende wird nur für abgebautes Gerüst Miete gerechnet.'}>
        <table className="w-full border-collapse" data-testid="aufmass-ergebnis">
          <thead><tr><th className={`${TH_L} w-[80px]`}>OZ</th><th className={TH_L}>Position</th><th className={`${TH_R} w-[70px]`}>Zeilen</th><th className={`${TH_R} w-[140px]`}>abgebaut</th><th className={`${TH_R} w-[170px]`}>Menge</th><th className={`${TH_R} w-[120px]`}>LV-Menge</th><th className={`${TH_R} w-[120px]`} title="Aufmaß minus LV-Menge: plus = Mehrmenge, minus = Mindermenge">Abweichung</th><th className={`${TH_R} w-[90px]`}>EP netto</th><th className={`${TH_R} w-[120px]`}>Betrag netto</th><th className={`${TH_R} w-[130px]`} title="Menge des letzten festgehaltenen Abrechnungsstands">bisher abger.</th><th className={`${TH_R} w-[130px]`} title="Aufgelaufene Menge minus bisher abgerechnet">Zuwachs</th><th className={`${TH_R} w-[120px]`}>Zuwachs netto</th></tr></thead>
          <tbody>
            {ergebnis.positionen.filter((p) => p.position.art !== 'titel').map((p) => {
              const n = p.position.art === 'miete' ? p.mietZeilen.length : p.zeilen.filter((z) => !z.teilabbau).length
              const b = betragVon.get(p.position.id)
              const zw = zuwachsVon.get(p.position.id)
              return (
                <tr key={p.position.id}>
                  <td className={TD_TEXT}>{p.position.oz}</td><td className={TD_TEXT}>{p.position.kurztext}{p.position.art === 'miete' && p.mietZeilen.some((m) => m.vorlaeufig) ? ' (teils vorläufig)' : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`}>{n}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`}>{p.position.art === 'leistung' && n > 0 ? `${zahl(p.summeAbgebaut)} ${p.einheit}` : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL} font-semibold`}>{n > 0 ? `${zahl(p.summeMenge)} ${p.einheit}` : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`}>{p.position.lvMenge != null ? zahl(p.position.lvMenge) : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`} style={p.position.lvMenge != null && n > 0 && p.summeMenge > p.position.lvMenge ? { color: DICHT.fehler } : undefined}>{p.position.lvMenge != null && n > 0 ? `${p.summeMenge - p.position.lvMenge > 0 ? '+' : ''}${zahl(p.summeMenge - p.position.lvMenge)}` : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`}>{b?.einheitspreis != null ? eur(b.einheitspreis) : n > 0 ? 'fehlt' : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL} font-semibold`}>{b?.betrag != null ? `${eur(b.betrag)} €` : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`}>{letzter && zw ? zahl(zw.bisher) : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL}`} style={zw && zw.zuwachs < 0 ? { color: DICHT.fehler } : undefined}>{letzter && zw ? zahl(zw.zuwachs) : ''}</td>
                  <td className={`${TD_TEXT} ${ZAHL} font-semibold`}>{letzter && zw?.zuwachsBetrag != null ? `${eur(zw.zuwachsBetrag)} €` : ''}</td>
                </tr>
              )
            })}
            <tr style={{ background: DICHT.summeFlaeche }} data-testid="aufmass-netto">
              <td className={TD_TEXT} /><td className={`${TD_TEXT} font-bold`} colSpan={7}>Leistungsstand netto{stand_.ohnePreis.length ? ` (ohne ${stand_.ohnePreis.length === 1 ? 'Position' : 'Positionen'} ${stand_.ohnePreis.join(', ')}: Preis fehlt)` : ''}</td>
              <td className={`${TD_TEXT} ${ZAHL} font-bold`}>{eur(stand_.netto)} €</td>
              <td className={TD_TEXT} colSpan={2}>{letzter ? `seit ${datumKurz(letzter.stichtag)}` : ''}</td>
              <td className={`${TD_TEXT} ${ZAHL} font-bold`} data-testid="aufmass-zuwachs-netto">{letzter ? `${eur(zuwachs_.netto)} €` : ''}</td>
            </tr>
          </tbody>
        </table>
      </Abschnitt>
      {stand.abrechnungen.length > 0 && (
        <Abschnitt titel="5. Festgehaltene Abrechnungsstände" hinweis="Der letzte Stand bestimmt „bisher abgerechnet“. Nur der letzte lässt sich wieder entfernen.">
          <table className="w-full border-collapse" data-testid="aufmass-staende">
            <thead><tr><th className={`${TH_L} w-[120px]`}>Stichtag</th><th className={`${TH_L} w-[200px]`}>Rechnungs-Nr.</th><th className={`${TH_R} w-[150px]`}>Leistungsstand netto</th><th className={TH_L}>festgehalten am</th><th className={`${TH_L} w-[30px]`} /></tr></thead>
            <tbody>
              {stand.abrechnungen.map((x, i) => (
                <tr key={x.id}>
                  <td className={TD_TEXT}>{datumKurz(x.stichtag)}</td><td className={TD_TEXT}>{x.rechnungNr || '–'}</td><td className={`${TD_TEXT} ${ZAHL}`}>{eur(x.netto)} €</td><td className={TD_TEXT}>{datumKurz(x.festgehaltenAm)}</td>
                  <td className={TD}>{i === stand.abrechnungen.length - 1 ? loeschen('Diesen Stand entfernen', () => { if (window.confirm('Diesen festgehaltenen Stand entfernen? „Bisher abgerechnet“ fällt dann auf den Stand davor zurück.')) setzeKopf({ abrechnungen: stand.abrechnungen.slice(0, -1) }) }) : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Abschnitt>
      )}
      <div className="flex justify-end"><button type="button" className={KNOPF_WARN} onClick={() => { if (window.confirm('Alle ungespeicherten Änderungen verwerfen und den gespeicherten Stand neu laden?')) void laden() }} disabled={!geaendert}>Änderungen verwerfen</button></div>
    </div>
  )
}
