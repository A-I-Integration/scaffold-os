import { describe, it, expect } from 'vitest'
import { pruefeTermin, kennzeichenNorm, findeDispoFahrzeug, fehlendeTerminAufgaben, aufgabeFaellig, aufgabeTitel, terminZeile, istTerminAufgabe as istTerminAufgabeTest } from '../fahrzeug-termine'

const HEUTE = '2026-12-10'
const label = (art: string) => (art === 'hu' ? 'Hauptuntersuchung (TÜV)' : art)

describe('pruefeTermin', () => {
  const ok = { termin_datum: '2027-01-12', termin_uhrzeit: '09:30', termin_ort: ' TÜV Borken ', termin_fahrer_id: '11111111-1111-1111-1111-111111111111' }
  it('übernimmt gültige Eingaben und kürzt den Ort', () => {
    const r = pruefeTermin(ok, HEUTE)
    expect(r).toEqual({ wert: { termin_datum: '2027-01-12', termin_uhrzeit: '09:30', termin_ort: 'TÜV Borken', termin_fahrer_id: '11111111-1111-1111-1111-111111111111' } })
  })
  it('Uhrzeit und Fahrer sind optional', () => {
    const r = pruefeTermin({ termin_datum: HEUTE, termin_ort: 'Werkstatt' }, HEUTE)
    expect(r).toEqual({ wert: { termin_datum: HEUTE, termin_uhrzeit: null, termin_ort: 'Werkstatt', termin_fahrer_id: null } })
  })
  it('lehnt Vergangenheit, fehlenden Ort, schlechte Uhrzeit, ungültiges Datum und falsche Fahrer-ID ab', () => {
    expect('fehler' in pruefeTermin({ ...ok, termin_datum: '2026-12-09' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...ok, termin_ort: '  ' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...ok, termin_uhrzeit: '25:00' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...ok, termin_datum: '2027-02-30' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...ok, termin_fahrer_id: 'abc' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...ok, termin_datum: '2030-01-01' }, HEUTE)).toBe(true)
  })
})

describe('Kennzeichen-Zuordnung zur Disposition', () => {
  it('vergleicht ohne Leerzeichen, Bindestriche und Groß-/Kleinschreibung', () => {
    expect(kennzeichenNorm('bor-ab 123')).toBe('BORAB123')
    const v = [{ id: 'a', license_plate: 'BOR AB 123' }, { id: 'b', license_plate: 'BOR-XY 9' }]
    expect(findeDispoFahrzeug(v, 'BOR-AB 123')?.id).toBe('a')
  })
  it('liefert null bei keinem oder mehreren Treffern', () => {
    expect(findeDispoFahrzeug([{ id: 'a', license_plate: 'X 1' }], 'Y 2')).toBeNull()
    expect(findeDispoFahrzeug([{ id: 'a', license_plate: 'X 1' }, { id: 'b', license_plate: 'X-1' }], 'X 1')).toBeNull()
    expect(findeDispoFahrzeug([{ id: 'a', license_plate: null }], '')).toBeNull()
  })
})

