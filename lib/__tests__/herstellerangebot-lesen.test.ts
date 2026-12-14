import { describe, expect, it } from 'vitest'
import { zeilenAusItems } from '@/lib/fremdangebot-lesen'
import { leseHerstellerangebot, zuVerkaufsPositionen } from '@/lib/herstellerangebot-lesen'
import { preisMitNachlass, pruefeVerkauf, verkaufSummen, bereinigeVerkaufPositionen } from '@/lib/materialverkauf'

// Text-Items (x, y, Text) wie pdf.js sie aus einem echten Herstellerangebot liefert (Tabellenbereich, Seite 1 und 2).
const item = (x: number, y: number, str: string) => ({ str, transform: [1, 0, 0, 1, x, y] })
const seite1 = [
  item(60, 296, 'Das'), item(60, 284, 'Dokuments.'),
  item(60, 212, 'Pos'), item(91, 212, 'Materialnummer / Bezeichnung'), item(373, 212, 'Menge'), item(411, 212, 'Preis in EUR Betrag in EUR'),
  item(60, 197, '10'), item(91, 197, '1043005 LE TOPIC-STUFEN-STEHLEITER 2X5'), item(91, 185, 'STUFEN'),
  item(383, 197, '1 ST'), item(437, 197, '273,58'), item(505, 197, '150,47'),
  item(91, 171, 'EAN: 4035209906101'), item(375, 171, 'Rabatt'), item(428, 171, '-45,00 %'),
  item(91, 156, 'Stat. Warennummer: 76169990'),
]
const seite2 = [
  item(481, 725, 'Seite 2 von 2'), item(466, 713, 'Belegnr. 20166362'),
  item(60, 685, 'Nettobetrag:'), item(505, 685, '150,47'),
  item(60, 670, 'Fracht abs.'), item(516, 670, '8,50'),
  item(60, 656, 'USt.'), item(367, 656, '19,00 %'), item(511, 656, '30,20'),
  item(60, 629, 'Endbetrag:'), item(505, 629, '189,17'),
  item(60, 591, 'Rabattkennzeichen:'),
]
const lesen = (a = seite1, b = seite2) => leseHerstellerangebot([zeilenAusItems(a), zeilenAusItems(b)])

const kopfSeite = [
  item(60, 400, 'Lieferzeit'), item(150, 400, 'ca. 5 AT, nach AE'),
  item(60, 388, 'Zahlungsbedingungen'), item(150, 388, 'Innerhalb 14 Tagen 3% Skonto'),
]
const fussSeite = [
  item(60, 500, 'Für das Entladen ist der Warenempfänger zuständig. Ein Stapler ist zur Entladung erforderlich.'),
  item(60, 480, 'Es gelten ausschließlich unsere AGB.'),
]

describe('Herstellerangebot lesen', () => {
  it('übernimmt Lieferzeit (Kürzel ausgeschrieben) und den Hinweis zur Entladung wörtlich', () => {
    const e = leseHerstellerangebot([zeilenAusItems(kopfSeite), zeilenAusItems(seite1), zeilenAusItems([...seite2, ...fussSeite])])
    expect(e.lieferzeit).toBe('ca. 5 Arbeitstage, nach Auftragseingang')
    expect(e.hinweise).toEqual(['Für das Entladen ist der Warenempfänger zuständig. Ein Stapler ist zur Entladung erforderlich.'])
    expect(e.positionen).toHaveLength(1)
  })
  it('ohne Lieferzeit und Hinweis bleibt beides leer', () => {
    const e = lesen()
    expect(e.lieferzeit).toBeNull(); expect(e.hinweise).toEqual([])
  })
  it('liest Position, Rabatt, Betrag, Fracht und prüft die Summen', () => {
    const e = lesen()
    expect(e.warnungen).toEqual([])
    expect(e.positionen).toEqual([{ pos: '10', materialnr: '1043005', bezeichnung: 'LE TOPIC-STUFEN-STEHLEITER 2X5 STUFEN', menge: 1, einheit: 'Stk.', listenpreis: 273.58, rabatt: 45, betrag: 150.47, zusatz: ['EAN: 4035209906101', 'Stat. Warennummer: 76169990'], unterpositionen: [] }])
    expect(e.nebenkosten).toEqual([{ bezeichnung: 'Fracht', betrag: 8.5 }])
    expect(e.nettoLaut).toBe(150.47)
    expect(e.endLaut).toBe(189.17)
  })
  it('meldet, wenn die Summe nicht passt', () => {
    const falsch = seite2.map((x) => (x.str === '150,47' ? { ...x, str: '160,47' } : x))
    expect(lesen(seite1, falsch).warnungen.some((w) => /Summe/.test(w))).toBe(true)
  })
  it('meldet, wenn Menge × Listenpreis nicht zum Betrag passt', () => {
    const falsch = seite1.map((x) => (x.str === '273,58' ? { ...x, str: '999,99' } : x))
    expect(lesen(falsch).warnungen.some((w) => /Menge × Listenpreis/.test(w))).toBe(true)
  })
  it('liest mehrere Positionen und Dezimalmengen, fügt Umlaut-Teile zusammen', () => {
    const mehr = [
      ...seite1.slice(0, 5),
      item(60, 197, '10'), item(91, 197, '1043005 LE TOPIC-STUFEN-STEHLEITER 2X5'), item(383, 197, '2 ST'), item(437, 197, '273,58'), item(505, 197, '301,00'),
      item(91, 171, 'EAN: 4035209906101'), item(375, 171, 'Rabatt'), item(428, 171, '-45,00 %'),
      item(60, 140, '20'), item(91, 140, '2999001 BELAG ALU GER'), item(160, 140, 'Ü'), item(168, 140, 'STBOHLE'), item(383, 140, '3,5 M'), item(437, 140, '40,00'), item(505, 140, '140,00'),
    ]
    const e = leseHerstellerangebot([zeilenAusItems(mehr)])
    expect(e.positionen.length).toBe(2)
    expect(e.positionen[0].menge).toBe(2)
    expect(e.positionen[1]).toMatchObject({ materialnr: '2999001', bezeichnung: 'BELAG ALU GERÜSTBOHLE', menge: 3.5, einheit: 'm', listenpreis: 40, rabatt: null, betrag: 140 })
  })
  it('ohne Positionstabelle: Warnung statt Raten', () => {
    const e = leseHerstellerangebot([zeilenAusItems([item(60, 700, 'Irgendein Text')])])
    expect(e.positionen).toEqual([])
    expect(e.warnungen.length).toBe(1)
  })
})

