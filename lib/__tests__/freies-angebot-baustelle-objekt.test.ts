import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'

const quelle = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
const pdf = readFileSync('lib/freies-angebot-pdf.ts', 'utf8')

describe('Freies Angebot: Baustelle steht im Objekt', () => {
  it('füllt ein leeres Objekt aus der Adresse der zugeordneten Baustelle', () => {
    expect(quelle).toContain('if (kopf.objekt.trim() || !kopf.projektId) return')
    expect(quelle).toContain("adresse.startsWith('(')")
    expect(quelle).toContain('{ ...k, objekt: adresse }')
  })
  it('überschreibt kein von Hand eingetragenes Objekt', () => {
    expect(quelle).toContain('k.objekt.trim() || k.projektId !== kopf.projektId ? k :')
  })
  it('das PDF druckt das Objekt in beiden Layouts', () => {
    expect(pdf).toContain("titel.push(['Objekt:', e.objekt])")
    expect(pdf).toContain('`Objekt: ${e.objekt}`')
  })
})
