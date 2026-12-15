import { describe, it, expect } from 'vitest'
import { projektAblauf } from '@/lib/projektablauf'

const basis = { projektId: 'p1', heute: '2026-12-11' }
const mitKunde = { step1: { name: 'HS Hallensysteme', adresse: 'Gusterather Str. 5, Pluwig' } }
const mitMassen = { ...mitKunde, step2: { laenge: '20', hoehe: '8' } }

describe('Projektablauf: Anfrage → Aufmaß → Angebot → Auftrag → Aufbau → Abrechnung', () => {
  it('leeres Projekt: nächster Schritt ist die Anfrage', () => {
    const a = projektAblauf({ ...basis, data: {} })
    expect(a.schritte.map((s) => s.name)).toEqual(['Anfrage', 'Aufmaß', 'Angebot', 'Auftrag', 'Aufbau', 'Abrechnung'])
    expect(a.naechster?.nr).toBe(1)
    expect(a.aktionen[0]).toMatchObject({ art: 'link', href: '/aufmass/schritt1?id=p1' })
  })
  it('Kunde eingetragen, keine Maße: Aufmaß ist dran, mit dem Weg ohne Aufmaß (1 psch.)', () => {
    const a = projektAblauf({ ...basis, data: mitKunde })
    expect(a.naechster?.nr).toBe(2)
    expect(a.aktionen.map((x) => x.art === 'link' && x.href)).toEqual(['#cockpit-aufmass', '/freies-angebot/neu?projekt=p1'])
  })
  it('Maße erfasst, Angebot nur erstellt: Angebot ist noch offen', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'erstellt' } })
    expect(a.naechster?.nr).toBe(3)
    expect(a.schritte[2].stand).toBe('Angebot erstellt, noch nicht versendet')
  })
  it('Angebot versendet: es fehlt die Zusage des Kunden', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'versendet' } })
    expect(a.naechster?.nr).toBe(4)
    expect(a.schritte[3].stand).toBe('Wartet auf die Zusage des Kunden')
  })
  it('Angebot von Hand als versendet eingetragen: Schritt 3 nennt das Datum', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'versendet', angebotVersand: { am: '2026-12-10', weg: 'Kundenportal' } } })
    expect(a.schritte[2].stand).toBe('Angebot versendet am 10.12.2026')
  })
  it('Angebot erstellt und berechnet: der Ablauf bietet „als versendet eintragen“ im Angebotsblock an', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, kiResult: { totalAreaM2: 10, suggestedPrice: 100 }, angebotsStatus: 'erstellt' } })
    expect(a.aktionen.some((x) => x.art === 'link' && x.href === '#cockpit-angebot' && /versendet eintragen/.test(x.text))).toBe(true)
  })
  it('ein versendetes freies Angebot ersetzt Aufmaß und Angebot (Pauschalauftrag)', () => {
    const a = projektAblauf({ ...basis, data: mitKunde, freiesAngebot: { id: 'a1', nummer: '2026-12-001', status: 'versendet' } })
    expect(a.schritte.slice(0, 3).every((s) => s.fertig)).toBe(true)
    expect(a.schritte[1].stand).toBe('Ohne Aufmaß: freies Angebot')
    expect(a.naechster?.nr).toBe(4)
    expect(a.links[2]).toBe('/freies-angebot/a1')
  })
  it('Auftrag erteilt (Phase der Disposition): Aufbau ist dran', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'versendet' }, dispoPhase: 'beauftragt' })
    expect(a.schritte[3].fertig).toBe(true)
    expect(a.naechster?.nr).toBe(5)
  })
  it('ein Vorhaltebeginn in der Zukunft heißt noch nicht aufgebaut, ab dem Tag schon', () => {
    const daten = (beginn: string) => ({ ...mitMassen, angebotsStatus: 'angenommen', vorhaltung: { aktiv: true, beginn, freiTage: 28, intervall: 'woche' } })
    expect(projektAblauf({ ...basis, data: daten('2026-12-20') }).naechster?.nr).toBe(5)
    const steht = projektAblauf({ ...basis, data: daten('2026-12-01'), customerId: 'k1', rechnungen: 1 })
    expect(steht.naechster?.nr).toBe(6)
    expect(steht.schritte[5].stand).toBe('1 Rechnung erstellt')
    // Abrechnung bleibt im Projekt; die Kundenseite ist der zweite Weg
    expect(steht.aktionen[0]).toMatchObject({ href: '#cockpit-abrechnung' })
    expect(steht.aktionen[1]).toMatchObject({ href: '/kunden/k1?baustelle=p1&tab=rechnungen' })
    expect(steht.links[5]).toBe('#cockpit-abrechnung')
    // ohne Kunden führt der Schritt nie auf die Gesamtliste aller Rechnungen
    const ohneKunde = projektAblauf({ ...basis, data: daten('2026-12-01'), rechnungen: 0 })
    expect(ohneKunde.aktionen).toHaveLength(1)
    expect(ohneKunde.aktionen[0]).toMatchObject({ href: '#cockpit-abrechnung' })
  })
  it('Angebot berechnet: Schritt 3 führt in den Block „Angebot“ im Projekt, ohne Berechnung nach Schritt 6', () => {
    const mit = projektAblauf({ ...basis, data: { ...mitMassen, kiResult: { totalAreaM2: 120, suggestedPrice: 1000 } } })
    expect(mit.naechster?.nr).toBe(3)
    expect(mit.aktionen[0]).toMatchObject({ href: '#cockpit-angebot', text: 'Zum Angebot' })
    expect(mit.links[2]).toBe('#cockpit-angebot')
    const ohne = projektAblauf({ ...basis, data: mitMassen })
    expect(ohne.aktionen[0]).toMatchObject({ href: '/aufmass/schritt6?id=p1', text: 'Angebot berechnen' })
  })
  it('Angebot versendet: die Annahme läuft im Block „Angebot“ des Projekts', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, kiResult: { totalAreaM2: 120, suggestedPrice: 1000 }, angebotsStatus: 'versendet' } })
    expect(a.naechster?.nr).toBe(4)
    expect(a.aktionen[0]).toMatchObject({ href: '#cockpit-angebot', text: 'Kunde hat angenommen: Auftrag im Angebot erteilen' })
  })
  it('abgerechnet: alles erledigt', () => {
    const a = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'angenommen' }, dispoPhase: 'abgerechnet' })
    expect(a.naechster).toBeNull()
  })
  it('beschädigte Daten führen nie zu einem Fehler', () => {
    expect(projektAblauf({ ...basis, data: 'kaputt' }).naechster?.nr).toBe(1)
    expect(projektAblauf({ ...basis, data: null }).schritte).toHaveLength(6)
  })
})

