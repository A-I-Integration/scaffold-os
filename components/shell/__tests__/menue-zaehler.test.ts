import { describe, it, expect } from 'vitest'
import { ZAEHLER_QUELLEN, quellenFuer, zahlAusAntwort, freigabenAusAntwort, ampelAusAntwort } from '../menue-zaehler'
import { NAV_GRUPPEN, type Rolle } from '../nav-config'

const eintraege = NAV_GRUPPEN.flatMap((g) => g.eintraege)
const quelle = (href: string) => ZAEHLER_QUELLEN.find((q) => q.href === href)!

describe('Hinweiszahlen im Menü', () => {
  it('jede Zahl hängt an einem vorhandenen Menüpunkt, und niemand fragt etwas ab, dessen Menüpunkt er nicht sieht', () => {
    for (const q of ZAEHLER_QUELLEN) {
      const e = eintraege.find((x) => x.href === q.href)
      expect(e, q.href).toBeTruthy()
      for (const r of q.rollen) expect(!e!.roles || e!.roles.includes(r), `${q.href}: ${r}`).toBe(true)
    }
    expect(new Set(ZAEHLER_QUELLEN.map((q) => q.href)).size).toBe(ZAEHLER_QUELLEN.length)
  })

  it('Lager und Mitarbeiter fragen nur die eigenen Aufgaben ab, Bauleitung dazu die Genehmigungen, das Büro alles', () => {
    const h = (r: Rolle) => quellenFuer(r).map((q) => q.href)
    expect(h('lager')).toEqual(['/terminplan', '/aufgaben'])
    expect(h('mitarbeiter')).toEqual(['/terminplan', '/aufgaben'])
    expect(h('bauleiter')).toEqual(['/terminplan', '/aufgaben', '/genehmigungen'])
    expect(h('admin')).toEqual(['/externe-anfragen', '/anfragen-angebote', '/terminplan', '/aufgaben', '/regiebericht', '/genehmigungen', '/monatsabrechnung'])
    expect(h('disponent')).toEqual(h('admin'))
  })

  it('liest die Zahl aus der Antwort der Schnittstelle', () => {
    expect(zahlAusAntwort(quelle('/externe-anfragen'), { success: true, neu: 3, fehlerMail: 1 })).toBe(3)
    expect(zahlAusAntwort(quelle('/aufgaben'), { success: true, ampel: { rot: 1, orange: 1, gruen: 5 } })).toBe(2)
    expect(zahlAusAntwort(quelle('/anfragen-angebote'), { success: true, neu: 4, anfragen: 2 })).toBe(4)
    expect(zahlAusAntwort(quelle('/anfragen-angebote'), { success: false })).toBe(0)
    expect(ampelAusAntwort(quelle('/aufgaben'), { success: true, ampel: { rot: 1, orange: 2, gruen: 5 } })).toEqual({ rot: 1, orange: 2, gruen: 5 })
    expect(ampelAusAntwort(quelle('/aufgaben'), { success: false })).toEqual({ rot: 0, orange: 0, gruen: 0 })
    expect(zahlAusAntwort(quelle('/regiebericht'), { success: true, offen: 4 })).toBe(4)
    expect(zahlAusAntwort(quelle('/genehmigungen'), { success: true, genehmigungen: [{}] })).toBe(1)
    expect(zahlAusAntwort(quelle('/monatsabrechnung'), { success: true, ohneRechnung: 7 })).toBe(7)
  })

  it('Fehler, fehlende Berechtigung oder unklare Antwort ergeben 0 – nie eine geschätzte Zahl', () => {
    for (const q of ZAEHLER_QUELLEN) {
      for (const j of [null, undefined, 'x', {}, { success: false, error: 'Keine Berechtigung.' }, { success: true }, { success: true, neu: -2, offen: 'viele', ohneRechnung: NaN, aufgaben: 'x', ampel: 'x', genehmigungen: null }]) {
        expect(zahlAusAntwort(q, j), `${q.href} ${JSON.stringify(j)}`).toBe(0)
      }
    }
  })

  it('Hinweistexte in Einzahl und Mehrzahl', () => {
    expect(quelle('/aufgaben').text(1)).toBe('1 Aufgabe überfällig')
    expect(quelle('/regiebericht').text(2)).toBe('2 Regieberichte noch nicht in einer Rechnung')
    expect(quelle('/genehmigungen').text(1)).toBe('1 Genehmigung läuft bald ab oder ist abgelaufen')
    expect(quelle('/monatsabrechnung').text(3)).toBe('3 Baustellen mit gestelltem Gerüst und noch ohne Rechnung')
  })

  it('Cockpit-Freigabe kommt nur aus einer gültigen Antwort der Monatsabrechnung', () => {
    const m = quelle('/monatsabrechnung')
    expect(freigabenAusAntwort(m, { success: true, ohneRechnung: 0, cockpit: true })).toEqual(['cockpit'])
    for (const j of [null, {}, { success: true }, { success: true, cockpit: false }, { success: true, cockpit: 'ja' }, { success: false, cockpit: true }]) expect(freigabenAusAntwort(m, j)).toEqual([])
    expect(freigabenAusAntwort(quelle('/aufgaben'), { success: true, cockpit: true })).toEqual([])
  })

  it('die schwere Abfrage (Monatsabrechnung) läuft selten und nicht bei jedem Seitenwechsel', () => {
    const m = quelle('/monatsabrechnung')
    expect(m.beiSeitenwechsel).toBe(false)
    expect(m.minuten).toBeGreaterThanOrEqual(30)
  })
})
