// ============================================================
// SCAFFOLD OS – GAEB-Ausschreibung im Angebot (reine Logik)
//
// Wird eine GAEB-Ausschreibung als Angebot angelegt, stehen die Positionen des Leistungsverzeichnisses (OZ, Kurz- und Langtext,
// Menge, Einheit, Preis) im Projekt (step1.lvPositionen). Damit zeigt das Angebots-PDF alle Positionen wie im LV, und aus dem
// gespeicherten Angebot lässt sich jederzeit die Angebotsdatei (X84) für die Vergabestelle erzeugen.
// ============================================================

import { kodiereGaeb, leseLv, schreibeX84, x84Name } from '@/lib/gaeb-angebot'
import { bereinigeLvPositionen, lvUebersicht, type LvPosition } from '@/lib/lv-preise'

/** Eine Position der Preisseite (aus lib/gaeb.parseGaebPositions) */
export interface GaebPreisZeile { oz: string; menge: number; einheit: string; text: string; einzelpreis: number | null }

/**
 * LV-Positionen fürs Angebot. Mit der vollen Ordnungszahl und Kurz- und Langtext aus der Datei, wenn die Positionen der Datei
 * zu denen der Preisseite passen (gleiche Anzahl und gleiche Reihenfolge), sonst mit den Angaben der Preisseite.
 */
export function lvPositionenAusGaeb(xml: string, zeilen: GaebPreisZeile[]): LvPosition[] {
  let lv: ReturnType<typeof leseLv> | null = null
  try { lv = leseLv(xml) } catch { lv = null }
  const passt = !!lv && lv.positionen.length === zeilen.length && lv.positionen.every((p, i) => p.oz.endsWith(zeilen[i].oz) && p.einheit === zeilen[i].einheit)
  const roh = zeilen.map((z, i) => {
    const p = passt ? lv!.positionen[i] : null
    return {
      nr: p?.oz || z.oz,
      text: p ? [p.kurztext, p.langtext].filter(Boolean).join('\n') : z.text,
      menge: z.menge, einheit: z.einheit, einzelpreis: z.einzelpreis,
    }
  })
  return bereinigeLvPositionen(roh)
}

/** Ältere GAEB-Angebote haben nur die Materialliste: daraus werden die Positionen mit Ordnungszahl, Text, Menge, Einheit und Preis. */
export function lvPositionenAusMaterialliste(materialList: unknown): LvPosition[] {
  if (!Array.isArray(materialList)) return []
  return bereinigeLvPositionen(
    materialList.filter((m: any) => m?.category === 'GAEB-Position')
      .map((m: any) => ({ nr: m.articleNumber, text: m.name, menge: m.quantity, einheit: m.unit, einzelpreis: m.unitPrice })),
  )
}

/** Positionen eines Projekts: gespeicherte LV-Positionen, sonst (ältere GAEB-Angebote) aus der Materialliste. */
export function gaebProjektPositionen(data: any): LvPosition[] {
  const gespeichert = bereinigeLvPositionen(data?.step1?.lvPositionen)
  if (gespeichert.length) return gespeichert
  return data?.gaeb ? lvPositionenAusMaterialliste(data?.kiResult?.materialList) : []
}

export interface GaebDatei { name: string; daten: Uint8Array; typ: string }

/** Angebotsdatei (X84) mit den Preisen des Angebots; Positionen ohne Preis bleiben ohne Preis. */
export function gaebAngebotDatei(data: any): { datei: GaebDatei; offen: number; summe: number } {
  const xml: string = data?.gaeb?.quelle_xml
  if (!xml) throw new Error('In diesem Angebot ist keine GAEB-Datei gespeichert.')
  const pos = gaebProjektPositionen(data)
  const u = lvUebersicht(pos, data?.kiResult)
  const lv = leseLv(xml)
  const name = x84Name(String(data.gaeb.dateiname || 'Angebot'))
  // Preis je Position der Datei: bei gleicher Anzahl nach Reihenfolge, sonst über die Ordnungszahl (Positionen mit Menge 0 fehlen im Angebot)
  const gleich = lv.positionen.length === pos.length
  const preise: Record<number, number | null> = {}
  lv.positionen.forEach((p, i) => {
    let k = gleich ? i : pos.findIndex((x) => x.nr === p.oz)
    if (k < 0) { const treffer = pos.map((x, j) => (x.nr && p.oz.endsWith(x.nr) ? j : -1)).filter((j) => j >= 0); k = treffer.length === 1 ? treffer[0] : -1 }
    preise[p.index] = k >= 0 ? u.zeilen[k].ep : null
  })
  const x84 = schreibeX84(xml, preise)
  return { datei: { name, daten: kodiereGaeb(x84), typ: 'application/xml' }, offen: u.nOffen, summe: u.summe }
}

/** Die ausgeschriebene Datei (X83) als XML, so wie sie beim Anlegen eingelesen wurde (ein GAEB 90 / D83 liegt dann als GAEB-XML vor). */
export function gaebAusschreibungDatei(data: any): GaebDatei {
  const xml: string = data?.gaeb?.quelle_xml
  if (!xml) throw new Error('In diesem Angebot ist keine GAEB-Datei gespeichert.')
  const basis = String(data.gaeb.dateiname || 'Ausschreibung').replace(/\.(x8\d|d8\d|xml)$/i, '')
  return { name: `${basis}.X83`, daten: kodiereGaeb(xml), typ: 'application/xml' }
}
