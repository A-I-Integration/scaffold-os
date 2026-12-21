import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { adresseBauen, adresseZerlegen } from '../adresse-teile'

describe('Adresse in Teilen', () => {
  it('zerlegt „PLZ Ort, Straße“', () => {
    expect(adresseZerlegen('56841 Traben-Trabach, Brückenstr. 20')).toEqual({ plz: '56841', ort: 'Traben-Trabach', strasse: 'Brückenstr. 20' })
  })
  it('ohne PLZ-Muster landet alles in der Straße (nichts geht verloren)', () => {
    expect(adresseZerlegen('Musterweg 5')).toEqual({ plz: '', ort: '', strasse: 'Musterweg 5' })
    expect(adresseZerlegen('')).toEqual({ plz: '', ort: '', strasse: '' })
  })
  it('baut denselben Text wieder zusammen', () => {
    const t = '56841 Traben-Trabach, Brückenstr. 20'
    expect(adresseBauen(adresseZerlegen(t))).toBe(t)
    expect(adresseBauen({ plz: '56841', ort: '', strasse: '' })).toBe('56841')
    expect(adresseBauen({ plz: '', ort: 'Vreden', strasse: 'Hauptstr. 1' })).toBe('Vreden, Hauptstr. 1')
  })
})

describe('Anfrage-Formular und Versanddialog', () => {
  const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
  it('Formular hat getrennte Felder PLZ, Ort, Straße', () => {
    const q = lies('components/AnfrageBaustelleFelder.tsx')
    for (const id of ['anfrage-plz', 'anfrage-ort', 'anfrage-strasse']) expect(q).toContain(`data-testid="${id}"`)
  })
  it('Versanddialog listet Anhänge einzeln, Anlagen der Anfrage sind anklickbar', () => {
    const q = lies('app/freies-angebot/[id]/page.tsx')
    expect(q).toContain('data-testid="fa-anhaenge"')
    expect(q).toContain('/api/projekt-anlage?id=${kopf.projektId}&anlage=${a.id}')
  })
  it('Anlage-Ansicht ist auf Admin und Disposition beschränkt und prüft die Anlagen-Kennung', () => {
    const q = lies('app/api/projekt-anlage/route.ts')
    expect(q).toContain("pruefeRolle(['admin', 'disponent'])")
    expect(q).toContain("UUID.test(anlageId)")
    expect(q).toContain("gl.liste.find((x) => x.id === anlageId)")
  })
})
