import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const q = readFileSync('app/aufmass/schritt1/page.tsx', 'utf-8')
const nach = (marke: string, ab = 0) => q.indexOf(marke, ab)

describe('Aufmaß Schritt 1: oben nur das Wichtige', () => {
  it('hat den Knopf „Weitere Angaben“, standardmäßig zu', () => {
    expect(q).toContain('const [mehrAngaben, setMehrAngaben] = useState(false)')
    expect(q).toContain('data-testid="start-mehr-angaben"')
    expect(q).toContain("'Weitere Angaben'")
    expect(q).toContain('Ansprechpartner, Bauleiter, Termine, Notizen')
  })

  it('Projektart, Projekt, Gewerke, Erfassung und LV stehen immer da (nicht hinter dem Knopf)', () => {
    const knopf = nach('data-testid="start-mehr-angaben"')
    for (const marke of ['>Projektart<', '>Projekt<']) expect(nach(marke)).toBeLessThan(knopf)
    const rechts = nach('Rechts: Gewerke und Erfassung')
    expect(rechts).toBeGreaterThan(knopf)
    for (const marke of ['>Gewerke<', '>Digitale Erfassung<', '<LbImport']) expect(nach(marke, rechts)).toBeGreaterThan(rechts)
    // der rechte Block selbst hängt nicht an mehrAngaben
    expect(q.slice(rechts - 40, rechts)).not.toContain('{mehrAngaben && (\n          {/* ── Rechts')
  })

  it('Notizen, Ansprechpartner, Bauleiter, Termine und Projektdauer erscheinen erst nach dem Klick', () => {
    const i = nach('{mehrAngaben && (')
    expect(i).toBeGreaterThan(0)
    for (const titel of ['>Notizen<', '>Ansprechpartner vor Ort<', '>Bauleiter<', '>Termine<', '>Projektdauer<']) {
      const pos = nach(titel)
      expect(pos).toBeGreaterThan(i)
    }
    // zwei Blöcke hängen an mehrAngaben: Notizen und die mittlere Spalte
    expect((q.match(/\{mehrAngaben && \(/g) || []).length).toBe(2)
  })

  it('Raster passt sich an: ohne Klick zwei Spalten, mit Klick drei', () => {
    expect(q).toContain("lg:grid-cols-2 ${mehrAngaben ? 'xl:grid-cols-3' : ''}")
    expect(q).toContain("${mehrAngaben ? 'lg:col-span-2 xl:col-span-1' : ''}")
  })

  it('Pflichtmeldungen betreffen nur sichtbare Felder', () => {
    expect(q).toContain("'Bitte Kunde und Adresse eintragen.'")
    expect(q).toContain("'Bitte mindestens ein Gewerk wählen.'")
  })
})
