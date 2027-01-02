import { describe, expect, it } from 'vitest'
import { aktuellesEnde, aufgabeTitel, darfArt, fristStand, kuendigungBis, plusMonate, pruefeVertrag, sortiereVertraege, vertragNummer } from '../vertraege'

const v = (o: Partial<Parameters<typeof fristStand>[0]> = {}) => ({ ende: '2027-12-31', verlaengerung_monate: null, kuendigungsfrist_tage: 90, status: 'aktiv', ...o })
const HEUTE = '2027-01-02'

describe('Monate und Verlängerung', () => {
  it('plusMonate mit Monatsende', () => {
    expect(plusMonate('2027-01-31', 1)).toBe('2027-02-28')
    expect(plusMonate('2027-12-15', 2)).toBe('2028-02-15')
    expect(plusMonate('2027-01-31', 12)).toBe('2028-01-31')
  })
  it('ohne Verlängerung bleibt das Ende', () => {
    expect(aktuellesEnde(v({ ende: '2026-06-30' }), HEUTE)).toBe('2026-06-30')
  })
  it('mit Verlängerung wird das Ende vom Anker aus weitergeschoben', () => {
    expect(aktuellesEnde(v({ ende: '2026-06-30', verlaengerung_monate: 12 }), HEUTE)).toBe('2027-06-30')
    expect(aktuellesEnde(v({ ende: '2026-12-31', verlaengerung_monate: 1 }), HEUTE)).toBe('2027-01-31')
    expect(aktuellesEnde(v({ ende: '2027-12-31', verlaengerung_monate: 12 }), HEUTE)).toBe('2027-12-31')
  })
  it('unbefristet hat kein Ende', () => {
    expect(aktuellesEnde(v({ ende: null }), HEUTE)).toBeNull()
    expect(kuendigungBis(v({ ende: null }), HEUTE)).toBeNull()
  })
})

describe('Fristen', () => {
  it('Kündigung bis = Ende minus Frist', () => {
    expect(kuendigungBis(v(), HEUTE)).toBe('2027-10-02')
  })
  it('Stände', () => {
    expect(fristStand(v(), HEUTE)).toBe('ok')
    expect(fristStand(v({ ende: '2027-04-01' }), HEUTE)).toBe('bald')
    expect(fristStand(v({ ende: '2027-02-15' }), HEUTE)).toBe('dringend')
    expect(fristStand(v({ ende: '2027-02-15', kuendigungsfrist_tage: 60 }), HEUTE)).toBe('frist_vorbei')
    expect(fristStand(v({ ende: '2026-06-30' }), HEUTE)).toBe('abgelaufen')
    expect(fristStand(v({ ende: null }), HEUTE)).toBe('unbefristet')
    expect(fristStand(v({ status: 'gekuendigt' }), HEUTE)).toBe('inaktiv')
  })
  it('Frist ohne Angabe zählt vom Ende', () => {
    expect(kuendigungBis(v({ kuendigungsfrist_tage: null }), HEUTE)).toBe('2027-12-31')
  })
  it('Sortierung: dringend vor ok, inaktiv zuletzt', () => {
    const l = [v({ status: 'beendet' }), v(), v({ ende: '2027-02-15' })]
    expect(sortiereVertraege(l, HEUTE).map((x) => fristStand(x, HEUTE))).toEqual(['dringend', 'ok', 'inaktiv'])
  })
})

describe('Eingabe', () => {
  const basis = { art: 'kunde', titel: 'Wartungsvertrag', kunde_id: '7c44dead-83c3-4c2e-becb-dfcc4266a8ec' }
  it('gültig', () => {
    const r = pruefeVertrag({ ...basis, ende: '2027-12-31', kuendigungsfrist_tage: '90', wert_eur: '1250.5' }, true)
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.werte.kuendigungsfrist_tage).toBe(90); expect(r.werte.wert_eur).toBe(1250.5); expect(r.werte.nachunternehmer_id).toBeNull() }
  })
  it('Pflichtfelder und Partner', () => {
    expect(pruefeVertrag({ titel: 'Abc' }, true).ok).toBe(false)
    expect(pruefeVertrag({ art: 'kunde', titel: 'ab' }, true).ok).toBe(false)
    expect(pruefeVertrag({ art: 'kunde', titel: 'Abc' }, true).ok).toBe(false)
    expect(pruefeVertrag({ art: 'lieferant', titel: 'Leasing' }, true).ok).toBe(false)
    expect(pruefeVertrag({ art: 'lieferant', titel: 'Leasing', partner_text: 'Autohaus' }, true).ok).toBe(true)
  })
  it('falsche Werte', () => {
    expect(pruefeVertrag({ ...basis, ende: '2027-02-30' }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, beginn: '2027-05-01', ende: '2027-04-01' }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, kuendigungsfrist_tage: -1 }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, kuendigungsfrist_tage: 1.5 }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, verlaengerung_monate: 0 }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, wert_eur: -5 }, true).ok).toBe(false)
    expect(pruefeVertrag({ ...basis, kunde_id: 'x' }, true).ok).toBe(false)
  })
  it('Änderung: nur übergebene Felder, leer ist ein Fehler', () => {
    expect(pruefeVertrag({}, false).ok).toBe(false)
    const r = pruefeVertrag({ status: 'gekuendigt', gekuendigt_am: '2027-01-02' }, false)
    expect(r.ok && r.werte).toEqual({ status: 'gekuendigt', gekuendigt_am: '2027-01-02' })
    expect(pruefeVertrag({ status: 'weg' }, false).ok).toBe(false)
  })
})

describe('Rechte, Nummer, Aufgabe', () => {
  it('Mitarbeiterverträge nur Admin', () => {
    expect(darfArt('admin', 'mitarbeiter')).toBe(true)
    expect(darfArt('disponent', 'mitarbeiter')).toBe(false)
    expect(darfArt('disponent', 'kunde')).toBe(true)
    expect(darfArt('bauleiter', 'kunde')).toBe(false)
  })
  it('Nummer und Aufgabentitel', () => {
    expect(vertragNummer(7)).toBe('V-0007')
    expect(aufgabeTitel('Leasing', '2027-02-15')).toBe('Vertrag prüfen oder kündigen: Leasing (Kündigung bis 15.02.2027)')
  })
})
