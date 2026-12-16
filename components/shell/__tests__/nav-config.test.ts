import { describe, it, expect } from 'vitest'
import { NAV_GRUPPEN, NAV_UEBERSICHT, sichtbareGruppen, findeAktuell, istAktiverPfad, seitenPfad, type Rolle } from '../nav-config'
import { ROLE_ACCESS } from '@/lib/seiten-rollen'

const ROLLEN: Rolle[] = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager']
const alleLinks = (r: Rolle) => sichtbareGruppen(r).flatMap((g) => g.eintraege.map((e) => e.href))
const gruppe = (k: string) => NAV_GRUPPEN.find((g) => g.key === k)!.eintraege.map((e) => e.href)

// Stand vor der Neuordnung nach Arbeitsablauf: jede dieser Seiten muss für dieselben Rollen im Menü bleiben.
const BUERO = ['admin', 'disponent'], BAU = ['admin', 'disponent', 'bauleiter'], ALLE = [...ROLLEN]
const VORHER: Record<string, string[]> = {
  // /aufgaben: Lager seit „Aufgaben zuweisen“ dabei (kann Aufgaben bekommen)
  '/aufgaben': ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'], '/externe-anfragen': BUERO, '/kunden': BUERO, '/meine-email': ALLE,
  '/aufmass/schritt1': ['admin', 'bauleiter', 'mitarbeiter'], '/aufmass/massenermittlung': ['admin', 'disponent', 'bauleiter'], '/aufmass/ki-angebot': BUERO,
  '/cad': BAU, '/cad/maker': BAU, '/cad/bruecke': BAU, '/cad/traggeruest': BAU, '/cad/pylon': BAU,
  '/mj-katalog': ['admin', 'disponent', 'bauleiter', 'lager'],
  // „Leistungsverzeichnis“ (/gaeb) steht nicht mehr im Menü: an seiner Stelle steht das Ausschreibungsmanagement, das dorthin verlinkt; die Seite bleibt erreichbar
  '/terminplan': ALLE, '/disposition': BAU, '/kolonnen': BAU, '/nachunternehmer': BUERO, '/dokumentation': ALLE,
  '/regiebericht': ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],
  '/monatsabrechnung': BUERO, '/auftragsliste': BUERO, '/anfragen-angebote': BUERO, '/rechnung-erfassen': BUERO, '/herstellerverkauf': BUERO, '/buchhaltung': BUERO,
  '/lager': ['admin', 'disponent', 'bauleiter', 'lager'], '/materialmanager': ['admin', 'disponent', 'bauleiter', 'lager'],
  '/gestell-simulator': ['admin', 'disponent', 'lager'], '/prognose': ['admin', 'disponent', 'lager'],
  '/mitarbeiter': BUERO, '/meine-touren': ALLE, '/zeiterfassung': BAU, '/stundenzettel': ALLE, '/arbeitsschutz': BUERO,
  '/fahrzeuge': BUERO, '/datenimport': BUERO, '/datenpflege': ['admin'], '/einstellungen/dokumente': ['admin'],
  '/einstellungen': ['admin'], '/hilfe': ALLE,
}

