import { describe, it, expect, vi, beforeEach } from 'vitest'

const resolve = vi.fn()
vi.mock('node:dns/promises', () => ({ resolveTxt: (n: string) => resolve(n) }))
vi.mock('@/lib/mail-versand', () => ({ gemeinsamesKonto: async () => null, zugeordnetesKonto: async () => null }))
vi.mock('@/lib/microsoft-mail', () => ({ firmenKontoLesen: async () => null }))

import { domainAusAdresse, bewerteSpf, bewerteDmarc, bewerteDkim, befundFuerDomain } from '../mail-domain-pruefung'
import { befundeFuerDomain, absenderAdresse } from '../mail-domain-pruefung-server'

const t = (...z: string[]) => z.map((x) => [x])

describe('Absender-Domain', () => {
  it('liest die Domain aus Adresse und „Name <adresse>“', () => {
    expect(domainAusAdresse('info@Firma.de')).toBe('firma.de')
    expect(domainAusAdresse('SCAFFOLD OS <onboarding@resend.dev>')).toBe('resend.dev')
    expect(domainAusAdresse('kaputt')).toBeNull()
    expect(domainAusAdresse(null)).toBeNull()
    expect(domainAusAdresse('a@b')).toBeNull()
  })
})

describe('SPF', () => {
  it('ok bei ~all oder -all', () => {
    expect(bewerteSpf(t('v=spf1 include:spf.protection.outlook.com -all')).status).toBe('ok')
    expect(bewerteSpf(t('v=spf1 include:_spf.google.com ~all')).status).toBe('ok')
  })
  it('Warnung: fehlt, doppelt, +all, ohne Abschluss', () => {
    expect(bewerteSpf([]).status).toBe('warnung')
    expect(bewerteSpf(t('v=spf1 -all', 'v=spf1 ~all')).text).toContain('mehrere')
    expect(bewerteSpf(t('v=spf1 +all')).status).toBe('warnung')
    expect(bewerteSpf(t('v=spf1 include:x.de')).status).toBe('warnung')
  })
  it('fremde TXT-Einträge zählen nicht; Abfragefehler = unbekannt', () => {
    expect(bewerteSpf(t('google-site-verification=abc', 'v=spf1 -all')).status).toBe('ok')
    expect(bewerteSpf(null).status).toBe('unbekannt')
  })
})

describe('DMARC', () => {
  it('ok mit Richtlinie, auch p=none', () => {
    expect(bewerteDmarc(t('v=DMARC1; p=reject; rua=mailto:a@b.de')).status).toBe('ok')
    expect(bewerteDmarc(t('v=DMARC1; p=none')).text).toContain('beobachten')
  })
  it('Warnung ohne Eintrag oder ohne p=', () => {
    expect(bewerteDmarc([]).status).toBe('warnung')
    expect(bewerteDmarc(t('v=DMARC1; rua=mailto:a@b.de')).status).toBe('warnung')
  })
})

describe('DKIM', () => {
  it('gefunden = ok; nicht gefunden = nur „nicht bestätigt“, nie „fehlt“', () => {
    expect(bewerteDkim(['resend']).status).toBe('ok')
    const b = bewerteDkim([])
    expect(b.status).toBe('unbekannt')
    expect(b.text).toContain('muss nicht heißen')
    expect(bewerteDkim(null).status).toBe('unbekannt')
  })
})

describe('Vorab-Befunde', () => {
  it('Freemail: nichts zu tun', () => { expect(befundFuerDomain('gmail.com')).toEqual({ fertig: [] }) })
  it('Resend-Testabsender: Warnung', () => { expect(befundFuerDomain('resend.dev')?.fertig[0].status).toBe('warnung') })
  it('unbekannte Adresse: unbekannt', () => { expect(befundFuerDomain(null)?.fertig[0].status).toBe('unbekannt') })
  it('eigene Domain: weiter zur DNS-Abfrage', () => { expect(befundFuerDomain('firma.de')).toBeNull() })
})

describe('DNS-Abfrage (Server, simuliert)', () => {
  beforeEach(() => { resolve.mockReset() })
  it('vollständig eingerichtete Domain: alles ok', async () => {
    resolve.mockImplementation(async (n: string) => {
      if (n === 'ok1.de') return [['v=spf1 include:x -all']]
      if (n === '_dmarc.ok1.de') return [['v=DMARC1; p=quarantine']]
      if (n === 'resend._domainkey.ok1.de') return [['p=MIGfMA0']]
      throw Object.assign(new Error('x'), { code: 'ENODATA' })
    })
    const b = await befundeFuerDomain('ok1.de')
    expect(b.map((x) => x.status)).toEqual(['ok', 'ok', 'ok'])
    expect(b[1].text).toContain('resend')
  })
  it('nichts eingerichtet: SPF und DMARC Warnung, DKIM nur nicht bestätigt', async () => {
    resolve.mockRejectedValue(Object.assign(new Error('x'), { code: 'ENOTFOUND' }))
    const b = await befundeFuerDomain('leer.de')
    expect(b.map((x) => x.status)).toEqual(['warnung', 'unbekannt', 'warnung'])
  })
  it('DNS nicht erreichbar: unbekannt, nichts als „fehlt“ behauptet, nicht zwischengespeichert', async () => {
    resolve.mockRejectedValue(Object.assign(new Error('x'), { code: 'ESERVFAIL' }))
    const b = await befundeFuerDomain('down.de')
    expect(b.every((x) => x.status === 'unbekannt')).toBe(true)
    resolve.mockReset(); resolve.mockRejectedValue(Object.assign(new Error('x'), { code: 'ENODATA' }))
    expect((await befundeFuerDomain('down.de'))[0].status).toBe('warnung')
  })
  it('Freemail-Absender: keine DNS-Abfrage', async () => {
    expect(await befundeFuerDomain('gmail.com')).toEqual([])
    expect(resolve).not.toHaveBeenCalled()
  })
})

describe('Absenderadresse', () => {
  it('ohne Konten: MAIL_FROM, sonst Resend-Testabsender', async () => {
    const alt = process.env.MAIL_FROM
    process.env.MAIL_FROM = 'Firma <rechnung@firma.de>'
    expect(await absenderAdresse(undefined)).toBe('Firma <rechnung@firma.de>')
    delete process.env.MAIL_FROM
    expect(await absenderAdresse('auto')).toContain('onboarding@resend.dev')
    if (alt !== undefined) process.env.MAIL_FROM = alt
  })
  it('ungültige Auswahl: nicht bestimmbar', async () => { expect(await absenderAdresse('irgendwas')).toBeNull() })
  it('gewähltes Postfach nicht mehr da: nicht bestimmbar (Versand würde scheitern)', async () => {
    expect(await absenderAdresse('11111111-1111-1111-1111-111111111111')).toBeNull()
  })
})
