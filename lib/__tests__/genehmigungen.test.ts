import { describe, it, expect } from 'vitest'
import { genehmigungStatus, faelligeStufe, markiere, pruefeEingabe, restText } from '../genehmigungen'

const g = (bis: string, von: string | null = null, erledigt = false) => ({ gueltig_von: von, gueltig_bis: bis, erledigt })

describe('Genehmigungen: Status', () => {
  it('gültig, bald, abgelaufen, noch nicht gültig, erledigt', () => {
    expect(genehmigungStatus(g('2027-03-01'), '2026-12-04').status).toBe('gueltig')
    expect(genehmigungStatus(g('2026-12-20'), '2026-12-04')).toEqual({ status: 'bald', tage: 16 })
    expect(genehmigungStatus(g('2026-12-03'), '2026-12-04')).toEqual({ status: 'abgelaufen', tage: -1 })
    expect(genehmigungStatus(g('2027-03-01', '2027-01-01'), '2026-12-04').status).toBe('noch_nicht')
    expect(genehmigungStatus(g('2026-12-01', null, true), '2026-12-04').status).toBe('erledigt')
  })
  it('letzter Gültigkeitstag zählt noch als gültig', () => {
    expect(genehmigungStatus(g('2026-12-04'), '2026-12-04')).toEqual({ status: 'bald', tage: 0 })
  })
  it('Resttext', () => {
    expect(restText(1)).toBe('noch 1 Tag'); expect(restText(0)).toBe('läuft heute ab'); expect(restText(-3)).toBe('seit 3 Tagen abgelaufen')
  })
})

describe('Genehmigungen: Erinnerungen', () => {
  it('erst ab 28 Tagen vorher', () => {
    expect(faelligeStufe(g('2027-01-15'), '2026-12-04', null)).toBeNull() // 42 Tage
    expect(faelligeStufe(g('2026-12-30'), '2026-12-04', null)).toBe(28) // 26 Tage
  })
  it('nimmt die nächstkleinere Stufe und jede nur einmal', () => {
    expect(faelligeStufe(g('2026-12-14'), '2026-12-04', null)).toBe(14) // 10 Tage
    expect(faelligeStufe(g('2026-12-14'), '2026-12-04', { '14': '2026-12-01' })).toBeNull()
    expect(faelligeStufe(g('2026-12-08'), '2026-12-04', { '14': 'x', '28': 'x' })).toBe(7) // 4 Tage
  })
  it('einmal nach Ablauf, nicht bei erledigt', () => {
    expect(faelligeStufe(g('2026-12-01'), '2026-12-04', { '7': 'x' })).toBe(0)
    expect(faelligeStufe(g('2026-12-01'), '2026-12-04', { '0': 'x' })).toBeNull()
    expect(faelligeStufe(g('2026-12-01', null, true), '2026-12-04', null)).toBeNull()
  })
  it('Markieren deckt weiter entfernte Stufen mit ab', () => {
    expect(markiere(null, 7, '2026-12-04')).toEqual({ '7': '2026-12-04', '14': '2026-12-04', '28': '2026-12-04' })
    expect(markiere({ '28': 'alt' }, 14, '2026-12-04')).toEqual({ '28': 'alt', '14': '2026-12-04' })
    expect(Object.keys(markiere(null, 0, 'h')).sort()).toEqual(['0', '14', '28', '7'])
  })
})

describe('Genehmigungen: Eingabe', () => {
  it('verlangt „gültig bis“ und eine sinnvolle Reihenfolge', () => {
    expect(pruefeEingabe({ art: 'sondernutzung' }).ok).toBe(false)
    expect(pruefeEingabe({ art: 'halteverbot', gueltig_von: '2026-12-10', gueltig_bis: '2026-12-01' }).ok).toBe(false)
    expect(pruefeEingabe({ art: 'xyz', gueltig_bis: '2026-12-01' }).ok).toBe(false)
    const r = pruefeEingabe({ art: 'kran', behoerde: ' Stadt Vreden ', gueltig_von: '2026-12-01', gueltig_bis: '2027-02-01' })
    expect(r.ok && r.werte.behoerde).toBe('Stadt Vreden')
  })
})
