import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { enthaelt, fuelle, platzhalterIn, PLATZHALTER, STANDARD_TEXT, unbekannte } from '@/lib/serienbrief'

describe('Serienbrief: Platzhalter', () => {
  it('füllt alle bekannten Platzhalter, auch mit Leerzeichen und Groß-/Kleinschreibung', () => {
    expect(fuelle('Hallo {{Name}}, {{ benutzername }} / {{PASSWORT}}', { Name: 'Anna', Benutzername: 'anna.b', Passwort: 'x7' })).toBe('Hallo Anna, anna.b / x7')
  })
  it('lässt fehlende Werte sichtbar stehen statt sie leer zu drucken', () => {
    expect(fuelle('Pw: {{Passwort}}', { Name: 'A' })).toBe('Pw: {{Passwort}}')
    expect(fuelle('Pw: {{Passwort}}', { Passwort: '' })).toBe('Pw: {{Passwort}}')
  })
  it('erkennt Tippfehler und das Passwort im Text', () => {
    expect(unbekannte('{{Name}} {{Namee}} {{Passwort}}')).toEqual(['Namee'])
    expect(enthaelt('Dein Passwort: {{Passwort}}', 'Passwort')).toBe(true)
    expect(enthaelt('Ohne', 'Passwort')).toBe(false)
    expect(platzhalterIn('{{Name}} und {{ Firma }}')).toEqual(['Name', 'Firma'])
  })
  it('die Standardvorlage benutzt nur bekannte Platzhalter', () => {
    expect(unbekannte(STANDARD_TEXT)).toEqual([])
    for (const p of ['Name', 'Benutzername', 'Passwort', 'Firma', 'Adresse']) expect(enthaelt(STANDARD_TEXT, p as (typeof PLATZHALTER)[number])).toBe(true)
  })
})

describe('Serienbrief: Oberfläche und Sicherheit', () => {
  const k = readFileSync('components/personal/Serienbrief.tsx', 'utf8')
  it('Passwörter werden nur nach Bestätigung vergeben und nicht fürs eigene Konto', () => {
    expect(k).toContain('window.confirm(')
    expect(k).toContain('NEUES Passwort')
    expect(k).toContain('mitPasswort && z.ich')
    expect(k).toContain("fetch('/api/admin/users/passwort'")
  })
  it('Passwörter werden nirgends gespeichert oder protokolliert', () => {
    expect(k).not.toMatch(/localStorage|sessionStorage|console\.(log|info|warn)/)
  })
  it('Reiter in Personal eingebaut', () => {
    const p = readFileSync('app/mitarbeiter/page.tsx', 'utf8')
    expect(p).toContain("{ key: 'serienbrief', label: '✉️ Serienbrief' }")
    expect(p).toContain("reiter === 'serienbrief' && <Serienbrief />")
  })
})

import { baueSerienbriefPdf, anschriftZeilen } from '@/lib/serienbrief-pdf'
import { setzeAktivesLayout } from '@/lib/dokument-layout-pdf'
import { STANDARD_LAYOUT } from '@/lib/dokument-layout'

const firma = { company_name: 'Muster GmbH', street: 'Musterweg 1', zip: '12345', city: 'Musterstadt', phone: '0123 456', email: 'info@muster.example' }
async function seitenTexte(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const dok = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise
  const aus: string[] = []
  for (let n = 1; n <= dok.numPages; n++) aus.push(((await (await dok.getPage(n)).getTextContent()).items as { str: string }[]).map((i) => i.str).join(' '))
  return aus
}

describe('Serienbrief: PDF auf Firmenpapier', () => {
  afterEach(() => setzeAktivesLayout(null))
  it('anschriftZeilen: Name, Straße, PLZ Ort; ohne Adresse nur der Name', () => {
    expect(anschriftZeilen('Max Mustermann', 'Hauptstraße 5, 54340 Longuich')).toEqual(['Max Mustermann', 'Hauptstraße 5', '54340 Longuich'])
    expect(anschriftZeilen('Max Mustermann', '')).toEqual(['Max Mustermann'])
    expect(anschriftZeilen('Max Mustermann', null)).toEqual(['Max Mustermann'])
  })
  it('ein Brief je Seite mit Anschrift, Ort und Datum, Betreff, Text und Fußzeile; langer Text läuft auf eine weitere Seite', async () => {
    setzeAktivesLayout({ layout: STANDARD_LAYOUT, logo: null, agbPdf: null })
    const kurz = await seitenTexte(await baueSerienbriefPdf([
      { betreff: 'Betreff A', text: 'Text A', empfaenger: ['Anna Beispiel', 'Weg 1', '12345 Ort'] },
      { betreff: 'Betreff B', text: 'Text B', empfaenger: ['Berta Beispiel'] },
    ], firma, '22.12.2026'))
    expect(kurz).toHaveLength(2)
    expect(kurz[0]).toContain('Anna Beispiel'); expect(kurz[0]).toContain('12345 Ort'); expect(kurz[0]).toContain('Musterstadt, 22.12.2026')
    expect(kurz[0]).toContain('Betreff A'); expect(kurz[0]).toContain('Text A'); expect(kurz[0]).toContain('Muster GmbH')
    expect(kurz[1]).toContain('Berta Beispiel'); expect(kurz[1]).not.toContain('Anna Beispiel')
    const lang = await seitenTexte(await baueSerienbriefPdf([{ betreff: 'A', text: Array.from({ length: 120 }, (_, i) => `Zeile ${i}`).join('\n'), empfaenger: ['X'] }], firma, '22.12.2026'))
    expect(lang.length).toBeGreaterThan(1)
  })
  it('Verdrahtung: Zugangsliste liefert die Adresse nur dem Admin, die Seite reicht sie an den Brief', () => {
    const r = readFileSync('app/api/admin/users/passwort/route.ts', 'utf8')
    expect(r).toContain("r.role === 'admin'"); expect(r).toContain('home_address'); expect(r).toContain('adresse: adressen.get(p.id)')
    const c = readFileSync('components/personal/Serienbrief.tsx', 'utf8')
    expect(c).toContain('anschriftZeilen(z.name, z.adresse)'); expect(c).toContain('stelleLayoutSicher()')
  })
  it('Mitarbeiter ohne Zugang werden angezeigt statt zu fehlen', () => {
    const r = readFileSync('app/api/admin/users/passwort/route.ts', 'utf8')
    expect(r).toContain('ohneZugang'); expect(r).toContain('status.eq.active'); expect(r).toContain('!mitLogin.has(x.user_id)')
    const c = readFileSync('components/personal/Serienbrief.tsx', 'utf8')
    expect(c).toContain('data-testid="serienbrief-ohne-zugang"'); expect(c).toContain('setOhneZugang(')
  })
})
