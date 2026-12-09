import { describe, expect, it } from 'vitest'
import { baueAlleFristen, gruppeVon } from '../alle-fristen'
import { FRIST_ART_LABEL } from '../fahrzeug-fristen'

describe('Alle Fristen', () => {
  it('Gruppen: überfällig, innerhalb eines Monats, später', () => {
    expect(gruppeVon(-1)).toBe('ueberfaellig'); expect(gruppeVon(0)).toBe('monat'); expect(gruppeVon(30)).toBe('monat'); expect(gruppeVon(31)).toBe('spaeter')
  })
  it('führt Prüfungen, Mitarbeiter-Papiere und Firmendokumente zusammen, sortiert nach Datum', () => {
    const l = baueAlleFristen({
      objekte: [{ id: 'a', kennzeichen: 'BOR-AB 1', bezeichnung: 'Pritsche', kategorie: 'fahrzeug', aktiv: true }, { id: 'b', kennzeichen: 'alt', bezeichnung: '', aktiv: false }],
      fristen: [{ id: 'f1', fahrzeug_id: 'a', art: 'hu', bezeichnung: '', faellig_am: '2027-01-10' }, { id: 'f2', fahrzeug_id: 'a', art: 'sp', bezeichnung: '', faellig_am: '2026-12-01' }, { id: 'f3', fahrzeug_id: 'b', art: 'hu', bezeichnung: '', faellig_am: '2026-12-02' }],
      fristArtLabel: FRIST_ART_LABEL,
      maDokumente: [{ id: 'd1', bezeichnung: 'Staplerschein', gueltig_bis: '2026-12-20', mitarbeiter: 'Max Muster' }, { id: 'd2', bezeichnung: 'ohne Ablauf', gueltig_bis: null }],
      stammFristen: [{ schluessel: 'ausweis:1', mitarbeiter: 'Eva Beispiel', was: 'Personalausweis', gueltig_bis: '2027-06-01' }],
      firmenDokumente: [{ id: 'x', bezeichnung: 'Haftpflicht', gueltig_bis: '2026-12-31' }],
    }, '2026-12-09')
    expect(l.map((e) => e.was)).toEqual(['Sicherheitsprüfung (SP)', 'Staplerschein', 'Haftpflicht', 'Hauptuntersuchung (TÜV)', 'Personalausweis'])
    expect(l[0]).toMatchObject({ gruppe: 'ueberfaellig', tage: -8, bereich: 'Fahrzeuge', wer: 'BOR-AB 1 (Pritsche)' })
    expect(l[1]).toMatchObject({ gruppe: 'monat', bereich: 'Mitarbeiter-Papiere' })
    expect(l[4].gruppe).toBe('spaeter')
  })
})
