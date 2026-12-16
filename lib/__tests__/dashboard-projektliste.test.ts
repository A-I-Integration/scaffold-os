import { describe, it, expect } from 'vitest'
import { projekteFuerAnsicht } from '../dashboard-projektliste'

const p = (id: string, gruppe: string, art = 'Auftrag', created_at = '2026-11-05') => ({ id, gruppe, art, created_at })
const byMonth = { '2026-12': [p('neu', 'anfrage', 'Anfrage', '2026-12-01')], '2026-11': [p('alt', 'vorlauf', 'Auftrag', '2026-11-05'), p('fertig', 'beendet')] }

describe('projekteFuerAnsicht', () => {
  it('ein älteres Projekt, das jetzt im Vorlauf ist, steht im aktuellen Monat mit in der Liste', () => {
    const r = projekteFuerAnsicht({ projectsByMonth: byMonth, monat: '2026-12', aktuellerMonat: '2026-12', gruppe: null })
    expect(r.map((x) => x.id)).toEqual(['neu', 'alt'])
  })
  it('in einem älteren Monat nur die Projekte dieses Monats', () => {
    expect(projekteFuerAnsicht({ projectsByMonth: byMonth, monat: '2026-11', aktuellerMonat: '2026-12', gruppe: null }).map((x) => x.id)).toEqual(['alt', 'fertig'])
  })
  it('mit Gruppenfilter alle Projekte der Gruppe aus allen Monaten, keine Anfragen', () => {
    expect(projekteFuerAnsicht({ projectsByMonth: byMonth, monat: '2026-12', aktuellerMonat: '2026-12', gruppe: 'vorlauf' }).map((x) => x.id)).toEqual(['alt'])
    expect(projekteFuerAnsicht({ projectsByMonth: byMonth, monat: '2026-12', aktuellerMonat: '2026-12', gruppe: 'beendet' }).map((x) => x.id)).toEqual(['fertig'])
  })
})
