import { describe, it, expect } from 'vitest'
import {
  pruefeKampagne, ausschlussGrund, zaehleAusschluesse, abmeldeUrl, anbieterZeilen, textZuHtml, newsletterHtml, betreffSauber, istMail, istUuid,
} from '@/lib/newsletter'

const ok = { email: 'a@b.de', is_active: true, newsletter_einwilligung_am: '2026-12-01', newsletter_abgemeldet_am: null }

describe('ausschlussGrund', () => {
  it('lässt Kunden mit Einwilligung, Mail und ohne Abmeldung zu', () => {
    expect(ausschlussGrund(ok)).toBeNull()
    expect(ausschlussGrund({ ...ok, is_active: null })).toBeNull()
  })
  it('ohne Einwilligung kein Versand', () => {
    expect(ausschlussGrund({ ...ok, newsletter_einwilligung_am: null })).toBe('keine_einwilligung')
  })
  it('Abmeldung geht vor allem anderen', () => {
    expect(ausschlussGrund({ ...ok, newsletter_abgemeldet_am: '2027-01-02T10:00:00Z' })).toBe('abgemeldet')
    expect(ausschlussGrund({ ...ok, newsletter_einwilligung_am: null, newsletter_abgemeldet_am: '2027-01-02T10:00:00Z' })).toBe('abgemeldet')
  })
  it('inaktiv und ungültige Mail', () => {
    expect(ausschlussGrund({ ...ok, is_active: false })).toBe('inaktiv')
    expect(ausschlussGrund({ ...ok, email: null })).toBe('keine_email')
    expect(ausschlussGrund({ ...ok, email: 'kein-at' })).toBe('keine_email')
    expect(ausschlussGrund({ ...ok, email: 'a b@c.de' })).toBe('keine_email')
  })
  it('zaehleAusschluesse', () => {
    expect(zaehleAusschluesse([ok, { ...ok, is_active: false }, { ...ok, newsletter_einwilligung_am: null }, { ...ok, newsletter_einwilligung_am: null }]))
      .toEqual({ keine_einwilligung: 2, abgemeldet: 0, keine_email: 0, inaktiv: 1 })
  })
})

describe('pruefeKampagne', () => {
  it('prüft Betreff und Text', () => {
    expect(pruefeKampagne({ betreff: 'ab', text: 'x'.repeat(20) }).ok).toBe(false)
    expect(pruefeKampagne({ betreff: 'Neuigkeiten', text: 'kurz' }).ok).toBe(false)
    expect(pruefeKampagne({ betreff: 'x'.repeat(151), text: 'x'.repeat(20) }).ok).toBe(false)
    expect(pruefeKampagne({ betreff: 'Neuigkeiten', text: 'x'.repeat(10001) }).ok).toBe(false)
    expect(pruefeKampagne(null).ok).toBe(false)
    expect(pruefeKampagne({ betreff: '  Neuigkeiten ', text: '  Hallo zusammen, das ist neu.  ' })).toEqual({ ok: true, betreff: 'Neuigkeiten', text: 'Hallo zusammen, das ist neu.' })
  })
})

describe('Mail-Text', () => {
  it('maskiert HTML und macht Absätze', () => {
    const h = textZuHtml('Hallo <b>Welt</b> & Co\nzweite Zeile\n\nNeuer Absatz')
    expect(h).toContain('&lt;b&gt;Welt&lt;/b&gt; &amp; Co<br>zweite Zeile')
    expect(h.match(/<p /g)?.length).toBe(2)
    expect(h).not.toContain('<b>')
  })
  it('Fußzeile enthält Abmeldelink und Anbieterangaben, maskiert die Firma', () => {
    const h = newsletterHtml({ text: 'Hallo zusammen', anbieter: ['Meier & Söhne', 'Hauptstr. 1, 48691 Vreden'], abmeldeUrl: 'https://x.de/abmelden?t=abc' })
    expect(h).toContain('href="https://x.de/abmelden?t=abc"')
    expect(h).toContain('Meier &amp; Söhne<br>Hauptstr. 1, 48691 Vreden')
    expect(h).toContain('von Meier &amp; Söhne')
  })
  it('ohne Firmendaten bleibt der Abmeldelink trotzdem drin', () => {
    const h = newsletterHtml({ text: 'Hallo zusammen', anbieter: [], abmeldeUrl: 'https://x.de/abmelden?t=abc' })
    expect(h).toContain('Hier abmelden')
    expect(h).toContain('dem Erhalt von Informationen zugestimmt haben')
    expect(h).not.toContain('Informationen von ')
  })
  it('anbieterZeilen lässt leere Angaben weg', () => {
    expect(anbieterZeilen({ company_name: ' Muster GmbH ', street: 'Weg 2', zip: '48691', city: 'Vreden', geschaeftsfuehrer: '', handelsregister: 'HRB 1', ust_id: null }))
      .toEqual(['Muster GmbH', 'Weg 2, 48691 Vreden', 'HRB 1'])
    expect(anbieterZeilen({})).toEqual([])
    expect(anbieterZeilen({ company_name: 'X', ust_id: 'DE1' })).toEqual(['X', 'USt-IdNr.: DE1'])
  })
  it('abmeldeUrl', () => {
    expect(abmeldeUrl('https://x.de/', 'a b')).toBe('https://x.de/abmelden?t=a%20b')
  })
  it('betreffSauber entfernt Zeilenumbrüche', () => {
    expect(betreffSauber('Hallo\r\nBcc: x@y.de')).toBe('Hallo Bcc: x@y.de')
  })
  it('istMail / istUuid', () => {
    expect(istMail('a@b.de')).toBe(true)
    expect(istMail('a@b')).toBe(false)
    expect(istMail(5)).toBe(false)
    expect(istUuid('7c44dead-83c3-4c2e-becb-dfcc4266a8ec')).toBe(true)
    expect(istUuid('x')).toBe(false)
  })
})