describe('Kundenpreis aus Listenpreis und Nachlass', () => {
  it('rechnet Einzelpreis, Verkaufspositionen ohne Lager und Summen', () => {
    expect(preisMitNachlass(273.58, 20)).toBe(218.86)
    expect(preisMitNachlass(100, 0)).toBe(100)
    const pos = zuVerkaufsPositionen(lesen(), 20)
    expect(pos).toHaveLength(2)
    expect(pos[0]).toMatchObject({ ohne_lager: true, inventory_id: '', sku: '1043005', listenpreis: 273.58, nachlass: 20, einzelpreis: 218.86, ek_betrag: 150.47 })
    expect(pos[0].beschreibung).toBe('EAN: 4035209906101\nStat. Warennummer: 76169990')
    expect(pos[0].hersteller_pos).toBe('10')
    expect(pos[1]).toMatchObject({ bezeichnung: 'Fracht', menge: 1, einzelpreis: 8.5 })
    const s = verkaufSummen(pos, 19)
    expect(s.nettoCent).toBe(21886 + 850)
    expect(pruefeVerkauf({ customer_name: 'X', lagerort_id: null, tax_rate: 19, positions: pos }, true)).toEqual([])
  })
  it('Bereinigung behält Felder, Lagerpositionen brauchen weiter Artikel und Lagerort', () => {
    const b = bereinigeVerkaufPositionen([{ ohne_lager: true, inventory_id: 'egal', sku: 'A', bezeichnung: 'B', einheit: 'Stk.', menge: 2.5, einzelpreis: '10,5', listenpreis: '20', nachlass: 105, ek_betrag: 5 }])
    expect(b[0]).toMatchObject({ ohne_lager: true, inventory_id: '', menge: 2.5, einzelpreis: 10.5, listenpreis: 20, ek_betrag: 5 })
    expect(b[0].nachlass).toBeUndefined()
    const lager = [{ inventory_id: 'x', sku: '', bezeichnung: 'B', einheit: 'Stk.', menge: 1, einzelpreis: 1 }]
    expect(pruefeVerkauf({ customer_name: 'X', lagerort_id: null, tax_rate: 19, positions: lager }, true).length).toBeGreaterThan(0)
    expect(pruefeVerkauf({ customer_name: 'X', lagerort_id: null, tax_rate: 19, positions: [] }, true)).toEqual(['Bitte mindestens ein Material hinzufügen.'])
  })
})

describe('Herstellerangebot lesen: Umlaute als eigene Textteile', () => {
  it('setzt den Hinweis zusammen, auch wenn die PDF Umlaute als eigene Teile liefert', () => {
    const geteilt = [
      item(60, 500, 'F'), item(66, 500, 'ü'), item(72, 500, 'r das Entladen ist der Warenempf'), item(200, 500, 'ä'),
      item(206, 500, 'nger zust'), item(240, 500, 'ä'), item(246, 500, 'ndig. Ein Stapler ist zur Entladung erforderlich.'),
    ]
    const e = leseHerstellerangebot([zeilenAusItems(kopfSeite), zeilenAusItems(seite1), zeilenAusItems([...seite2, ...geteilt])])
    expect(e.hinweise).toEqual(['Für das Entladen ist der Warenempfänger zuständig. Ein Stapler ist zur Entladung erforderlich.'])
  })
})

