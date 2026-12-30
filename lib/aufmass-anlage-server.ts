// ============================================================
// SCAFFOLD OS – Zusammenstellung zum Aufmaß als Anlage der Rechnung (nur Server)
//
// Lädt Auftrag, Kunde und Firma, rechnet das Aufmaß zum festgehaltenen Stichtag der Rechnung und erzeugt die
// Zusammenstellung mit eingebetteter Schrift (Liberation Sans, wie die Rechnungs-PDF der E-Rechnung), damit sie
// an die PDF/A-3-Rechnung angehängt werden darf. Zusammenführen der Seiten mit pdf-lib.
// ============================================================
import { readFile } from 'fs/promises'
import path from 'path'
import { PDFDocument } from 'pdf-lib'
import type { jsPDF } from 'jspdf'
import { normalisiereStand, type AufmassStand } from './aufmass-kern'
import { anlageKopf, ergebnisZumStand, standFuerRechnung, type AnlageStand } from './aufmass-anlage'
import { erzeugeZusammenstellungPdf, type ZusammenstellungKopf } from './aufmass-zusammenstellung-pdf'
import { normalisiereZwischenaufmasse } from './zwischenaufmass'
import { erzeugeFeldmassAnlagePdf, feldmassZurRechnung, type FeldmassAnlageDaten } from './feldmass-anlage'

export interface AnlageVerbindung { url: string; headers: Record<string, string> }
export interface AnlageRechnung { id?: string; invoice_number?: string | null; invoice_date?: string | null; project_id?: string | null; customer_id?: string | null; projektnummer?: string | null }
export interface AnlageErgebnis { pdf: Uint8Array; lfdNr: number; stichtag: string; seiten: number }

const SCHRIFT = 'LiberationSans'
let schriftCache: { regular: string; bold: string } | null = null

async function schriftBase64(): Promise<{ regular: string; bold: string }> {
  if (schriftCache) return schriftCache
  const dir = path.join(process.cwd(), 'lib/assets')
  const [r, b] = await Promise.all([readFile(path.join(dir, 'LiberationSans-Regular.ttf')), readFile(path.join(dir, 'LiberationSans-Bold.ttf'))])
  schriftCache = { regular: r.toString('base64'), bold: b.toString('base64') }
  return schriftCache
}

/** Schrift im jsPDF-Dokument registrieren (normal, bold; italic nutzt die normale Datei). */
export async function schriftRegistrierer(): Promise<(doc: jsPDF) => void> {
  const s = await schriftBase64()
  return (doc) => {
    doc.addFileToVFS('LiberationSans-Regular.ttf', s.regular)
    doc.addFileToVFS('LiberationSans-Bold.ttf', s.bold)
    doc.addFont('LiberationSans-Regular.ttf', SCHRIFT, 'normal')
    doc.addFont('LiberationSans-Bold.ttf', SCHRIFT, 'bold')
    doc.addFont('LiberationSans-Regular.ttf', SCHRIFT, 'italic')
  }
}

async function lies<T>(v: AnlageVerbindung, pfad: string): Promise<T | null> {
  const r = await fetch(`${v.url}/rest/v1/${pfad}`, { headers: v.headers })
  if (!r.ok) return null
  const j = (await r.json()) as T[]
  return j?.[0] ?? null
}

export interface AnlageDaten { stand: AufmassStand; anlage: AnlageStand; kopf: ZusammenstellungKopf }

/** Daten der Anlage (für Server-PDF und Browser-PDF gleich); null, wenn die Rechnung keinen festgehaltenen Aufmaßstand hat. */
export async function anlageDaten(v: AnlageVerbindung, inv: AnlageRechnung): Promise<AnlageDaten | null> {
  if (!inv.project_id || !inv.invoice_number) return null
  const projekt = await lies<{ id: string; name: string | null; adresse: string | null; customer_id: string | null; data: unknown }>(v, `projects?id=eq.${inv.project_id}&select=id,name,adresse,customer_id,data`)
  if (!projekt) return null
  const data = (projekt.data && typeof projekt.data === 'object' ? (projekt.data as Record<string, unknown>) : {})
  if (!data.aufmassStand) return null
  const stand = normalisiereStand(data.aufmassStand)
  const anlage = standFuerRechnung(stand, inv.invoice_number)
  if (!anlage) return null
  const kundeId = inv.customer_id || projekt.customer_id
  const [kunde, firma] = await Promise.all([
    kundeId ? lies<{ name: string; street: string | null; zip: string | null; city: string | null; kundennummer: string | number | null }>(v, `customers?id=eq.${kundeId}&select=name,street,zip,city,kundennummer`) : Promise.resolve(null),
    lies<{ company_name: string | null; street: string | null; zip: string | null; city: string | null }>(v, 'company_settings?select=company_name,street,zip,city&limit=1'),
  ])
  const kopf = anlageKopf({ firma, kunde, projekt, rechnungNr: inv.invoice_number, rechnungsdatum: inv.invoice_date || anlage.abrechnung.festgehaltenAm, projektnummer: inv.projektnummer ?? null, lfdNr: anlage.lfdNr })
  return { stand, anlage, kopf }
}

