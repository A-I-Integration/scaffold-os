import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ansprechpartnerAusZustaendigem } from '@/lib/kunde-vorbelegung'

const kunde = { contact_person: 'Frau Kunde', phone: '111', email: 'info@k.de' }
const leer = { ansprechpartnerName: '', ansprechpartnerTelefon: '', ansprechpartnerEmail: '' }
const polier = { id: '1', name: 'Polier Paul', email: 'paul@k.de', phone: '222', mobil: '333', is_primary: false, zustaendig_fuer: ['baustelle'] }
const chef = { id: '2', name: 'Chef', email: 'chef@k.de', phone: '444', is_primary: true, zustaendig_fuer: [] }

describe('Ansprechpartner der Baustelle aus dem Zuständigen', () => {
  it('leere Felder bekommen die Daten des für „Baustelle“ Zuständigen', () => {
    expect(ansprechpartnerAusZustaendigem(leer, [polier, chef], kunde)).toEqual({ ansprechpartnerName: 'Polier Paul', ansprechpartnerTelefon: '222', ansprechpartnerEmail: 'paul@k.de' })
  })
  it('Felder mit dem Kundenwert werden ersetzt, selbst Eingetragenes bleibt', () => {
    const vorbelegt = { ansprechpartnerName: 'Frau Kunde', ansprechpartnerTelefon: '111', ansprechpartnerEmail: 'selbst@x.de' }
    expect(ansprechpartnerAusZustaendigem(vorbelegt, [polier], kunde)).toEqual({ ansprechpartnerName: 'Polier Paul', ansprechpartnerTelefon: '222', ansprechpartnerEmail: 'selbst@x.de' })
  })
  it('ohne ausdrücklich Zuständigen ändert sich nichts (Hauptansprechpartner reicht nicht)', () => {
    expect(ansprechpartnerAusZustaendigem(leer, [chef], kunde)).toEqual(leer)
    expect(ansprechpartnerAusZustaendigem(leer, [], kunde)).toEqual(leer)
  })
  it('Mobil, wenn kein Festnetz hinterlegt ist', () => {
    expect(ansprechpartnerAusZustaendigem(leer, [{ ...polier, phone: '' }], kunde).ansprechpartnerTelefon).toBe('333')
  })
})

describe('Anbindung', () => {
  it('Aufmaß Schritt 1 trägt den Zuständigen bei jeder Kundenwahl ein', () => {
    const s = readFileSync('app/aufmass/schritt1/page.tsx', 'utf8')
    expect(s.match(/zustaendigenEintragen\(k\)/g)?.length).toBe(2)
    expect(s).toContain("ansprechpartnerAusZustaendigem(prev, j.contacts, k, 'baustelle')")
  })
  it('Neue Anfrage zeigt den für „Anfrage“ Zuständigen als Hinweis', () => {
    const s = readFileSync('components/NeueAnfrageDialog.tsx', 'utf8')
    expect(s).toContain("ansprechpartnerFuer(j.contacts as KontaktKurz[], 'anfrage')")
    expect(s).toContain('anfrage-zustaendig')
  })
})
