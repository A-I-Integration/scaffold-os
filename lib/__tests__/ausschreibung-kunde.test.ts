import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('Ausschreibung mit Kunde verknüpfen', () => {
  it('SQL legt customer_id an, mehrfach ausführbar, Kunde löschen lässt die Ausschreibung bestehen', () => {
    const q = lies('supabase/phase-230-ausschreibung-kunde.sql')
    expect(q).toContain('add column if not exists customer_id uuid references public.customers(id) on delete set null')
    expect(q).toContain("notify pgrst, 'reload schema'")
  })
  it('API nimmt customer_id nur als UUID oder leer an', () => {
    const q = lies('app/api/ausschreibungen/route.ts')
    expect(q).toContain('if (roh.customer_id !== undefined)')
    expect(q).toContain("if (c && !UUID.test(c)) return { werte: w, fehler: 'Der Kunde ist ungültig.' }")
    expect(q).toContain('w.customer_id = c || null')
  })
  it('Seite sendet den Kunden nur, wenn die Auswahl geändert wurde (Speichern geht auch vor dem SQL)', () => {
    const q = lies('app/ausschreibungen/[id]/page.tsx')
    expect(q).toContain('kundeWahl === null ? form : { ...form, customer_id: kundeWahl }')
    expect(q).toContain('data-testid="as-kunde-wahl"')
    expect(q).toContain('data-testid="as-kunde"')
  })
})
