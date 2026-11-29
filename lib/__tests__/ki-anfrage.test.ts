import { describe, it, expect } from 'vitest'
import { lesePreisangaben, leseBesonderheiten, leseStandzeitText, zahlInWochenSpanne, baueAufmassDaten, laengeAusFlaeche, extrahiereAdresse, fehlendeAngaben, findeKunden, pruefeKiAntwort, zahlImText, baueAnfrageDaten, projektName } from '../ki-anfrage'

const TEXT = 'Kunde Müller GmbH benötigt ein Fassadengerüst in Vreden, ungefähr 250 m², Arbeitshöhe 8 Meter, sechs Wochen. Aufbau Anfang Januar. Bahnhofstraße 12, 48691 Vreden'

describe('zahlImText', () => {
  it('Ziffern, Komma und Zahlwörter', () => {
    expect(zahlImText(250, TEXT)).toBe(true)
    expect(zahlImText(8, TEXT)).toBe(true)
    expect(zahlImText(6, TEXT)).toBe(true) // „sechs“
    expect(zahlImText(7, TEXT)).toBe(false)
    expect(zahlImText(12, TEXT, { einheit: /m(?![²2a-zäöüß])|meter/, stichwort: /höhe[^0-9]{0,12}$/ })).toBe(false) // 12 ist die Hausnummer
    expect(zahlImText(8, 'Höhe: 8', { einheit: /m/, stichwort: /höhe[^0-9]{0,12}$/ })).toBe(true)
    expect(zahlImText(2.5, 'Höhe 2,5 m')).toBe(true)
  })
  it('Zahlwort nur als ganzes Wort', () => {
    expect(zahlImText(8, 'achtung baustelle')).toBe(false)
    expect(zahlImText(1, 'keine Angabe')).toBe(false)
  })
})

describe('extrahiereAdresse', () => {
  it('liest Straße und PLZ/Ort lokal', () => {
    expect(extrahiereAdresse(TEXT)).toEqual({ strasse: 'Bahnhofstraße 12', plz: '48691', ort: 'Vreden' })
    expect(extrahiereAdresse('nur in Vreden')).toEqual({ strasse: null, plz: null, ort: null })
  })
})

describe('pruefeKiAntwort', () => {
  const gut = { kunde: 'Müller GmbH', ort: 'Vreden', leistung: 'Fassadengerüst', flaeche_m2: 250, arbeitshoehe_m: 8, standzeit_wochen: 6, wunschtermin: 'Anfang Januar', bemerkung: null }
  it('übernimmt belegte Angaben', () => {
    const r = pruefeKiAntwort(gut, TEXT)
    expect(r.verworfen).toEqual([])
    expect(r.entwurf).toMatchObject({ kunde: 'Müller GmbH', flaeche_m2: 250, arbeitshoehe_m: 8, standzeit_wochen: 6, strasse: 'Bahnhofstraße 12', plz: '48691', ort: 'Vreden' })
    expect(fehlendeAngaben(r.entwurf)).toEqual([])
  })
  it('verwirft Erfundenes und meldet es', () => {
    const r = pruefeKiAntwort({ ...gut, kunde: 'Schmidt AG', flaeche_m2: 400, arbeitshoehe_m: 12, wunschtermin: 'März' }, TEXT)
    expect(r.entwurf.kunde).toBeNull()
    expect(r.entwurf.flaeche_m2).toBeNull()
    expect(r.entwurf.arbeitshoehe_m).toBeNull()
    expect(r.entwurf.wunschtermin).toBeNull()
    expect(r.verworfen).toHaveLength(4)
    expect(fehlendeAngaben(r.entwurf)).toEqual(['Kunde (Firma)', 'Fläche (m²)', 'Arbeitshöhe (m)'])
  })
  it('Unbrauchbare Antwort ergibt leeren Entwurf', () => {
    const r = pruefeKiAntwort('quatsch', 'Hallo')
    expect(Object.values(r.entwurf).every((v) => v === null || v === false || (Array.isArray(v) && v.length === 0))).toBe(true)
    expect(fehlendeAngaben(r.entwurf)).toContain('Kunde (Firma)')
  })
  it('Zahlen als Text mit Komma', () => {
    const r = pruefeKiAntwort({ flaeche_m2: '120,5' }, 'etwa 120,5 qm')
    expect(r.entwurf.flaeche_m2).toBe(120.5)
    expect(pruefeKiAntwort({ flaeche_m2: 120.5 }, 'etwa 120,5 Meter').entwurf.flaeche_m2).toBeNull()
  })
  it('Ort aus dem Text hat Vorrang vor der KI', () => {
    expect(pruefeKiAntwort({ ort: 'Borken' }, TEXT).entwurf.ort).toBe('Vreden')
    expect(pruefeKiAntwort({ ort: 'Vreden' }, 'Gerüst in Vreden').entwurf.ort).toBe('Vreden')
  })
})

