import { describe, it, expect } from 'vitest';
import { parseGaebPositions } from '../gaeb';

const item = (nr: string, menge: number, einheit: string, text: string) =>
  `<Item RNoPart="${nr}"><Qty>${menge}</Qty><QU>${einheit}</QU><Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt>${text}</TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>`;
const xml = (items: string) =>
  `<?xml version="1.0"?><GAEB><Award><BoQ><BoQBody><BoQCtgy RNoPart="01"><BoQBody><Itemlist>${items}</Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></Award></GAEB>`;

describe('Preisvorschlag im GAEB-Import', () => {
  it('liefert einen Einheitspreis je m², nicht den Gesamtpreis der Position', () => {
    const a = parseGaebPositions(xml(item('10', 100, 'm2', 'Arbeitsgerüst Standgerüst erstellen, Höhe 6 m')))[0];
    const b = parseGaebPositions(xml(item('10', 400, 'm2', 'Arbeitsgerüst Standgerüst erstellen, Höhe 6 m')))[0];
    expect(a.einzelpreis).not.toBeNull();
    const verhaeltnis = (b.einzelpreis as number) / (a.einzelpreis as number);
    expect(verhaeltnis).toBeGreaterThan(0.7); // 4× Menge darf den Einheitspreis nicht vervierfachen
    expect(verhaeltnis).toBeLessThan(1.3);
  });
  it('schlägt nichts vor für m²Wo, Netze, Vorhaltung', () => {
    const p = parseGaebPositions(xml(
      item('20', 9000, 'm2Wo', 'Gebrauchsüberlassung Arbeitsgerüst') +
      item('30', 61, 'm2', 'Sicherheitsnetz Auffangnetz anbringen, Fahrbare Gerüste') +
      item('40', 61, 'm2', 'Gebrauchsüberlassung Arbeitsgerüst')));
    expect(p.map((x) => x.einzelpreis)).toEqual([null, null, null]);
  });
});

describe('Preisvorschlag bei getrennten Teilpositionen (echtes LV: Aufbau, Vorhaltung und Abbau einzeln)', () => {
  it('schlägt für reinen Aufbau, Abbau, Umbau und Zubehör nichts vor', () => {
    const p = parseGaebPositions(xml(
      item('10', 510, 'm2', 'Aufbauen längenorientiert Standgerüst Arbeitsgerüst W06 Höhe 3,50 m') +
      item('20', 510, 'm2', 'Abbau von Pos. 2.1.1.40 längenorientiertes Standgerüst') +
      item('30', 510, 'm2', 'Umbauen Außen-/ Fassadengerüst') +
      item('40', 65, 'm2', 'Aufbau - Schutzfolie unter Gerüststandflächen') +
      item('50', 65, 'm2', 'Aufbauen Schutzeinrichtung Dachfläche für Gerüst')));
    expect(p.map((x) => x.einzelpreis)).toEqual([null, null, null, null, null]);
  });
  it('schlägt weiterhin für ein vollständiges Gerüst in einer Position vor', () => {
    const a = parseGaebPositions(xml(item('10', 100, 'm2', 'Fassadengerüst liefern, aufstellen und abbauen, Höhe 8 m')))[0];
    expect(a.einzelpreis).not.toBeNull();
  });
});
