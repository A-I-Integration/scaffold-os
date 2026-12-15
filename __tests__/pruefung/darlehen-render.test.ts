import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import DarlehenBlock from '@/components/personal/DarlehenBlock'
import PersonalKonditionen from '@/components/PersonalKonditionen'

describe('Arbeitgeberdarlehen im Reiter Lohn & Konditionen', () => {
  it('Block zeigt Überschrift und „Darlehen anlegen“; das Formular erst nach Klick', () => {
    const html = renderToStaticMarkup(createElement(DarlehenBlock, { employeeId: '11111111-1111-4111-8111-111111111111' }))
    expect(html).toContain('Arbeitgeberdarlehen'); expect(html).toContain('darlehen-neu'); expect(html).not.toContain('darlehen-formular')
  })
  it('erscheint erst nach der Mitarbeiterwahl', () => {
    const html = renderToStaticMarkup(createElement(PersonalKonditionen, { employees: [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }] }))
    expect(html).not.toContain('darlehen-block')
  })
})
