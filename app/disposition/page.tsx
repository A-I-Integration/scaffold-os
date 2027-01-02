'use client'

import BaustellenKarte from '@/components/disposition/BaustellenKarte'
import { useState, useEffect, useCallback, useMemo } from 'react'
import PlanungInhalt from '@/components/disposition/PlanungInhalt'
import TourenInhalt from '@/components/disposition/TourenInhalt'
import { istAnfragePhase } from '@/lib/auftragsliste'
import { offeneEinsaetze } from '@/lib/disposition/vorschlaege'
import { imBaustellenZeitraum, istBeendet, wirksamesEnde } from '@/lib/disposition/konflikte'
import DispositionPlanLesen from '@/components/DispositionPlanLesen'
import { PHASEN, PHASEN_LABEL, SONDERZUSTAENDE, EINSATZ_ARTEN, ART_LABEL, STATUS_LABEL } from '@/lib/disposition/konstanten'

// ============================================================
// SCAFFOLD OS – Disposition (ein Ort für Planung, Wochenplanung, Einsätze)
// Tabs oben: Plan (Woche) · Baustellen · Ressourcen · Aufgaben
// Konflikte (hart) und Warnungen (mit Begründung übergehbar) kommen von /api/disposition/einsaetze.
// ============================================================

interface Res { id: string; typ: 'mitarbeiter' | 'fahrzeug' | 'geraet'; employee_id: string | null; vehicle_id: string | null; geraet: string | null; rolle: string | null }
interface Einsatz { id: string; project_id: string; kolonne_id?: string | null; art: string; datum: string; start_zeit: string | null; ende_zeit: string | null; status: string; hindernis: string | null; arbeitsauftrags_nr?: string | null; notiz: string | null; projects?: { name: string; adresse: string | null } | null; dispo_einsatz_ressourcen: Res[]; dispo_materialbewegungen?: { id: string; menge: number; richtung: string; status: string; inventory?: { name: string } | null }[] }
interface Mitarbeiter { id: string; first_name: string; last_name: string; kolonne_id?: string | null }
interface Kolonne { id: string; name: string }
interface Fahrzeug { id: string; name: string; license_plate: string | null; is_active: boolean | null; zulaessiges_gesamtgewicht_kg?: number | null; hoehe_m?: number | null; breite_m?: number | null; laenge_m?: number | null; achslast_kg?: number | null; achsen?: number | null; maut_pro_km_cent?: number | null }
interface Abw { employee_id: string; start_date: string; end_date: string; type: string; status?: string | null }
interface Sperre { vehicle_id: string | null; geraet: string | null; employee_id?: string | null; von: string; bis: string; von_zeit?: string | null; bis_zeit?: string | null; grund: string | null }
interface Aufgabe { id: string; art: string; text: string; status: string; created_at: string; project_id: string | null; projects?: { name: string } | null }
interface Baustelle { id: string; name: string | null; adresse: string | null; lat?: number | null; lng?: number | null; status: string | null; dispo_phase: string | null; dispo_sonderzustand: string | null; zufahrt_max_hoehe_m: number | null; zufahrt_max_breite_m: number | null; zufahrt_max_laenge_m: number | null; zufahrt_max_gewicht_t: number | null; zufahrt_notiz: string | null; beginn?: string | null; ende?: string | null; verlaengert?: string | null; customer_id?: string | null; customer?: { name: string } | null; dispo_einsaetze?: { art: string; datum: string; status: string }[] | null }
interface Befund { schwere: 'konflikt' | 'warnung'; regel: string; text: string }

const TABS = [['plan', 'Plan'], ['baustellen', 'Baustellen'], ['ressourcen', 'Ressourcen'], ['fahrten', 'Fahrten'], ['touren', 'Touren'], ['mitarbeiter', 'Mitarbeiter & Abwesenheiten'], ['aufgaben', 'Aufgaben']] as const
type Tab = typeof TABS[number][0]
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function montag(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() || 7) - 1)); x.setHours(12, 0, 0, 0); return x }
const name = (m: Mitarbeiter) => `${m.first_name} ${m.last_name}`.trim()
const uhr = (e: Einsatz) => (e.start_zeit ? e.start_zeit.slice(0, 5) : '') + (e.ende_zeit ? '–' + e.ende_zeit.slice(0, 5) : '')

