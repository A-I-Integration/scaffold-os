import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import PersonalStamm from '@/components/PersonalStamm'
import PersonalDokumente from '@/components/PersonalDokumente'
import PersonalKonditionen from '@/components/PersonalKonditionen'
import MitarbeiterPage from '@/app/mitarbeiter/page'

describe('Personal-Reiter', () => {
  it('Seite zeigt die Reiter inklusive Darlehen und Pfändung, zuerst Zugänge & Lohnabrechnung', () => {
    const html = renderToStaticMarkup(createElement(MitarbeiterPage))
    for (const t of ['reiter-zugaenge', 'reiter-stamm', 'reiter-konditionen', 'reiter-darlehen', 'reiter-pfaendung', 'reiter-dokumente']) expect(html).toContain(t)
    expect(html).toContain('Neuen Zugang anlegen'); expect(html).not.toContain('personal-stamm')
  })
  it('Mitarbeiter-Reiter bietet Auswahl und „Neuen Mitarbeiter anlegen“, Formular erst nach Auswahl', () => {
    const html = renderToStaticMarkup(createElement(PersonalStamm))
    expect(html).toContain('Neuen Mitarbeiter anlegen'); expect(html).not.toContain('stamm-formular')
  })
  it('Planung hat keinen Mitarbeiter-Reiter mehr', async () => {
    const q = await import('node:fs').then(f => f.readFileSync('app/planung/page.tsx', 'utf8'))
    expect(q).not.toContain("setActiveTab('employees')"); expect(q).not.toContain('setShowAddEmployee')
  })
  it('Dokumente-Reiter: Namenswahl und Fälligkeitsbereich zuerst, Dokumente und Eingabe erst nach Auswahl', () => {
    const html = renderToStaticMarkup(createElement(PersonalDokumente, { employees: [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }] }))
    for (const t of ['Muster, Max', 'Bald fällig', 'dok-mitarbeiter']) expect(html).toContain(t)
    for (const t of ['dok-speichern', 'dok-hinterlegt', 'dok-bezeichnung']) expect(html).not.toContain(t)
  })
  it('Lohn-&-Konditionen-Reiter: Mitarbeiterwahl zuerst, Details erst nach Auswahl', () => {
    const html = renderToStaticMarkup(createElement(PersonalKonditionen, { employees: [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }] }))
    expect(html).toContain('Muster, Max'); expect(html).toContain('konditionen-mitarbeiter')
    expect(html).not.toContain('konditionen-sonder'); expect(html).not.toContain('stundenlohn-block')
  })
  it('Darlehen- und Pfändung-Reiter: eigene Mitarbeiterwahl, ohne Lohn-Kästen', () => {
    const emp = [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }]
    const d = renderToStaticMarkup(createElement(PersonalKonditionen, { employees: emp, modus: 'darlehen' }))
    expect(d).toContain('Arbeitgeberdarlehen'); expect(d).toContain('darlehen-mitarbeiter'); expect(d).toContain('Muster, Max')
    expect(d).not.toContain('betriebskalender'); expect(d).not.toContain('konditionen-mitarbeiter')
    const p = renderToStaticMarkup(createElement(PersonalKonditionen, { employees: emp, modus: 'pfaendung' }))
    expect(p).toContain('Pfändung'); expect(p).toContain('pfaendung-mitarbeiter'); expect(p).not.toContain('betriebskalender')
  })
})
