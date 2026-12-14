import { describe, it, expect } from 'vitest'
import { baueAuftragsZeilen, filtereZeilen, sortiereZeilen, summiereListe, zeilenAlsCsv, LEERER_FILTER } from '@/lib/auftragsliste'

const vh = { aktiv: true, beginn: '2025-02-21', freiTage: 0, intervall: 'woche', preis: 100, abrechnung: 'im_voraus', teilabbauten: [], abbauDatum: '2025-04-01', abbauFreigabe: '2025-03-30' }
const projekte = [
  { id: 'a', name: 'Gerüst für Kabelkanal', adresse: 'Halle 1', status: 'active', data: { step1: { name: 'ZM GmbH', adresse: 'Neubau ZM 1' }, step2: { abschnitte: [{ laenge: 5 }] }, vorhaltung: vh, festpreisProM2: 10, kiResult: { totalAreaM2: 100, suggestedPrice: 1000 } }, created_at: '2025-01-05T10:00:00Z' },
  { id: 'b', name: 'Alpha', status: 'completed', data: '{"step1":{"name":"Beta AG"}}', created_at: '2025-03-01T10:00:00Z' },
  { id: 'c', name: 'Leer', data: null },
]
const rechnungen = [
  { project_id: 'a', status: 'offen', net_amount: 400 },
  { project_id: 'a', status: 'storniert', net_amount: 999 },
  { project_id: 'a', status: 'offen', net_amount: 50, positions: [{ art: 'miete' }] },
  { project_id: 'b', status: 'bezahlt', net_amount: '10' },
]

describe('baueAuftragsZeilen', () => {
  const z = baueAuftragsZeilen(projekte, rechnungen)
  it('liest Stammdaten und Haken aus den Projektdaten', () => {
    const a = z[0]
    expect(a).toMatchObject({ kunde: 'ZM GmbH', einsatzort: 'Neubau ZM 1', status: 'active', aufmass: true, aufbau: true, miete: true, abbau: true, vhBeginn: '2025-02-21', gvhEnde: '2025-02-20', freimeldung: '2025-03-30' })
  })
  it('stornierte Rechnungen zählen nicht, Vorhaltung getrennt', () => {
    expect(z[0].fakturiert).toBe(400)
    expect(z[0].vorhaltungNetto).toBe(50)
  })
  it('verträgt Text-JSON und leere Projekte', () => {
    expect(z[1].kunde).toBe('Beta AG')
    expect(z[2]).toMatchObject({ name: 'Leer', kunde: '', status: 'active', aufmass: false, aufbau: false, vhBeginn: '', gvhEnde: '', angebotNetto: 0, offen: 0 })
  })
  it('offen ist nie negativ', () => {
    const x = baueAuftragsZeilen([projekte[0]], [{ project_id: 'a', status: 'offen', net_amount: 1e9 }])[0]
    expect(x.offen).toBe(0)
  })
})

describe('Filter, Sortierung, Summen, CSV', () => {
  const z = baueAuftragsZeilen(projekte, rechnungen)
  it('Suche und Status', () => {
    expect(filtereZeilen(z, { ...LEERER_FILTER, suche: 'beta' }).map((x) => x.id)).toEqual(['b'])
    expect(filtereZeilen(z, { ...LEERER_FILTER, status: 'completed' }).map((x) => x.id)).toEqual(['b'])
  })
  it('Haken an und aus', () => {
    expect(filtereZeilen(z, { ...LEERER_FILTER, hakenAn: ['miete'] }).map((x) => x.id)).toEqual(['a'])
    expect(filtereZeilen(z, { ...LEERER_FILTER, hakenAus: ['miete'] }).map((x) => x.id)).toEqual(['b', 'c'])
  })
  it('leere Werte stehen am Ende in beiden Richtungen', () => {
    expect(sortiereZeilen(z, 'vhBeginn', true)[0].id).toBe('a')
    expect(sortiereZeilen(z, 'vhBeginn', false)[0].id).toBe('a')
    expect(sortiereZeilen(z, 'name', true).map((x) => x.name)).toEqual(['Alpha', 'Gerüst für Kabelkanal', 'Leer'])
  })
  it('Summen', () => {
    expect(summiereListe(z).anzahl).toBe(3)
    expect(summiereListe(z).fakturiert).toBe(410)
  })
  it('CSV maskiert Semikolon und Anführungszeichen', () => {
    const csv = zeilenAlsCsv([{ ...z[0], name: 'A;"B"' }])
    expect(csv.split('\r\n')[1].startsWith('"A;""B"""')).toBe(true)
    expect(csv.split('\r\n')).toHaveLength(2)
  })
  it('trennt Anfragen und Angebote von bestätigten Aufträgen nach Phase', () => {
    const p = (id: string, dispo_phase?: string) => ({ id, name: id, data: {}, dispo_phase })
    const z = baueAuftragsZeilen([p('a', 'anfrage'), p('b', 'angebot'), p('c', 'beauftragt'), p('d', 'aufbau'), p('e')], [])
    expect(filtereZeilen(z, { ...LEERER_FILTER, phase: 'anfragen' }).map((x) => x.id)).toEqual(['a', 'b'])
    // ohne Phasenangabe (Spalte fehlt) bleibt die Zeile wie bisher ein Auftrag
    expect(filtereZeilen(z, { ...LEERER_FILTER, phase: 'auftraege' }).map((x) => x.id)).toEqual(['c', 'd', 'e'])
    expect(filtereZeilen(z, LEERER_FILTER)).toHaveLength(5)
    expect(zeilenAlsCsv([z[0]]).split('\r\n')[0]).toContain('Phase')
    expect(zeilenAlsCsv([z[0]]).split('\r\n')[1]).toContain('Anfrage')
  })
})

