import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { ABSCHLUSS_FRAGE, frageUndSchliesseAb, projektAbschliessen } from '@/lib/projekt-abschluss'

const antwort = (ok: boolean, body: unknown) => ({ ok, json: async () => body }) as unknown as Response

describe('Projekt nach der Schlussrechnung abschließen und archivieren', () => {
  it('schließt ab und setzt die Phase; Phase-Fehler ist unschädlich', async () => {
    const calls: string[] = []
    const holen = vi.fn(async (url: string, init?: RequestInit) => { calls.push(url + ' ' + String(init?.body)); return url.includes('disposition') ? antwort(false, {}) : antwort(true, { success: true }) }) as unknown as typeof fetch
    expect(await projektAbschliessen('p1', holen)).toBeNull()
    expect(calls[0]).toContain('"status":"completed"'); expect(calls[0]).toContain('"archiviert":true')
    expect(calls[1]).toContain('"dispo_phase":"abgerechnet"')
  })
  it('Fehler beim Archivieren wird als Text mit Nachhol-Hinweis gemeldet', async () => {
    const holen = vi.fn(async () => antwort(false, { success: false, error: 'kaputt' })) as unknown as typeof fetch
    expect(await projektAbschliessen('p1', holen)).toContain('kaputt')
    expect(await projektAbschliessen('p1', holen)).toContain('nachholen')
  })
  it('Nein bei der Rückfrage: nichts passiert', async () => {
    expect(await frageUndSchliesseAb('p1', () => false)).toBe('abgelehnt')
    expect(ABSCHLUSS_FRAGE).toContain('wiederherstellen')
  })
  it('Rechnungen-Seite und Projekt-Cockpit (Rechnung aus Auftrag) nutzen dieselbe Rückfrage', () => {
    for (const f of ['components/rechnungen/RechnungenInhalt.tsx', 'components/SchlussrechnungDialog.tsx']) {
      const src = readFileSync(join(process.cwd(), f), 'utf8')
      expect(src).toContain('frageUndSchliesseAb(')
      expect(src).not.toContain('Projekt jetzt als abgeschlossen führen und archivieren?')
    }
  })
})