describe('findeKunden', () => {
  const kunden = [{ id: '1', name: 'Müller GmbH' }, { id: '2', name: 'Müller Bau' }, { id: '3', name: 'Schmidt' }]
  it('exakt ohne Rechtsform, ähnlich per Teilstring', () => {
    expect(findeKunden('Mueller', kunden)).toEqual([])
    expect(findeKunden('Müller', kunden).map((t) => [t.kunde.id, t.art])).toEqual([['1', 'exakt'], ['2', 'aehnlich']])
    expect(findeKunden('müller gmbh', kunden)[0]).toMatchObject({ kunde: { id: '1' }, art: 'exakt' })
  })
  it('zu kurz oder leer: keine Treffer', () => {
    expect(findeKunden(null, kunden)).toEqual([])
    expect(findeKunden('Mü', kunden)).toEqual([])
  })
})

describe('Projektdaten', () => {
  it('Name und Quelle', () => {
    const e = pruefeKiAntwort({ kunde: 'Müller GmbH', ort: 'Vreden', leistung: 'Fassadengerüst' }, TEXT).entwurf
    expect(projektName(e)).toBe('Fassadengerüst Vreden')
    expect(baueAnfrageDaten(e, TEXT, new Date('2026-11-27T12:00:00Z'))).toMatchObject({ quelle: 'ki-chat', erfasst_am: '2026-11-27T12:00:00.000Z', kunde: 'Müller GmbH' })
  })
})

describe('Aufmaß-Vorbefüllung', () => {
  const e = pruefeKiAntwort({ kunde: 'Müller GmbH', ort: 'Vreden', leistung: 'Fassadengerüst', flaeche_m2: 250, arbeitshoehe_m: 8, standzeit_wochen: 6, wunschtermin: 'Anfang Januar' }, TEXT).entwurf
  it('Länge = Fläche ÷ Höhe', () => {
    expect(laengeAusFlaeche(250, 8)).toBe(31.25)
    expect(laengeAusFlaeche(250, null)).toBeNull()
    expect(laengeAusFlaeche(0, 8)).toBeNull()
  })
  it('füllt Schritt 1 und 2, Kundenname bleibt Projektname', () => {
    const d = baueAufmassDaten(e, { id: 'k1', name: 'Müller GmbH' }, TEXT)
    expect(d.step1).toMatchObject({ name: 'Müller GmbH', customerId: 'k1', adresse: 'Bahnhofstraße 12, 48691 Vreden', baustelle: 'Fassadengerüst', dauer: '6', notizen: 'Wunschtermin: Anfang Januar' })
    expect(d.step2).toEqual({ laenge: '31.25', hoehe: '8' })
    expect(d.anfrage.quelle).toBe('ki-chat')
  })
  it('ohne Maße kein Schritt 2, ohne Kunden-Pflicht bei vorgegebenem Kunden', () => {
    const leer = pruefeKiAntwort({}, 'Hallo Welt, bitte Gerüst').entwurf
    expect(baueAufmassDaten(leer, { id: 'k', name: 'X' }, 'x').step2).toBeUndefined()
    expect(fehlendeAngaben(leer, { ohneKunde: true })).not.toContain('Kunde (Firma)')
    expect(fehlendeAngaben(leer)).toContain('Kunde (Firma)')
  })
})

const ANRUF = `Guten Tag, hier ist Thomas Müller von der Müller Bau GmbH. Wir haben eine Baustelle in Vreden und benötigen für ein Mehrfamilienhaus ein Fassadengerüst.
Das Gebäude ist ungefähr 18 Meter lang und 12 Meter breit. Die Traufhöhe liegt bei etwa 8 Metern. Wir müssen die Fassade komplett sanieren und benötigen deshalb ein Arbeitsgerüst rund um das Gebäude.
Das Gerüst sollte ungefähr Anfang Januar aufgebaut werden und wird voraussichtlich sechs bis acht Wochen stehen bleiben.
An einer Seite befindet sich eine Einfahrt, die möglichst frei bleiben muss. Außerdem brauchen wir einen Treppenaufgang, damit unsere Mitarbeiter bequem auf die verschiedenen Gerüstlagen kommen.`

