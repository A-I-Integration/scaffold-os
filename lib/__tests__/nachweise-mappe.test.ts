import { describe, it, expect } from 'vitest'
import { nachweisStatus, versendbar, vorauswahl, mappeZuGross, MAX_MAPPE_BYTES } from '../nachweise-mappe'

const d = (id: string, kategorie: string, gueltig_bis: string | null, file_name: string | null = 'a.pdf') => ({ id, kategorie, bezeichnung: id, gueltig_bis, file_name })
const heute = '2026-12-08'

describe('Nachweise für Ausschreibungen', () => {
  it('Status: ohne Datei, abgelaufen, läuft vor Abgabe ab, ok', () => {
    expect(nachweisStatus(d('1', 'soka', null, null), heute)).toBe('ohne_datei')
    expect(nachweisStatus(d('1', 'soka', '2026-12-01'), heute)).toBe('abgelaufen')
    expect(nachweisStatus(d('1', 'soka', '2026-12-20'), heute, '2026-12-31')).toBe('laeuft_vor_abgabe_ab')
    expect(nachweisStatus(d('1', 'soka', '2026-12-20'), heute)).toBe('ok')
    expect(nachweisStatus(d('1', 'soka', null), heute, '2026-12-31')).toBe('ok')
    expect(nachweisStatus(d('1', 'soka', '2026-12-31'), heute, '2026-12-31')).toBe('ok')
  })
  it('abgelaufen und ohne Datei sind nie versendbar', () => {
    expect(versendbar('abgelaufen')).toBe(false)
    expect(versendbar('ohne_datei')).toBe(false)
    expect(versendbar('ok')).toBe(true)
    expect(versendbar('laeuft_vor_abgabe_ab')).toBe(true)
  })
  it('Vorauswahl: je Kategorie der Nachweis mit dem spätesten Ablauf; abgelaufene und zu früh ablaufende nicht', () => {
    const docs = [
      d('alt', 'freistellung', '2026-12-20'), d('neu', 'freistellung', '2027-06-01'), d('weg', 'freistellung', '2026-01-01'),
      d('hr', 'handelsregister', null), d('soka-kurz', 'soka', '2026-12-15'),
    ]
    expect(vorauswahl(docs, heute, '2026-12-31').sort()).toEqual(['hr', 'neu'])
  })
  it('Vorauswahl nimmt bei Krankenkassen alle gültigen Bescheinigungen mit; Erlaubnis Luxemburg und Sonstiges nie', () => {
    const docs = [d('k1', 'krankenkasse', '2027-01-01'), d('k2', 'krankenkasse', '2027-02-01'), d('k3', 'krankenkasse', '2026-01-01'), d('lux', 'erlaubnis_luxemburg', null), d('s', 'sonstiges', null)]
    expect(vorauswahl(docs, heute).sort()).toEqual(['k1', 'k2'])
  })
  it('Größenprüfung', () => {
    expect(mappeZuGross([MAX_MAPPE_BYTES])).toBe(false)
    expect(mappeZuGross([MAX_MAPPE_BYTES, 1])).toBe(true)
  })
})
