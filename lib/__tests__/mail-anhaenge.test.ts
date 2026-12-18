import { describe, it, expect } from 'vitest'
import { pruefeFreieAnhaenge, freieAnhaengeAusBody, anhangName, MAX_FREIE_ANHAENGE } from '../mail-anhaenge'

const b64 = (n: number) => Buffer.alloc(n, 65).toString('base64')

describe('freie Mail-Anhänge', () => {
  it('erlaubt beliebige übliche Formate', () => {
    expect(pruefeFreieAnhaenge([{ name: 'LV.pdf', bytes: 1000 }, { name: 'Plan.dwg', bytes: 1000 }, { name: 'Foto.heic', bytes: 5 }, { name: 'a.xlsx', bytes: 5 }])).toBeNull()
  })
  it('sperrt ausführbare und aktive Typen, auch in Großschreibung', () => {
    expect(pruefeFreieAnhaenge([{ name: 'setup.EXE', bytes: 10 }])).toMatch(/gesperrt/)
    expect(pruefeFreieAnhaenge([{ name: 'seite.html', bytes: 10 }])).toMatch(/gesperrt/)
  })
  it('prüft Anzahl und Gesamtgröße', () => {
    expect(pruefeFreieAnhaenge(Array.from({ length: MAX_FREIE_ANHAENGE + 1 }, (_, i) => ({ name: `a${i}.pdf`, bytes: 1 })))).toMatch(/höchstens/)
    expect(pruefeFreieAnhaenge([{ name: 'a.pdf', bytes: 2 * 1024 * 1024 }, { name: 'b.pdf', bytes: 2 * 1024 * 1024 }])).toMatch(/zu groß/)
  })
  it('bereinigt Namen', () => {
    expect(anhangName('C:\\x\\Angebot Nr 1?.pdf')).toBe('Angebot Nr 1_.pdf')
    expect(anhangName('../../etc')).toBe('etc')
  })
  it('Server: ohne Anhänge ok, mit gültigen ok, ungültig/gesperrt/zu groß abgelehnt', () => {
    expect(freieAnhaengeAusBody(undefined)).toEqual({ ok: true, anhaenge: [] })
    const ok = freieAnhaengeAusBody([{ name: 'a.pdf', content: b64(500) }])
    expect(ok.ok && ok.anhaenge[0].filename).toBe('a.pdf')
    expect(freieAnhaengeAusBody([{ name: 'a.pdf', content: '***' }]).ok).toBe(false)
    expect(freieAnhaengeAusBody([{ name: 'a.exe', content: b64(50) }]).ok).toBe(false)
    expect(freieAnhaengeAusBody([{ name: 'a.pdf', content: b64(4 * 1024 * 1024) }]).ok).toBe(false)
    expect(freieAnhaengeAusBody('x').ok).toBe(false)
  })
})
