import { describe, it, expect } from 'vitest'
import { entwurfZuAufgabe, gefuellteEntwuerfe, leererEntwurf, projektBezugLabel, AUFGABEN_VORSCHLAEGE } from '@/lib/aufgaben-projekt'

const PID = '3f2b8c1e-5d4a-4b6e-9c7d-1a2b3c4d5e6f'
const PERSON = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

describe('Aufgaben zum Projekt', () => {
  it('ein Entwurf wird zur Aufgabe mit Bezug auf das Projekt', () => {
    const r = entwurfZuAufgabe({ titel: ' Genehmigung einholen ', zugewiesen_an: PERSON, faellig: '2026-12-20' }, PID, 'Musterbau · Hauptstr. 1')
    expect('wert' in r && r.wert).toMatchObject({ titel: 'Genehmigung einholen', zugewiesen_an: PERSON, faellig: '2026-12-20', bezug_art: 'projekt', bezug_id: PID, bezug_label: 'Musterbau · Hauptstr. 1' })
  })
  it('ohne Person und Datum bleibt beides leer (die API nimmt dann die eigene Person)', () => {
    const r = entwurfZuAufgabe({ ...leererEntwurf(), titel: 'Aufmaß machen' }, PID, 'X')
    expect('wert' in r && r.wert).toMatchObject({ zugewiesen_an: null, faellig: null })
  })
  it('meldet fehlenden Titel und ungültiges Datum', () => {
    expect(entwurfZuAufgabe(leererEntwurf(), PID, 'X')).toHaveProperty('fehler')
    expect(entwurfZuAufgabe({ titel: 'A', zugewiesen_an: '', faellig: '31.12.2026' }, PID, 'X')).toHaveProperty('fehler')
  })
  it('leere Zeilen werden ignoriert', () => {
    expect(gefuellteEntwuerfe([leererEntwurf(), { titel: '  ', zugewiesen_an: '', faellig: '' }, { titel: 'A', zugewiesen_an: '', faellig: '' }])).toHaveLength(1)
  })
  it('Bezug zeigt Name und Adresse, sonst „Projekt“', () => {
    expect(projektBezugLabel({ name: 'Musterbau', adresse: 'Hauptstr. 1' })).toBe('Musterbau · Hauptstr. 1')
    expect(projektBezugLabel({})).toBe('Projekt')
    expect(AUFGABEN_VORSCHLAEGE.length).toBeGreaterThan(0)
  })
})