describe('Projektablauf: Aufmaß als Positionsliste', () => {
  const kunde = { step1: { name: 'Kunde', adresse: 'Weg 1' } }
  it('eine vollständige Positionsliste erledigt das Aufmaß und führt zum Angebot daraus', () => {
    const a = projektAblauf({ projektId: 'p1', heute: '2026-12-11', data: { ...kunde, schnellaufmass: { zeilen: [{ text: 'Fassadengerüst', art: 'flaeche', laenge: 20, hoehe: 8 }] } } })
    expect(a.schritte[1]).toMatchObject({ fertig: true, stand: '1 Position erfasst' })
    expect(a.naechster?.nr).toBe(3)
    expect(a.aktionen[0]).toMatchObject({ text: 'Angebot aus der Positionsliste erstellen', href: '#cockpit-aufmass' })
  })
  it('eine Zeile ohne Maß lässt das Aufmaß offen', () => {
    const a = projektAblauf({ projektId: 'p1', heute: '2026-12-11', data: { ...kunde, schnellaufmass: { zeilen: [{ text: 'Fassadengerüst', art: 'flaeche', laenge: 20 }] } } })
    expect(a.schritte[1]).toMatchObject({ fertig: false, stand: 'Positionsliste unvollständig' })
  })
})

describe('Projektablauf: Auftrag, Auftragsbestätigung und Materialliste', () => {
  const kunde = { step1: { name: 'Kunde', adresse: 'Weg 1' } }
  const b = { projektId: 'p1', heute: '2026-12-11' }
  it('freies Angebot versendet: der Knopf erteilt den Auftrag', () => {
    const a = projektAblauf({ ...b, data: kunde, freiesAngebot: { id: 'a1', status: 'versendet' } })
    expect(a.aktionen[0].art).toBe('beauftragen')
  })
  it('Angebot aus dem Aufmaß versendet: die Annahme wird im Angebot gesetzt', () => {
    const a = projektAblauf({ ...b, data: { ...kunde, step2: { laenge: 10, hoehe: 5 }, angebotsStatus: 'versendet' } })
    expect(a.aktionen).toHaveLength(1)
    expect(a.aktionen[0]).toMatchObject({ art: 'link', href: '/aufmass/schritt6?id=p1' })
  })
  it('nach der Annahme: erst die Auftragsbestätigung, dann Material und Disposition', () => {
    const a = projektAblauf({ ...b, data: kunde, freiesAngebot: { id: 'a1', status: 'angenommen' } })
    expect(a.naechster?.nr).toBe(5)
    expect(a.aktionen.map((x) => x.art === 'link' && x.href)).toEqual(['/freies-angebot/a1', '#cockpit-ladeliste', '/disposition?bereich=baustellen'])
  })
  it('Auftragsbestätigung erstellt und Material berechnet: die Verladeliste öffnet mit dieser Baustelle', () => {
    const a = projektAblauf({ ...b, data: { ...kunde, kiResult: { materialList: [{ name: 'Rahmen', menge: 10 }] } }, freiesAngebot: { id: 'a1', status: 'angenommen', abErstellt: true } })
    expect(a.aktionen[0]).toMatchObject({ text: 'Materialliste für das Lager (Verladeliste)', href: '#cockpit-material' })
  })
})

