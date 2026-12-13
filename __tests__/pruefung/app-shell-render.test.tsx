import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type React from 'react'

let pfad = '/dashboard'
vi.mock('next/navigation', () => ({ usePathname: () => pfad, useRouter: () => ({ push: () => {} }) }))
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: { href: string; children?: React.ReactNode }) => <a href={href} {...r}>{children}</a> }))
vi.mock('@/components/HilfeAssistent', () => ({ default: () => null }))
vi.mock('@/lib/dokument-layout-client', () => ({ ladeDokumentLayout: async () => {} }))
vi.mock('@/lib/aufmass-projekt-session', () => ({ starteNeuesAufmass: () => {} }))
vi.mock('@/components/win/useOhneBuntSymbole', () => ({ useOhneBuntSymbole: () => {} }))

import AppShell from '@/components/shell/AppShell'
import type { Rolle } from '@/components/shell/nav-config'

const html = (rolle: Rolle, p: string) => { pfad = p; return renderToStaticMarkup(<AppShell rolle={rolle} name="Test Person" onLogout={() => {}}><div>Inhalt</div></AppShell>) }
const nav = (h: string) => h.slice(h.indexOf('<nav'), h.indexOf('</nav>'))

describe('Linke Leiste', () => {
  it('Chef auf der Übersicht: Arbeitsplatz oben, alle sieben Bereiche zugeklappt, Übersicht markiert', () => {
    const n = nav(html('admin', '/dashboard'))
    expect(n.indexOf('Arbeitsplatz')).toBeLessThan(n.indexOf('Kunden &amp; Projekte'))
    for (const t of ['Übersicht', 'Meine Aufgaben', 'Tagesplanung', 'Kunden &amp; Projekte', 'Aufmaß &amp; Planung', 'Baustellen &amp; Disposition', 'Lager &amp; Material', 'Personal &amp; Fuhrpark', 'Abrechnung &amp; Finanzen', 'Verwaltung']) expect(n, t).toContain(t)
    expect((n.match(/aria-expanded="false"/g) || []).length).toBe(7)
    expect(n).not.toContain('aria-expanded="true"')
    expect(n).toMatch(/href="\/dashboard"[^>]*aria-current="page"/)
    expect(n).not.toContain('Kolonnenplanung') // Unterpunkte zugeklappter Bereiche stehen nicht in der Leiste
  })

  it('der Bereich der aktuellen Seite ist offen und die Seite markiert', () => {
    const n = nav(html('admin', '/kolonnen'))
    expect((n.match(/aria-expanded="true"/g) || []).length).toBe(1)
    expect(n).toMatch(/href="\/kolonnen"[^>]*aria-current="page"/)
    expect(n).toContain('Fahrzeugplanung')
    expect((n.match(/aria-current="page"/g) || []).length).toBe(1)
  })

  it('Lager sieht nur „Meine Aufgaben“ im Arbeitsplatz (keine Übersicht, keine Tagesplanung) und keine Abrechnung', () => {
    const n = nav(html('lager', '/lager'))
    expect(n).toContain('Meine Aufgaben')
    expect(n).not.toContain('Tagesplanung')
    expect(n).not.toContain('Übersicht')
    expect(n).not.toContain('Abrechnung')
    expect(n).toContain('Materialmanager')
    expect(n).not.toContain('Materialverkauf')
  })

  it('Mitarbeiter: Meine Aufgaben ja, Tagesplanung und Übersicht nein', () => {
    const n = nav(html('mitarbeiter', '/aufgaben'))
    expect(n).toContain('Meine Aufgaben')
    expect(n).not.toContain('Tagesplanung')
    expect(n).not.toContain('Übersicht')
  })

  it('selbst zugeklappter Bereich klappt wieder auf, wenn man auf eine Seite darin wechselt; andere bleiben zu', () => {
    const speicher: Record<string, string> = { 'os-nav-offen': JSON.stringify({ baustellen: false, lager: false, verwaltung: true }) }
    vi.stubGlobal('localStorage', { getItem: (k: string) => speicher[k] ?? null, setItem: (k: string, v: string) => { speicher[k] = v } })
    try {
      const n = nav(html('admin', '/kolonnen'))
      expect(n).toMatch(/href="\/kolonnen"[^>]*aria-current="page"/)
      expect(n).not.toContain('Materialmanager') // Lager bleibt zugeklappt
      expect(n).toContain('Datenimport') // Verwaltung bleibt offen
      expect(JSON.parse(speicher['os-nav-offen'])).toMatchObject({ baustellen: true, lager: false, verwaltung: true })
    } finally { vi.unstubAllGlobals() }
  })

  it('im CAD gibt es die Leiste nur als Schublade und keinen Einklapp-Knopf', () => {
    const h = html('admin', '/cad')
    expect(h).not.toContain('<aside')
    expect(h).toContain('Menü öffnen')
  })

  it('sonst steht die Leiste fest und lässt sich einklappen', () => {
    const h = html('admin', '/dashboard')
    expect(h).toContain('<aside')
    expect(h).toContain('data-testid="nav-einklappen"')
    expect(h).toContain('Menü einklappen')
  })
})
