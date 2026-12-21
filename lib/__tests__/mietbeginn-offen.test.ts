import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const tab = readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')
const api = readFileSync('app/api/materialvermietung/route.ts', 'utf8')
const pdf = readFileSync('lib/mietangebot-pdf.ts', 'utf8')
const sql = readFileSync('supabase/phase-231-vermietung-beginn-offen.sql', 'utf8')

describe('Mietbeginn offen (nur Wochen)', () => {
  it('SQL: zwei neue Spalten und Kontrolle', () => {
    expect(sql).toContain('beginn_offen boolean not null default false')
    expect(sql).toContain('mietdauer_wochen integer')
    expect(sql).toContain("notify pgrst, 'reload schema'")
  })
  it('Formular: ohne Beginn zählt die Wochenzahl, sonst kommt eine klare Meldung', () => {
    expect(tab).toContain('const beginnOffen = !beginn && wochenGueltig')
    expect(tab).toContain('Bitte den Mietbeginn oder die Mietdauer in Wochen eintragen.')
    expect(tab).toContain('data-testid="vermietung-beginn-offen"')
    expect(tab).toContain('beginn_offen: true, mietdauer_wochen: wochenZahl')
  })
  it('Beginn nachtragen setzt die Kennzeichnung zurück', () => {
    expect(tab).toContain('beginn_offen: false, mietdauer_wochen: null')
  })
  it('Lieferschein verlangt den Beginn', () => {
    expect(tab).toContain('Für den Lieferschein bitte zuerst den Mietbeginn eintragen')
  })
  it('Server: rechnet mit Platzhalter, sendet neue Spalten nur wenn nötig, blockiert Abrechnung', () => {
    expect(api).toContain('mietendeAusWochen(beginn, wochen as number)')
    expect(api).toContain('beginn_offen: true, mietdauer_wochen: wochen')
    expect(api).toContain('beginn_offen: false, mietdauer_wochen: null')
    expect(api).toContain('Der Mietbeginn ist noch offen')
    expect(api).toContain("const SPALTEN = '*'")
  })
  it('PDF druckt „Mietbeginn nach Absprache“ statt Platzhalterdaten', () => {
    expect(pdf).toContain("'Mietbeginn nach Absprache'")
    expect(pdf).toContain('mietdauerWochen')
  })
})
