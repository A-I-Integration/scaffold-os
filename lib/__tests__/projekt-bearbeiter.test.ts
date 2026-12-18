import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
import { bearbeiterName } from '@/lib/projekt-bearbeiter'

describe('bearbeiterName', () => {
  it('nimmt den Vollnamen', () => { expect(bearbeiterName('  Jeanette Spanier-Stark ', 'x@y.de')).toBe('Jeanette Spanier-Stark') })
  it('fällt auf den Teil vor dem @ zurück', () => { expect(bearbeiterName('', 'petra@firma.de')).toBe('petra') })
  it('liefert „Unbekannt“ ohne Angaben', () => { expect(bearbeiterName(null, undefined)).toBe('Unbekannt') })
})