describe('Echter Anruf (Müller Bau GmbH)', () => {
  const ki = { kunde: 'Müller Bau GmbH', ansprechpartner: 'Thomas Müller', ort: 'Vreden', leistung: 'Fassadengerüst', flaeche_m2: 216, arbeitshoehe_m: 8, traufhoehe_m: 8, standzeit_wochen: 8, wunschtermin: 'Anfang Januar', gebaeude_laenge_m: 18, gebaeude_breite_m: 12, umlaufend: true, bemerkung: 'Einfahrt muss frei bleiben. Treppenaufgang erforderlich' }
  it('Spanne, Bemerkung und Rundum werden belegt; die falsche Grundfläche 216 wird verworfen und aus dem Umfang ersetzt', () => {
    const r = pruefeKiAntwort(ki, ANRUF)
    expect(r.entwurf).toMatchObject({ kunde: 'Müller Bau GmbH', ansprechpartner: 'Thomas Müller', standzeit_wochen: 8, arbeitshoehe_m: null, traufhoehe_m: 8, gebaeude_laenge_m: 18, gebaeude_breite_m: 12, umlaufend: true, flaeche_m2: 480, flaeche_vorlaeufig: true })
    expect(r.entwurf.bemerkung).toContain('Treppenaufgang')
    expect(r.verworfen.some((v) => v.includes('216'))).toBe(true)
    expect(r.abgeleitet[0]).toContain('60 m')
    expect(r.abgeleitet[0]).toContain('480')
    expect(r.abgeleitet[0]).toContain('keine bestätigte Gerüstmenge')
    expect(fehlendeAngaben(r.entwurf)).toEqual(['Arbeitshöhe (m) (nur Traufhöhe 8 m genannt)', 'Straße und Hausnummer'])
  })
  it('Spanne: beide Werte gelten, ein dritter nicht', () => {
    expect(zahlInWochenSpanne(6, ANRUF)).toBe(true)
    expect(zahlInWochenSpanne(8, ANRUF)).toBe(true)
    expect(zahlInWochenSpanne(7, ANRUF)).toBe(false)
  })
  it('Rundum nur mit Beleg im Text; ohne Rundum keine Ableitung', () => {
    const ohne = ANRUF.replace('rund um das Gebäude', 'an der Straßenseite')
    const r = pruefeKiAntwort(ki, ohne)
    expect(r.entwurf.umlaufend).toBe(false)
    expect(r.entwurf.flaeche_m2).toBeNull()
    expect(r.abgeleitet).toEqual([])
  })
  it('Gebäudemaße nur direkt an „lang“ und „breit“', () => {
    const r = pruefeKiAntwort({ ...ki, gebaeude_laenge_m: 8, gebaeude_breite_m: 18 }, ANRUF)
    expect(r.entwurf.gebaeude_laenge_m).toBeNull()
    expect(r.entwurf.gebaeude_breite_m).toBeNull()
  })
  it('Erfundene Bemerkung wird verworfen', () => {
    expect(pruefeKiAntwort({ ...ki, bemerkung: 'Kran erforderlich, Nachtarbeit' }, ANRUF).entwurf.bemerkung).toBeNull()
  })
  it('Ansprechpartner landet im Aufmaß', () => {
    const e = pruefeKiAntwort(ki, ANRUF).entwurf
    expect(baueAufmassDaten(e, { id: 'k', name: 'Müller Bau GmbH' }, ANRUF).step1).toMatchObject({ ansprechpartnerName: 'Thomas Müller', dauer: '8' })
    expect(baueAufmassDaten(e, { id: 'k', name: 'Müller Bau GmbH' }, ANRUF).step2).toEqual({ laenge: '60', traufhoehe: '8' })
  })
})