describe('Auftragsliste: freie Angebote (ohne Aufmaß)', () => {
  const projekt = { id: 'p1', name: 'Pluwig', data: {} }
  it('ein versendetes freies Angebot setzt den Haken „Angebot“ und den Betrag', () => {
    const z = baueAuftragsZeilen([projekt], [], 850, [{ id: 'a1', nummer: '2026-12-001', project_id: 'p1', netto: 7900.5, status: 'versendet', datum: '2026-12-09' }])
    expect(z[0]).toMatchObject({ angebot: true, angebotNetto: 7900.5, offen: 7900.5, freiesAngebot: { id: 'a1', nummer: '2026-12-001', status: 'versendet' } })
  })
  it('ein Entwurf ist verlinkt, zählt aber noch nicht als Angebot', () => {
    const z = baueAuftragsZeilen([projekt], [], 850, [{ id: 'a1', nummer: 'N1', project_id: 'p1', netto: 100, status: 'entwurf', datum: '2026-12-09' }])
    expect(z[0].angebot).toBe(false)
    expect(z[0].freiesAngebot?.id).toBe('a1')
  })
  it('angenommen geht vor versendet, abgelehnte zählen nicht, ohne freies Angebot bleibt alles wie bisher', () => {
    const z = baueAuftragsZeilen([projekt, { id: 'p2', name: 'Ohne', data: {} }], [], 850, [
      { id: 'a1', nummer: 'N1', project_id: 'p1', netto: 100, status: 'versendet', datum: '2026-12-10' },
      { id: 'a2', nummer: 'N2', project_id: 'p1', netto: 200, status: 'angenommen', datum: '2026-12-01' },
      { id: 'a3', nummer: 'N3', project_id: 'p2', netto: 300, status: 'abgelehnt', datum: '2026-12-10' },
    ])
    expect(z[0].freiesAngebot?.id).toBe('a2')
    expect(z[0].angebotNetto).toBe(200)
    expect(z[1]).toMatchObject({ angebot: false, angebotNetto: 0 })
    expect(z[1].freiesAngebot).toBeUndefined()
  })
})

describe('Auftragsliste: Angebote aus Nachunternehmer-Angeboten', () => {
  const projekt = { id: 'p1', name: 'Pluwig, NB Feuerwehrwache', customer_id: 'k1', data: {} }
  const fremd = { id: 'n1', project_id: 'p1', bezeichnung: 'Auffangnetze', angebotsnummer: '2026-12-001', status: 'entwurf', netto: 7900.5, created_at: '2026-12-09T10:00:00Z' }
  it('setzt den Haken „Angebot“, den Betrag und den Sprung in die Kundenakte', () => {
    const z = baueAuftragsZeilen([projekt], [], 850, [], [fremd])
    expect(z[0]).toMatchObject({ angebot: true, angebotNetto: 7900.5, offen: 7900.5, fremdAngebot: { id: 'n1', nummer: '2026-12-001', bezeichnung: 'Auffangnetze', anzahl: 1, kundeId: 'k1' } })
  })
  it('mehrere Angebote einer Baustelle werden summiert, verlinkt ist das neueste', () => {
    const z = baueAuftragsZeilen([projekt], [], 850, [], [fremd, { ...fremd, id: 'n2', angebotsnummer: '2026-12-005', netto: 1000, created_at: '2026-12-10T10:00:00Z' }])
    expect(z[0].angebotNetto).toBe(8900.5)
    expect(z[0].fremdAngebot).toMatchObject({ id: 'n2', anzahl: 2 })
  })
  it('ein freies Angebot geht beim Betrag vor; ohne Positionen gibt es keinen Haken', () => {
    const mitFrei = baueAuftragsZeilen([projekt], [], 850, [{ id: 'a1', nummer: 'F1', project_id: 'p1', netto: 500, status: 'versendet', datum: '2026-12-10' }], [fremd])
    expect(mitFrei[0].angebotNetto).toBe(500)
    expect(baueAuftragsZeilen([projekt], [], 850, [], [{ ...fremd, netto: 0 }])[0].angebot).toBe(false)
  })
})

describe('Archiv (nach Schlussrechnung)', () => {
  const z = baueAuftragsZeilen([
    { id: 'a', name: 'Laufend', status: 'active' },
    { id: 'b', name: 'Fertig', status: 'completed', archiviert_am: '2026-12-14T10:00:00Z' },
  ] as never, [])
  it('markiert archivierte Projekte', () => {
    expect(z.map((x) => x.archiviert)).toEqual([false, true])
  })
  it('blendet das Archiv standardmäßig aus', () => {
    expect(filtereZeilen(z, LEERER_FILTER).map((x) => x.id)).toEqual(['a'])
  })
  it('zeigt nur das Archiv bzw. alles', () => {
    expect(filtereZeilen(z, { ...LEERER_FILTER, archiv: 'nur' }).map((x) => x.id)).toEqual(['b'])
    expect(filtereZeilen(z, { ...LEERER_FILTER, archiv: 'alle' }).map((x) => x.id)).toEqual(['a', 'b'])
  })
})
