import { describe, expect, it } from 'vitest'
import { anschriftZeilen, sachbearbeiterZeilen } from '../anschrift-zeilen'

describe('anschriftZeilen', () => {
  it('bricht Name, Straße und Ort um', () => {
    expect(anschriftZeilen(['Trevera Immobilien GmbH WEG Nikolausstr. 20 54290 Trier', 'Katharina Padberg', 'St. Margarethenstr. 3', '54344 Kenn']))
      .toEqual(['Trevera Immobilien GmbH WEG', 'Nikolausstr. 20', '54290 Trier', 'Katharina Padberg', 'St. Margarethenstr. 3', '54344 Kenn'])
  })
  it('lässt kurze Zeilen und vorhandene Umbrüche in Ruhe', () => {
    expect(anschriftZeilen(['Max Muster', 'Hauptstr. 1\n54290 Trier'])).toEqual(['Max Muster', 'Hauptstr. 1', '54290 Trier'])
  })
  it('lange Zeile ohne erkennbare Straße bleibt ganz', () => {
    expect(anschriftZeilen(['Eine sehr lange Firmenbezeichnung ohne Adresse GmbH & Co. KG'])).toEqual(['Eine sehr lange Firmenbezeichnung ohne Adresse GmbH & Co. KG'])
  })
})
describe('sachbearbeiterZeilen', () => {
  it('Name unter die Bezeichnung', () => {
    expect(sachbearbeiterZeilen(['kfm. Sachbearbeiter: Jeanette Spanier-Stark', 'Projektleiter: Jeanette Spanier-Stark', 'Hinweis'])).toEqual(['kfm. Sachbearbeiter:', 'Jeanette Spanier-Stark', 'Projektleiter:', 'Jeanette Spanier-Stark', 'Hinweis'])
  })
})
