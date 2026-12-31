'use client'

import { ladeDokumentLayout } from '@/lib/dokument-layout-client'
import HilfeAssistent from '@/components/HilfeAssistent'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react'
import { starteNeuesAufmass } from '@/lib/aufmass-projekt-session'
import { SUCH_BEREICHE, SUCH_LABEL, SUCH_MIN_ZEICHEN, bereicheFuerRolle, type SuchTreffer } from '@/lib/globale-suche'
import { useOhneBuntSymbole } from '../win/useOhneBuntSymbole'
import {
  NAV_UEBERSICHT, ROLLEN_NAME, erlaubt, findeAktuell, istAktiverPfad, seitenPfad, sichtbareGruppen,
  type NavEintrag, type Rolle,
} from './nav-config'
import { useMenueZaehler } from './menue-zaehler'

// ============================================================
// SCAFFOLD OS – Oberfläche "Industrial": dunkle Navigation, helle Arbeitsfläche, Orange nur als Akzent.
// Eine Shell für alle Rollen. Ab 900 px feste Seitenleiste, darunter Schublade mit Kopfzeile.
// ============================================================

// Welche Bereiche auf- oder zugeklappt sind, merkt sich der Browser (bleibt über Seitenwechsel und Neuladen erhalten)
const OFFEN_SCHLUESSEL = 'os-nav-offen'
function leseOffen(): Record<string, boolean> {
  try { const w = JSON.parse(localStorage.getItem(OFFEN_SCHLUESSEL) || '{}'); return w && typeof w === 'object' ? w : {} } catch { return {} }
}

// Leiste von Hand eingeklappt (z. B. auf dem Tablet): dann gibt es sie nur als Schublade über das Menü-Symbol
const ZU_SCHLUESSEL = 'os-nav-zu'
const leseZu = () => { try { return localStorage.getItem(ZU_SCHLUESSEL) === '1' } catch { return false } }

function useSchmal() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb) },
    () => window.innerWidth < 900,
    () => false,
  )
}

