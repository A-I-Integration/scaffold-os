import { describe, it, expect } from 'vitest'
import { waehleDropZiel, type BereichLike, type FeldLike } from '@/lib/datei-drop-ziel'

interface Knoten extends BereichLike<FeldLike> { name: string; felder: FeldLike[]; breite: number; hoehe: number; kinder: Knoten[] }
const k = (name: string, o: Partial<Pick<Knoten, 'felder' | 'breite' | 'hoehe' | 'tagName'>> = {}, kinder: Knoten[] = []): Knoten => {
  const n: Knoten = {
    name, tagName: o.tagName ?? 'DIV', parentElement: null, kinder, felder: o.felder ?? [], breite: o.breite ?? 400, hoehe: o.hoehe ?? 200,
    querySelectorAll() { const alle: FeldLike[] = [...n.felder]; const sammle = (x: Knoten) => x.kinder.forEach((c) => { alle.push(...c.felder); sammle(c) }); sammle(n); return alle },
    getBoundingClientRect() { return { width: n.breite, height: n.hoehe } },
  }
  kinder.forEach((c) => { c.parentElement = n })
  return n
}
const feld: FeldLike = { accept: '.pdf' }

describe('Drop-Ziel für Dateien', () => {
  it('nimmt das Dateifeld des Bereichs, über dem die Datei schwebt', () => {
    const text = k('text'); const karte = k('karte', {}, [text, k('eingabe', { felder: [feld], breite: 80, hoehe: 20 })])
    k('body', { tagName: 'BODY' }, [karte])
    const z = waehleDropZiel(text)!
    expect(z.zone.name).toBe('karte'); expect(z.feld).toBe(feld)
  })
  it('mehrere Dateifelder im selben Bereich: kein Ziel (unklar, wohin)', () => {
    const a = k('a', { felder: [feld] }); const b = k('b', { felder: [{ accept: '.xlsx' }] }); const wrap = k('wrap', {}, [a, b])
    k('body', { tagName: 'BODY' }, [wrap])
    expect(waehleDropZiel(wrap)).toBeNull()
  })
  it('über einer Karte mit genau einem Feld in einer Seite mit mehreren Feldern gilt die Karte', () => {
    const a = k('a', { felder: [feld] }); const b = k('b', { felder: [{ accept: '.xlsx' }] })
    const kartA = k('kartA', {}, [a]); const kartB = k('kartB', {}, [b])
    k('seite', {}, [kartA, kartB])
    expect(waehleDropZiel(a)!.feld).toBe(feld)
  })
  it('winzige Bereiche (nur ein Knopf) werden zur umgebenden Karte vergrößert', () => {
    const knopf = k('knopf', { felder: [feld], breite: 90, hoehe: 30 }); const karte = k('karte', { breite: 500, hoehe: 160 }, [knopf])
    k('main', { tagName: 'MAIN', breite: 1200, hoehe: 800 }, [karte])
    expect(waehleDropZiel(knopf)!.zone.name).toBe('karte')
  })
  it('keine Dateifelder: kein Ziel', () => {
    const x = k('x'); k('body', { tagName: 'BODY' }, [x])
    expect(waehleDropZiel(x)).toBeNull()
  })
})
