import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import EigenschaftenLeiste from '../EigenschaftenLeiste'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'

const model = generateCADModel({ lengthM: 13.8, widthM: 8.85, heightM: 6.94, floors: 3, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'satteldach', sides: ['front', 'back', 'left', 'right'], geruestOptionen: { treppe: false } } as unknown as BuildingParams, 'layher-allround')
const h = () => {}

describe('Eigenschaften als Leiste', () => {
  it('schwebt nicht im Bild (kein absolute/fixed, keine Schatten-Karte) und trägt die Leisten-Kennung', () => {
    const html = renderToStaticMarkup(createElement(EigenschaftenLeiste, { model, id: model.components3D[0].id, artikelWahl: {}, manuell: false, onEntfernen: h, onZu: h } as never))
    expect(html).toContain('eigenschaften-leiste')
    expect(html).not.toMatch(/\b(absolute|fixed|shadow-xl)\b/)
    expect(html).toContain('Bauteil entfernen')
  })
})

describe('Eigenschaften in aufklappbaren Gruppen', () => {
  const c = model.components3D.find((x) => x.fieldId) ?? model.components3D[0]
  const html = renderToStaticMarkup(createElement(EigenschaftenLeiste, { model, id: c.id, artikelWahl: {}, manuell: false, onEntfernen: h, onZu: h, onLage: h, onMasseDrehung: h, onLageOp: h, onFeldLaenge: h, onFeldAnhaengen: h, onFeldEntfernen: h } as never))
  const gruppe = (g: string) => html.match(new RegExp(`<details[^>]*data-testid="eigenschaften-gruppe-${g}"[^>]*>`))?.[0] ?? html.match(new RegExp(`<details[^>]*>(?=<summary[^>]*>[^<]*</summary>)`, 'g'))?.find((t) => t.includes(g)) ?? ''
  it('nur „Verschieben und Drehen“ ist anfangs offen, alle anderen Gruppen sind zu', () => {
    for (const g of ['griff', 'position', 'masse', 'lage', 'feld', 'feldEntfernen']) expect(html, g).toContain(`eigenschaften-gruppe-${g}`)
    expect(gruppe('griff')).toMatch(/\sopen/)
    for (const g of ['position', 'masse', 'lage', 'feld', 'feldEntfernen']) expect(gruppe(g), g).not.toMatch(/\sopen/)
  })
  it('Angaben, Zustand-freie Handgriffe und „Bauteil entfernen“ stehen außerhalb der Gruppen und keine Spalte hat eine feste Breite', () => {
    const ohneGruppen = html.replace(/<details[\s\S]*?<\/details>/g, '')
    expect(ohneGruppen).toContain('Bezeichnung')
    expect(ohneGruppen).toContain('Duplizieren')
    expect(ohneGruppen).toContain('Bauteil entfernen')
    expect(html).not.toContain('w-[300px]')
  })
})