function DispositionVoll() {
  const [tab, setTab] = useState<Tab>('plan')
  // Direktlinks (?bereich=touren) und die alten Adressen /planung, /touren, /wochenplanung landen hier
  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get('bereich')
    if (TABS.some(([k]) => k === b)) setTab(b as Tab)
  }, [])
  const [wocheStart, setWocheStart] = useState(() => montag(new Date()))
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([])
  const [ma, setMa] = useState<Mitarbeiter[]>([])
  const [fz, setFz] = useState<Fahrzeug[]>([])
  const [abw, setAbw] = useState<Abw[]>([])
  const [sperren, setSperren] = useState<Sperre[]>([])
  const [kolonnen, setKolonnen] = useState<Kolonne[]>([])
  const [aufgaben, setAufgaben] = useState<Aufgabe[]>([])
  const [baustellen, setBaustellen] = useState<Baustelle[]>([])
  const [fehler, setFehler] = useState('')
  const [laden, setLaden] = useState(true)
  const [dialog, setDialog] = useState<{ datum: string; einsatz?: Einsatz; projectId?: string; art?: string } | null>(null)
  const [materialFuer, setMaterialFuer] = useState<Einsatz | null>(null)

  const tage = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(wocheStart); d.setDate(d.getDate() + i); return d }), [wocheStart])
  const start = iso(tage[0]), ende = iso(tage[6])

  const lade = useCallback(async () => {
    setLaden(true); setFehler('')
    try {
      const [r, b] = await Promise.all([
        fetch(`/api/disposition/einsaetze?start=${start}&end=${ende}`, { cache: 'no-store' }).then((x) => x.json()),
        fetch('/api/disposition/baustellen', { cache: 'no-store' }).then((x) => x.json()),
      ])
      if (!r.success) throw new Error(r.error)
      setEinsaetze(r.einsaetze); setMa(r.mitarbeiter); setFz(r.fahrzeuge); setAbw(r.abwesenheiten); setSperren(r.sperren); setAufgaben(r.aufgaben); setKolonnen(r.kolonnen ?? [])
      // Disposition plant nur feste Aufträge: Anfragen und Angebote stehen unter „Anfragen & Angebote“
      if (b.success) setBaustellen((b.baustellen as Baustelle[]).filter((x) => !istAnfragePhase(x.dispo_phase ?? ''))); else throw new Error(b.error)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
    setLaden(false)
  }, [start, ende])
  useEffect(() => { lade() }, [lade])

  const maName = useMemo(() => new Map(ma.map((m) => [m.id, name(m)])), [ma])
  const fzName = useMemo(() => new Map(fz.map((f) => [f.id, f.name])), [fz])
  const offeneAufgaben = aufgaben.filter((a) => a.status !== 'erledigt').length

  async function statusSetzen(e: Einsatz, status: string) {
    const r = await fetch('/api/disposition/einsaetze', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.id, status }) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else lade()
  }

  return (
    <div className="min-h-screen bg-[#f5f5f7] p-4 md:p-6">
      <div className="max-w-[1500px] mx-auto">
        <h1 className="text-xl font-bold text-[#1d1d1f] mb-3">Disposition</h1>
        <div className="flex gap-1 border-b border-black/10 mb-4 overflow-x-auto" role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} data-testid={`dispo-tab-${k}`} onClick={() => setTab(k)}
              className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-[#6e6e73] hover:text-[#1d1d1f]'}`}>
              {l}{k === 'aufgaben' && offeneAufgaben > 0 ? ` (${offeneAufgaben})` : ''}
            </button>
          ))}
        </div>
        {fehler && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-3 py-2" role="alert">{fehler}</div>}

        {(tab === 'plan' || tab === 'ressourcen') && (
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <button onClick={() => setWocheStart((d) => { const n = new Date(d); n.setDate(n.getDate() - 7); return n })} className="px-3 py-1.5 rounded-lg bg-white border text-sm">← Vorherige Woche</button>
            <span className="text-sm font-medium text-[#424245]">{start} – {ende}</span>
            <button onClick={() => setWocheStart((d) => { const n = new Date(d); n.setDate(n.getDate() + 7); return n })} className="px-3 py-1.5 rounded-lg bg-white border text-sm">Nächste Woche →</button>
            <button onClick={() => setWocheStart(montag(new Date()))} className="px-3 py-1.5 rounded-lg bg-white border text-sm">Diese Woche</button>
            {laden && <span className="text-xs text-[#86868b]">lädt…</span>}
          </div>
        )}

        {tab === 'plan' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-2" data-testid="dispo-plan">
            {tage.map((d, i) => {
              const tag = iso(d)
              const liste = einsaetze.filter((e) => e.datum === tag && e.status !== 'abgesagt')
              return (
                <div key={tag} className="bg-white rounded-xl border border-black/5 p-2 min-h-[140px]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold">{WOCHENTAGE[i]} {d.getDate()}.{d.getMonth() + 1}.</span>
                    <button onClick={() => setDialog({ datum: tag })} className="text-xs px-2 py-1 rounded-lg bg-blue-600 text-white" data-testid={`dispo-neu-${tag}`}>+ Einsatz</button>
                  </div>
                  <div className="space-y-2">
                    {liste.map((e) => (
                      <div key={e.id} className={`rounded-lg border p-2 text-xs ${e.hindernis ? 'border-red-300 bg-red-50' : 'border-black/10 bg-[#fafafa]'}`}>
                        <div className="flex justify-between gap-1"><b>{ART_LABEL[e.art] ?? e.art}{e.arbeitsauftrags_nr ? ` · ${e.arbeitsauftrags_nr}` : ''}</b><span className="text-[#6e6e73]">{uhr(e)}</span></div>
                        <div className="text-[#1d1d1f]">{e.projects?.name || 'Baustelle'}</div>
                        {e.hindernis && <div className="text-red-700 mt-1">Hindernis: {e.hindernis}</div>}
                        <div className="mt-1 flex flex-wrap gap-1">
                          {e.dispo_einsatz_ressourcen.map((r) => (
                            <span key={r.id} className="px-1.5 py-0.5 rounded bg-white border text-[11px]">
                              {r.typ === 'mitarbeiter' ? (maName.get(r.employee_id || '') ?? 'Mitarbeiter') + (r.rolle === 'fahrer' ? ' (Fahrer)' : '') : r.typ === 'fahrzeug' ? fzName.get(r.vehicle_id || '') ?? 'Fahrzeug' : r.geraet}
                            </span>
                          ))}
                        </div>
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          <select value={e.status} onChange={(ev) => statusSetzen(e, ev.target.value)} className="border rounded px-1 py-0.5 text-[11px]" aria-label="Status">
                            {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                          <button onClick={() => setDialog({ datum: tag, einsatz: e })} className="text-[11px] underline">Bearbeiten</button>
                          <button onClick={() => setMaterialFuer(e)} className="text-[11px] underline" data-testid={`dispo-material-${e.id}`}>Material{(e.dispo_materialbewegungen?.length ?? 0) > 0 ? ` (${e.dispo_materialbewegungen!.length})` : ''}</button>
                        </div>
                      </div>
                    ))}
                    {liste.length === 0 && <p className="text-xs text-[#86868b]">Kein Einsatz</p>}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {tab === 'ressourcen' && <RessourcenTab tage={tage} ma={ma} fz={fz} einsaetze={einsaetze} abw={abw} sperren={sperren} />}
        {tab === 'baustellen' && <BaustellenTab baustellen={baustellen} onChange={lade} setFehler={setFehler} onEinsatz={(datum, projectId, art) => setDialog({ datum, projectId, art })} />}
        {tab === 'touren' && <div data-testid="dispo-touren" className="-mx-4 md:-mx-6 bg-white rounded-xl overflow-hidden"><TourenInhalt /></div>}
        {tab === 'mitarbeiter' && <div data-testid="dispo-mitarbeiter" className="-mx-4 md:-mx-6 bg-white rounded-xl overflow-hidden"><PlanungInhalt /></div>}
        {tab === 'fahrten' && <FahrtenTab fz={fz} maName={maName} onChange={lade} setFehler={setFehler} />}
        {tab === 'aufgaben' && <AufgabenTab aufgaben={aufgaben} baustellen={baustellen} onChange={lade} setFehler={setFehler} />}
      </div>
      {materialFuer && <MaterialDialog einsatz={materialFuer} onClose={() => setMaterialFuer(null)} onSaved={() => { setMaterialFuer(null); lade() }} />}
      {dialog && <EinsatzDialog dialog={dialog} baustellen={baustellen} ma={ma} fz={fz} kolonnen={kolonnen} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); lade() }} />}
    </div>
  )
}

function RessourcenTab({ tage, ma, fz, einsaetze, abw, sperren }: { tage: Date[]; ma: Mitarbeiter[]; fz: Fahrzeug[]; einsaetze: Einsatz[]; abw: Abw[]; sperren: Sperre[] }) {
  const aktiv = einsaetze.filter((e) => e.status !== 'abgesagt' && e.status !== 'verschoben')
  const zelle = (tag: string, typ: 'mitarbeiter' | 'fahrzeug', id: string) => {
    {
      const hit = typ === 'mitarbeiter' ? abw.filter((a) => a.employee_id === id && tag >= a.start_date && tag <= a.end_date) : []
      if (hit.some((a) => a.status !== 'pending')) return { t: 'abwesend', c: 'bg-red-100 text-red-800' }
      if (hit.length > 0) return { t: 'Antrag offen', c: 'bg-amber-100 text-amber-800' }
    }
    const sp = sperren.find((s) => (typ === 'fahrzeug' ? s.vehicle_id : s.employee_id) === id && tag >= s.von && tag <= s.bis)
    if (sp) return sp.von_zeit && sp.von === sp.bis ? { t: `Werkstatt ${sp.von_zeit}–${sp.bis_zeit ?? ''}`, c: 'bg-amber-100 text-amber-800' } : { t: 'gesperrt', c: 'bg-red-100 text-red-800' }
    const n = aktiv.filter((e) => e.datum === tag && e.dispo_einsatz_ressourcen.some((r) => (typ === 'mitarbeiter' ? r.employee_id : r.vehicle_id) === id)).length
    return n > 0 ? { t: `${n} Einsatz${n > 1 ? 'e' : ''}`, c: 'bg-blue-100 text-blue-800' } : { t: 'frei', c: 'bg-emerald-50 text-emerald-700' }
  }
  const tabelle = (titel: string, typ: 'mitarbeiter' | 'fahrzeug', zeilen: { id: string; n: string }[]) => (
    <div className="bg-white rounded-xl border border-black/5 overflow-x-auto mb-4">
      <table className="w-full text-xs">
        <thead><tr className="text-left text-[#6e6e73]"><th className="p-2">{titel}</th>{tage.map((d, i) => <th key={i} className="p-2">{WOCHENTAGE[i]} {d.getDate()}.</th>)}</tr></thead>
        <tbody>{zeilen.map((z) => (
          <tr key={z.id} className="border-t border-black/5"><td className="p-2 font-medium whitespace-nowrap">{z.n}</td>
            {tage.map((d) => { const c = zelle(iso(d), typ, z.id); return <td key={iso(d)} className="p-1"><span className={`block rounded px-1.5 py-1 text-center ${c.c}`}>{c.t}</span></td> })}
          </tr>))}</tbody>
      </table>
    </div>
  )
  return (<div data-testid="dispo-ressourcen">
    {tabelle('Mitarbeiter', 'mitarbeiter', ma.map((m) => ({ id: m.id, n: name(m) })))}
    {tabelle('Fuhrpark', 'fahrzeug', fz.filter((f) => f.is_active !== false).map((f) => ({ id: f.id, n: f.name + (f.license_plate ? ` (${f.license_plate})` : '') })))}
  </div>)
}

function BaustellenTab({ baustellen, onChange, setFehler, onEinsatz }: { baustellen: Baustelle[]; onChange: () => void; setFehler: (s: string) => void; onEinsatz: (datum: string, projectId: string, art: string) => void }) {
  const heute = iso(new Date())
  const [phase, setPhase] = useState('alle')
  const [offen, setOffen] = useState<string | null>(null)
  const [zeigeBeendet, setZeigeBeendet] = useState(false)
  const [erweitert, setErweitert] = useState(false)
  const [karteOffen, setKarteOffen] = useState<string | null>(null)
  const beendetAnzahl = baustellen.filter((b) => istBeendet(b, heute)).length
  const liste = baustellen.filter((b) => (zeigeBeendet || !istBeendet(b, heute)) && (phase === 'alle' || (b.dispo_phase ?? 'anfrage') === phase))
  async function patch(id: string, felder: Record<string, unknown>) {
    const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...felder }) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else onChange()
  }
  return (
    <div data-testid="dispo-baustellen">
      <button onClick={() => setErweitert(!erweitert)} className="text-xs underline mb-2 mr-3" data-testid="dispo-baustellen-erweitert">{erweitert ? 'Einfache Ansicht' : 'Weitere Angaben und Filter'}</button>
      {erweitert && <div className="flex gap-1 flex-wrap mb-3">
        {['alle', ...PHASEN.filter((x) => !istAnfragePhase(x))].map((p) => <button key={p} onClick={() => setPhase(p)} className={`px-2.5 py-1 rounded-full text-xs border ${phase === p ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'}`}>{p === 'alle' ? 'Alle' : PHASEN_LABEL[p]}</button>)}
      </div>}
      {beendetAnzahl > 0 && <button onClick={() => setZeigeBeendet(!zeigeBeendet)} className="text-xs underline mb-2" data-testid="dispo-beendet-umschalten">{zeigeBeendet ? 'Beendete Baustellen ausblenden' : `${beendetAnzahl} beendete Baustelle(n) anzeigen`}</button>}
      <div className="bg-white rounded-xl border border-black/5 divide-y divide-black/5">
        {liste.map((b) => (
          <div key={b.id} className="p-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex-1 min-w-[200px]"><div className="font-medium text-sm">{b.name || 'Baustelle'}{b.customer?.name ? <span className="text-[#6e6e73] font-normal"> · {b.customer.name}</span> : null}{istBeendet(b, heute) && <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600" data-testid="dispo-beendet">Beendet am {(wirksamesEnde(b.ende, b.verlaengert) ?? '').split('-').reverse().join('.')}</span>}</div><div className="text-xs text-[#6e6e73]">{b.adresse || 'Keine Adresse'}{b.beginn && wirksamesEnde(b.ende, b.verlaengert) ? ` · ${b.beginn.slice(0, 10).split('-').reverse().join('.')} bis ${(wirksamesEnde(b.ende, b.verlaengert) ?? '').split('-').reverse().join('.')}` : ''}</div>
                <div className="text-xs mt-0.5 flex gap-3">
                  <a href={`/aufmass/cockpit/${b.id}`} className="underline" data-testid="dispo-link-aufmass">Aufmaß</a>
                  {b.customer_id && <a href={`/kunden/${b.customer_id}?baustelle=${b.id}`} className="underline" data-testid="dispo-link-kunde">Kundenakte</a>}
                  {(b.adresse || (b.lat != null && b.lng != null)) && <button type="button" onClick={() => setKarteOffen(karteOffen === b.id ? null : b.id)} className="underline" data-testid={`dispo-karte-${b.id}`}>{karteOffen === b.id ? 'Karte schließen' : 'Karte'}</button>}
                </div></div>
              {!b.beginn || !(b.ende || b.verlaengert) ? <a href={`/aufmass/schritt1?id=${b.id}`} className="text-xs px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900" data-testid="dispo-termin-fehlt">Termin im Aufmaß eintragen</a> : !istBeendet(b, heute) && <button onClick={() => onEinsatz(heute > (b.beginn ?? '') ? heute : (b.beginn ?? heute), b.id, 'aufbau')} className="text-xs px-2.5 py-1 rounded-lg bg-blue-600 text-white" data-testid="dispo-baustelle-einsatz">+ Einsatz</button>}
              {erweitert && (<>
              <select value={b.dispo_phase ?? 'anfrage'} onChange={(e) => patch(b.id, { dispo_phase: e.target.value })} className="border rounded px-2 py-1 text-xs" aria-label="Phase">{PHASEN.map((p) => <option key={p} value={p}>{PHASEN_LABEL[p]}</option>)}</select>
                <select value={b.dispo_sonderzustand ?? ''} onChange={(e) => patch(b.id, { dispo_sonderzustand: e.target.value })} className="border rounded px-2 py-1 text-xs" aria-label="Sonderzustand"><option value="">Normal</option>{SONDERZUSTAENDE.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
                <button onClick={() => setOffen(offen === b.id ? null : b.id)} className="text-xs underline">Zufahrt</button>
              </>)}
            </div>
            {offeneEinsaetze(b, heute).length > 0 && (
              <div className="mt-2 flex gap-2 flex-wrap" data-testid="dispo-vorschlaege">
                {offeneEinsaetze(b, heute).map((v) => (
                  <button key={v.art} onClick={() => onEinsatz(v.datum, b.id, v.art)} className={`text-xs px-2 py-1 rounded-lg border ${v.ueberfaellig ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    {ART_LABEL[v.art]} am {v.datum.split('-').reverse().join('.')} nicht eingeplant{v.ueberfaellig ? ' (überfällig)' : ''} – Einsatz anlegen
                  </button>
                ))}
              </div>
            )}
            {karteOffen === b.id && <BaustellenKarte adresse={b.adresse} lat={b.lat} lng={b.lng} />}
            {erweitert && offen === b.id && <ZufahrtForm b={b} onSave={(f) => patch(b.id, f)} />}
          </div>
        ))}
        {liste.length === 0 && <p className="p-4 text-sm text-[#86868b]">Keine Baustellen in dieser Phase.</p>}
      </div>
    </div>
  )
}

function ZufahrtForm({ b, onSave }: { b: Baustelle; onSave: (f: Record<string, unknown>) => void }) {
  const [w, setW] = useState({ zufahrt_max_hoehe_m: b.zufahrt_max_hoehe_m ?? '', zufahrt_max_breite_m: b.zufahrt_max_breite_m ?? '', zufahrt_max_laenge_m: b.zufahrt_max_laenge_m ?? '', zufahrt_max_gewicht_t: b.zufahrt_max_gewicht_t ?? '', zufahrt_notiz: b.zufahrt_notiz ?? '' })
  const feld = (k: keyof typeof w, l: string) => <label className="text-xs">{l}<input value={String(w[k])} onChange={(e) => setW({ ...w, [k]: e.target.value })} className="block border rounded px-2 py-1 w-24 mt-0.5" inputMode="decimal" /></label>
  return (
    <div className="mt-2 flex items-end gap-3 flex-wrap bg-[#f5f5f7] rounded-lg p-2">
      {feld('zufahrt_max_hoehe_m', 'Max. Höhe (m)')}{feld('zufahrt_max_breite_m', 'Max. Breite (m)')}{feld('zufahrt_max_laenge_m', 'Max. Länge (m)')}{feld('zufahrt_max_gewicht_t', 'Max. Gewicht (t)')}
      <label className="text-xs flex-1 min-w-[180px]">Hinweis<input value={w.zufahrt_notiz} onChange={(e) => setW({ ...w, zufahrt_notiz: e.target.value })} className="block border rounded px-2 py-1 w-full mt-0.5" /></label>
      <button onClick={() => onSave(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, typeof v === 'string' ? v.replace(',', '.') : v])))} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs">Speichern</button>
    </div>
  )
}

function AufgabenTab({ aufgaben, baustellen, onChange, setFehler }: { aufgaben: Aufgabe[]; baustellen: Baustelle[]; onChange: () => void; setFehler: (s: string) => void }) {
  const [text, setText] = useState(''); const [pid, setPid] = useState(''); const [art, setArt] = useState('meldung')
  async function neu() {
    const r = await fetch('/api/disposition/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, art, project_id: pid || undefined }) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else { setText(''); onChange() }
  }
  async function setze(id: string, status: string) {
    const r = await fetch('/api/disposition/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else onChange()
  }
  return (
    <div data-testid="dispo-aufgaben" className="space-y-3">
      <div className="bg-white rounded-xl border border-black/5 p-3 flex gap-2 flex-wrap items-end">
        <label className="text-xs">Baustelle<select value={pid} onChange={(e) => setPid(e.target.value)} className="block border rounded px-2 py-1 mt-0.5 max-w-[220px]"><option value="">–</option>{baustellen.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-xs">Art<select value={art} onChange={(e) => setArt(e.target.value)} className="block border rounded px-2 py-1 mt-0.5"><option value="meldung">Meldung</option><option value="hindernis">Hindernis</option><option value="nachbestellung">Nachbestellung</option><option value="umplanung">Umplanung</option><option value="sonstiges">Sonstiges</option></select></label>
        <label className="text-xs flex-1 min-w-[220px]">Meldung<input value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. Abbau heute nicht möglich" className="block border rounded px-2 py-1 w-full mt-0.5" /></label>
        <button disabled={!text.trim()} onClick={neu} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs disabled:opacity-50">Melden</button>
      </div>
      <div className="bg-white rounded-xl border border-black/5 divide-y divide-black/5">
        {aufgaben.map((a) => (
          <div key={a.id} className="p-3 flex items-center gap-2 flex-wrap text-sm">
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{a.art}</span>
            <span className="flex-1 min-w-[200px]">{a.text}{a.projects?.name ? <span className="text-[#6e6e73]"> · {a.projects.name}</span> : null}</span>
            <button onClick={() => setze(a.id, a.status === 'offen' ? 'in_arbeit' : 'offen')} className="text-xs underline">{a.status === 'offen' ? 'In Arbeit' : 'Wieder offen'}</button>
            <button onClick={() => setze(a.id, 'erledigt')} className="text-xs px-2 py-1 rounded-lg bg-emerald-600 text-white">Erledigt</button>
          </div>
        ))}
        {aufgaben.length === 0 && <p className="p-4 text-sm text-[#86868b]">Keine offenen Aufgaben.</p>}
      </div>
    </div>
  )
}

function EinsatzDialog({ dialog, baustellen, ma, fz, kolonnen, onClose, onSaved }: { dialog: { datum: string; einsatz?: Einsatz; projectId?: string; art?: string }; baustellen: Baustelle[]; ma: Mitarbeiter[]; fz: Fahrzeug[]; kolonnen: Kolonne[]; onClose: () => void; onSaved: () => void }) {
  const e0 = dialog.einsatz
  const [projectId, setProjectId] = useState(e0?.project_id ?? dialog.projectId ?? '')
  const [art, setArt] = useState(e0?.art ?? dialog.art ?? 'aufbau')
  const [datum, setDatum] = useState(e0?.datum ?? dialog.datum)
  const [vonZ, setVonZ] = useState(e0?.start_zeit?.slice(0, 5) ?? '07:00')
  const [bisZ, setBisZ] = useState(e0?.ende_zeit?.slice(0, 5) ?? '16:00')
  const [notiz, setNotiz] = useState(e0?.notiz ?? '')
  const [mSel, setMSel] = useState<Record<string, string>>(() => Object.fromEntries((e0?.dispo_einsatz_ressourcen ?? []).filter((r) => r.typ === 'mitarbeiter' && r.employee_id).map((r) => [r.employee_id!, r.rolle || 'monteur'])))
  const [fSel, setFSel] = useState<string[]>(() => (e0?.dispo_einsatz_ressourcen ?? []).filter((r) => r.typ === 'fahrzeug' && r.vehicle_id).map((r) => r.vehicle_id!))
  const [befunde, setBefunde] = useState<Befund[]>([])
  const [begruendung, setBegruendung] = useState('')
  const [meldung, setMeldung] = useState('')
  const [sendet, setSendet] = useState(false)
  const [kolonneId, setKolonneId] = useState(e0?.kolonne_id ?? '')
  const [kolonneHinweis, setKolonneHinweis] = useState('')
  // Verfügbarkeit am gewählten Tag (Abwesenheit, Fahrzeugsperren) direkt vom Server
  const [tagAbw, setTagAbw] = useState<Abw[]>([])
  const [tagSperren, setTagSperren] = useState<Sperre[]>([])
  useEffect(() => {
    let aktiv = true
    fetch(`/api/disposition/einsaetze?start=${datum}&end=${datum}`, { cache: 'no-store' }).then((x) => x.json()).then((r) => {
      if (aktiv && r.success) { setTagAbw(r.abwesenheiten); setTagSperren(r.sperren) }
    }).catch(() => {})
    return () => { aktiv = false }
  }, [datum])
  const ABW_NAME: Record<string, string> = { vacation: 'Urlaub', sick: 'Krank', training: 'Schulung', weather: 'Schlechtwetter', flextime: 'Gleitzeit', other: 'Abwesend' }
  const abwesend = (id: string) => tagAbw.find((a) => a.employee_id === id && a.status !== 'pending' && datum >= a.start_date && datum <= a.end_date)
  const antragOffen = (id: string) => !abwesend(id) && tagAbw.some((a) => a.employee_id === id && a.status === 'pending' && datum >= a.start_date && datum <= a.end_date)
  const fzGesperrt = (id: string) => tagSperren.some((x) => x.vehicle_id === id && datum >= x.von && datum <= x.bis)
  // nur Baustellen, die am gewählten Tag laufen (Aufmaß Schritt 1: Beginn/Ende); die bereits gewählte bleibt sichtbar
  const imZeitraum = baustellen.filter((b) => imBaustellenZeitraum(datum, b.beginn, b.ende, b.verlaengert))
  const ohneTermin = baustellen.filter((b) => !b.beginn || !(b.ende || b.verlaengert)).length
  const waehlbar = imZeitraum.some((b) => b.id === projectId) || !projectId ? imZeitraum : [...imZeitraum, ...baustellen.filter((b) => b.id === projectId)]
  const projektAusserhalb = projectId !== '' && !imZeitraum.some((b) => b.id === projectId)
  // Wer an diesem Tag abwesend ist, fällt aus der Auswahl; Fahrzeuge in Sperre ebenso
  useEffect(() => {
    setMSel((s) => { const n: Record<string, string> = {}; for (const [id, r] of Object.entries(s)) if (!abwesend(id)) n[id] = r; return Object.keys(n).length === Object.keys(s).length ? s : n })
    setFSel((s) => { const n = s.filter((id) => !fzGesperrt(id)); return n.length === s.length ? s : n })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagAbw, tagSperren, datum])

  function kolonneWaehlen(id: string) {
    setKolonneId(id); setKolonneHinweis('')
    if (!id) return
    const mitglieder = ma.filter((m) => m.kolonne_id === id)
    const frei = mitglieder.filter((m) => !abwesend(m.id)), fehlt = mitglieder.filter((m) => abwesend(m.id))
    setMSel((s) => { const n = { ...s }; for (const m of frei) if (!(m.id in n)) n[m.id] = 'monteur'; return n })
    setKolonneHinweis(`${frei.length} Mitarbeiter übernommen` + (fehlt.length ? `, nicht verfügbar: ${fehlt.map((m) => `${name(m)} (${ABW_NAME[abwesend(m.id)!.type] ?? 'abwesend'})`).join(', ')}` : ''))
  }

  async function speichern() {
    setSendet(true); setMeldung('')
    const ressourcen = [
      ...Object.entries(mSel).map(([id, rolle]) => ({ typ: 'mitarbeiter', id, rolle })),
      ...fSel.map((id) => ({ typ: 'fahrzeug', id })),
    ]
    const body = { id: e0?.id, project_id: projectId, kolonne_id: kolonneId || null, art, datum, start_zeit: vonZ || null, ende_zeit: bisZ || null, notiz, ressourcen, ausnahme_begruendung: begruendung || undefined }
    const r = await fetch('/api/disposition/einsaetze', { method: e0 ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json())
    setSendet(false)
    if (r.success) return onSaved()
    setBefunde(r.befunde ?? []); setMeldung(r.befunde ? '' : r.error)
  }
  const konflikte = befunde.filter((b) => b.schwere === 'konflikt'), warnungen = befunde.filter((b) => b.schwere === 'warnung')

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-3 z-50" role="dialog" aria-label="Einsatz">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 space-y-3">
        <h2 className="font-semibold">{e0 ? 'Einsatz bearbeiten' : 'Neuer Einsatz'}</h2>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs col-span-2">Baustelle<select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" data-testid="dispo-baustelle"><option value="">Bitte wählen</option>{waehlbar.map((b) => <option key={b.id} value={b.id}>{b.name}{b.adresse ? ` – ${b.adresse}` : ''}</option>)}</select>
            <span className="block text-[11px] text-[#6e6e73] mt-0.5" data-testid="dispo-baustellen-hinweis">{imZeitraum.length} Baustelle(n) laufen am {datum}{ohneTermin > 0 ? `; ${ohneTermin} ohne Termin sind ausgeblendet` : ''}.{projektAusserhalb && <b className="text-red-700"> Die gewählte Baustelle läuft an diesem Tag nicht.</b>}</span>
            {ohneTermin > 0 && <details className="mt-1 text-[11px]" data-testid="dispo-ohne-termin"><summary className="cursor-pointer underline text-[#6e6e73]">Ohne Termin – im Aufmaß Beginn und Ende eintragen</summary><ul className="mt-1 space-y-0.5">{baustellen.filter((b) => !b.beginn || !(b.ende || b.verlaengert)).map((b) => <li key={b.id}><a href={`/aufmass/schritt1?id=${b.id}`} className="underline">{b.name || 'Baustelle'}{b.adresse ? ` – ${b.adresse}` : ''}</a></li>)}</ul></details>}</label>
          <label className="text-xs">Art<select value={art} onChange={(e) => setArt(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5">{EINSATZ_ARTEN.map((a) => <option key={a} value={a}>{ART_LABEL[a]}</option>)}</select></label>
          <label className="text-xs">Datum<input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" /></label>
          <label className="text-xs">Von<input type="time" value={vonZ} onChange={(e) => setVonZ(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" /></label>
          <label className="text-xs">Bis<input type="time" value={bisZ} onChange={(e) => setBisZ(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" /></label>
        </div>
        <label className="text-xs block">Kolonne
          <select value={kolonneId} onChange={(e) => kolonneWaehlen(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" data-testid="dispo-kolonne">
            <option value="">Keine Kolonne</option>{kolonnen.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
          {kolonneHinweis && <span className="block text-[11px] text-[#6e6e73] mt-0.5" data-testid="dispo-kolonne-hinweis">{kolonneHinweis}</span>}
        </label>
        <div>
          <div className="text-xs font-medium mb-1">Mitarbeiter</div>
          <div className="max-h-40 overflow-y-auto border rounded-lg divide-y">
            {ma.map((m) => { const ab = abwesend(m.id); return (
              <div key={m.id} className={`flex items-center gap-2 px-2 py-1 text-xs ${ab ? 'bg-red-50 text-[#86868b]' : ''}`}>
                <input type="checkbox" id={`m-${m.id}`} disabled={!!ab} checked={m.id in mSel} onChange={(e) => setMSel((s) => { const n = { ...s }; if (e.target.checked) n[m.id] = 'monteur'; else delete n[m.id]; return n })} />
                <label htmlFor={`m-${m.id}`} className="flex-1">{name(m)}{ab ? <span className="ml-1 text-red-700" data-testid="dispo-abwesend">({ABW_NAME[ab.type] ?? 'abwesend'})</span> : antragOffen(m.id) ? <span className="ml-1 text-amber-700" data-testid="dispo-antrag-offen">(Antrag offen)</span> : null}</label>
                {m.id in mSel && <select value={mSel[m.id]} onChange={(e) => setMSel((s) => ({ ...s, [m.id]: e.target.value }))} className="border rounded px-1 py-0.5"><option value="monteur">Monteur</option><option value="fahrer">Fahrer</option><option value="vorarbeiter">Vorarbeiter</option></select>}
              </div>
            ) })}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium mb-1">Fahrzeuge</div>
          <div className="flex flex-wrap gap-1.5">
            {fz.filter((f) => f.is_active !== false).map((f) => (
              <label key={f.id} className={`text-xs px-2 py-1 rounded-lg border ${fzGesperrt(f.id) ? 'bg-red-50 text-[#86868b] border-red-200 cursor-not-allowed' : 'cursor-pointer'} ${fSel.includes(f.id) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'}`}>
                <input type="checkbox" className="sr-only" disabled={fzGesperrt(f.id)} checked={fSel.includes(f.id)} onChange={(e) => setFSel((s) => e.target.checked ? [...s, f.id] : s.filter((x) => x !== f.id))} />{f.name}{fzGesperrt(f.id) ? ' (gesperrt)' : ''}
              </label>
            ))}
          </div>
        </div>
        <label className="text-xs block">Notiz<input value={notiz} onChange={(e) => setNotiz(e.target.value)} className="block border rounded px-2 py-1.5 w-full mt-0.5" /></label>

        {konflikte.length > 0 && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-800" data-testid="dispo-konflikte"><b>Konflikt – so nicht speicherbar:</b><ul className="list-disc pl-4">{konflikte.map((k, i) => <li key={i}>{k.text}</li>)}</ul></div>}
        {warnungen.length > 0 && konflikte.length === 0 && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900" data-testid="dispo-warnungen">
            <b>Warnung – nur mit Begründung speicherbar:</b><ul className="list-disc pl-4">{warnungen.map((k, i) => <li key={i}>{k.text}</li>)}</ul>
            <input value={begruendung} onChange={(e) => setBegruendung(e.target.value)} placeholder="Begründung" className="mt-2 block border rounded px-2 py-1 w-full bg-white" />
          </div>
        )}
        {meldung && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-800" role="alert">{meldung}</div>}
        <div className="flex justify-between items-center pt-1">
          {e0 ? <button onClick={async () => { await fetch(`/api/disposition/einsaetze?id=${e0.id}`, { method: 'DELETE' }); onSaved() }} className="text-xs text-red-700 underline">Einsatz absagen</button> : <span />}
          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded-lg border text-sm">Abbrechen</button>
            <button onClick={speichern} disabled={sendet || !projectId || (warnungen.length > 0 && !begruendung.trim())} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-50" data-testid="dispo-speichern">{sendet ? 'Speichert…' : 'Speichern'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}

interface FahrtErgebnis {
  fahrzeug: { id: string; name: string; maut_pro_km_cent: number | null }
  stopps: { einsatz_id: string; art: string; start_zeit: string | null; ende_zeit: string | null; projekt: string | null; adresse: string | null }[]
  fahrer_ids: string[]; befunde: Befund[]; tour_id: string | null; km: number | null; minuten: number | null; maut_schaetzung_eur: number | null; hinweise: string[]
}
const eur = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })

function FahrtenTab({ fz, maName, onChange, setFehler }: { fz: Fahrzeug[]; maName: Map<string, string>; onChange: () => void; setFehler: (s: string) => void }) {
  const [meldung, setMeldung] = useState('')
  const [datum, setDatum] = useState(() => iso(new Date()))
  const [fahrten, setFahrten] = useState<FahrtErgebnis[] | null>(null)
  const [hinweis, setHinweis] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const berechne = useCallback(async () => {
    setLaeuft(true); setFehler('')
    try {
      const r = await fetch(`/api/disposition/fahrten?datum=${datum}`, { cache: 'no-store' }).then((x) => x.json())
      if (!r.success) throw new Error(r.error)
      setFahrten(r.fahrten); setHinweis(r.hinweis)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Berechnung fehlgeschlagen') }
    setLaeuft(false)
  }, [datum, setFehler])
  async function tourAnlegen(fahrzeugId: string) {
    setMeldung(''); setFehler('')
    const r = await fetch('/api/disposition/tour-anlegen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ datum, fahrzeug_id: fahrzeugId }) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else { setMeldung('Tour angelegt. Sie steht jetzt bei den Touren und in „Meine Touren“ der Fahrer.'); berechne(); onChange() }
  }
  return (
    <div data-testid="dispo-fahrten" className="space-y-4">
      <div className="flex items-end gap-2 flex-wrap">
        <label className="text-xs">Tag<input type="date" value={datum} onChange={(e) => { setDatum(e.target.value); setFahrten(null) }} className="block border rounded px-2 py-1.5 mt-0.5 bg-white" /></label>
        <button onClick={berechne} disabled={laeuft} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-50" data-testid="dispo-fahrten-berechnen">{laeuft ? 'Berechnet…' : 'Fahrten berechnen'}</button>
      </div>
      {fahrten && fahrten.length === 0 && <p className="text-sm text-[#86868b]">An diesem Tag ist noch kein Fahrzeug einem Einsatz zugeordnet.</p>}
      {fahrten?.map((f) => (
        <div key={f.fahrzeug.id} className="bg-white rounded-xl border border-black/5 p-3 text-sm">
          <div className="flex items-center gap-3 flex-wrap">
            <b>{f.fahrzeug.name}</b>
            <span className="text-xs text-[#6e6e73]">Fahrer: {f.fahrer_ids.length ? f.fahrer_ids.map((id) => maName.get(id) ?? 'Mitarbeiter').join(', ') : 'nicht eingeteilt'}</span>
            <span className="ml-auto text-xs">{f.km != null ? `${f.km} km` : 'Strecke offen'}{f.minuten != null ? ` · ca. ${Math.floor(f.minuten / 60)} h ${f.minuten % 60} min` : ''}{f.maut_schaetzung_eur != null ? ` · Maut ca. ${eur(f.maut_schaetzung_eur)}` : f.fahrzeug.maut_pro_km_cent == null ? ' · Maut: kein Satz hinterlegt' : ''}</span>
          </div>
          <ol className="mt-2 space-y-1 text-xs list-decimal pl-5">
            {f.stopps.map((s) => <li key={s.einsatz_id}><b>{s.start_zeit?.slice(0, 5) ?? '–'}</b> {ART_LABEL[s.art] ?? s.art} · {s.projekt ?? 'Baustelle'} <span className="text-[#6e6e73]">{s.adresse ?? 'Keine Adresse'}</span></li>)}
          </ol>
          {f.befunde.map((b, i) => <div key={i} className={`mt-1 text-xs rounded px-2 py-1 ${b.schwere === 'konflikt' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>{b.text}</div>)}
          {f.hinweise.map((h, i) => <div key={i} className="mt-1 text-xs text-[#6e6e73]">{h}</div>)}
          <div className="mt-2">
            {f.tour_id
              ? <span className="text-xs px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800" data-testid="dispo-tour-da">Tour ist angelegt</span>
              : <button onClick={() => tourAnlegen(f.fahrzeug.id)} disabled={f.befunde.some((b) => b.schwere === 'konflikt')} className="text-xs px-3 py-1.5 rounded-lg bg-blue-600 text-white disabled:opacity-50" data-testid="dispo-tour-anlegen">Tour für den Fahrer anlegen</button>}
          </div>
        </div>
      ))}
      {meldung && <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-3 py-2" role="status">{meldung}</div>}
      {hinweis && <p className="text-xs text-[#6e6e73]" data-testid="dispo-fahrten-hinweis">{hinweis}</p>}
      <FahrzeugDaten fz={fz} onChange={onChange} setFehler={setFehler} />
    </div>
  )
}

function FahrzeugDaten({ fz, onChange, setFehler }: { fz: Fahrzeug[]; onChange: () => void; setFehler: (s: string) => void }) {
  const FELDER: [keyof Fahrzeug, string][] = [['hoehe_m', 'Höhe m'], ['breite_m', 'Breite m'], ['laenge_m', 'Länge m'], ['zulaessiges_gesamtgewicht_kg', 'zul. Gew. kg'], ['achslast_kg', 'Achslast kg'], ['achsen', 'Achsen'], ['maut_pro_km_cent', 'Maut ct/km']]
  const [werte, setWerte] = useState<Record<string, Record<string, string>>>({})
  const wert = (f: Fahrzeug, k: keyof Fahrzeug) => werte[f.id]?.[k] ?? (f[k] == null ? '' : String(f[k]))
  async function speichern(f: Fahrzeug) {
    const body: Record<string, unknown> = { id: f.id }
    for (const [k] of FELDER) if (werte[f.id]?.[k] !== undefined) body[k] = werte[f.id][k]
    const r = await fetch('/api/disposition/fahrzeuge', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json())
    if (!r.success) setFehler(r.error); else { setWerte((w) => { const n = { ...w }; delete n[f.id]; return n }); onChange() }
  }
  return (
    <div className="bg-white rounded-xl border border-black/5 overflow-x-auto" data-testid="dispo-fahrzeugdaten">
      <div className="p-3 text-sm font-semibold">Fahrzeugdaten für Zufahrts-Prüfung und Maut-Schätzung</div>
      <table className="w-full text-xs">
        <thead><tr className="text-left text-[#6e6e73]"><th className="p-2">Fahrzeug</th>{FELDER.map(([, l]) => <th key={l} className="p-2">{l}</th>)}<th /></tr></thead>
        <tbody>{fz.filter((f) => f.is_active !== false).map((f) => (
          <tr key={f.id} className="border-t border-black/5">
            <td className="p-2 font-medium whitespace-nowrap">{f.name}</td>
            {FELDER.map(([k, l]) => <td key={k} className="p-1"><input aria-label={`${f.name} ${l}`} value={wert(f, k)} inputMode="decimal" onChange={(e) => setWerte((w) => ({ ...w, [f.id]: { ...w[f.id], [k]: e.target.value } }))} className="border rounded px-1.5 py-1 w-20" /></td>)}
            <td className="p-1"><button disabled={!werte[f.id]} onClick={() => speichern(f)} className="px-2 py-1 rounded-lg bg-blue-600 text-white disabled:opacity-40">Speichern</button></td>
          </tr>))}</tbody>
      </table>
    </div>
  )
}

interface Art { id: string; name: string; sku: string | null; unit: string | null; quantity: number; weight_kg: number | null }
interface MatRow { id?: string; inventory_id: string; name: string; menge: number; richtung: string; status: string }
const RICHT_LABEL: Record<string, string> = { zur_baustelle: 'Zur Baustelle', von_baustelle: 'Von der Baustelle zurück', umlagerung: 'Umlagerung' }
const MAT_STATUS: Record<string, string> = { geplant: 'Geplant', verladen: 'Verladen', unterwegs: 'Unterwegs', geliefert: 'Geliefert', zurueck_bestaetigt: 'Zurück bestätigt', storniert: 'Storniert' }
const NAECHSTER: Record<string, Record<string, string>> = {
  zur_baustelle: { geplant: 'verladen', verladen: 'unterwegs', unterwegs: 'geliefert' },
  umlagerung: { geplant: 'verladen', verladen: 'unterwegs', unterwegs: 'geliefert' },
  von_baustelle: { geplant: 'verladen', verladen: 'unterwegs', unterwegs: 'zurueck_bestaetigt' },
}

function MaterialDialog({ einsatz, onClose, onSaved }: { einsatz: Einsatz; onClose: () => void; onSaved: () => void }) {
  const [zeilen, setZeilen] = useState<MatRow[]>([])
  const [suche, setSuche] = useState('')
  const [treffer, setTreffer] = useState<Art[]>([])
  const [artikelLaedt, setArtikelLaedt] = useState(true)
  const [richtung, setRichtung] = useState('zur_baustelle')
  const [befunde, setBefunde] = useState<Befund[]>([])
  const [begruendung, setBegruendung] = useState('')
  const [meldung, setMeldung] = useState('')
  const [sendet, setSendet] = useState(false)

  const ladeZeilen = useCallback(async () => {
    const r = await fetch(`/api/disposition/material?einsatz_id=${einsatz.id}`, { cache: 'no-store' }).then((x) => x.json())
    if (r.success) setZeilen(r.zeilen.map((z: { id: string; inventory_id: string; menge: number; richtung: string; status: string; inventory?: { name: string } }) => ({ id: z.id, inventory_id: z.inventory_id, name: z.inventory?.name ?? 'Artikel', menge: z.menge, richtung: z.richtung, status: z.status })))
    else setMeldung(r.error)
  }, [einsatz.id])
  useEffect(() => { ladeZeilen() }, [ladeZeilen])
  useEffect(() => {
    const t = setTimeout(async () => {
      setArtikelLaedt(true)
      const r = await fetch(`/api/disposition/material?suche=${encodeURIComponent(suche)}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null)
      if (r?.success) setTreffer(r.artikel)
      setArtikelLaedt(false)
    }, 250)
    return () => clearTimeout(t)
  }, [suche])

  const offen = zeilen.filter((z) => z.status === 'geplant')
  const [vorschlagInfo, setVorschlagInfo] = useState('')
  async function vorschlagLaden() {
    setMeldung(''); setVorschlagInfo('')
    const r = await fetch(`/api/disposition/material?vorschlag=${einsatz.id}`, { cache: 'no-store' }).then((x) => x.json())
    if (!r.success) return setMeldung(r.error)
    const neu = (r.zeilen as { inventory_id: string; name: string; menge: number; richtung: string }[]).filter((n) => !zeilen.some((z) => z.inventory_id === n.inventory_id && z.richtung === n.richtung && z.status === 'geplant'))
    setZeilen((l) => [...l, ...neu.map((n) => ({ inventory_id: n.inventory_id, name: n.name, menge: n.menge, richtung: n.richtung, status: 'geplant' }))])
    const teile = [`${neu.length} Zeile(n) vorgeschlagen`]
    if (!r.hatMaterialliste && einsatz.art !== 'abbau' && einsatz.art !== 'abholung') teile.push('im Aufmaß dieser Baustelle gibt es noch keine Materialliste')
    if (r.nichtGefunden?.length) teile.push(`nicht im Lager gefunden: ${r.nichtGefunden.join(', ')}`)
    if (r.einheitAbweichend?.length) teile.push(`Einheit passt nicht: ${r.einheitAbweichend.join(', ')}`)
    setVorschlagInfo(teile.join(' · ') + '. Bitte prüfen und speichern.')
  }
  async function speichern() {
    setSendet(true); setMeldung('')
    const body = { einsatz_id: einsatz.id, zeilen: offen.map((z) => ({ inventory_id: z.inventory_id, menge: z.menge, richtung: z.richtung })), ausnahme_begruendung: begruendung || undefined }
    const r = await fetch('/api/disposition/material', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json())
    setSendet(false)
    if (r.success) return onSaved()
    setBefunde(r.befunde ?? []); setMeldung(r.befunde ? '' : r.error)
  }
  async function weiter(z: MatRow) {
    const nach = NAECHSTER[z.richtung]?.[z.status]; if (!nach || !z.id) return
    const r = await fetch('/api/disposition/material', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: z.id, status: nach }) }).then((x) => x.json())
    if (!r.success) setMeldung(r.error); else ladeZeilen()
  }
  const konflikte = befunde.filter((b) => b.schwere === 'konflikt'), warnungen = befunde.filter((b) => b.schwere === 'warnung')

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-3 z-50" role="dialog" aria-label="Material">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 space-y-3">
        <h2 className="font-semibold">Material · {ART_LABEL[einsatz.art] ?? einsatz.art} · {einsatz.projects?.name ?? 'Baustelle'}</h2>
        <div className="flex gap-2 flex-wrap items-end">
          <label className="text-xs flex-1 min-w-[180px]">Artikel suchen<input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name oder Artikelnummer" className="block border rounded px-2 py-1.5 w-full mt-0.5" data-testid="dispo-material-suche" /></label>
          <label className="text-xs">Richtung<select value={richtung} onChange={(e) => setRichtung(e.target.value)} className="block border rounded px-2 py-1.5 mt-0.5">{Object.entries(RICHT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={vorschlagLaden} className="text-xs px-3 py-1.5 rounded-lg border bg-white hover:bg-[#f5f5f7]" data-testid="dispo-material-vorschlag">{einsatz.art === 'abbau' || einsatz.art === 'abholung' ? 'Rückführung aus Baustellenbestand vorschlagen' : 'Material aus dem Aufmaß vorschlagen'}</button>
          {vorschlagInfo && <span className="text-[11px] text-[#6e6e73]" data-testid="dispo-material-vorschlag-info">{vorschlagInfo}</span>}
        </div>
        <div className="max-h-40 overflow-y-auto border rounded-lg divide-y">
          {treffer.map((a) => (
            <button key={a.id} onClick={() => setZeilen((z) => [...z, { inventory_id: a.id, name: a.name, menge: 1, richtung, status: 'geplant' }])} className="w-full text-left px-2 py-1 text-xs hover:bg-[#f5f5f7] flex justify-between gap-2">
              <span>{a.name} <span className="text-[#86868b]">{a.sku}</span></span><span className="text-[#6e6e73]">Lager {a.quantity} {a.unit ?? ''}{a.weight_kg ? ` · ${a.weight_kg} kg` : ' · Gewicht fehlt'}</span>
            </button>
          ))}
          {artikelLaedt && <p className="px-2 py-1 text-xs text-[#86868b]" data-testid="dispo-material-laedt">Artikel werden geladen …</p>}
          {!artikelLaedt && treffer.length === 0 && <p className="px-2 py-1 text-xs text-[#86868b]">Keine Artikel gefunden.</p>}
        </div>
        <div className="border rounded-lg divide-y" data-testid="dispo-material-zeilen">
          {zeilen.map((z, i) => (
            <div key={z.id ?? `neu-${i}`} className="flex items-center gap-2 px-2 py-1.5 text-xs flex-wrap">
              <span className="flex-1 min-w-[140px]">{z.name} <span className="text-[#6e6e73]">· {RICHT_LABEL[z.richtung]}</span></span>
              {z.status === 'geplant'
                ? <input type="number" min={1} value={z.menge} onChange={(e) => setZeilen((l) => l.map((x, j) => (j === i ? { ...x, menge: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : x)))} className="border rounded px-1.5 py-0.5 w-20" aria-label="Menge" />
                : <span>{z.menge}×</span>}
              <span className="px-1.5 py-0.5 rounded bg-[#f5f5f7]">{MAT_STATUS[z.status] ?? z.status}</span>
              {z.id && NAECHSTER[z.richtung]?.[z.status] && <button onClick={() => weiter(z)} className="underline">→ {MAT_STATUS[NAECHSTER[z.richtung][z.status]]}</button>}
              {z.status === 'geplant' && <button onClick={() => setZeilen((l) => l.filter((_, j) => j !== i))} className="text-red-700 underline">Entfernen</button>}
            </div>
          ))}
          {zeilen.length === 0 && <p className="px-2 py-2 text-xs text-[#86868b]">Noch kein Material geplant.</p>}
        </div>
        <p className="text-[11px] text-[#6e6e73]">Hier wird geplant und der Weg des Materials verfolgt. Die Lagerbuchung selbst bleibt im Lager. „Zurück bestätigt“ gibt es erst, wenn das Material unterwegs zurück ist.</p>
        {konflikte.length > 0 && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-800" data-testid="dispo-material-konflikte"><b>Konflikt – so nicht speicherbar:</b><ul className="list-disc pl-4">{konflikte.map((k, i) => <li key={i}>{k.text}</li>)}</ul></div>}
        {warnungen.length > 0 && konflikte.length === 0 && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900" data-testid="dispo-material-warnungen">
            <b>Warnung – nur mit Begründung speicherbar:</b><ul className="list-disc pl-4">{warnungen.map((k, i) => <li key={i}>{k.text}</li>)}</ul>
            <input value={begruendung} onChange={(e) => setBegruendung(e.target.value)} placeholder="Begründung" className="mt-2 block border rounded px-2 py-1 w-full bg-white" />
          </div>
        )}
        {meldung && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-800" role="alert">{meldung}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 rounded-lg border text-sm">Schließen</button>
          <button onClick={speichern} disabled={sendet || (warnungen.length > 0 && !begruendung.trim())} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-50" data-testid="dispo-material-speichern">{sendet ? 'Speichert…' : 'Material speichern'}</button>
        </div>
      </div>
    </div>
  )
}

// Mitarbeiter sehen von der Disposition nur den Wochenplan (lesen). Alle anderen Rollen: die volle Seite.
export default function DispositionPage() {
  const [rolle, setRolle] = useState<string | null>(null)
  useEffect(() => {
    let aktiv = true
    fetch('/api/me', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv) setRolle(j?.success && typeof j.role === 'string' ? j.role : 'unbekannt') }).catch(() => { if (aktiv) setRolle('unbekannt') })
    return () => { aktiv = false }
  }, [])
  if (rolle === null) return <div className="p-6 text-sm text-[#86868b]">lädt…</div>
  if (rolle === 'mitarbeiter') return <DispositionPlanLesen />
  return <DispositionVoll />
}
