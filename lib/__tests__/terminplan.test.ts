import { describe, it, expect } from 'vitest'
import { zeitAusText, darfAendern, istLaufendeBaustelle, pruefeTermin, sichtbar, tageVon, zeitText } from '@/lib/terminplan'

const ME = '11111111-1111-4111-8111-111111111111', ANDERER = '22222222-2222-4222-8222-222222222222', DRITTER = '33333333-3333-4333-8333-333333333333'

describe('Sichtbarkeit und Rechte', () => {
  const t = { erstellt_von: ANDERER, teilnehmer: [DRITTER] }
  it('Büro sieht alles, andere nur Eigenes oder als Teilnehmer', () => {
    expect(sichtbar(t, ME, 'admin')).toBe(true); expect(sichtbar(t, ME, 'disponent')).toBe(true)
    expect(sichtbar(t, ME, 'bauleiter')).toBe(false); expect(sichtbar(t, ME, 'mitarbeiter')).toBe(false)
    expect(sichtbar(t, DRITTER, 'mitarbeiter')).toBe(true); expect(sichtbar(t, ANDERER, 'lager')).toBe(true)
  })
  it('ändern: Ersteller und Büro', () => {
    expect(darfAendern(t, ANDERER, 'mitarbeiter')).toBe(true); expect(darfAendern(t, ME, 'admin')).toBe(true)
    expect(darfAendern(t, DRITTER, 'mitarbeiter')).toBe(false); expect(darfAendern(t, ME, undefined)).toBe(false)
  })
})

describe('Termin prüfen', () => {
  const basis = { titel: 'Besprechung', von: '2027-02-10' }
  it('einfacher Termin: ganztägig, Ende = Beginn, persönlich', () => {
    const r = pruefeTermin(basis, 'mitarbeiter', ME)
    expect(r.ok && r.wert).toMatchObject({ titel: 'Besprechung', von: '2027-02-10', bis: '2027-02-10', ganztaegig: true, art: 'persoenlich', teilnehmer: [] })
  })
  it('Pflichtangaben und Datumsfehler', () => {
    expect(pruefeTermin({ ...basis, titel: '  ' }, 'admin', ME)).toMatchObject({ ok: false })
    expect(pruefeTermin({ titel: 'x', von: '2027-02-30' }, 'admin', ME)).toMatchObject({ ok: false })
    expect(pruefeTermin({ ...basis, bis: '2027-02-09' }, 'admin', ME)).toMatchObject({ ok: false, fehler: expect.stringMatching(/vor dem Beginn/) })
  })
  it('Zeiten: Beginn nötig, Ende nach Beginn', () => {
    expect(pruefeTermin({ ...basis, ganztaegig: false }, 'admin', ME)).toMatchObject({ ok: false })
    expect(pruefeTermin({ ...basis, ganztaegig: false, von_zeit: '10:00', bis_zeit: '09:00' }, 'admin', ME)).toMatchObject({ ok: false })
    const r = pruefeTermin({ ...basis, ganztaegig: false, von_zeit: '09:00', bis_zeit: '10:30' }, 'admin', ME)
    expect(r.ok && zeitText(r.wert)).toBe('09:00–10:30')
    expect(pruefeTermin({ ...basis, ganztaegig: false, von_zeit: '25:00' }, 'admin', ME)).toMatchObject({ ok: false })
  })
  it('betrieblich nur für Büro; Teilnehmer bereinigt', () => {
    expect(pruefeTermin({ ...basis, art: 'betrieblich' }, 'mitarbeiter', ME)).toMatchObject({ ok: false })
    const r = pruefeTermin({ ...basis, art: 'betrieblich', teilnehmer: [ANDERER, ANDERER, ME, 'kaputt', DRITTER] }, 'disponent', ME)
    expect(r.ok && r.wert.teilnehmer).toEqual([ANDERER, DRITTER])
    const p = pruefeTermin({ ...basis, art: 'persoenlich', teilnehmer: [ANDERER] }, 'mitarbeiter', ME)
    expect(p.ok && p.wert.teilnehmer).toEqual([ANDERER])
  })
  it('Baustelle muss eine UUID sein', () => {
    expect(pruefeTermin({ ...basis, project_id: 'abc' }, 'admin', ME)).toMatchObject({ ok: false })
    expect(pruefeTermin({ ...basis, project_id: ANDERER }, 'admin', ME)).toMatchObject({ ok: true })
  })
})

describe('Hilfen', () => {
  it('Tage eines mehrtägigen Termins', () => { expect(tageVon({ von: '2027-02-27', bis: '2027-03-02' })).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']) })
  it('laufende Baustelle = beauftragt bis Abbau, nicht beendet', () => {
    expect(istLaufendeBaustelle({ dispo_phase: 'beauftragt' })).toBe(true)
    expect(istLaufendeBaustelle({ dispo_phase: 'standzeit', status: 'active' })).toBe(true)
    expect(istLaufendeBaustelle({ dispo_phase: 'angebot' })).toBe(false)
    expect(istLaufendeBaustelle({ dispo_phase: 'abgeschlossen' })).toBe(false)
    expect(istLaufendeBaustelle({ dispo_phase: 'standzeit', status: 'completed' })).toBe(false)
  })
})

describe('Zeit aus Text (Fahrzeugtermine)', () => {
  it('erkennt Uhrzeiten', () => {
    expect(zeitAusText('09:30')).toEqual({ von: '09:30', bis: null })
    expect(zeitAusText('9.30 Uhr')).toEqual({ von: '09:30', bis: null })
    expect(zeitAusText('8:00 – 10:15')).toEqual({ von: '08:00', bis: '10:15' })
    expect(zeitAusText('vormittags')).toBeNull(); expect(zeitAusText('25:00')).toBeNull(); expect(zeitAusText(null)).toBeNull()
  })
})