// Aufbau eines Herstellerangebots mit Hauptposition (Preis) und Unterpositionen (nur Menge), wie im echten Angebot (Layher, 2026-12)
describe('Unterpositionen', () => {
  const kopf = [item(60, 600, 'Pos'), item(91, 600, 'Materialnummer / Bezeichnung'), item(373, 600, 'Menge'), item(411, 600, 'Preis in EUR Betrag in EUR')]
  const s = [
    ...kopf,
    item(60, 585, '10'), item(91, 585, '1621102 SOLOTOWER SAFE-PLUS 1621102'), item(383, 585, '1 ST'), item(429, 585, '1.000,00'), item(497, 585, '580,00'),
    item(91, 573, 'SH=2M/AH=4M'),
    item(91, 561, 'EAN: 4035209451090'), item(375, 561, 'Rabatt'), item(428, 561, '-42,00 %'),
    item(91, 549, 'Stat. Warennummer: 76109090'),
    item(91, 537, 'Unterposition 000020 bis 000030 gehört zu dieser Position'),
    item(60, 525, '20'), item(91, 525, '1216113 FG'), item(383, 525, '2 ST'),
    item(91, 513, 'SOTO-SICHERHEITS-DOPPELGELÄNDER 1.13M'),
    item(91, 501, 'EAN: 4035209451007 Stat. Warennummer: 76109090'),
    item(60, 489, '30'), item(91, 489, '1240113 FG SO-TO BORDBRETTEINHEIT 1130'), item(383, 489, '1 ST'),
    item(91, 477, 'EAN: 4035209369197 Stat. Warennummer: 76109090'),
    item(60, 465, '40'), item(91, 465, '1406310 ZIFA P2'), item(383, 465, '1 ST'), item(429, 465, '200,00'), item(497, 465, '116,00'),
    item(91, 453, 'EAN: 4035209396735'), item(375, 453, 'Rabatt'), item(428, 453, '-42,00 %'),
  ]
  const fuss = [item(60, 685, 'Nettobetrag:'), item(505, 685, '696,00'), item(60, 670, 'Fracht abs.'), item(516, 670, '10,00'), item(60, 656, 'USt.'), item(367, 656, '19,00 %'), item(511, 656, '134,14'), item(60, 629, 'Endbetrag:'), item(505, 629, '840,14')]
  const e = leseHerstellerangebot([zeilenAusItems(s), zeilenAusItems(fuss)])

  it('Zeilen ohne Preis werden Unterpositionen der Hauptposition davor, keine Warnung, Summe stimmt', () => {
    expect(e.warnungen).toEqual([])
    expect(e.positionen.map((p) => [p.pos, p.unterpositionen.length])).toEqual([['10', 2], ['40', 0]])
    expect(e.positionen[0]).toMatchObject({ materialnr: '1621102', bezeichnung: 'SOLOTOWER SAFE-PLUS 1621102 SH=2M/AH=4M', betrag: 580, rabatt: 42 })
  })
  it('Unterposition mit Nummer, Bezeichnung (mehrzeilig, Umlaute), Menge und Zusatzzeilen', () => {
    expect(e.positionen[0].unterpositionen[0]).toEqual({ pos: '20', materialnr: '1216113', bezeichnung: 'FG SOTO-SICHERHEITS-DOPPELGELÄNDER 1.13M', menge: 2, einheit: 'Stk.', zusatz: ['EAN: 4035209451007 Stat. Warennummer: 76109090'] })
    expect(e.positionen[0].zusatz).toEqual(['EAN: 4035209451090', 'Stat. Warennummer: 76109090'])
  })
  it('im Verkaufsangebot bleiben Unterpositionen an der Position und zählen nicht in die Summe', () => {
    const pos = zuVerkaufsPositionen(e, 0, false)
    expect(pos[0].unterpositionen).toHaveLength(2)
    expect(pos[0].unterpositionen?.[1]).toMatchObject({ pos: '30', sku: '1240113', menge: 1 })
    const bereinigt = bereinigeVerkaufPositionen(pos)
    expect(bereinigt[0].unterpositionen).toHaveLength(2)
    expect(verkaufSummen(bereinigt, 19).nettoCent).toBe(Math.round(pos[0].einzelpreis * 100) + Math.round(pos[1].einzelpreis * 100))
  })
})
