import { describe, it, expect } from 'vitest'
import { berechneFahrtgeld, fahrtgeldImMonat, gestempelteTage, kmSatzFuerMonat, behandlungFuerMonat, behandlungVonCode, trenneLohnSaetze, FAHRTGELD_BEHANDLUNGEN, type FahrtgeldEinstellung } from '../fahrtgeld'

const A = 'a0000000-0000-4000-8000-000000000001'
const B = 'b0000000-0000-4000-8000-000000000002'
const einst = (o: Partial<FahrtgeldEinstellung> = {}): FahrtgeldEinstellung => ({ employee_id: A, aktiv: true, entfernung_km: 12.5, hin_rueck: true, ...o })
const tag = (employee_id: string, d: number, hours: number | null = 8) => ({ employee_id, work_date: `2026-11-${String(d).padStart(2, '0')}`, hours })

describe('gestempelteTage', () => {
  it('zählt jeden Tag mit Stunden nur einmal, auch bei mehreren Buchungen', () => {
    expect(gestempelteTage([tag(A, 2), tag(A, 2, 3), tag(A, 3)], A, '2026-11')).toBe(2)
  })
  it('Tage ohne Stunden oder von anderen Mitarbeitern zählen nicht', () => {
    expect(gestempelteTage([tag(A, 2, 0), tag(A, 3, null), tag(B, 4)], A, '2026-11')).toBe(0)
  })
  it('Buchungen außerhalb des Monats werden ignoriert', () => {
    expect(gestempelteTage([{ employee_id: A, work_date: '2026-10-31', hours: 8 }, tag(A, 1)], A, '2026-11')).toBe(1)
  })
  it('Stunden als Text aus der Datenbank werden verstanden', () => {
    expect(gestempelteTage([{ employee_id: A, work_date: '2026-11-05', hours: '7.50' }], A)).toBe(1)
  })
})

describe('kmSatzFuerMonat', () => {
  const saetze = [{ wert: '0.30', gueltig_ab: '2025-01-01' }, { wert: 0.38, gueltig_ab: '2026-06-01' }]
  it('nimmt den Satz, der am Monatsende gilt', () => {
    expect(kmSatzFuerMonat(saetze, '2026-11')).toBe(0.38)
    expect(kmSatzFuerMonat(saetze, '2026-05')).toBe(0.3)
    expect(kmSatzFuerMonat(saetze, '2026-06')).toBe(0.38)
  })
  it('ohne gültigen Satz gibt es null, keine erfundene Zahl', () => {
    expect(kmSatzFuerMonat([], '2026-11')).toBeNull()
    expect(kmSatzFuerMonat(saetze, '2024-12')).toBeNull()
    expect(kmSatzFuerMonat(null, '2026-11')).toBeNull()
  })
})

describe('berechneFahrtgeld', () => {
  it('hin und zurück: 10 km, 20 Tage, 0,38 € → 400 km → 152,00 €', () => {
    expect(berechneFahrtgeld({ entfernungKm: 10, hinRueck: true, satz: 0.38, tage: 20 })).toEqual({ tage: 20, kmProTag: 20, kmGesamt: 400, betrag: 152 })
  })
  it('nur einfache Strecke', () => {
    expect(berechneFahrtgeld({ entfernungKm: 10, hinRueck: false, satz: 0.38, tage: 20 }).betrag).toBe(76)
  })
  it('rundet auf Cent', () => {
    expect(berechneFahrtgeld({ entfernungKm: 12.5, hinRueck: true, satz: 0.38, tage: 3 }).betrag).toBe(28.5)
    expect(berechneFahrtgeld({ entfernungKm: 7.3, hinRueck: false, satz: 0.38, tage: 1 }).betrag).toBe(2.77)
  })
})