export default function AppShell({ rolle, name, onLogout, children }: { rolle: Rolle; name: string; onLogout: () => void; children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const schmal = useSchmal()
  // CAD ist ein Vollbild-Arbeitsplatz: Menü nur als Schublade, damit die 3D-Fläche die Breite bekommt
  const [eingeklappt, setEingeklappt] = useState(leseZu)
  const immerSchublade = schmal || !!pathname?.startsWith('/cad') // hier entscheidet der Platz, nicht der Knopf
  const nurSchublade = immerSchublade || eingeklappt
  const klappeLeiste = (zu: boolean) => {
    setEingeklappt(zu); setSchublade(false)
    try { localStorage.setItem(ZU_SCHLUESSEL, zu ? '1' : '0') } catch { /* privater Modus: gilt bis zum Neuladen */ }
  }
  const [schublade, setSchublade] = useState(false)
  const [offen, setOffen] = useState<Record<string, boolean>>(leseOffen)
  const klappe = (key: string, auf: boolean) => setOffen((o) => {
    const n = { ...o, [key]: auf }
    try { localStorage.setItem(OFFEN_SCHLUESSEL, JSON.stringify(n)) } catch { /* privater Modus: dann gilt es nur bis zum Neuladen */ }
    return n
  })
  const [suche, setSuche] = useState(false)
  const inhaltRef = useRef<HTMLElement>(null)
  useOhneBuntSymbole(true, inhaltRef)

  const zeigeUebersicht = erlaubt(NAV_UEBERSICHT, rolle)

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSuche(true) }
      if (e.key === 'Escape') setSuche(false)
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [])

  // Dokumenten-Maker: Briefpapier-Layout der Firma einmal laden, damit alle PDFs (Rechnung, Angebot) es verwenden
  useEffect(() => {
    if (rolle !== 'admin' && rolle !== 'disponent' && rolle !== 'bauleiter' && rolle !== 'mitarbeiter' && rolle !== 'lager') return
    void ladeDokumentLayout()
  }, [rolle])

  // Hinweiszahlen an Menüpunkten (neue Anfragen, fällige Aufgaben, offene Regieberichte, Genehmigungen, Baustellen ohne Rechnung)
  const { zahlen, freigaben } = useMenueZaehler(rolle, pathname)
  const gruppen = useMemo(() => sichtbareGruppen(rolle, freigaben), [rolle, freigaben])
  const aktuell = findeAktuell(rolle, pathname, freigaben)

  // Wechsel in einen Bereich, den man selbst zugeklappt hatte: wieder aufklappen, damit die aktuelle Seite in der Leiste zu sehen ist
  // (zuklappen geht danach weiterhin; es gilt bis zum nächsten Wechsel in den Bereich)
  const aktiverBereich = aktuell?.gruppe.key
  const [letzterBereich, setLetzterBereich] = useState<string | undefined>(undefined)
  if (aktiverBereich !== letzterBereich) { // beim Rendern abgeleitet (kein Effekt): nur im Moment des Wechsels
    setLetzterBereich(aktiverBereich)
    if (aktiverBereich && offen[aktiverBereich] === false) klappe(aktiverBereich, true)
  }

  // Abkürzung auf einen Abschnitt (…#kalkulation): Die Seite lädt ihre Daten erst nach – warten, bis der Abschnitt da ist, dann hinrollen
  useEffect(() => {
    const ziel = window.location.hash.slice(1)
    if (!ziel) return
    let versuche = 0
    const t = setInterval(() => {
      const el = document.getElementById(ziel)
      if (el) { el.scrollIntoView({ block: 'start' }); clearInterval(t) } else if (++versuche > 40) clearInterval(t)
    }, 150)
    return () => clearInterval(t)
  }, [pathname])
  const zaehler = (e: NavEintrag) => zahlen[e.href] ?? null
  const marke = (z: { n: number; text: string }, extra = '') => <span className={`rounded-full bg-amber-500 px-2 text-[12px] font-semibold text-slate-900 ${extra}`} title={z.text} aria-label={z.text}>{z.n}</span>

  // Ampel (Aufgaben): rot = seit 3 Tagen überfällig, orange = seit 1 Tag überfällig, grün = übrige offene; nur Farben mit Aufgaben
  const ampelMarke = (z: { ampel?: { rot: number; orange: number; gruen: number } }) => {
    const a = z.ampel!
    const teile: [number, string, string][] = [[a.rot, 'bg-red-600 text-white', `${a.rot} seit mindestens 3 Tagen überfällig`], [a.orange, 'bg-amber-500 text-slate-900', `${a.orange} seit mindestens 1 Tag überfällig`], [a.gruen, 'bg-emerald-600 text-white', `${a.gruen} im Plan (offen)`]]
    return <span className="ml-auto flex gap-1" data-testid="aufgaben-ampel">{teile.filter(([n]) => n > 0).map(([n, klasse, text]) => <span key={klasse} className={`rounded-full px-2 text-[12px] font-semibold ${klasse}`} title={text} aria-label={text}>{n}</span>)}</span>
  }

  // Abkürzung auf einen Reiter, während die Seite schon offen ist: Die Seite liest den Reiter nur beim Öffnen – deshalb neu laden
  const istReiterDerOffenenSeite = (e: NavEintrag) => e.href.includes('?') && seitenPfad(e.href) === pathname
  const klick = (e: NavEintrag) => (ev: { preventDefault: () => void }) => {
    setSchublade(false)
    if (e.neuAufmass) starteNeuesAufmass()
    if (istReiterDerOffenenSeite(e)) { ev.preventDefault(); window.location.assign(e.href) }
  }
  const arbeitsplatz = gruppen.find((g) => g.key === 'arbeitsplatz')
  const bereiche = gruppen.filter((g) => g.key !== 'arbeitsplatz')
  const punkt = (e: NavEintrag, klasse: string) => {
    const aktiv = aktuell?.eintrag.href === e.href
    return (
      <Link key={e.href} href={e.href} onClick={klick(e)} aria-current={aktiv ? 'page' : undefined} className={`${klasse} ${aktiv ? 'os-nav-aktiv' : ''}`}>
        <e.icon className="h-[18px] w-[18px] shrink-0 opacity-70" /><span className="min-w-0 flex-1 truncate">{e.label}</span>
        {zaehler(e)?.ampel ? ampelMarke(zaehler(e)!) : zaehler(e) && marke(zaehler(e)!, 'ml-auto')}
      </Link>
    )
  }
  const uebersichtAktiv = istAktiverPfad(NAV_UEBERSICHT.href, pathname)

  const navigation = (
    <nav aria-label="Hauptmenü" className="relative flex h-full flex-col px-3 pb-3 pt-5" style={{ background: 'var(--os-nav)', color: 'var(--os-nav-text)' }}>
      <Link href="/" className="flex items-center gap-2.5 px-2.5 pb-4">
        <span className="flex w-6 flex-col gap-[3px]" aria-hidden="true">
          <span className="h-1 bg-[var(--os-akzent)]" /><span className="h-1 bg-[#e7ebef]" /><span className="h-1 bg-[#e7ebef]" />
        </span>
        <span className="text-[18px] font-bold tracking-[0.8px] text-white">SCAFFOLD OS</span>
      </Link>
      {!immerSchublade && (
        <button type="button" onClick={() => klappeLeiste(!eingeklappt)} data-testid="nav-einklappen"
          title={eingeklappt ? 'Menü wieder fest anzeigen' : 'Menü einklappen'} aria-label={eingeklappt ? 'Menü wieder fest anzeigen' : 'Menü einklappen'}
          className="absolute right-3 top-4 rounded p-1.5 opacity-60 hover:bg-white/10 hover:opacity-100">
          {eingeklappt ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      )}

      <div className="flex-1 overflow-y-auto pr-0.5">
        {(zeigeUebersicht || arbeitsplatz) && <div className="os-nav-kopf" style={{ paddingTop: 4 }}>Arbeitsplatz</div>}
        {zeigeUebersicht && (
          <Link href={NAV_UEBERSICHT.href} onClick={() => setSchublade(false)} aria-current={uebersichtAktiv ? 'page' : undefined} className={`os-nav-unterpunkt ${uebersichtAktiv ? 'os-nav-aktiv' : ''}`}>
            <NAV_UEBERSICHT.icon className="h-[18px] w-[18px] shrink-0 opacity-70" />Übersicht
          </Link>
        )}
        {arbeitsplatz?.eintraege.map((e) => punkt(e, 'os-nav-unterpunkt'))}

        <div className="mt-3 border-t border-[var(--os-nav-linie)] pt-2">
          {bereiche.map((g) => {
            const hatAktiv = aktuell?.gruppe.key === g.key
            const aufgeklappt = offen[g.key] ?? hatAktiv // ohne eigene Wahl: der Bereich der aktuellen Seite ist offen
            const summe = g.eintraege.reduce((n, e) => n + (zahlen[e.href]?.n ?? 0), 0) // zugeklappt: Summe der Hinweise am Bereich
            return (
              <div key={g.key} className="mt-0.5">
                <button type="button" onClick={() => klappe(g.key, !aufgeklappt)}
                  aria-expanded={aufgeklappt}
                  className={`os-nav-punkt w-full text-left ${hatAktiv ? 'text-white' : ''}`}
                  style={hatAktiv ? { boxShadow: 'inset 2px 0 0 var(--os-akzent)', borderRadius: '0 4px 4px 0' } : undefined}>
                  <span className="w-5 shrink-0 text-center font-mono text-[13px] opacity-60">{g.nummer ?? ''}</span>
                  <span className="flex-1 font-medium">{g.label}</span>
                  {!aufgeklappt && summe > 0 && marke({ n: summe, text: `${summe} Hinweise in diesem Bereich` })}
                  {aufgeklappt ? <ChevronDown className="h-4 w-4 opacity-60" /> : <ChevronRight className="h-4 w-4 opacity-60" />}
                </button>
                {aufgeklappt && (
                  <div className="ml-[26px] border-l border-[var(--os-nav-linie)] pl-1.5">
                    {g.eintraege.map((e) => punkt(e, 'os-nav-unterpunkt'))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex items-center gap-2.5 px-1.5 pt-1">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[#303944] text-[14px] font-semibold text-white">
          {(name || '?').split(/[\s@]+/).filter(Boolean).slice(0, 2).map((t) => t[0]?.toUpperCase()).join('') || '?'}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[15px] font-medium text-white">{name}</span>
          <span className="block text-[13px] opacity-60">{ROLLEN_NAME[rolle]}</span>
        </span>
        <button type="button" onClick={onLogout} title="Abmelden" aria-label="Abmelden" className="rounded p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100">
          <LogOut className="h-5 w-5" />
        </button>
      </div>
    </nav>
  )

  return (
    <div className="os-shell flex h-dvh overflow-clip" style={{ background: 'var(--os-grund)' }}>
      {!nurSchublade && <aside className="w-[300px] shrink-0">{navigation}</aside>}
      {nurSchublade && schublade && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setSchublade(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 w-[300px] max-w-[88vw] shadow-2xl">{navigation}</aside>
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-os-kopf className={`flex ${nurSchublade && pathname?.startsWith('/cad') ? 'h-12' : 'h-16'} shrink-0 items-center gap-3 border-b px-5`} style={{ background: '#fff', borderColor: 'var(--os-linie)', paddingTop: 'env(safe-area-inset-top)' }}>
          {nurSchublade && (
            <button type="button" onClick={() => setSchublade(true)} aria-label="Menü öffnen" className="rounded p-2 hover:bg-black/5"><Menu className="h-5 w-5" /></button>
          )}
          <div className="min-w-0 leading-tight">
            {aktuell && <div className="truncate text-[12.5px] uppercase tracking-wider" style={{ color: 'var(--os-text-leise)' }}>{aktuell.gruppe.nummer ? `${aktuell.gruppe.nummer} · ` : ''}{aktuell.gruppe.label}</div>}
            <div className="truncate text-[18px] font-semibold">{aktuell ? aktuell.eintrag.label : uebersichtAktiv ? 'Übersicht' : 'SCAFFOLD OS'}</div>
          </div>
          <button type="button" onClick={() => setSuche(true)}
            className="ml-auto flex items-center gap-2 rounded border px-3 py-2 text-[15px] hover:bg-black/[0.03] sm:w-[360px]"
            style={{ borderColor: 'var(--os-linie)', color: 'var(--os-text-leise)' }}>
            <Search className="h-4 w-4" /><span className="hidden flex-1 text-left sm:inline">Seite suchen</span>
            <kbd className="hidden rounded border px-1 font-mono text-[11px] sm:inline" style={{ borderColor: 'var(--os-linie)' }}>Strg K</kbd>
          </button>
        </header>

        <main ref={inhaltRef} className="os-ui min-w-0 flex-1 overflow-auto">{children}</main>
        {!pathname?.startsWith('/cad') && <HilfeAssistent />}
      </div>

      {suche && (
        <Suche rolle={rolle} freigaben={freigaben} onZu={() => setSuche(false)}
          onLink={(href) => { setSuche(false); router.push(href) }}
          onWahl={(e) => { setSuche(false); if (e.neuAufmass) starteNeuesAufmass(); if (istReiterDerOffenenSeite(e)) window.location.assign(e.href); else router.push(e.href) }} />
      )}
    </div>
  )
}

function Suche({ rolle, freigaben, onZu, onWahl, onLink }: { rolle: Rolle; freigaben: string[]; onZu: () => void; onWahl: (e: NavEintrag) => void; onLink: (href: string) => void }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const alle = useMemo(() => {
    const liste: { e: NavEintrag; gruppe: string }[] = []
    if (erlaubt(NAV_UEBERSICHT, rolle)) liste.push({ e: NAV_UEBERSICHT, gruppe: 'Arbeitsplatz' })
    for (const g of sichtbareGruppen(rolle, freigaben)) for (const e of g.eintraege) liste.push({ e, gruppe: g.label })
    return liste
  }, [rolle, freigaben])
  const treffer = alle.filter(({ e, gruppe }) => `${e.label} ${gruppe} ${e.stichwoerter || ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  // Suche über Kunden, Baustellen, Rechnungen: nur für Rollen, die mindestens einen dieser Bereiche sehen dürfen
  const daten = useDatenSuche(q, bereicheFuerRolle(rolle).length > 0)
  const anzahl = treffer.length + daten.length
  const waehle = (n: number) => { if (n < treffer.length) onWahl(treffer[n].e); else if (daten[n - treffer.length]) onLink(daten[n - treffer.length].href) }
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 px-4 pt-[12vh]" onMouseDown={onZu}>
      <div className="w-full max-w-lg overflow-hidden rounded-md bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b px-3" style={{ borderColor: 'var(--os-linie)' }}>
          <Search className="h-4 w-4 opacity-50" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} placeholder={bereicheFuerRolle(rolle).length > 0 ? 'Seite, Kunde, Baustelle oder Rechnung suchen' : 'Seite suchen, z. B. Rechnung, Lager, CAD'}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, anzahl - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
              if (e.key === 'Enter' && i < anzahl) waehle(i)
            }}
            className="h-12 flex-1 bg-transparent text-[15px] outline-none" />
          <button type="button" onClick={onZu} aria-label="Schließen" className="rounded p-1 hover:bg-black/5"><X className="h-4 w-4" /></button>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto py-1">
          {anzahl === 0 && <li className="px-4 py-3 text-[14px]" style={{ color: 'var(--os-text-leise)' }}>Nichts gefunden.</li>}
          {treffer.map(({ e, gruppe }, n) => (
            <li key={e.href}>
              <button type="button" onClick={() => onWahl(e)} onMouseEnter={() => setI(n)}
                className="flex w-full items-center gap-3 px-4 py-2 text-left text-[14px]" style={{ background: n === i ? '#eef0f3' : undefined }}>
                <e.icon className="h-4 w-4 opacity-60" /><span className="flex-1">{e.label}</span>
                <span className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--os-text-leise)' }}>{gruppe}</span>
              </button>
            </li>
          ))}
          {SUCH_BEREICHE.map((b) => {
            const gruppe = daten.filter((d) => d.bereich === b)
            if (gruppe.length === 0) return null
            return (
              <li key={b} data-testid={`suche-gruppe-${b}`}>
                <div className="px-4 pb-1 pt-2 text-[11px] uppercase tracking-wider" style={{ color: 'var(--os-text-leise)' }}>{SUCH_LABEL[b]}</div>
                <ul>
                  {gruppe.map((d) => {
                    const n = treffer.length + daten.indexOf(d)
                    return (
                      <li key={d.id}>
                        <button type="button" onClick={() => onLink(d.href)} onMouseEnter={() => setI(n)} data-testid="suche-treffer"
                          className="flex w-full items-center gap-3 px-4 py-2 text-left text-[14px]" style={{ background: n === i ? '#eef0f3' : undefined }}>
                          <span className="flex-1 truncate">{d.titel}</span>
                          {d.zusatz && <span className="max-w-[45%] truncate text-[12px]" style={{ color: 'var(--os-text-leise)' }}>{d.zusatz}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** Holt Treffer aus Kunden, Baustellen und Rechnungen (kurz verzögert, veraltete Antworten werden verworfen). */
function useDatenSuche(q: string, aktiv: boolean): SuchTreffer[] {
  const [liste, setListe] = useState<SuchTreffer[]>([])
  useEffect(() => {
    const begriff = q.trim()
    if (!aktiv || begriff.length < SUCH_MIN_ZEICHEN) { setListe([]); return }
    const abbruch = new AbortController()
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/suche?q=${encodeURIComponent(begriff)}`, { cache: 'no-store', signal: abbruch.signal })
        const j = await r.json()
        setListe(j?.success && Array.isArray(j.treffer) ? j.treffer : [])
      } catch { if (!abbruch.signal.aborted) setListe([]) }
    }, 250)
    return () => { clearTimeout(t); abbruch.abort() }
  }, [q, aktiv])
  return liste
}