describe('Projektablauf: Angebot aus einem Nachunternehmer-Angebot', () => {
  const b = { projektId: 'p1', heute: '2026-12-11', customerId: 'k1', data: { step1: { name: 'HS Hallensysteme', adresse: 'Gusterather Str. 5, Pluwig' } } }
  it('zählt als Aufmaß und Angebot erstellt; der Versand ist nicht erfasst und wird von Hand festgehalten', () => {
    const a = projektAblauf({ ...b, fremdAngebot: { status: 'entwurf', nummer: '2026-12-001' } })
    expect(a.schritte[1]).toMatchObject({ fertig: true, stand: 'Ohne Aufmaß: Angebot aus Nachunternehmer-Angebot' })
    expect(a.schritte[2]).toMatchObject({ fertig: false, stand: 'Angebot erstellt, Versand nicht erfasst' })
    expect(a.aktionen[0]).toMatchObject({ art: 'link', href: '/kunden/k1?baustelle=p1&tab=subangebote' })
    expect(a.aktionen[1]).toMatchObject({ art: 'phase', phase: 'angebot' })
  })
  it('als versendet eingetragen (Phase „Angebot“): es fehlt die Zusage, der Knopf erteilt den Auftrag', () => {
    const a = projektAblauf({ ...b, dispoPhase: 'angebot', fremdAngebot: { status: 'entwurf', nummer: '2026-12-001' } })
    expect(a.naechster?.nr).toBe(4)
    expect(a.aktionen[0].art).toBe('beauftragen')
  })
  it('Nachunternehmer beauftragt: Angebot und Auftrag sind erledigt', () => {
    const a = projektAblauf({ ...b, fremdAngebot: { status: 'beauftragt' } })
    expect(a.schritte.slice(0, 4).every((s) => s.fertig)).toBe(true)
    expect(a.naechster?.nr).toBe(5)
  })
  it('freies Angebot aus dem Hub bleibt beim Projekt und beim Kunden', () => {
    const a = projektAblauf({ ...basis, customerId: 'k1', data: mitKunde })
    expect(a.aktionen.map((x) => x.art === 'link' && x.href)).toContain('/freies-angebot/neu?projekt=p1&kunde=k1')
  })
  it('Angebot aus dem Aufmaß angenommen: Auftragsbestätigung wird im Hub angeboten, danach nicht mehr', () => {
    const offen = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'angenommen' } })
    expect(offen.naechster?.nr).toBe(5)
    expect(offen.aktionen.some((x) => x.art === 'ab')).toBe(true)
    const fertig = projektAblauf({ ...basis, data: { ...mitMassen, angebotsStatus: 'angenommen', abErstelltAm: '2026-12-12T10:00:00Z' } })
    expect(fertig.aktionen.some((x) => x.art === 'ab')).toBe(false)
  })
})
