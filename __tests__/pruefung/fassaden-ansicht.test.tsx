import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import FassadenAnsicht from '@/components/aufmaß/FassadenAnsicht'
import type { Oeffnung } from '@/lib/aufmass-oeffnungen'

const h = () => {}
const oeffnungen: Oeffnung[] = [
  { id: 'a', art: 'fenster', breiteM: 1.2, hoeheM: 1.4, abstandM: 1.9, bruestungM: 0.9 },
  { id: 't', art: 'tuer', breiteM: 1, hoeheM: 2.1, abstandM: 4.2, bruestungM: 0 },
]
const bild = (gewaehlt: string | null) => renderToStaticMarkup(createElement(FassadenAnsicht, { laengeM: 12, hoeheM: 6, oeffnungen, gewaehlt, onWaehlen: h, onVerschieben: h, onLaenge: h, onHoehe: h }))

describe('Fassadenansicht', () => {
  const html = bild(null)
  it('zeichnet Fenster und Tür und nennt Länge und Höhe als antippbare Maße', () => {
    expect(html.match(/data-testid="ansicht-fenster"/g)).toHaveLength(1)
    expect(html.match(/data-testid="ansicht-tuer"/g)).toHaveLength(1)
    expect(html).toContain('12,00 m')
    expect(html).toContain('6,00 m')
    expect(html).toContain('aria-label="Länge ändern"')
    expect(html).toContain('aria-label="Höhe ändern"')
  })
  it('die Maßkette nennt Wandstücke und Öffnungen: 1,90 · 1,20 · 1,10 · 1,00 · 6,80', () => {
    for (const t of ['>1,90<', '>1,20<', '>1,10<', '>1,00<', '>6,80<']) expect(html, t).toContain(t)
  })
  it('die gewählte Öffnung zeigt ihr Maß', () => {
    expect(bild('a')).toContain('1,20 × 1,40')
    expect(html).not.toContain('1,20 × 1,40')
  })
})
