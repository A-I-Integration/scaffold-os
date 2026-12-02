import { describe, it, expect } from 'vitest'
import { pruefeMakerBeschreibung } from '@/lib/geruest/maker-text'
import { makerVorlage, pruefeMakerEingabe, type MakerEingabe } from '@/lib/geruest/maker'

const start: MakerEingabe = { systemId: 'mj-uniconnect', form: 'eckig', waende: makerVorlage('rechteck'), hoeheM: 6, breiteM: 0.73, treppe: true }

describe('Maker-Beschreibung', () => {
  it('Haus mit zwei Maßen → Rechteck mit vier Seiten, Rest bleibt', () => {
    const r = pruefeMakerBeschreibung({ rechteck: { laenge_m: 12, breite_m: 8 }, hoehe_m: 9 }, start)
    expect(r.ok).toBe(true); if (!r.ok) return
    expect(r.eingabe.waende.map((w) => w.laengeM)).toEqual([12, 8, 12, 8])
    expect(r.eingabe.hoeheM).toBe(9); expect(r.eingabe.systemId).toBe('mj-uniconnect'); expect(r.eingabe.treppe).toBe(true)
    expect(pruefeMakerEingabe(r.eingabe)).toEqual([])
  })
  it('Treppe aus, nichts anderes angefasst', () => {
    const r = pruefeMakerBeschreibung({ treppe: false }, start)
    expect(r.ok && r.eingabe.treppe === false && r.eingabe.waende.length === 4).toBe(true)
  })
  it('unbekanntes System und unpassende Breite werden abgelehnt', () => {
    expect(pruefeMakerBeschreibung({ system_id: 'gibt-es-nicht' }, start).ok).toBe(false)
    expect(pruefeMakerBeschreibung({ breite_m: 5 }, start).ok).toBe(false)
  })
  it('Höhe außerhalb der Grenzen und unplausible Längen werden abgelehnt', () => {
    expect(pruefeMakerBeschreibung({ hoehe_m: 200 }, start).ok).toBe(false)
    expect(pruefeMakerBeschreibung({ rechteck: { laenge_m: 500, breite_m: 8 } }, start).ok).toBe(false)
  })
  it('nicht schließender Grundriss wird abgelehnt', () => {
    const r = pruefeMakerBeschreibung({ seiten: [{ laenge_m: 10 }, { laenge_m: 8 }, { laenge_m: 9 }, { laenge_m: 8 }] }, start)
    expect(r.ok).toBe(false)
  })
  it('mehrere Grundformen oder nichts Verwertbares → klare Ablehnung; Rückfrage der KI wird weitergereicht', () => {
    expect(pruefeMakerBeschreibung({ rechteck: { laenge_m: 10, breite_m: 8 }, rund: { durchmesser_m: 10 } }, start).ok).toBe(false)
    expect(pruefeMakerBeschreibung({}, start).ok).toBe(false)
    const f = pruefeMakerBeschreibung({ frage: 'Wie hoch soll das Gerüst werden?' }, start)
    expect(!f.ok && f.grund).toBe('Wie hoch soll das Gerüst werden?')
  })
  it('rund mit Durchmesser', () => {
    const r = pruefeMakerBeschreibung({ rund: { durchmesser_m: 10, kanten: null } }, start)
    expect(r.ok && r.eingabe.form === 'rund' && r.eingabe.rund?.durchmesserM === 10).toBe(true)
  })
})