/** Zusammenstellung zur Rechnung als PDF mit eingebetteter Schrift; null ohne festgehaltenen Stand. */
export async function zusammenstellungFuerRechnung(v: AnlageVerbindung, inv: AnlageRechnung): Promise<AnlageErgebnis | null> {
  const d = await anlageDaten(v, inv)
  if (!d) return null
  const ergebnis = ergebnisZumStand(d.stand, d.anlage)
  const doc = erzeugeZusammenstellungPdf(ergebnis, d.kopf, { schrift: SCHRIFT, vorbereiten: await schriftRegistrierer() })
  return { pdf: new Uint8Array(doc.output('arraybuffer')), lfdNr: d.anlage.lfdNr, stichtag: d.anlage.abrechnung.stichtag, seiten: doc.getNumberOfPages() }
}

/** Anlage hinter die Rechnung hängen (Rechnung zuerst, dann alle Seiten der Zusammenstellung). */
export async function anlageAnhaengen(rechnung: Uint8Array, anlage: Uint8Array): Promise<Uint8Array> {
  const ziel = await PDFDocument.load(rechnung)
  const quelle = await PDFDocument.load(anlage)
  const seiten = await ziel.copyPages(quelle, quelle.getPageIndices())
  for (const s of seiten) ziel.addPage(s)
  return ziel.save()
}

/** Daten der Feldmaß-Anlage (Abschlag/Teilabrechnung/Schluss nach Feldern); null, wenn die Rechnung kein Zwischenaufmaß mit Feldmaß hat. */
export async function feldmassAnlageDaten(v: AnlageVerbindung, inv: AnlageRechnung): Promise<FeldmassAnlageDaten | null> {
  if (!inv.project_id || !inv.invoice_number) return null
  const projekt = await lies<{ id: string; name: string | null; adresse: string | null; customer_id: string | null; data: unknown }>(v, `projects?id=eq.${inv.project_id}&select=id,name,adresse,customer_id,data`)
  if (!projekt) return null
  const data = (projekt.data && typeof projekt.data === 'object' ? (projekt.data as Record<string, unknown>) : {})
  const liste = normalisiereZwischenaufmasse(data.zwischenaufmasse)
  const z = feldmassZurRechnung(liste, inv.invoice_number)
  if (!z) return null
  const kundeId = inv.customer_id || projekt.customer_id
  const [kunde, firma] = await Promise.all([
    kundeId ? lies<{ name: string; street: string | null; zip: string | null; city: string | null; kundennummer: string | number | null }>(v, `customers?id=eq.${kundeId}&select=name,street,zip,city,kundennummer`) : Promise.resolve(null),
    lies<{ company_name: string | null; street: string | null; zip: string | null; city: string | null }>(v, 'company_settings?select=company_name,street,zip,city&limit=1'),
  ])
  const kopf = anlageKopf({ firma, kunde, projekt, rechnungNr: inv.invoice_number, rechnungsdatum: inv.invoice_date || z.abgerechnetAm || z.stichtag, projektnummer: inv.projektnummer ?? null, lfdNr: z.nr })
  return { z, liste, kopf }
}

export interface FeldmassAnlageErgebnis { pdf: Uint8Array; nr: number; stichtag: string; seiten: number }

/** Feldmaß-Anlage zur Rechnung als PDF mit eingebetteter Schrift (für die PDF/A-3-Rechnung); null ohne Feldmaß-Abrechnung. */
export async function feldmassAnlageFuerRechnung(v: AnlageVerbindung, inv: AnlageRechnung): Promise<FeldmassAnlageErgebnis | null> {
  const d = await feldmassAnlageDaten(v, inv)
  if (!d) return null
  const doc = erzeugeFeldmassAnlagePdf(d, { schrift: SCHRIFT, vorbereiten: await schriftRegistrierer() })
  return { pdf: new Uint8Array(doc.output('arraybuffer')), nr: d.z.nr, stichtag: d.z.stichtag, seiten: doc.getNumberOfPages() }
}
