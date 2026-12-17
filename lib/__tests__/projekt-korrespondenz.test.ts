import { describe, it, expect } from 'vitest'
import { gegenseiteAnzeige } from '../projekt-korrespondenz'
describe('gegenseiteAnzeige', () => {
  it('zeigt bei abgelegten Mails die Gegenseite', () => { expect(gegenseiteAnzeige({ type: 'abgelegt', gegenseite: 'Netze GmbH', to_email: 'a@b.de' })).toBe('Netze GmbH') })
  it('fällt auf die Adresse zurück', () => { expect(gegenseiteAnzeige({ type: 'abgelegt', gegenseite: null, to_email: 'a@b.de' })).toBe('a@b.de'); expect(gegenseiteAnzeige({ type: 'angebot', gegenseite: 'x', to_email: 'k@b.de' })).toBe('k@b.de') })
})