describe('fehlendeTerminAufgaben', () => {
  const fz = [{ id: 'f1', kennzeichen: 'BOR-AB 123', aktiv: true }, { id: 'f2', kennzeichen: 'BOR-CD 5', aktiv: false }]
  const fr = (id: string, fahrzeug_id: string, faellig_am: string, termin_datum: string | null = null) => ({ id, fahrzeug_id, faellig_am, termin_datum, art: 'hu' })
  it('legt ab 30 Tagen vor Fälligkeit je Person eine Aufgabe an, mit Fälligkeit 14 Tage vor der Frist', () => {
    const r = fehlendeTerminAufgaben([fr('x', 'f1', '2027-01-09')], fz, ['p1', 'p2'], HEUTE, new Set(), label)
    expect(r).toHaveLength(2)
    expect(r[0].titel).toBe('Termin vereinbaren: Hauptuntersuchung (TÜV) BOR-AB 123 (fällig 09.01.2027)')
    expect(r[0].faellig).toBe('2026-12-26')
    expect(r[0].bezug_id).toBe('x')
  })
  it('31 Tage vorher noch nicht, genau 30 Tage schon', () => {
    expect(fehlendeTerminAufgaben([fr('x', 'f1', '2027-01-09')], fz, ['p1'], HEUTE, new Set(), label)).toHaveLength(1)
    expect(fehlendeTerminAufgaben([fr('x', 'f1', '2027-01-10')], fz, ['p1'], HEUTE, new Set(), label)).toHaveLength(0)
  })
  it('überfällige Fristen bekommen die Aufgabe für heute', () => {
    const r = fehlendeTerminAufgaben([fr('x', 'f1', '2026-12-01')], fz, ['p1'], HEUTE, new Set(), label)
    expect(r[0].faellig).toBe(HEUTE)
  })
  it('überspringt Fristen mit Termin, inaktive Objekte und schon vorhandene Aufgaben', () => {
    expect(fehlendeTerminAufgaben([fr('x', 'f1', '2027-01-09', '2027-01-05')], fz, ['p1'], HEUTE, new Set(), label)).toHaveLength(0)
    expect(fehlendeTerminAufgaben([fr('y', 'f2', '2027-01-09')], fz, ['p1'], HEUTE, new Set(), label)).toHaveLength(0)
    const vorhanden = new Set([`x|p1|${aufgabeTitel('Hauptuntersuchung (TÜV)', 'BOR-AB 123', '2027-01-09')}`])
    const r = fehlendeTerminAufgaben([fr('x', 'f1', '2027-01-09')], fz, ['p1', 'p2'], HEUTE, vorhanden, label)
    expect(r.map((a) => a.zugewiesen_an)).toEqual(['p2'])
  })
  it('nach einer neuen Prüfung (neues Fälligkeitsdatum) beginnt ein neuer Zyklus', () => {
    const alt = new Set([`x|p1|${aufgabeTitel('Hauptuntersuchung (TÜV)', 'BOR-AB 123', '2027-01-09')}`])
    expect(fehlendeTerminAufgaben([fr('x', 'f1', '2029-01-09')], fz, ['p1'], '2028-12-20', alt, label)).toHaveLength(1)
  })
})

describe('Hilfen', () => {
  it('aufgabeFaellig geht nie vor heute', () => { expect(aufgabeFaellig('2026-12-15', HEUTE)).toBe(HEUTE); expect(aufgabeFaellig('2027-03-01', HEUTE)).toBe('2027-02-15') })
  it('terminZeile', () => {
    expect(terminZeile({})).toBeNull()
    expect(terminZeile({ termin_datum: '2027-01-12', termin_uhrzeit: '09:30', termin_ort: 'TÜV Borken' })).toBe('12.01.2027, 09:30 Uhr · TÜV Borken')
  })
})

describe('istTerminAufgabe', () => {
  const id = 'f1f1f1f1-f1f1-41f1-81f1-f1f1f1f1f1f1'
  it('nur „Termin vereinbaren:“ mit Bezug auf eine Prüfung', () => {
    expect(istTerminAufgabeTest('Termin vereinbaren: Sicherheitsprüfung (SP) BOR-AB 123 (fällig 10.01.2027)', id)).toBe(true)
    expect(istTerminAufgabeTest('Termin vereinbaren: SP', null)).toBe(false)
    expect(istTerminAufgabeTest('Termin vereinbaren: SP', 'kein-uuid')).toBe(false)
    expect(istTerminAufgabeTest('Fahrzeug BOR-AB 123 bringen: SP bei TÜV', id)).toBe(false)
    expect(istTerminAufgabeTest(null, id)).toBe(false)
  })
})

import { sperrPlan, plusMinuten, wartezeitText } from '../fahrzeug-termine'
import { sperreTrifft } from '../disposition/konflikte'

