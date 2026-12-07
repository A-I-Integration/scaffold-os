import { describe, it, expect } from 'vitest'
import { dachAusPlan } from '../dach-aus-plan'

describe('Dach eines eingelesenen Gebäudes', () => {
  it('Satteldach mit Traufe 6,00 und First 9,40: Dachhöhe 3,40 – die drei Werte passen zusammen', () => {
    expect(dachAusPlan(6, 9.4, 'satteldach')).toEqual({ eavesHeightM: 6, heightM: 9.4, roofHeightM: 3.4, roofForm: 'satteldach' })
  })
  it('First aus der Ansicht, Dachform nicht genannt: Satteldach als Vorschlag', () => {
    expect(dachAusPlan(5.5, 8.2, undefined)).toEqual({ eavesHeightM: 5.5, heightM: 8.2, roofHeightM: 2.7, roofForm: 'satteldach' })
  })
  it('Flachdach: Höhe = Traufe, Dachhöhe 0, auch wenn eine Attika etwas höher reicht', () => {
    expect(dachAusPlan(6, null, 'flachdach')).toEqual({ eavesHeightM: 6, heightM: 6, roofHeightM: 0, roofForm: 'flachdach' })
    expect(dachAusPlan(6, 6.4, 'flachdach')).toEqual({ eavesHeightM: 6, heightM: 6, roofHeightM: 0, roofForm: 'flachdach' })
  })
  it('kein First und keine Dachform: nur die Höhe, die Dachform bleibt unberührt', () => {
    expect(dachAusPlan(6, null, undefined)).toEqual({ eavesHeightM: 6, heightM: 6, roofHeightM: 0 })
    expect(dachAusPlan(6, 6.1, undefined)).toEqual({ eavesHeightM: 6, heightM: 6.1, roofHeightM: 0 })
  })
  it('geneigte Form genannt, aber kein First: Form bleibt, Dachhöhe 0 zum Ergänzen', () => {
    expect(dachAusPlan(6, null, 'walmdach')).toEqual({ eavesHeightM: 6, heightM: 6, roofHeightM: 0, roofForm: 'walmdach' })
  })
})