describe('fahrtgeldImMonat', () => {
  const saetze = [{ wert: 0.38, gueltig_ab: '2026-01-01' }]
  it('Urlaub und Krankheit haben keine Buchung: nur die 15 gestempelten Tage zählen', () => {
    const buchungen = Array.from({ length: 15 }, (_, i) => tag(A, i + 1))
    const r = fahrtgeldImMonat([einst()], buchungen, saetze, '2026-11')
    expect(r.zeilen).toHaveLength(1)
    expect(r.zeilen[0]).toMatchObject({ employee_id: A, art: 'kilometergeld', monat: '2026-11', menge: 375, satz: 0.38, betrag: 142.5 })
    expect(r.zeilen[0].notiz).toContain('15 Tage')
    expect(r.hinweise.filter(h => !/steuerliche Behandlung/.test(h))).toEqual([])
  })
  it('ausgeschaltete Mitarbeiter und Mitarbeiter ohne Tage bekommen nichts', () => {
    const r = fahrtgeldImMonat([einst({ aktiv: false }), einst({ employee_id: B })], [tag(A, 1)], saetze, '2026-11')
    expect(r.zeilen).toEqual([])
  })
  it('ohne Kilometersatz: keine Zeile, dafür ein Hinweis', () => {
    const r = fahrtgeldImMonat([einst()], [tag(A, 1)], [], '2026-11')
    expect(r.zeilen).toEqual([])
    expect(r.hinweise[0]).toMatch(/Kilometersatz/)
  })
  it('ohne Entfernung: keine Zeile, Hinweis mit Namen', () => {
    const r = fahrtgeldImMonat([einst({ entfernung_km: null })], [tag(A, 1)], saetze, '2026-11', { [A]: 'Max Muster' })
    expect(r.zeilen).toEqual([])
    expect(r.hinweise[0]).toMatch(/Max Muster/)
  })
  it('ohne aktive Mitarbeiter kein Hinweis, auch ohne Satz', () => {
    expect(fahrtgeldImMonat([einst({ aktiv: false })], [], [], '2026-11')).toEqual({ zeilen: [], hinweise: [] })
  })
})

describe('Steuerliche Behandlung des Fahrtgelds (Betriebseinstellung)', () => {
  const saetze = [{ wert: 0.38, gueltig_ab: '2026-01-01' }]
  it('drei auswählbare Behandlungen, Code 1 = pauschal 15 % und SV-frei', () => {
    expect(FAHRTGELD_BEHANDLUNGEN).toHaveLength(3)
    expect(behandlungVonCode(1)?.label).toBe('Pauschal versteuert 15 %, sozialversicherungsfrei')
    expect(behandlungVonCode('2')?.value).toBe('laufender_lohn')
    expect(behandlungVonCode(9)).toBeNull()
    expect(behandlungVonCode(null)).toBeNull()
  })
  it('gilt wie der Kilometersatz ab einem Datum', () => {
    const beh = [{ wert: 2, gueltig_ab: '2026-01-01' }, { wert: 1, gueltig_ab: '2026-12-01' }]
    expect(behandlungFuerMonat(beh, '2026-11')?.code).toBe(2)
    expect(behandlungFuerMonat(beh, '2026-12')?.code).toBe(1)
    expect(behandlungFuerMonat([], '2026-12')).toBeNull()
  })
  it('trennt die gemeinsame lohn_saetze-Liste', () => {
    const t = trenneLohnSaetze([{ schluessel: 'kilometergeld', wert: 0.38, gueltig_ab: '2026-01-01' }, { schluessel: 'fahrtgeld_behandlung', wert: 1, gueltig_ab: '2026-01-01' }])
    expect(t.kmSaetze).toEqual([{ wert: 0.38, gueltig_ab: '2026-01-01' }])
    expect(t.behandlungen).toEqual([{ wert: 1, gueltig_ab: '2026-01-01' }])
  })
  it('Fahrtgeld-Zeile trägt die Behandlung; ohne Einstellung ein Hinweis, aber der Betrag bleibt', () => {
    const b = [tag(A, 2), tag(A, 3)]
    const mit = fahrtgeldImMonat([einst()], b, saetze, '2026-11', undefined, [{ wert: 1, gueltig_ab: '2026-01-01' }])
    expect(mit.zeilen[0].behandlung).toBe('Pauschal versteuert 15 %, sozialversicherungsfrei')
    expect(mit.hinweise).toEqual([])
    const ohne = fahrtgeldImMonat([einst()], b, saetze, '2026-11')
    expect(ohne.zeilen[0].behandlung).toBeNull()
    expect(ohne.zeilen[0].betrag).toBe(mit.zeilen[0].betrag)
    expect(ohne.hinweise.join(' ')).toMatch(/steuerliche Behandlung/)
  })
})
