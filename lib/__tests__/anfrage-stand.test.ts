import { describe, it, expect } from 'vitest'
import { anfrageStandAusData, anfrageStandText, anzeigeNameVon, baueAnfrageStand } from '@/lib/anfrage-stand'

describe('Bearbeitungsstand der Anfrage', () => {
  it('baut den Eintrag mit Person und Zeit', () => {
    const r = baueAnfrageStand('in_bearbeitung', ' Petra Spanier ', '2026-12-18T14:50:00.000Z')
    expect(r).toEqual({ ok: true, wert: { stand: 'in_bearbeitung', von: 'Petra Spanier', am: '2026-12-18T14:50:00.000Z' } })
  })
  it('lehnt unbekannte Stände, fehlende Person und ungültige Zeit ab', () => {
    expect(baueAnfrageStand('beauftragt', 'A', '2026-12-18T14:50:00.000Z').ok).toBe(false)
    expect(baueAnfrageStand('eingegangen', ' ', '2026-12-18T14:50:00.000Z').ok).toBe(false)
    expect(baueAnfrageStand('eingegangen', 'A', 'gestern').ok).toBe(false)
  })
  it('Anzeigename: voller Name, sonst Teil der E-Mail', () => {
    expect(anzeigeNameVon('Petra  Spanier', 'p@x.de')).toBe('Petra Spanier')
    expect(anzeigeNameVon('', 'petra@spanier-bichler.de')).toBe('petra')
    expect(anzeigeNameVon(null, null)).toBe('Unbekannt')
  })
  it('liest den Stand aus data und ignoriert Unbekanntes', () => {
    expect(anfrageStandAusData({ anfrageStand: { stand: 'angebot_versendet', von: 'A', am: 'x' } })).toEqual({ stand: 'angebot_versendet', von: 'A', am: 'x' })
    expect(anfrageStandAusData({ anfrageStand: { stand: 'quatsch' } })).toBeNull()
    expect(anfrageStandAusData(null)).toBeNull()
  })
  it('Text nennt die Person, wenn bekannt', () => {
    expect(anfrageStandText({ stand: 'in_bearbeitung', von: 'Petra', am: '' })).toBe('Anfrage in Bearbeitung · Petra')
    expect(anfrageStandText({ stand: 'eingegangen', von: '', am: '' })).toBe('Anfrage eingegangen')
  })
})
