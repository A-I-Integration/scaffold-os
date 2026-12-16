'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, FileText, Paperclip, Plus, Trash2, Truck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { terminZeile } from '@/lib/fahrzeug-termine'
import AlleFristen from '@/components/fristen/AlleFristen'
import DateiDrop from '@/components/DateiDrop'
import { ANHANG_BUCKET, groesseText, pruefeAnhang } from '@/lib/rechnung-anhang'
import {
  FAHRZEUG_ARTEN, FAHRZEUG_ART_LABEL, FRIST_ART_LABEL, KATEGORIEN, KATEGORIE_FRISTEN, KATEGORIE_LABEL, KATEGORIE_OBJEKT, OBJEKT_VORSCHLAEGE, fristStatus, fristText, plusMonate, richtwertIntervall,
  type FahrzeugArt, type FristArt, type Kategorie,
} from '@/lib/fahrzeug-fristen'

// ============================================================
// SCAFFOLD OS – Prüfungen & Fristen (Admin + Disposition)
// Bereiche: Fahrzeuge, Geräte & Maschinen, Mitarbeiter, Betrieb & Verträge, Gerüstmaterial.
// Je Eintrag: Fristen (TÜV, SP, UVV, Unterweisung, Versicherung, Wartung …) mit Datum der letzten Prüfung,
// nächster Fälligkeit und Dokumenten. 30, 14 und 7 Tage vorher kommt eine E-Mail an die Firmen-Adresse.
// Die Intervalle sind Vorschläge; maßgeblich ist das Datum auf Plakette bzw. Prüfbericht.
// ============================================================

interface Fahrzeug { kategorie?: Kategorie; id: string; kennzeichen: string; bezeichnung: string; art: FahrzeugArt; gesamtgewicht_kg: number | null; erstzulassung: string | null; notiz: string; aktiv: boolean }
interface Frist { id: string; fahrzeug_id: string; art: FristArt; bezeichnung: string; letzte_pruefung: string | null; intervall_monate: number | null; faellig_am: string; notiz: string; termin_datum?: string | null; termin_modus?: string | null; termin_wartezeit_min?: number | null; termin_abholung?: string | null; termin_uhrzeit?: string | null; termin_ort?: string | null; termin_fahrer_id?: string | null; termin_sperre_id?: string | null }
interface Fahrer { id: string; name: string; hat_konto: boolean }
interface Dok { id: string; fahrzeug_id: string; frist_id: string | null; file_name: string; file_type: string; size_bytes: number; created_at: string; art?: 'vertrag' | 'versicherung' | null }
type DokArt = 'vertrag' | 'versicherung' | null
const DOK_ART_LABEL: Record<'vertrag' | 'versicherung', string> = { vertrag: 'Vertrag / Leasing', versicherung: 'Versicherung' }

