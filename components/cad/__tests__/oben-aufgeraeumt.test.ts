import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import SystemLeiste from '../SystemLeiste'

describe('CAD oben aufgeräumt', () => {
  it('Marken-Zeile zeigt nur einen kurzen Katalog-Hinweis', () => {
    const html = renderToStaticMarkup(createElement(SystemLeiste, { systemId: 'layher-allround', onSystemChange: () => {}, gewaehlteArtikel: 0 }))
    expect(html).not.toContain('Bauteil anklicken → Artikel wählen</span>')
    expect(html).toMatch(/● Katalog|○ Kein Katalog/)
  })

  it('„Echtes Gebäude laden“ und „Scans zusammenführen“ liegen ohne geladenes Gebäude hinter einem Aufklapper', () => {
    const q = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')
    expect(q).toContain("data-testid='gebaeude-laden-weitere'")
    expect(q).toContain('Scans zusammenführen')
    expect(q).toContain('Echtes Gebäude laden')
  })
})