describe('Fachliche Trennung (Nachprüfung)', () => {
  const ki = { kunde: 'Müller Bau GmbH', ort: 'Vreden', gebaeude_laenge_m: 18, gebaeude_breite_m: 12, umlaufend: true, traufhoehe_m: 8, standzeit_wochen: 8 }
  it('1. Traufhöhe ohne Arbeitshöhe: Arbeitshöhe bleibt leer, wird als Rückfrage genannt und nicht ins Aufmaß-Feld Höhe geschrieben', () => {
    const r = pruefeKiAntwort({ ...ki, arbeitshoehe_m: 8 }, ANRUF)
    expect(r.entwurf.traufhoehe_m).toBe(8)
    expect(r.entwurf.arbeitshoehe_m).toBeNull()
    expect(r.verworfen.some((v) => v.includes('Arbeitshöhe'))).toBe(true)
    expect(fehlendeAngaben(r.entwurf).some((f) => f.startsWith('Arbeitshöhe'))).toBe(true)
    const d = baueAufmassDaten(r.entwurf, { id: 'k', name: 'X' }, ANRUF)
    expect(d.step2).toEqual({ laenge: '60', traufhoehe: '8' })
    expect((d.step2 as Record<string, unknown>).hoehe).toBeUndefined()
    expect(d.step1.notizen).toContain('Arbeitshöhe/Gerüsthöhe nicht genannt')
  })
  it('2. Unterschiedliche Trauf- und Arbeitshöhe bleiben getrennt', () => {
    const text = 'Gebäude 18 Meter lang und 12 Meter breit, Traufhöhe 8 Meter, Arbeitshöhe 10 Meter, rund um das Gebäude.'
    const r = pruefeKiAntwort({ kunde: 'A GmbH', ort: 'Vreden', traufhoehe_m: 8, arbeitshoehe_m: 10, gebaeude_laenge_m: 18, gebaeude_breite_m: 12, umlaufend: true }, text)
    expect(r.entwurf).toMatchObject({ traufhoehe_m: 8, arbeitshoehe_m: 10, flaeche_m2: 600, flaeche_vorlaeufig: true })
    expect(r.abgeleitet[0]).toContain('Arbeitshöhe')
    expect(baueAufmassDaten(r.entwurf, { id: 'k', name: 'A GmbH' }, text).step2).toEqual({ laenge: '60', hoehe: '10', traufhoehe: '8' })
  })
  it('3. Einfahrt freihalten und Treppenaufgang werden wörtlich als Besonderheit gelesen, ohne Annahme', () => {
    const b = leseBesonderheiten(ANRUF)
    expect(b.map((x) => x.art)).toEqual(['einfahrt_frei', 'treppenaufgang'])
    expect(b[0].text).toContain('Einfahrt')
    expect(leseBesonderheiten('Wir brauchen ein Fassadengerüst in Vreden.')).toEqual([])
    const e = pruefeKiAntwort(ki, ANRUF).entwurf
    expect(JSON.stringify(e)).not.toMatch(/überbrück|ueberbrueck|treppenturm/i)
  })
  it('4. Fläche ist vorläufig, bis der Mensch sie selbst nennt; eine genannte Fläche ist nie „vorläufig“', () => {
    expect(pruefeKiAntwort(ki, ANRUF).entwurf.flaeche_vorlaeufig).toBe(true)
    const r = pruefeKiAntwort({ ...ki, flaeche_m2: 450 }, ANRUF + ' Es sind etwa 450 m² Fassade.')
    expect(r.entwurf.flaeche_m2).toBe(450)
    expect(r.entwurf.flaeche_vorlaeufig).toBe(false)
    expect(r.abgeleitet).toEqual([])
  })
  it('5. Übergabe: nichts aus dem Gespräch geht verloren', () => {
    const e = pruefeKiAntwort({ ...ki, ansprechpartner: 'Thomas Müller', leistung: 'Fassadengerüst', wunschtermin: 'Anfang Januar', bemerkung: 'Einfahrt muss frei bleiben. Treppenaufgang erforderlich' }, ANRUF).entwurf
    const d = baueAufmassDaten(e, { id: 'k1', name: 'Müller Bau GmbH' }, ANRUF)
    const n = String(d.step1.notizen)
    expect(d.step1).toMatchObject({ name: 'Müller Bau GmbH', customerId: 'k1', baustelle: 'Fassadengerüst', ansprechpartnerName: 'Thomas Müller', dauer: '8' })
    for (const teil of ['Wunschtermin: Anfang Januar', 'sechs bis acht Wochen', '18 m lang', '12 m breit', 'Traufhöhe laut Anruf: 8 m', 'Länge 60 m = Umfang rundum, vorläufig', 'Einfahrt freihalten', 'Treppenaufgang']) expect(n).toContain(teil)
    expect(d.anfrage).toMatchObject({ quelle: 'ki-chat', gebaeude_laenge_m: 18, gebaeude_breite_m: 12, traufhoehe_m: 8, umlaufend: true, flaeche_m2: 480, flaeche_vorlaeufig: true, standzeit_text: 'sechs bis acht Wochen' })
    expect(d.anfrage.besonderheiten).toHaveLength(2)
    expect(d.anfrage.eingabetext).toContain('Müller Bau GmbH')
  })
  it('Standzeit-Text wörtlich', () => {
    expect(leseStandzeitText(ANRUF)).toBe('sechs bis acht Wochen')
    expect(leseStandzeitText('nur 6 Wochen')).toBe('6 Wochen')
    expect(leseStandzeitText('keine Angabe')).toBeNull()
  })
})