describe('Termin: abstellen oder warten', () => {
  const basis = { termin_datum: '2027-01-12', termin_ort: 'Werkstatt' }
  it('Standard bleibt unverändert, Abholung nur wenn später', () => {
    expect(pruefeTermin(basis, HEUTE)).toEqual({ wert: { termin_datum: '2027-01-12', termin_uhrzeit: null, termin_ort: 'Werkstatt', termin_fahrer_id: null } })
    const r = pruefeTermin({ ...basis, termin_abholung: '2027-01-14' }, HEUTE)
    expect('wert' in r && r.wert.termin_abholung).toBe('2027-01-14')
    expect('wert' in pruefeTermin({ ...basis, termin_abholung: '2027-01-12' }, HEUTE) && (pruefeTermin({ ...basis, termin_abholung: '2027-01-12' }, HEUTE) as any).wert.termin_abholung).toBeUndefined()
    expect('fehler' in pruefeTermin({ ...basis, termin_abholung: '2027-01-11' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...basis, termin_abholung: '2027-06-01' }, HEUTE)).toBe(true)
  })
  it('Warten braucht eine sinnvolle Wartezeit', () => {
    expect('fehler' in pruefeTermin({ ...basis, termin_modus: 'warten' }, HEUTE)).toBe(true)
    expect('fehler' in pruefeTermin({ ...basis, termin_modus: 'warten', termin_wartezeit_min: 2 }, HEUTE)).toBe(true)
    const r = pruefeTermin({ ...basis, termin_modus: 'warten', termin_wartezeit_min: 90, termin_abholung: '2027-01-20' }, HEUTE)
    expect(r).toEqual({ wert: { termin_datum: '2027-01-12', termin_uhrzeit: null, termin_ort: 'Werkstatt', termin_fahrer_id: null, termin_modus: 'warten', termin_wartezeit_min: 90 } })
  })
  it('Sperrzeitraum: abstellen bis Abholung, warten nur im Zeitfenster', () => {
    expect(sperrPlan({ ...basis, termin_uhrzeit: null, termin_fahrer_id: null })).toEqual({ von: '2027-01-12', bis: '2027-01-12', von_zeit: null, bis_zeit: null })
    expect(sperrPlan({ ...basis, termin_uhrzeit: '08:00', termin_fahrer_id: null, termin_abholung: '2027-01-14' })).toMatchObject({ bis: '2027-01-14', von_zeit: null })
    expect(sperrPlan({ ...basis, termin_uhrzeit: '08:00', termin_fahrer_id: null, termin_modus: 'warten', termin_wartezeit_min: 90 })).toEqual({ von: '2027-01-12', bis: '2027-01-12', von_zeit: '08:00', bis_zeit: '09:30' })
    expect(sperrPlan({ ...basis, termin_uhrzeit: null, termin_fahrer_id: null, termin_modus: 'warten', termin_wartezeit_min: 90 }).von_zeit).toBeNull()
  })
  it('Hilfen', () => {
    expect(plusMinuten('23:00', 120)).toBe('23:59')
    expect(wartezeitText(150)).toBe('2 Std. 30 Min.')
    expect(terminZeile({ termin_datum: '2027-01-12', termin_ort: 'X', termin_modus: 'warten', termin_wartezeit_min: 45 })).toBe('12.01.2027 · X · Fahrer wartet ca. 45 Min.')
    expect(terminZeile({ termin_datum: '2027-01-12', termin_ort: 'X', termin_abholung: '2027-01-14' })).toBe('12.01.2027 · X · Abholung 14.01.2027')
  })
  it('Disposition: Zeitfenster-Sperre trifft nur überschneidende Einsätze', () => {
    const s = { employee_id: 'e', von: '2027-01-12', bis: '2027-01-12', von_zeit: '08:00', bis_zeit: '10:00' }
    expect(sperreTrifft(s, { id: 'a', datum: '2027-01-12', start_zeit: '09:00', ende_zeit: '12:00' })).toBe(true)
    expect(sperreTrifft(s, { id: 'a', datum: '2027-01-12', start_zeit: '11:00', ende_zeit: '15:00' })).toBe(false)
    expect(sperreTrifft(s, { id: 'a', datum: '2027-01-12' })).toBe(true)
    expect(sperreTrifft({ vehicle_id: 'v', von: '2027-01-12', bis: '2027-01-14' }, { id: 'a', datum: '2027-01-13', start_zeit: '11:00' })).toBe(true)
  })
})
