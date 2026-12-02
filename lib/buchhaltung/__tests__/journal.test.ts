import { describe, it, expect } from 'vitest'
import { pruefeBuchung, stornoBuchung, istStorniert, saldenliste, summenProbe, euroZuCent, type Buchung, type Konto } from '@/lib/buchhaltung/journal'

const plan: Konto[] = [
  { nummer: '1200', name: 'Bank', art: 'bestand' },
  { nummer: '8400', name: 'Erlöse', art: 'ertrag' },
  { nummer: '4900', name: 'Sonstige Kosten', art: 'aufwand', aktiv: false },
]
const gut = { belegdatum: '2026-12-02', belegnummer: 'RE-1001', text: 'Zahlungseingang', positionen: [{ konto: '1200', seite: 'S' as const, betragCent: 11900 }, { konto: '8400', seite: 'H' as const, betragCent: 11900 }] }

describe('Buchungsjournal', () => {
  it('gültige Buchung geht durch', () => expect(pruefeBuchung(gut, plan)).toEqual({ ok: true }))
  it('Soll ≠ Haben wird abgelehnt', () => {
    const r = pruefeBuchung({ ...gut, positionen: [gut.positionen[0], { ...gut.positionen[1], betragCent: 11800 }] }, plan)
    expect(r.ok).toBe(false)
  })
  it('unbekanntes oder deaktiviertes Konto, fehlende Angaben, Beträge ≤ 0 und Kommabeträge werden abgelehnt', () => {
    expect(pruefeBuchung({ ...gut, positionen: [{ konto: '9999', seite: 'S', betragCent: 100 }, { konto: '8400', seite: 'H', betragCent: 100 }] }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, positionen: [{ konto: '4900', seite: 'S', betragCent: 100 }, { konto: '8400', seite: 'H', betragCent: 100 }] }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, belegnummer: ' ' }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, text: '' }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, belegdatum: '2026-02-30' }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, positionen: [{ konto: '1200', seite: 'S', betragCent: 0 }, { konto: '8400', seite: 'H', betragCent: 0 }] }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, positionen: [{ konto: '1200', seite: 'S', betragCent: 10.5 }, { konto: '8400', seite: 'H', betragCent: 10.5 }] }, plan).ok).toBe(false)
    expect(pruefeBuchung({ ...gut, positionen: [gut.positionen[0]] }, plan).ok).toBe(false)
  })
  it('festgeschriebener Zeitraum ist gesperrt', () => {
    expect(pruefeBuchung(gut, plan, '2026-12-31').ok).toBe(false)
    expect(pruefeBuchung(gut, plan, '2026-11-30').ok).toBe(true)
  })
  it('Cent-Rechnung ohne Gleitkommafehler', () => {
    expect(euroZuCent(19.99)).toBe(1999); expect(euroZuCent(0.1 + 0.2)).toBe(30); expect(euroZuCent(1.005)).toBe(101)
  })
  it('Storno dreht die Seiten, lässt das Original unverändert und hebt die Salden auf', () => {
    const orig: Buchung = { id: 'b1', ...gut }
    const st = stornoBuchung(orig, 'b2', '2026-12-03')
    expect(st.stornoVon).toBe('b1'); expect(st.positionen[0].seite).toBe('H'); expect(orig.positionen[0].seite).toBe('S')
    expect(pruefeBuchung(st, plan).ok).toBe(true)
    expect(istStorniert('b1', [orig, st])).toBe(true); expect(istStorniert('b1', [orig])).toBe(false)
    expect(saldenliste([orig, st], plan).every((s) => s.saldoCent === 0)).toBe(true)
  })
  it('Saldenliste: Soll − Haben je Konto, nach Nummer, mit Stichtag; Summenprobe stimmt', () => {
    const a: Buchung = { id: 'a', ...gut }
    const b: Buchung = { id: 'b', ...gut, belegdatum: '2026-12-10', positionen: [{ konto: '1200', seite: 'S', betragCent: 500 }, { konto: '8400', seite: 'H', betragCent: 500 }] }
    const s = saldenliste([a, b], plan)
    expect(s.map((x) => x.konto)).toEqual(['1200', '8400']); expect(s[0].saldoCent).toBe(12400); expect(s[1].saldoCent).toBe(-12400)
    expect(saldenliste([a, b], plan, '2026-12-05')[0].saldoCent).toBe(11900)
    expect(summenProbe([a, b]).ok).toBe(true)
  })
})