describe('Menüstruktur nach Arbeitsablauf', () => {
  it('jede Seite steht genau einmal im Menü', () => {
    const alle = NAV_GRUPPEN.flatMap((g) => g.eintraege.map((e) => e.href))
    expect(new Set(alle).size).toBe(alle.length)
  })

  it('Reihenfolge: Arbeitsplatz, dann die Bereiche 1 bis 7', () => {
    expect(NAV_GRUPPEN.map((g) => g.key)).toEqual(['arbeitsplatz', 'kunden', 'planung', 'baustellen', 'lager', 'personal', 'abrechnung', 'verwaltung'])
    expect(NAV_GRUPPEN.filter((g) => g.nummer).map((g) => g.nummer)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(NAV_GRUPPEN[0].nummer).toBeUndefined()
  })

  it('kein bisheriger Menüpunkt ist verloren gegangen, und jede Rolle sieht ihn wie vorher', () => {
    const jetzt = new Map(NAV_GRUPPEN.flatMap((g) => g.eintraege).map((e) => [e.href, e.roles ?? ALLE]))
    for (const [href, rollen] of Object.entries(VORHER)) {
      expect(jetzt.has(href), `${href} fehlt im Menü`).toBe(true)
      expect([...jetzt.get(href)!].sort(), `${href}: Rollen geändert`).toEqual([...rollen].sort())
    }
    expect(NAV_UEBERSICHT.href).toBe('/dashboard')
    expect(NAV_UEBERSICHT.roles).toEqual(['admin', 'disponent'])
  })

  it('neu im Menü sind nur das Ausschreibungsmanagement, die Genehmigungen und die Rechnungsliste; alles andere Neue sind Abkürzungen auf Reiter oder Abschnitte', () => {
    const neu = NAV_GRUPPEN.flatMap((g) => g.eintraege).filter((e) => !(e.href in VORHER))
    expect(neu.filter((e) => !e.href.includes('?')).map((e) => e.href)).toEqual(['/ausschreibungen', '/freies-angebot', '/genehmigungen', '/rechnungen', '/rwe'])
    expect(neu.filter((e) => e.href.includes('?')).map((e) => e.href).sort()).toEqual(
      ['/disposition?bereich=baustellen', '/disposition?bereich=plan', '/disposition?bereich=ressourcen', '/lager?reiter=verkauf', '/monatsabrechnung?bereich=cockpit#cockpit'])
  })

  it('Abkürzungen auf Reiter: die Seite steht selbst im Menü, und die Abkürzung zeigt niemand, den die Seitensperre abweist', () => {
    const alle = NAV_GRUPPEN.flatMap((g) => g.eintraege)
    for (const e of alle.filter((x) => x.href.includes('?'))) {
      const seite = seitenPfad(e.href)
      expect(alle.some((x) => x.href === seite), `${e.href}: ${seite} fehlt im Menü`).toBe(true)
      const sperre = ROLE_ACCESS[Object.keys(ROLE_ACCESS).find((p) => seite.startsWith(p))!]
      for (const r of e.roles ?? ALLE) expect(sperre, `${e.href}: ${r} sieht den Punkt, darf die Seite aber nicht öffnen`).toContain(r)
    }
    // Materialverkauf: der Reiter im Lager ist nur für Chef und Disposition da
    expect(alle.find((e) => e.href === '/lager?reiter=verkauf')!.roles).toEqual(['admin', 'disponent'])
  })

  it('Aufmaß ist für Chef, Bauleitung und Mitarbeiter sichtbar, nicht für Lager', () => {
    expect(alleLinks('mitarbeiter')).toContain('/aufmass/schritt1')
    expect(alleLinks('bauleiter')).toContain('/aufmass/schritt1')
    expect(alleLinks('admin')).toContain('/aufmass/schritt1')
    expect(alleLinks('lager')).not.toContain('/aufmass/schritt1')
  })

  it('Einstellungen und Datenpflege nur für den Chef', () => {
    for (const r of ROLLEN.filter((x) => x !== 'admin')) {
      expect(alleLinks(r)).not.toContain('/einstellungen')
      expect(alleLinks(r)).not.toContain('/datenpflege')
    }
    expect(alleLinks('admin')).toContain('/einstellungen')
  })

  it('jede Rolle hat Hilfe und E-Mail; Bereiche ohne sichtbaren Punkt erscheinen nicht', () => {
    for (const r of ROLLEN) {
      expect(alleLinks(r)).toContain('/hilfe')
      expect(alleLinks(r)).toContain('/meine-email')
      for (const g of sichtbareGruppen(r)) expect(g.eintraege.length).toBeGreaterThan(0)
    }
    expect(sichtbareGruppen('lager').map((g) => g.key)).toEqual(['arbeitsplatz', 'kunden', 'baustellen', 'lager', 'personal', 'verwaltung'])
    expect(sichtbareGruppen('mitarbeiter').map((g) => g.key)).toEqual(['arbeitsplatz', 'kunden', 'planung', 'baustellen', 'personal', 'verwaltung'])
  })
})

describe('Zuordnung der Bereiche', () => {
  it('Arbeitsplatz: Aufgaben und Tagesplanung; Tagesplanung nur für die, die disponieren dürfen', () => {
    expect(gruppe('arbeitsplatz')).toEqual(['/aufgaben', '/disposition?bereich=plan'])
    expect(alleLinks('mitarbeiter')).not.toContain('/disposition?bereich=plan')
    expect(alleLinks('bauleiter')).toContain('/disposition?bereich=plan')
  })
  it('1 bis 7 in der Reihenfolge des Arbeitsablaufs', () => {
    expect(gruppe('kunden')).toEqual(['/externe-anfragen', '/anfragen-angebote', '/kunden', '/auftragsliste', '/meine-email'])
    expect(gruppe('planung')).toEqual(['/aufmass/schritt1', '/cad', '/cad/maker', '/cad/bruecke', '/cad/traggeruest', '/cad/pylon', '/ausschreibungen', '/aufmass/massenermittlung', '/aufmass/ki-angebot', '/freies-angebot'])
    expect(gruppe('baustellen')).toEqual(['/disposition?bereich=baustellen', '/terminplan', '/disposition', '/kolonnen', '/disposition?bereich=ressourcen', '/regiebericht', '/genehmigungen', '/dokumentation', '/nachunternehmer'])
    expect(gruppe('lager')).toEqual(['/lager', '/materialmanager', '/lager?reiter=verkauf', '/prognose', '/mj-katalog', '/gestell-simulator'])
    expect(gruppe('personal')).toEqual(['/mitarbeiter', '/zeiterfassung', '/stundenzettel', '/meine-touren', '/arbeitsschutz'])
    expect(gruppe('abrechnung')).toEqual(['/rechnungen', '/herstellerverkauf', '/rechnung-erfassen', '/monatsabrechnung', '/monatsabrechnung?bereich=cockpit#cockpit', '/rwe', '/buchhaltung'])
    expect(gruppe('verwaltung')).toEqual(['/fahrzeuge', '/datenimport', '/einstellungen/dokumente', '/datenpflege', '/einstellungen', '/hilfe'])
  })
  it('Personal je Rolle wie bisher', () => {
    const personal = (r: Rolle) => sichtbareGruppen(r).find((g) => g.key === 'personal')?.eintraege.map((e) => e.href) ?? []
    expect(personal('mitarbeiter')).toEqual(['/stundenzettel', '/meine-touren'])
    expect(personal('lager')).toEqual(['/stundenzettel', '/meine-touren'])
    expect(personal('bauleiter')).toEqual(['/zeiterfassung', '/stundenzettel', '/meine-touren'])
  })
})

describe('aktive Seite', () => {
  it('Unterseiten von /cad markieren den eigenen Punkt, nicht CAD', () => {
    expect(findeAktuell('admin', '/cad/bruecke')?.eintrag.href).toBe('/cad/bruecke')
    expect(findeAktuell('admin', '/cad')?.eintrag.href).toBe('/cad')
  })
  it('alle Aufmaß-Schritte gehören zu Aufmaß, Massenermittlung und KI-Angebot zu sich selbst', () => {
    expect(findeAktuell('admin', '/aufmass/schritt4')?.eintrag.label).toBe('Aufmaß')
    expect(istAktiverPfad('/aufmass/schritt1', '/aufmass/schritt6')).toBe(true)
    expect(findeAktuell('admin', '/aufmass/massenermittlung')?.eintrag.href).toBe('/aufmass/massenermittlung')
    expect(findeAktuell('admin', '/aufmass/ki-angebot')?.eintrag.href).toBe('/aufmass/ki-angebot')
  })
  it('Rechnungen: Liste und einzelne Rechnung markieren „Rechnungen“, das Erfassen den eigenen Punkt', () => {
    expect(findeAktuell('admin', '/rechnungen')?.eintrag.href).toBe('/rechnungen')
    expect(findeAktuell('admin', '/rechnungen/123')?.eintrag.href).toBe('/rechnungen')
    expect(findeAktuell('admin', '/rechnung-erfassen')?.eintrag.href).toBe('/rechnung-erfassen')
    expect(findeAktuell('mitarbeiter', '/rechnungen')).toBeNull()
  })
  it('Abkürzungen auf Reiter markieren nie: aktiv ist die Seite selbst, in ihrem Bereich', () => {
    expect(istAktiverPfad('/disposition?bereich=plan', '/disposition')).toBe(false)
    expect(findeAktuell('admin', '/disposition')?.eintrag.href).toBe('/disposition')
    expect(findeAktuell('admin', '/disposition')?.gruppe.key).toBe('baustellen')
    expect(findeAktuell('admin', '/lager')?.eintrag.href).toBe('/lager')
  })
  it('RWE-Modul erscheint nur in freigeschalteten Instanzen und nur für das Büro', () => {
    const links = (r: Rolle, f: string[] = []) => sichtbareGruppen(r, f).flatMap((g) => g.eintraege.map((e) => e.href))
    for (const r of ROLLEN) expect(links(r)).not.toContain('/rwe')
    expect(links('admin', ['rwe'])).toContain('/rwe')
    expect(links('disponent', ['rwe'])).toContain('/rwe')
    expect(links('bauleiter', ['rwe'])).not.toContain('/rwe')
  })
  it('Dokumente (Briefpapier) und Einstellungen sind getrennt markiert', () => {
    expect(findeAktuell('admin', '/einstellungen/dokumente')?.eintrag.label).toBe('Dokumente')
    expect(findeAktuell('admin', '/einstellungen')?.eintrag.label).toBe('Einstellungen')
  })
  it('Umsatz-Cockpit erscheint nur mit persönlicher Freigabe; Freies Angebot nur für das Büro', () => {
    const c = '/monatsabrechnung?bereich=cockpit#cockpit'
    const links = (r: Rolle, f: string[] = []) => sichtbareGruppen(r, f).flatMap((g) => g.eintraege.map((e) => e.href))
    for (const r of ROLLEN) expect(links(r)).not.toContain(c)
    expect(links('admin', ['cockpit'])).toContain(c)
    expect(links('disponent', ['cockpit'])).toContain(c)
    expect(links('bauleiter', ['cockpit'])).not.toContain(c) // Freigabe ersetzt die Rolle nicht
    // Kalkulation steht nicht mehr im Menü (erreichbar über Einstellungen); dafür das freie Angebot für das Büro
    for (const r of ROLLEN) expect(links(r).some((h) => h.includes('kalkulation'))).toBe(false)
    expect(links('admin')).toContain('/freies-angebot')
    expect(links('disponent')).toContain('/freies-angebot')
    expect(links('bauleiter')).not.toContain('/freies-angebot')
    expect(findeAktuell('admin', '/genehmigungen')?.eintrag.label).toBe('Genehmigungen')
  })
  it('unbekannte Seite hat keinen aktiven Punkt', () => {
    expect(findeAktuell('admin', '/gibt-es-nicht')).toBeNull()
  })
})
