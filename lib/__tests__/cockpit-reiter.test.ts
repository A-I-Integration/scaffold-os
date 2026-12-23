import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const quelle = readFileSync('app/aufmass/cockpit/[projektId]/page.tsx', 'utf-8')

describe('Cockpit: Reiter statt langer Seite', () => {
  it('hat die fünf Reiter und blendet je Reiter nur seinen Bereich ein', () => {
    for (const id of ['aufmass', 'geruest', 'material', 'angebot', 'abrechnung']) {
      expect(quelle).toContain(`id: '${id}'`)
      expect(quelle).toContain(`aktReiter === '${id}'`)
    }
    expect(quelle).toContain('data-testid={`cockpit-reiter-${t.id}`}')
  })

  it('verteilt die bisherigen Kästen auf die Reiter, ohne einen zu entfernen', () => {
    const ab = (marke: string) => quelle.indexOf(marke)
    const angebot = ab("aktReiter === 'angebot'"), abr = ab("aktReiter === 'abrechnung'"), mat = ab("aktReiter === 'material'"), ger = ab("aktReiter === 'geruest' &&"), auf = ab("aktReiter === 'aufmass' &&")
    expect(angebot).toBeGreaterThan(0)
    const zwischen = (von: number, bis: number, text: string) => { const i = quelle.indexOf(text, von); return i > von && i < bis }
    expect(zwischen(angebot, abr, '<AngebotBlock')).toBe(true)
    expect(zwischen(angebot, abr, "data-testid='cockpit-planung'")).toBe(true)
    expect(zwischen(abr, mat, '<ProjektAbrechnung')).toBe(true)
    expect(zwischen(mat, ger, '<MaterialBlock')).toBe(true)
    expect(zwischen(mat, ger, "data-testid='cockpit-uebergabe'")).toBe(true)
    expect(zwischen(ger, auf, "data-testid='cockpit-geruest'")).toBe(true)
    expect(zwischen(ger, auf, "data-testid='cockpit-sicherheit'")).toBe(true)
    expect(quelle.indexOf("data-testid='cockpit-fassade-bearbeiten'")).toBeGreaterThan(auf)
    expect(quelle.indexOf("data-testid='cockpit-freimeldungen'")).toBeGreaterThan(auf)
    expect(quelle.indexOf("data-testid='cockpit-blatt'")).toBeGreaterThan(auf)
  })

  it('zeigt das Bearbeiten eines Bereichs oben unter den Reitern und wechselt dorthin', () => {
    expect(quelle).toMatch(/\{bereichEdit && \(\s*<div ref=\{editorRef\}/)
    expect(quelle).toContain("setReiter(bereichEdit.nr === 2 ? 'aufmass' : bereichEdit.nr === 5 ? 'material' : 'geruest')")
    expect(quelle).toContain('{!bereichEdit && (')
  })

  it('schließt ein offenes Formular, wenn man den Reiter wechselt', () => {
    expect(quelle).toContain('const waehleReiter = (id: Reiter) => {')
    expect(quelle).toContain('onClick={() => waehleReiter(t.id)}')
    expect(quelle).toContain("setBereichEdit((e) => (e && (e.nr === 2 ? 'aufmass' : e.nr === 5 ? 'material' : 'geruest') !== id ? null : e))")
  })

  it('Sprungmarken des Projektablaufs wählen den Reiter', () => {
    expect(quelle).toContain("'#cockpit-angebot': 'angebot'")
    expect(quelle).toContain("'#cockpit-abrechnung': 'abrechnung'")
    expect(quelle).toContain("'#cockpit-material': 'material'")
    expect(quelle).toContain("addEventListener('hashchange'")
  })
})

describe('Cockpit: Grundriss aus Schritt 1 kommt von selbst an', () => {
  it('übernimmt nach dem Laden des Projekts nur leere Felder und lässt eine Schätzhöhe aus', () => {
    expect(quelle).toContain('uebernimmGrundriss(step2, ohneSchaetzung, false)')
    expect(quelle).toContain('{ ...daten, hoehe_geschaetzt: undefined }')
    expect(quelle).toContain('}, [projekt])')
  })

  it('löscht die Marke im Browser erst nach erfolgreichem Speichern', () => {
    const i = quelle.indexOf('const gespeichert = r.geaendert > 0')
    expect(i).toBeGreaterThan(0)
    const nachher = quelle.slice(i, i + 400)
    expect(nachher).toContain('if (gespeichert) markeWeg()')
    // vor dem Speichern wird sie nicht entfernt
    const davor = quelle.slice(quelle.indexOf('const grundrissAuto'), i)
    expect(davor).not.toMatch(/removeItem\('scaffold_grundriss_fresh'\)\s*\n/)
  })

  it('zeigt eine Meldung und öffnet die Vorschau nur, wenn noch etwas offen ist', () => {
    expect(quelle).toContain('aus dem Grundriss ins Aufmaß übernommen. Bitte die Hauptfassade prüfen.')
    expect(quelle).toContain('if (offenBleibt.length > 0 || !gespeichert)')
  })
})

describe('Cockpit: Fußleiste „Weiter“ verwirft die Eingabe nicht mehr', () => {
  it('speichert, wenn der Bereich schon offen ist, und öffnet danach den nächsten', () => {
    expect(quelle).toContain('if (bereichEdit && bereichEdit.nr === c.naechster!.nr)')
    expect(quelle).toContain("'Speichern & weiter'")
    expect(quelle).toContain('async function bereichSpeichern(): Promise<boolean>')
    expect(quelle).toContain('weiterNachSpeichern.current = true')
    expect(quelle).toContain('bereichOeffnen(nr)')
  })
})
