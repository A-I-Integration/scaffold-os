import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AufgabeErledigtDialog from '@/components/AufgabeErledigtDialog'
import AufgabenCard from '@/components/dashboard/AufgabenCard'

describe('Aufgabe erledigt: Fenster mit Notiz', () => {
  it('zeigt Titel, Notizfeld (optional), Erledigt und Abbrechen', () => {
    const html = renderToStaticMarkup(createElement(AufgabeErledigtDialog, { titel: 'Genehmigung anfragen', onBestaetigen: async () => null, onAbbrechen: () => {} }))
    expect(html).toContain('Genehmigung anfragen'); expect(html).toContain('Notiz (optional)')
    expect(html).toContain('aufgabe-erledigt-ok'); expect(html).toContain('aufgabe-erledigt-abbrechen'); expect(html).toContain('maxLength="1000"')
    expect(html).toContain('role="dialog"')
  })
  it('die Dashboard-Karte rendert ohne Aufgaben nichts und öffnet das Fenster nicht von selbst', () => {
    expect(renderToStaticMarkup(createElement(AufgabenCard))).toBe('')
  })
})

describe('Aufgabe erledigt: Termin am Fahrzeug erfassen', () => {
  it('ohne mitTermin keine Terminfelder, mit mitTermin Datum, Uhrzeit, Werkstatt/Prüfstelle', () => {
    const ohne = renderToStaticMarkup(createElement(AufgabeErledigtDialog, { titel: 'Genehmigung anfragen', onBestaetigen: async () => null, onAbbrechen: () => {} }))
    expect(ohne).not.toContain('aufgabe-erledigt-termin')
    const mit = renderToStaticMarkup(createElement(AufgabeErledigtDialog, { titel: 'Termin vereinbaren: SP', mitTermin: true, onBestaetigen: async () => null, onAbbrechen: () => {} }))
    for (const t of ['aufgabe-erledigt-termin', 'aufgabe-termin-datum', 'aufgabe-termin-uhrzeit', 'aufgabe-termin-ort', 'Wann und wo ist der Termin?']) expect(mit).toContain(t)
    expect(mit).toContain('aufgabe-erledigt-notiz')
  })
})