describe('Bemerkung, die nur die Besonderheiten wiederholt', () => {
  it('wird still weggelassen statt als „nicht im Text“ gemeldet', () => {
    const r = pruefeKiAntwort({ kunde: 'Müller Bau GmbH', bemerkung: 'Einfahrt freihalten, Treppenaufgang' }, ANRUF)
    expect(r.entwurf.bemerkung).toBeNull()
    expect(r.verworfen.some((v) => v.includes('Bemerkung'))).toBe(false)
    expect(r.entwurf.besonderheiten).toHaveLength(2)
  })
  it('Erfundenes wird weiter gemeldet', () => {
    const r = pruefeKiAntwort({ kunde: 'Müller Bau GmbH', bemerkung: 'Kran erforderlich' }, ANRUF)
    expect(r.verworfen.some((v) => v.includes('Bemerkung'))).toBe(true)
  })
})

describe('Diktierter Text: „4m hoch“ und kleingeschriebene Straße', () => {
  const T = 'Müller GmbH, 250m2 20m breit 4m hoch ölbachstr. 48 in Vreden angebot mit 5.000€ fest und 0,80 cent km geld berechnen'
  it('liest Straße kleingeschrieben und schreibt sie groß', () => {
    expect(extrahiereAdresse(T).strasse).toBe('Ölbachstr. 48')
  })
  it('„weg 5“ mitten im Satz ist keine Adresse', () => {
    expect(extrahiereAdresse('auf dem weg 5 Minuten warten').strasse).toBeNull()
  })
  it('übernimmt „4m hoch“ als Arbeitshöhe mit Prüfhinweis, aber nicht 5.000 oder 250', () => {
    const r = pruefeKiAntwort({ kunde: 'Müller GmbH', ort: 'Vreden', flaeche_m2: 250, arbeitshoehe_m: 4, gebaeude_breite_m: 20 }, T)
    expect(r.entwurf.arbeitshoehe_m).toBe(4)
    expect(r.entwurf.strasse).toBe('Ölbachstr. 48')
    expect(r.abgeleitet.join(' ')).toContain('bitte prüfen')
    expect(pruefeKiAntwort({ arbeitshoehe_m: 250 }, T).entwurf.arbeitshoehe_m).toBeNull()
  })
  it('eine Traufhöhe wird weiterhin nie zur Arbeitshöhe', () => {
    expect(pruefeKiAntwort({ arbeitshoehe_m: 8 }, 'Traufhöhe 8 Meter').entwurf.arbeitshoehe_m).toBeNull()
  })
})

describe('Preisangaben aus dem Text', () => {
  const T = 'Müller GmbH, 250m2 20m breit 4m hoch ölbachstr. 48 in Vreden angebot mit 5.000€ fest und 0,80 cent km geld berechnen'
  it('liest 5.000 € fest und 0,80 € je km wörtlich', () => {
    const p = lesePreisangaben(T)
    expect(p.festpreis_eur).toBe(5000)
    expect(p.fahrt_satz_eur_km).toBe(0.8)
    expect(p.hinweise.join(' ')).toContain('cent')
    expect(p.hinweise.join(' ')).toContain('netto oder brutto')
  })
  it('80 cent je km sind 0,80 €', () => { expect(lesePreisangaben('Fahrt 80 cent pro km').fahrt_satz_eur_km).toBe(0.8) })
  it('Entfernung ohne Preis ist kein Fahrtsatz, Fläche ist kein Festpreis', () => {
    const p = lesePreisangaben('Baustelle liegt 20 km entfernt, 250 m2 fest montiert')
    expect(p.fahrt_satz_eur_km).toBeNull()
    expect(p.festpreis_eur).toBeNull()
  })
  it('Festpreis: 2.500,50 Euro', () => { expect(lesePreisangaben('Festpreis von 2.500,50 Euro').festpreis_eur).toBe(2500.5) })
  it('Ohne Betrag im Text kommt kein Preis in die Aufmaßdaten', () => {
    const e = pruefeKiAntwort({ kunde: 'A' }, 'A, 100 m2').entwurf
    const d = baueAufmassDaten(e, { id: 'k1', name: 'A' }, 'A, 100 m2') as any
    expect(d.preisModus).toBeUndefined(); expect(d.angebotAnpassungen).toBeUndefined()
  })
  it('Mit Betrag: Pauschale und Fahrtsatz werden in die Projektdaten übernommen, Fahrt-km bleiben leer', () => {
    const e = pruefeKiAntwort({ kunde: 'Müller GmbH' }, T).entwurf
    const d = baueAufmassDaten(e, { id: 'k1', name: 'Müller GmbH' }, T) as any
    expect(d.preisModus).toBe('pauschale'); expect(d.pauschale).toBe('5000')
    expect(d.angebotAnpassungen.fahrt).toEqual({ aktiv: true, km: '', satzProKm: '0,80' })
  })
})

