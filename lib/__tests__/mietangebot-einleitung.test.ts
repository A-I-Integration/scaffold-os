import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { adresseZeilen, uebergabeText, EINLEITUNG_MIETANGEBOT } from '../mietangebot-pdf'

describe('Mietangebot: Adresse, Einleitung, Übergabe', () => {
  it('PLZ und Ort stehen unter der Straße', () => {
    expect(adresseZeilen('Bleikenkamp 4, 48739 Legden')).toEqual(['Bleikenkamp 4', '48739 Legden'])
    expect(adresseZeilen('Musterstr. 1\n12345 Musterstadt')).toEqual(['Musterstr. 1', '12345 Musterstadt'])
    expect(adresseZeilen(null)).toEqual([])
  })
  it('Übergabe: Abholung oder Anlieferung', () => {
    expect(uebergabeText('abholung')).toContain('Abholung')
    expect(uebergabeText('lieferung')).toContain('Anlieferung')
    expect(uebergabeText(undefined)).toBe('')
  })
  it('Einleitung beginnt mit der Anrede', () => { expect(EINLEITUNG_MIETANGEBOT[0]).toBe('Sehr geehrte Damen und Herren,') })
  it('PDF und Formular reichen die Übergabe durch', () => {
    const pdf = readFileSync('lib/mietangebot-pdf.ts', 'utf8')
    expect(pdf).toContain('Übergabe: ${uebergabeText(e.uebergabe)}')
    expect(readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')).toContain('bemerkung, uebergabe, firma })')
  })
})
