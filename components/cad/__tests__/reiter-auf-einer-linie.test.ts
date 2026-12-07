import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import RechteLeiste from '../RechteLeiste'
import SystemLeiste from '../SystemLeiste'
import { KOPF_BLOCK, REITER_ZEILE } from '../leisten-masse'

const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const klasseVon = (html: string, testid: string) => html.match(new RegExp(`class="([^"]*)"[^>]*data-testid="${testid}"`))?.[1] ?? html.match(new RegExp(`data-testid="${testid}"[^>]*class="([^"]*)"`))?.[1] ?? ''

describe('Die Reiterzeilen der drei CAD-Spalten stehen auf einer Linie', () => {
  it('rechts: Kopfblock und Reiterzeile in den gemeinsamen Höhen', () => {
    const html = renderToStaticMarkup(createElement(RechteLeiste, { objekt: null, baugruppen: null, projekt: null, hatModell: false }))
    expect(klasseVon(html, 'cad-kopfblock-rechts')).toContain(KOPF_BLOCK)
    expect(klasseVon(html, 'cad-reiter-rechts')).toContain(REITER_ZEILE)
    expect(html).toContain('Eigenschaften')
  })
  it('Mitte: Marken-Zeile so hoch wie die Kopfblöcke, ohne Umbruch', () => {
    const html = renderToStaticMarkup(createElement(SystemLeiste, { systemId: '', onSystemChange: () => {}, gewaehlteArtikel: 0 }))
    const k = klasseVon(html, 'system-leiste')
    expect(k).toContain(KOPF_BLOCK)
    expect(k).not.toContain('flex-wrap')
  })
  it('links und Menüband nutzen dieselben Höhen', () => {
    const links = lies('components/cad/BuildingForm.tsx')
    expect(links).toMatch(/\$\{KOPF_BLOCK\}[^`]*`\} data-testid='cad-kopfblock-links'/)
    expect(links).toMatch(/\$\{REITER_ZEILE\}[^`]*`\} data-testid='cad-reiter-links'/)
    expect(lies('components/cad/CadBand.tsx')).toMatch(/\$\{REITER_ZEILE\}[^`]*`\}[^>]*data-testid='cad-reiter-mitte'/)
  })
})