import { fuehreEntwurfZusammen } from '../ki-anfrage'
describe('fuehreEntwurfZusammen', () => {
  const basis: any = { kunde: 'Müller GmbH', strasse: 'Ölbachstr. 48', flaeche_m2: 250, arbeitshoehe_m: 4, standzeit_wochen: null, besonderheiten: [] }
  it('übernimmt nur, was sich durch die neue Nachricht ändert; Handänderungen bleiben', () => {
    const handGeaendert = { ...basis, strasse: 'Hauptstr. 1' }
    const neu = { ...basis, standzeit_wochen: 6 }
    const r: any = fuehreEntwurfZusammen(basis, neu, handGeaendert)
    expect(r.standzeit_wochen).toBe(6); expect(r.strasse).toBe('Hauptstr. 1'); expect(r.flaeche_m2).toBe(250)
  })
  it('Nachricht ändert ein Feld, das von Hand schon geändert war: neue Angabe gilt', () => {
    const r: any = fuehreEntwurfZusammen(basis, { ...basis, arbeitshoehe_m: 8 }, { ...basis, arbeitshoehe_m: 5 })
    expect(r.arbeitshoehe_m).toBe(8)
  })
  it('erste Auswertung: unverändert übernommen', () => {
    expect(fuehreEntwurfZusammen(null, basis, null)).toBe(basis)
  })
})

import { beschreibeAenderungen } from '../ki-anfrage'
describe('Preis im Chat ohne das Wort „fest“', () => {
  it('„nur 25 m² mit 3500€“ → Festpreis 3500, mit Prüfhinweis', () => {
    const r = lesePreisangaben('ändere unten einfach nur 25 m² mit 3500€')
    expect(r.festpreis_eur).toBe(3500); expect(r.hinweise.join(' ')).toContain('als Festpreis gelesen')
  })
  it('„Preis auf 4.200 €“ und „Preis 3500“', () => {
    expect(lesePreisangaben('ändere den Preis auf 4.200 €').festpreis_eur).toBe(4200)
    expect(lesePreisangaben('preis 3500').festpreis_eur).toBe(3500)
  })
  it('Quadratmeterpreis, Fahrtgeld, kleine Beträge und Einheiten werden NICHT als Festpreis gelesen', () => {
    expect(lesePreisangaben('Quadratmeterpreis 12 €').festpreis_eur).toBeNull()
    expect(lesePreisangaben('mit 0,80 € pro km').festpreis_eur).toBeNull()
    expect(lesePreisangaben('mit 50 € Anfahrt').festpreis_eur).toBeNull()
    expect(lesePreisangaben('für 120 € pro Tag').festpreis_eur).toBeNull()
    expect(lesePreisangaben('Preis 12 € pro m²').festpreis_eur).toBeNull()
  })
  it('eindeutige Angabe behält Vorrang und ohne Prüfhinweis', () => {
    const r = lesePreisangaben('5.000 € fest, Kran mit 800 €')
    expect(r.festpreis_eur).toBe(5000); expect(r.hinweise.join(' ')).not.toContain('als Festpreis gelesen')
  })
})
describe('beschreibeAenderungen', () => {
  const a: any = { kunde: 'X', flaeche_m2: 15, festpreis_eur: null, flaeche_vorlaeufig: false, standzeit_text: null }
  it('nennt geänderte Felder mit alt → neu', () => {
    expect(beschreibeAenderungen(a, { ...a, flaeche_m2: 25, festpreis_eur: 3500 })).toEqual(['Fläche (m²): 15 → 25', 'Festpreis (€): leer → 3.500'])
  })
  it('nichts geändert → leer', () => { expect(beschreibeAenderungen(a, { ...a })).toEqual([]) })
})