const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const datumDe = (iso: string | null) => { if (!iso) return '–'; const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}` }
const feld = 'w-full px-2 py-1.5 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'
const KNOPF = 'px-3 py-1.5 rounded-lg text-sm font-semibold'

async function api(pfad: string, methode: string, body?: unknown) {
  const r = await fetch(pfad, { method: methode, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.success === false) throw new Error(j.error || 'Fehlgeschlagen')
  return j
}

export default function FahrzeugePage() {
  const [fahrzeuge, setFahrzeuge] = useState<Fahrzeug[]>([])
  const [fristen, setFristen] = useState<Frist[]>([])
  const [dokumente, setDokumente] = useState<Dok[]>([])
  const [mitarbeiter, setMitarbeiter] = useState<Fahrer[]>([])
  const [laedt, setLaedt] = useState(true)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [neuesFahrzeug, setNeuesFahrzeug] = useState(false)
  const [kategorie, setKategorie] = useState<Kategorie>('fahrzeug')
  const [alleAnsicht, setAlleAnsicht] = useState(false)
  const katVon = (f: Fahrzeug): Kategorie => f.kategorie ?? 'fahrzeug'

  const laden = useCallback(async () => {
    try {
      const j = await api('/api/fahrzeuge', 'GET')
      setFahrzeuge(j.fahrzeuge); setFristen(j.fristen); setDokumente(j.dokumente); setMitarbeiter(j.mitarbeiter || [])
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Laden fehlgeschlagen' }) } finally { setLaedt(false) }
  }, [])
  useEffect(() => { void laden() }, [laden])

  const h = heute()
  const uebersicht = useMemo(() => {
    const aktive = new Set(fahrzeuge.filter((f) => f.aktiv).map((f) => f.id))
    const rel = fristen.filter((f) => aktive.has(f.fahrzeug_id))
    const je = (k: Kategorie) => {
      const ids = new Set(fahrzeuge.filter((f) => (f.kategorie ?? 'fahrzeug') === k).map((f) => f.id))
      const x = rel.filter((fr) => ids.has(fr.fahrzeug_id))
      return { eintraege: ids.size, ueberfaellig: x.filter((fr) => fristStatus(fr.faellig_am, h).status === 'ueberfaellig').length }
    }
    return {
      ueberfaellig: rel.filter((f) => fristStatus(f.faellig_am, h).status === 'ueberfaellig').length,
      bald: rel.filter((f) => fristStatus(f.faellig_am, h).status === 'bald').length,
      je: Object.fromEntries(KATEGORIEN.map((k) => [k, je(k)])) as Record<Kategorie, { eintraege: number; ueberfaellig: number }>,
    }
  }, [fahrzeuge, fristen, h])
  const sichtbar = fahrzeuge.filter((f) => katVon(f) === kategorie)
  const objekt = KATEGORIE_OBJEKT[kategorie]

  return (
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Truck className="h-8 w-8 text-[#e8590c]" />
            <div>
              <h1 className="text-2xl font-bold text-[#1d1d1f]">Prüfungen & Fristen</h1>
              <p className="text-sm text-[#86868b]">Fahrzeuge, Geräte, Mitarbeiter, Betrieb und Gerüstmaterial mit Fristen und Dokumenten. Erinnerung per E-Mail 30, 14 und 7 Tage vorher.</p>
            </div>
          </div>
          {!alleAnsicht && <button onClick={() => setNeuesFahrzeug(true)} className={`${KNOPF} bg-[#e8590c] text-white flex items-center gap-1.5`}><Plus className="h-4 w-4" /> {objekt.einzahl} anlegen</button>}
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist">
          {KATEGORIEN.map((k) => (
            <button key={k} role="tab" aria-selected={!alleAnsicht && k === kategorie} onClick={() => { setKategorie(k); setAlleAnsicht(false); setNeuesFahrzeug(false) }} className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${!alleAnsicht && k === kategorie ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]' : 'bg-white border-black/10 text-[#424245] hover:bg-black/5'}`}>
              {KATEGORIE_LABEL[k]} <span className="opacity-60">{uebersicht.je[k].eintraege}</span>{uebersicht.je[k].ueberfaellig > 0 && <span className="ml-1 inline-block rounded-full bg-red-600 text-white text-[10px] px-1.5">{uebersicht.je[k].ueberfaellig}</span>}
            </button>
          ))}
          <button role="tab" aria-selected={alleAnsicht} data-testid="tab-alle-fristen" onClick={() => { setAlleAnsicht(true); setNeuesFahrzeug(false) }} className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${alleAnsicht ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]' : 'bg-white text-[#1d1d1f] border-black/10'}`}>Alle Fristen</button>
        </div>

        {alleAnsicht ? <AlleFristen objekte={fahrzeuge} fristen={fristen} heute={h} /> : (<>
        {(uebersicht.ueberfaellig > 0 || uebersicht.bald > 0) && (
          <div className="flex flex-wrap gap-3 text-sm">
            {uebersicht.ueberfaellig > 0 && <span className="rounded-full bg-red-100 text-red-800 px-3 py-1 font-semibold">{uebersicht.ueberfaellig} überfällig</span>}
            {uebersicht.bald > 0 && <span className="rounded-full bg-amber-100 text-amber-800 px-3 py-1 font-semibold">{uebersicht.bald} in den nächsten 30 Tagen fällig</span>}
          </div>
        )}
        <p className="text-xs text-[#86868b]">Hinweis: Die Intervalle sind nur Vorschläge. Es gilt das Fälligkeitsdatum auf der Prüfplakette bzw. im Prüfbericht – im Zweifel beim Prüfer (TÜV, DEKRA, Sachkundiger) nachfragen. Die E-Mails gehen an die E-Mail-Adresse aus den Firmeneinstellungen.</p>
        {meldung && <p className={`rounded-xl px-4 py-2 text-sm border ${meldung.ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'}`}>{meldung.text}</p>}

        {neuesFahrzeug && <FahrzeugFormular kategorie={kategorie} onClose={() => setNeuesFahrzeug(false)} onGespeichert={async () => { setNeuesFahrzeug(false); await laden() }} setMeldung={setMeldung} />}

        {laedt ? <p className="text-sm text-[#86868b]">Lade …</p> : sichtbar.length === 0 && !meldung ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center text-sm text-[#6e6e73]">Noch nichts in „{KATEGORIE_LABEL[kategorie]}“. Mit „{objekt.einzahl} anlegen“ beginnen, danach die Prüfungen eintragen.</div>
        ) : sichtbar.map((f) => (
          <FahrzeugKarte key={f.id} mitarbeiter={mitarbeiter} fahrzeug={f} fristen={fristen.filter((x) => x.fahrzeug_id === f.id)} dokumente={dokumente.filter((d) => d.fahrzeug_id === f.id)} neuLaden={laden} setMeldung={setMeldung} />
        ))}
        </>)}
      </div>
    </div>
  )
}

/** Eine Datei prüfen, direkt in den privaten Speicher laden und bestätigen. Wirft bei Fehlern (mit Dateiname im Text). */
async function dateiHochladen(datei: File, fahrzeugId: string, fristId: string | null, art: DokArt) {
  const p = pruefeAnhang({ name: datei.name, size: datei.size })
  if (!p.ok) throw new Error(`${datei.name}: ${p.fehler}`)
  let angelegt: string | null = null
  try {
    const j = await api('/api/fahrzeuge/dokumente', 'POST', { fahrzeug_id: fahrzeugId, frist_id: fristId, file_name: datei.name, size: datei.size, ...(art ? { art } : {}) })
    angelegt = j.id
    const { error } = await createClient().storage.from(ANHANG_BUCKET).uploadToSignedUrl(j.path, j.token, datei, { contentType: j.mime })
    if (error) throw new Error(error.message)
    await api('/api/fahrzeuge/dokumente', 'PATCH', { id: j.id })
    angelegt = null
  } catch (e) {
    if (angelegt) await fetch(`/api/fahrzeuge/dokumente?id=${angelegt}`, { method: 'DELETE' }).catch(() => undefined)
    throw new Error(`${datei.name}: ${e instanceof Error ? e.message : 'Fehler'}`)
  }
}

/** Ablagefeld im Anlegeformular. Mit nurArt (Standard) zeigt/bearbeitet es nur Dateien seiner Art; sonst alle. */
function FormularAblage({ titel, art, dateien, setDateien, nurArt = true }: { titel: string; art: DokArt; dateien: { datei: File; art: DokArt }[]; setDateien: React.Dispatch<React.SetStateAction<{ datei: File; art: DokArt }[]>>; nurArt?: boolean }) {
  const meine = nurArt ? dateien.filter((d) => d.art === art) : dateien
  const hinzu = (neu: File[]) => setDateien((alt) => [...alt, ...neu.filter((n) => !alt.some((x) => x.datei.name === n.name && x.datei.size === n.size)).map((datei) => ({ datei, art }))])
  const id = art ?? 'weitere'
  return (
    <DateiDrop testId={`fz-form-drop-${id}`} onFiles={hinzu} className="!p-2">
      <div className="text-xs">
        <p className="font-semibold text-[#424245]">{titel}</p>
        <label className="inline-flex items-center gap-1 font-semibold text-[#e8590c] cursor-pointer hover:underline"><Paperclip className="h-3.5 w-3.5" /> Dateien wählen
          <input type="file" multiple className="hidden" onChange={(e) => { hinzu(Array.from(e.target.files || [])); e.target.value = '' }} data-testid={`fz-form-datei-${id}`} /></label>
        {meine.length > 0 ? <ul className="mt-1 space-y-0.5" data-testid={`fz-form-dateiliste-${id}`}>{meine.map((d) => <li key={`${d.datei.name}-${d.datei.size}`} className="flex items-center gap-1.5"><FileText className="h-3 w-3 text-[#86868b]" /><span className="truncate">{d.datei.name}</span> <span className="text-[#86868b]">{groesseText(d.datei.size)}</span><button type="button" onClick={() => setDateien((alt) => alt.filter((x) => x !== d))} aria-label={`${d.datei.name} entfernen`} className="text-[#86868b] hover:text-red-600"><X className="h-3 w-3" /></button></li>)}</ul> : null}
      </div>
    </DateiDrop>
  )
}

function FahrzeugFormular({ kategorie, onClose, onGespeichert, setMeldung }: { kategorie: Kategorie; onClose: () => void; onGespeichert: () => void; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const [f, setF] = useState({ kennzeichen: '', bezeichnung: '', art: 'lkw' as FahrzeugArt, gesamtgewicht_kg: '', erstzulassung: '' })
  const [laeuft, setLaeuft] = useState(false)
  const [auswahl, setAuswahl] = useState('')
  const [dateien, setDateien] = useState<{ datei: File; art: DokArt }[]>([])
  const [dokArt, setDokArt] = useState<DokArt>(kategorie === 'betrieb' ? 'versicherung' : null)
  // Erste Prüfung gleich mit anlegen (optional): Art, zuletzt geprüft, Intervall, nächster Termin
  const [pArt, setPArt] = useState<FristArt>(KATEGORIE_FRISTEN[kategorie][0])
  const [pBez, setPBez] = useState('')
  const [pLetzte, setPLetzte] = useState('')
  const [pIntervall, setPIntervall] = useState('')
  const [pFaellig, setPFaellig] = useState('')
  const [pVonHand, setPVonHand] = useState(false)
  const richt = richtwertIntervall(pArt, { art: kategorie === 'fahrzeug' ? f.art : 'sonstiges', gesamtgewichtKg: f.gesamtgewicht_kg === '' ? null : Number(f.gesamtgewicht_kg) })
  useEffect(() => { setPIntervall(richt.monate ? String(richt.monate) : '') }, [pArt, richt.monate])
  useEffect(() => { if (!pVonHand && pLetzte && Number(pIntervall) > 0) setPFaellig(plusMonate(pLetzte, Number(pIntervall))) }, [pLetzte, pIntervall, pVonHand])
  const [mitarbeiter, setMitarbeiter] = useState<string[] | null>(null)
  // Mitarbeiter aus der Mitarbeiterliste vorschlagen (Admin/Disposition); ohne Liste bleibt das freie Feld
  useEffect(() => {
    if (kategorie !== 'mitarbeiter') return
    let ok = true
    fetch('/api/admin/users').then((r) => r.json()).then((j) => {
      if (!ok || !j?.success) return
      setMitarbeiter((j.employees as { first_name: string; last_name: string; status?: string }[]).filter((e) => e.status !== 'inactive').map((e) => `${e.first_name} ${e.last_name}`.trim()).filter(Boolean))
    }).catch(() => undefined)
    return () => { ok = false }
  }, [kategorie])
  const optionen = kategorie === 'mitarbeiter' ? (mitarbeiter ?? []) : kategorie === 'fahrzeug' ? [] : OBJEKT_VORSCHLAEGE[kategorie]
  const waehle = (v: string) => { setAuswahl(v); setF((x) => ({ ...x, kennzeichen: v === '__eigen__' ? '' : v })) }
  async function speichern() {
    setLaeuft(true); setMeldung(null)
    try {
      const angelegt = await api('/api/fahrzeuge', 'POST', kategorie === 'fahrzeug'
        ? { typ: 'fahrzeug', kennzeichen: f.kennzeichen, bezeichnung: f.bezeichnung, art: f.art, gesamtgewicht_kg: f.gesamtgewicht_kg === '' ? null : Number(f.gesamtgewicht_kg), erstzulassung: f.erstzulassung || null }
        : { typ: 'fahrzeug', kategorie, kennzeichen: f.kennzeichen, bezeichnung: f.bezeichnung, art: 'sonstiges' })
      let hinweisUpload = ''
      if (pFaellig) {
        try {
          await api('/api/fahrzeuge', 'POST', { typ: 'frist', fahrzeug_id: angelegt.eintrag.id, art: pArt, bezeichnung: pBez, letzte_pruefung: pLetzte || null, intervall_monate: pIntervall === '' ? null : Number(pIntervall), faellig_am: pFaellig })
        } catch (e) { hinweisUpload = `Eintrag angelegt, aber die Prüfung nicht gespeichert: ${e instanceof Error ? e.message : 'Fehler'}. Bitte unter „+ Prüfung / Frist“ nachtragen.` }
      }
      // Dokumente gleich mit ablegen (z. B. Versicherungspolice, Leasingvertrag)
      const fehlgeschlagen: string[] = []
      for (const d of dateien) { try { await dateiHochladen(d.datei, angelegt.eintrag.id, null, kategorie === 'fahrzeug' ? d.art : dokArt) } catch (e) { fehlgeschlagen.push(e instanceof Error ? e.message : d.datei.name) } }
      if (fehlgeschlagen.length) hinweisUpload = [hinweisUpload, `Eintrag angelegt, aber nicht alle Dokumente hochgeladen – bitte in der Karte nachladen. ${fehlgeschlagen.join(' · ')}`].filter(Boolean).join(' ')
      if (hinweisUpload) setMeldung({ ok: false, text: hinweisUpload })
      onGespeichert()
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) } finally { setLaeuft(false) }
  }
  return (
    <div className="rounded-2xl bg-white border border-[#e8590c]/40 p-4 space-y-3">
      <div className="flex items-center justify-between"><h2 className="font-bold">{KATEGORIE_OBJEKT[kategorie].einzahl} anlegen</h2><button onClick={onClose} aria-label="Schließen" className="p-1 rounded hover:bg-black/5"><X className="h-4 w-4" /></button></div>
      {kategorie === 'fahrzeug' ? (<>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
        <label>Kennzeichen<input className={feld} value={f.kennzeichen} onChange={(e) => setF({ ...f, kennzeichen: e.target.value })} placeholder="z. B. BOR-AB 123" /></label>
        <label>Bezeichnung<input className={feld} value={f.bezeichnung} onChange={(e) => setF({ ...f, bezeichnung: e.target.value })} placeholder="z. B. Pritsche 7,5 t" /></label>
        <label>Art<select className={feld} value={f.art} onChange={(e) => setF({ ...f, art: e.target.value as FahrzeugArt })}>{FAHRZEUG_ARTEN.map((a) => <option key={a} value={a}>{FAHRZEUG_ART_LABEL[a]}</option>)}</select></label>
        <label>Gesamtgewicht (kg)<input className={feld} inputMode="numeric" value={f.gesamtgewicht_kg} onChange={(e) => setF({ ...f, gesamtgewicht_kg: e.target.value.replace(/\D/g, '') })} placeholder="z. B. 7500" /></label>
        <label>Erstzulassung<input type="date" className={feld} value={f.erstzulassung} onChange={(e) => setF({ ...f, erstzulassung: e.target.value })} /></label>
      </div>
      <p className="text-[11px] text-[#86868b]">Das Gesamtgewicht bestimmt, welche Intervalle als Vorschlag erscheinen (z. B. TÜV bei Lkw über 3,5 t).</p>
      </>) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
        {optionen.length > 0 && (
          <label>{kategorie === 'mitarbeiter' ? 'Mitarbeiter auswählen' : 'Auswahl'}
            <select aria-label="Auswahl" className={feld} value={auswahl} onChange={(e) => waehle(e.target.value)}>
              <option value="">Bitte wählen …</option>
              {optionen.map((o) => <option key={o} value={o}>{o}</option>)}
              <option value="__eigen__">Anderer Eintrag …</option>
            </select>
          </label>
        )}
        <label>{optionen.length > 0 ? (kategorie === 'mitarbeiter' ? 'Name' : 'Bezeichnung (hier z. B. Nr. ergänzen)') : KATEGORIE_OBJEKT[kategorie].feld}<input className={feld} value={f.kennzeichen} onChange={(e) => setF({ ...f, kennzeichen: e.target.value })} placeholder={KATEGORIE_OBJEKT[kategorie].platzhalter} /></label>
        <label>Notiz / Zusatz (optional)<input className={feld} value={f.bezeichnung} onChange={(e) => setF({ ...f, bezeichnung: e.target.value })} /></label>
      </div>
      )}
      <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
        <p className="text-xs font-semibold text-[#424245]">Prüfung / Frist gleich eintragen (kann auch später ergänzt werden)</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <label className="col-span-2">Art der Prüfung<select aria-label="Art der Prüfung" className={feld} value={pArt} onChange={(e) => setPArt(e.target.value as FristArt)}>{KATEGORIE_FRISTEN[kategorie].map((a) => <option key={a} value={a}>{FRIST_ART_LABEL[a]}</option>)}</select></label>
          {(pArt === 'wartung' || pArt === 'sonstiges' || pArt === 'zertifikat' || pArt === 'versicherung' || pArt === 'vertrag') && <label className="col-span-2">Bezeichnung<input className={feld} value={pBez} onChange={(e) => setPBez(e.target.value)} placeholder="z. B. Ölwechsel, Haftpflicht" /></label>}
          <label>Zuletzt geprüft / abgeschlossen am<input type="date" aria-label="Zuletzt geprüft am" className={feld} value={pLetzte} onChange={(e) => setPLetzte(e.target.value)} /></label>
          <label>Intervall (Monate)<input aria-label="Intervall in Monaten" className={feld} inputMode="numeric" value={pIntervall} onChange={(e) => setPIntervall(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="col-span-2">Nächster Termin / fällig am<input type="date" aria-label="Nächster Termin" className={`${feld} font-semibold`} value={pFaellig} onChange={(e) => { setPFaellig(e.target.value); setPVonHand(true) }} /></label>
        </div>
        <p className="text-[11px] text-[#86868b]">{richt.hinweis} Der nächste Termin wird aus „zuletzt geprüft“ + Intervall vorgeschlagen; bitte mit der Plakette bzw. dem Prüfbericht abgleichen. 30, 14 und 7 Tage vorher kommt die E-Mail-Erinnerung.</p>
      </div>
      {kategorie === 'fahrzeug' ? (
        <div className="space-y-1.5" data-testid="fz-form-uploads">
          <p className="text-xs font-semibold text-[#424245]">Fahrzeug-Paket: Dokumente gleich ablegen (optional, kann auch später ergänzt werden)</p>
          <div className="grid gap-2 md:grid-cols-3">
            <FormularAblage titel="Fahrzeugschein / Weitere" art={null} dateien={dateien} setDateien={setDateien} />
            <FormularAblage titel="Leasingvertrag" art="vertrag" dateien={dateien} setDateien={setDateien} />
            <FormularAblage titel="Versicherung" art="versicherung" dateien={dateien} setDateien={setDateien} />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5" data-testid="fz-form-uploads">
          <p className="text-xs font-semibold text-[#424245]">Dokumente gleich hochladen (optional, z. B. Versicherungspolice, Vertrag)</p>
          <label className="text-xs inline-flex items-center gap-1">Art
            <select aria-label="Art der Dokumente" className={`${feld} w-auto`} value={dokArt ?? ''} onChange={(e) => setDokArt((e.target.value || null) as DokArt)}>
              <option value="">Weitere Dokumente</option><option value="vertrag">{DOK_ART_LABEL.vertrag}</option><option value="versicherung">{DOK_ART_LABEL.versicherung}</option>
            </select></label>
          <FormularAblage titel="Dateien" art={dokArt} dateien={dateien} setDateien={setDateien} nurArt={false} />
        </div>
      )}
      <div className="flex justify-end gap-2"><button onClick={onClose} className={`${KNOPF} border border-black/10`}>Abbrechen</button><button disabled={laeuft} onClick={speichern} className={`${KNOPF} bg-[#1d1d1f] text-white disabled:opacity-50`}>{laeuft ? 'Speichert …' : 'Speichern'}</button></div>
    </div>
  )
}

function FahrzeugKarte({ mitarbeiter, fahrzeug: f, fristen, dokumente, neuLaden, setMeldung }: { mitarbeiter: Fahrer[]; fahrzeug: Fahrzeug; fristen: Frist[]; dokumente: Dok[]; neuLaden: () => Promise<void>; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const [neu, setNeu] = useState(false)
  const h = heute()
  const ohneFrist = dokumente.filter((d) => !d.frist_id && !d.art)
  const vertraege = dokumente.filter((d) => !d.frist_id && d.art === 'vertrag')
  const versicherungen = dokumente.filter((d) => !d.frist_id && d.art === 'versicherung')

  async function loescheFahrzeug() {
    if (!window.confirm(`„${f.kennzeichen}“ mit allen Fristen und Dokumenten wirklich löschen?`)) return
    try { await api(`/api/fahrzeuge?typ=fahrzeug&id=${f.id}`, 'DELETE'); await neuLaden() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }
  async function aktivWechseln() {
    try { await api('/api/fahrzeuge', 'PATCH', { typ: 'fahrzeug', id: f.id, aktiv: !f.aktiv }); await neuLaden() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }

  return (
    <div className={`rounded-2xl bg-white border border-black/10 ${f.aktiv ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-center gap-3 p-4 border-b border-black/5">
        <span className="font-mono font-bold text-[#1d1d1f]">{f.kennzeichen}</span>
        {(f.kategorie ?? 'fahrzeug') === 'fahrzeug' ? (<>
          <span className="text-sm text-[#424245]">{f.bezeichnung || FAHRZEUG_ART_LABEL[f.art]}</span>
          <span className="text-xs text-[#86868b]">{FAHRZEUG_ART_LABEL[f.art]}{f.gesamtgewicht_kg ? ` · ${f.gesamtgewicht_kg.toLocaleString('de-DE')} kg` : ''}{f.erstzulassung ? ` · EZ ${datumDe(f.erstzulassung)}` : ''}</span>
        </>) : f.bezeichnung ? <span className="text-sm text-[#424245]">{f.bezeichnung}</span> : null}
        {!f.aktiv && <span className="text-xs rounded-full bg-black/10 px-2 py-0.5">nicht mehr aktiv (keine E-Mails)</span>}
        <span className="flex-1" />
        <button onClick={() => setNeu(true)} className={`${KNOPF} border border-[#e8590c] text-[#e8590c]`}>+ Prüfung / Frist</button>
        <button onClick={aktivWechseln} className="text-xs text-[#86868b] hover:underline">{f.aktiv ? 'Deaktivieren' : 'Wieder aktiv'}</button>
        <button onClick={loescheFahrzeug} aria-label="Eintrag löschen" className="p-1 text-[#86868b] hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
      </div>
      <div className="p-4 space-y-3">
        {neu && <FristFormular fahrzeug={f} onClose={() => setNeu(false)} onGespeichert={async () => { setNeu(false); await neuLaden() }} setMeldung={setMeldung} />}
        {fristen.length === 0 && !neu && <p className="text-sm text-[#86868b]">Noch keine Prüfung eingetragen.</p>}
        {fristen.map((fr) => <FristZeile key={fr.id} mitarbeiter={mitarbeiter} frist={fr} fahrzeug={f} dokumente={dokumente.filter((d) => d.frist_id === fr.id)} heute={h} neuLaden={neuLaden} setMeldung={setMeldung} />)}
        <DokumentListe titel="Verträge (z. B. Leasing)" art="vertrag" fahrzeugId={f.id} fristId={null} dokumente={vertraege} neuLaden={neuLaden} setMeldung={setMeldung} />
        <DokumentListe titel="Versicherungen" art="versicherung" fahrzeugId={f.id} fristId={null} dokumente={versicherungen} neuLaden={neuLaden} setMeldung={setMeldung} />
        <DokumentListe titel="Weitere Dokumente (Fahrzeugschein, Zertifikat …)" fahrzeugId={f.id} fristId={null} dokumente={ohneFrist} neuLaden={neuLaden} setMeldung={setMeldung} />
      </div>
    </div>
  )
}

function FristFormular({ fahrzeug, onClose, onGespeichert, setMeldung }: { fahrzeug: Fahrzeug; onClose: () => void; onGespeichert: () => void; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const kat: Kategorie = fahrzeug.kategorie ?? 'fahrzeug'
  const kurz = { art: kat === 'fahrzeug' ? fahrzeug.art : ('sonstiges' as FahrzeugArt), gesamtgewichtKg: fahrzeug.gesamtgewicht_kg }
  const [art, setArt] = useState<FristArt>(KATEGORIE_FRISTEN[kat][0])
  const [bezeichnung, setBezeichnung] = useState('')
  const [letzte, setLetzte] = useState('')
  const [intervall, setIntervall] = useState('')
  const [faellig, setFaellig] = useState('')
  const [faelligVonHand, setFaelligVonHand] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const richt = richtwertIntervall(art, kurz)

  // Vorschlag: Intervall aus dem Richtwert, Fälligkeit = letzte Prüfung + Intervall (bis man selbst ein Datum einträgt)
  useEffect(() => { setIntervall(richt.monate ? String(richt.monate) : '') }, [art, richt.monate])
  useEffect(() => { if (!faelligVonHand && letzte && Number(intervall) > 0) setFaellig(plusMonate(letzte, Number(intervall))) }, [letzte, intervall, faelligVonHand])

  async function speichern() {
    setLaeuft(true); setMeldung(null)
    try {
      await api('/api/fahrzeuge', 'POST', { typ: 'frist', fahrzeug_id: fahrzeug.id, art, bezeichnung, letzte_pruefung: letzte || null, intervall_monate: intervall === '' ? null : Number(intervall), faellig_am: faellig })
      onGespeichert()
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) } finally { setLaeuft(false) }
  }
  return (
    <div className="rounded-xl border border-[#e8590c]/40 p-3 space-y-2">
      <div className="flex items-center justify-between"><p className="text-sm font-semibold">Neue Prüfung / Frist für {fahrzeug.kennzeichen}</p><button onClick={onClose} aria-label="Schließen" className="p-1 rounded hover:bg-black/5"><X className="h-4 w-4" /></button></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <label className="col-span-2">Art<select className={feld} value={art} onChange={(e) => setArt(e.target.value as FristArt)}>{KATEGORIE_FRISTEN[kat].map((a) => <option key={a} value={a}>{FRIST_ART_LABEL[a]}</option>)}</select></label>
        {(art === 'wartung' || art === 'sonstiges' || art === 'zertifikat' || art === 'versicherung' || art === 'vertrag') && <label className="col-span-2">Bezeichnung<input className={feld} value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} placeholder="z. B. Ölwechsel, Haftpflicht, Kranführerschein" /></label>}
        <label>Letzte Prüfung am<input type="date" className={feld} value={letzte} onChange={(e) => setLetzte(e.target.value)} /></label>
        <label>Intervall (Monate)<input className={feld} inputMode="numeric" value={intervall} onChange={(e) => setIntervall(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="col-span-2">Nächste Fälligkeit<input type="date" className={`${feld} font-semibold`} value={faellig} onChange={(e) => { setFaellig(e.target.value); setFaelligVonHand(true) }} /></label>
      </div>
      <p className="text-[11px] text-[#86868b]">{richt.hinweis} Das Datum der nächsten Fälligkeit bitte mit der Prüfplakette bzw. dem Prüfbericht abgleichen.</p>
      <div className="flex justify-end gap-2"><button onClick={onClose} className={`${KNOPF} border border-black/10`}>Abbrechen</button><button disabled={laeuft || !faellig} onClick={speichern} className={`${KNOPF} bg-[#1d1d1f] text-white disabled:opacity-50`}>{laeuft ? 'Speichert …' : 'Speichern'}</button></div>
    </div>
  )
}

function FristZeile({ mitarbeiter, frist: fr, fahrzeug, dokumente, heute: h, neuLaden, setMeldung }: { mitarbeiter: Fahrer[]; frist: Frist; fahrzeug: Fahrzeug; dokumente: Dok[]; heute: string; neuLaden: () => Promise<void>; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const { status } = fristStatus(fr.faellig_am, h)
  const [erledigt, setErledigt] = useState(false)
  const [datum, setDatum] = useState(h)
  const [nach, setNach] = useState(fr.faellig_am)
  const [nachVonHand, setNachVonHand] = useState(false)
  const richt = richtwertIntervall(fr.art, { art: (fahrzeug.kategorie ?? 'fahrzeug') === 'fahrzeug' ? fahrzeug.art : 'sonstiges', gesamtgewichtKg: fahrzeug.gesamtgewicht_kg })
  const monate = fr.intervall_monate ?? richt.monate

  useEffect(() => { if (!nachVonHand && monate && datum) setNach(plusMonate(datum, monate)) }, [datum, monate, nachVonHand])

  async function pruefungEintragen() {
    try { await api('/api/fahrzeuge', 'PATCH', { typ: 'frist', id: fr.id, letzte_pruefung: datum, faellig_am: nach, ...(fr.intervall_monate ? {} : monate ? { intervall_monate: monate } : {}) }); setErledigt(false); setNachVonHand(false); await neuLaden() }
    catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }
  async function loeschen() {
    if (!window.confirm('Diese Frist mit ihren Dokumenten löschen?')) return
    try { await api(`/api/fahrzeuge?typ=frist&id=${fr.id}`, 'DELETE'); await neuLaden() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }
  const chip = status === 'ueberfaellig' ? 'bg-red-100 text-red-800' : status === 'bald' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'
  const Icon = status === 'ueberfaellig' ? AlertTriangle : status === 'bald' ? Clock : CheckCircle2
  const name = (fr.art === 'wartung' || fr.art === 'sonstiges' || fr.art === 'zertifikat' || fr.art === 'versicherung' || fr.art === 'vertrag') && fr.bezeichnung ? `${FRIST_ART_LABEL[fr.art]}: ${fr.bezeichnung}` : FRIST_ART_LABEL[fr.art]

  return (
    <div className="rounded-xl border border-black/10 p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-sm">{name}</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${chip}`}><Icon className="h-3 w-3" /> fällig {datumDe(fr.faellig_am)} · {fristText(fr.faellig_am, h)}</span>
        <span className="text-xs text-[#86868b]">letzte Prüfung {datumDe(fr.letzte_pruefung)}{fr.intervall_monate ? ` · alle ${fr.intervall_monate} Monate` : ''}</span>
        <span className="flex-1" />
        <button onClick={() => setErledigt((x) => !x)} className={`${KNOPF} border border-black/10 text-xs`}>Prüfung erledigt – neues Datum</button>
        <button onClick={loeschen} aria-label="Frist löschen" className="p-1 text-[#86868b] hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      {erledigt && (
        <div className="rounded-lg bg-[#f5f5f7] p-2 flex flex-wrap items-end gap-2 text-xs">
          <label>Geprüft am<input type="date" className={feld} value={datum} onChange={(e) => setDatum(e.target.value)} /></label>
          <label>Nächste Fälligkeit<input type="date" className={`${feld} font-semibold`} value={nach} onChange={(e) => { setNach(e.target.value); setNachVonHand(true) }} /></label>
          <button disabled={!nach} onClick={pruefungEintragen} className={`${KNOPF} bg-[#e8590c] text-white disabled:opacity-50`}>Übernehmen</button>
          <p className="basis-full text-[11px] text-[#86868b]">{monate ? `Vorschlag: ${monate} Monate nach der Prüfung. ` : 'Kein Intervall hinterlegt – bitte Datum selbst eintragen. '}Bitte mit der neuen Plakette bzw. dem Prüfbericht abgleichen. Die Erinnerungen zählen danach neu.</p>
        </div>
      )}
      <TerminBlock frist={fr} fahrzeug={fahrzeug} mitarbeiter={mitarbeiter} heute={h} neuLaden={neuLaden} setMeldung={setMeldung} />
      <DokumentListe titel="Dokumente zu dieser Prüfung (Prüfbericht, Rechnung …)" fahrzeugId={fr.fahrzeug_id} fristId={fr.id} dokumente={dokumente} neuLaden={neuLaden} setMeldung={setMeldung} />
    </div>
  )
}

function TerminBlock({ frist: fr, fahrzeug, mitarbeiter, heute: h, neuLaden, setMeldung }: { frist: Frist; fahrzeug: Fahrzeug; mitarbeiter: Fahrer[]; heute: string; neuLaden: () => Promise<void>; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const istFahrzeug = (fahrzeug.kategorie ?? 'fahrzeug') === 'fahrzeug'
  const [offen, setOffen] = useState(false)
  const [datum, setDatum] = useState(fr.termin_datum || '')
  const [uhr, setUhr] = useState(fr.termin_uhrzeit || '')
  const [ort, setOrt] = useState(fr.termin_ort || '')
  const [fahrer, setFahrer] = useState(fr.termin_fahrer_id || '')
  const [modus, setModus] = useState<'abstellen' | 'warten'>(fr.termin_modus === 'warten' ? 'warten' : 'abstellen')
  const [abholung, setAbholung] = useState(fr.termin_abholung || '')
  const [wartezeit, setWartezeit] = useState(fr.termin_wartezeit_min ? String(fr.termin_wartezeit_min) : '60')
  const [laeuft, setLaeuft] = useState(false)
  const fahrerName = mitarbeiter.find((m) => m.id === fr.termin_fahrer_id)?.name
  const zeile = terminZeile(fr)

  async function speichern() {
    setLaeuft(true); setMeldung(null)
    try {
      const j = await api('/api/fahrzeuge/termin', 'POST', { frist_id: fr.id, termin_datum: datum, termin_uhrzeit: uhr || null, termin_ort: ort, termin_fahrer_id: fahrer || null, ...(istFahrzeug && modus === 'warten' ? { termin_modus: 'warten', termin_wartezeit_min: Number(wartezeit) } : { termin_abholung: istFahrzeug ? abholung || null : null }) })
      const hinweise: string[] = ['Termin gespeichert.']
      if (j.sperre === 'angelegt') hinweise.push(modus === 'warten' ? 'Fahrzeug und Fahrer sind für die Wartezeit in der Disposition gesperrt.' : abholung && abholung !== datum ? 'Das Fahrzeug ist bis zur Abholung in der Disposition gesperrt, der Fahrer bleibt frei.' : 'Das Fahrzeug ist an diesem Tag in der Disposition gesperrt.')
      if (j.sperre === 'kein_fahrzeug') hinweise.push('In der Disposition gibt es kein Fahrzeug mit genau diesem Kennzeichen, deshalb wurde keine Sperre angelegt. Bitte dort das Kennzeichen prüfen.')
      if (j.fahrer === 'aufgabe') hinweise.push('Der Fahrer hat eine Aufgabe bekommen.')
      if (j.fahrer === 'kein_konto') hinweise.push('Der Fahrer hat kein Benutzerkonto, deshalb gibt es keine Aufgabe für ihn.')
      setMeldung({ ok: j.sperre !== 'kein_fahrzeug' && j.fahrer !== 'kein_konto', text: hinweise.join(' ') })
      setOffen(false); await neuLaden()
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) } finally { setLaeuft(false) }
  }
  async function entfernen() {
    if (!window.confirm('Termin entfernen? Die Sperre in der Disposition und die Aufgabe für den Fahrer werden ebenfalls entfernt.')) return
    try { await api(`/api/fahrzeuge/termin?frist_id=${fr.id}`, 'DELETE'); await neuLaden() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }

  return (
    <div className="rounded-lg bg-[#f5f5f7] p-2 space-y-2 text-xs" data-testid="frist-termin">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[#424245]">Termin</span>
        {zeile ? <span data-testid="frist-termin-zeile">{zeile}{istFahrzeug && fahrerName ? ` · Fahrer ${fahrerName}` : ''}{fr.termin_sperre_id ? ' · in der Disposition gesperrt' : ''}</span>
          : <span className="text-[#86868b]">noch kein Termin eingetragen</span>}
        <span className="flex-1" />
        <button onClick={() => setOffen((x) => !x)} className={`${KNOPF} border border-black/10 text-xs`} data-testid="frist-termin-knopf">{zeile ? 'Termin ändern' : 'Termin eintragen'}</button>
        {zeile && <button onClick={entfernen} className="text-xs text-[#86868b] hover:text-red-600 hover:underline">Termin entfernen</button>}
      </div>
      {offen && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end">
          <label>Datum<input type="date" min={h} className={feld} value={datum} onChange={(e) => setDatum(e.target.value)} data-testid="termin-datum" /></label>
          <label>Uhrzeit (optional)<input type="time" className={feld} value={uhr} onChange={(e) => setUhr(e.target.value)} /></label>
          <label className="col-span-2 md:col-span-1">Werkstatt / Prüfstelle<input className={feld} value={ort} onChange={(e) => setOrt(e.target.value)} placeholder="z. B. TÜV Prüfstelle Borken" data-testid="termin-ort" /></label>
          {istFahrzeug && (
            <label>Fahrer<select className={feld} value={fahrer} onChange={(e) => setFahrer(e.target.value)} data-testid="termin-fahrer">
              <option value="">Noch offen</option>
              {mitarbeiter.map((m) => <option key={m.id} value={m.id}>{m.name}{m.hat_konto ? '' : ' (ohne Benutzerkonto)'}</option>)}
            </select></label>
          )}
          <button disabled={laeuft || !datum || !ort.trim()} onClick={speichern} className={`${KNOPF} bg-[#e8590c] text-white disabled:opacity-50`} data-testid="termin-speichern">{laeuft ? 'Speichert …' : 'Termin speichern'}</button>
          {istFahrzeug && (
            <div className="col-span-full flex flex-wrap items-end gap-3" data-testid="termin-modus">
              <label className="flex items-center gap-1.5"><input type="radio" checked={modus === 'abstellen'} onChange={() => setModus('abstellen')} data-testid="termin-modus-abstellen" />Fahrzeug abstellen und später abholen</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={modus === 'warten'} onChange={() => setModus('warten')} data-testid="termin-modus-warten" />Fahrer wartet vor Ort</label>
              {modus === 'abstellen'
                ? <label>Abholung am (optional)<input type="date" min={datum || h} className={feld} value={abholung} onChange={(e) => setAbholung(e.target.value)} data-testid="termin-abholung" /></label>
                : <label>Wartezeit (Minuten)<input type="number" min={5} max={720} step={5} className={feld} value={wartezeit} onChange={(e) => setWartezeit(e.target.value)} data-testid="termin-wartezeit" /></label>}
            </div>
          )}
          {istFahrzeug && <p className="col-span-full text-[11px] text-[#86868b]">{modus === 'warten' ? 'Fahrzeug und Fahrer sind nur für die Wartezeit in der Disposition gesperrt (mit Uhrzeit genau im Zeitfenster, ohne Uhrzeit den ganzen Tag). Danach sind beide wieder frei.' : 'Das Fahrzeug ist vom Termin bis zur Abholung in der Disposition gesperrt (ohne Abholdatum nur am Termintag), der Fahrer ist nach dem Abstellen frei.'} Der Fahrer bekommt eine Aufgabe (nur mit Benutzerkonto), und die Aufgabe „Termin vereinbaren“ ist erledigt.</p>}
        </div>
      )}
    </div>
  )
}

function DokumentListe({ titel, art = null, fahrzeugId, fristId, dokumente, neuLaden, setMeldung }: { titel: string; art?: DokArt; fahrzeugId: string; fristId: string | null; dokumente: Dok[]; neuLaden: () => Promise<void>; setMeldung: (m: { ok: boolean; text: string } | null) => void }) {
  const eingabe = useRef<HTMLInputElement>(null)
  const [aktiv, setAktiv] = useState<string | null>(null)

  async function hochladen(dateien: FileList | File[] | null) {
    if (!dateien?.length) return
    setMeldung(null)
    for (const datei of Array.from(dateien)) {
      setAktiv(datei.name)
      try { await dateiHochladen(datei, fahrzeugId, fristId, art) } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
    }
    setAktiv(null)
    if (eingabe.current) eingabe.current.value = ''
    await neuLaden()
  }
  async function oeffnen(d: Dok) {
    try { const j = await api(`/api/fahrzeuge/dokumente?id=${d.id}`, 'GET'); window.open(j.url, '_blank', 'noopener') } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }
  async function entfernen(d: Dok) {
    if (!window.confirm(`„${d.file_name}“ löschen?`)) return
    try { await api(`/api/fahrzeuge/dokumente?id=${d.id}`, 'DELETE'); await neuLaden() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler' }) }
  }
  return (
    <DateiDrop onFiles={(d) => hochladen(d)} disabled={!!aktiv} className="!p-2 text-xs" testId={`fz-drop-${art ?? 'weitere'}-${fristId ?? 'karte'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[#86868b]">{titel}</span>
        <button type="button" onClick={() => eingabe.current?.click()} disabled={!!aktiv} className="inline-flex items-center gap-1 font-semibold text-[#e8590c] hover:underline disabled:opacity-50"><Paperclip className="h-3 w-3" /> {aktiv ? `Lädt ${aktiv} …` : 'Dokument hinzufügen'}</button>
        <input ref={eingabe} type="file" multiple className="hidden" onChange={(e) => hochladen(e.target.files)} />
      </div>
      {dokumente.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {dokumente.map((d) => (
            <li key={d.id} className="flex items-center gap-2">
              <FileText className="h-3 w-3 text-[#86868b]" />
              <button type="button" onClick={() => oeffnen(d)} className="hover:underline text-left">{d.file_name}</button>
              <span className="text-[#86868b]">{groesseText(d.size_bytes)} · {datumDe(d.created_at.slice(0, 10))}</span>
              <button type="button" onClick={() => entfernen(d)} aria-label={`${d.file_name} löschen`} className="text-[#86868b] hover:text-red-600"><Trash2 className="h-3 w-3" /></button>
            </li>
          ))}
        </ul>
      )}
    </DateiDrop>
  )
}
