import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('Menüband: Beschriftungen überlappen nicht', () => {
  const band = lies('components/cad/CadBand.tsx')
  const knopf = band.slice(band.indexOf('function Knopf('), band.indexOf('export const bandStartZu'))
  it('Knöpfe haben keine feste Breite mehr, sondern wachsen mit einem langen Wort (z. B. „Leistungsverzeichnis“)', () => {
    expect(knopf).not.toMatch(/\bw-\[\d+px\]\s+flex-col/)
    expect(knopf).toContain('min-w-[72px]')
    expect(knopf).toContain('max-w-[136px]')
    expect(knopf).toContain('shrink-0')
    expect(knopf).toContain('break-words')
  })
})

describe('Dunkles CAD: Tür- und Balkon-Karten sind lesbar', () => {
  it('halbweiße Karten werden dunkel, damit die helle Beschriftung Kontrast hat', () => {
    expect(lies('app/globals.css')).toContain('.cad-dunkel .bg-white\\/70 { background-color: var(--cd-panel2) !important; }')
    for (const p of ['components/cad/TuerEditor.tsx', 'components/cad/BalkonEditor.tsx']) {
      expect(lies(p), p).toContain('bg-white/70')
      expect(lies(p), p).not.toContain('text-[10px] text-[#86868b]')
    }
  })
})
