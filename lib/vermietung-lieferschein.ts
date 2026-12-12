// ============================================================
// SCAFFOLD OS – Lieferschein zur Materialvermietung (reine Logik): aus den Positionen der Vermietung die Teileliste
// (Pos., Menge, Art.-Nr., Bezeichnung, Gewicht) und die Kopf-Angaben für den Lieferschein-PDF bauen. Keine Preise: der Lieferschein
// geht an Lager, Fahrer und Kunde. Gewicht je Zeile = Menge × Gewicht je Einheit, nur wo das Gewicht bekannt ist.
// ============================================================

import type { VermietungPosition } from '@/lib/materialvermietung'
import type { DeliveryNote } from '@/lib/invoice-pdf'
import type { MjArtikel } from '@/lib/mj-katalog'

export interface TeilelisteZeile { pos: number; menge: number; einheit: string; artikelnr: string; bezeichnung: string; gewichtKg: number | null }

const rund = (n: number) => Math.round(n * 100 + 1e-9) / 100

export function teilelisteAusVermietung(positionen: VermietungPosition[]): { zeilen: TeilelisteZeile[]; gesamtKg: number; ohneGewicht: number } {
  const zeilen = positionen.filter((p) => p.menge > 0 && p.bezeichnung.trim()).map((p, i) => ({
    pos: i + 1,
    menge: p.menge,
    einheit: p.einheit || 'Stk.',
    artikelnr: p.sku || '',
    bezeichnung: p.bezeichnung.trim(),
    gewichtKg: p.gewicht_kg && p.gewicht_kg > 0 ? rund(p.menge * p.gewicht_kg) : null,
  }))
  return { zeilen, gesamtKg: rund(zeilen.reduce((s, z) => s + (z.gewichtKg ?? 0), 0)), ohneGewicht: zeilen.filter((z) => z.gewichtKg === null).length }
}

export interface LieferscheinVermietungEingabe {
  nummer: string
  customer_name: string
  customer_address: string | null
  mietbeginn: string
  bemerkung?: string | null
  /** Kopfzeilen der Teileliste (z. B. aus dem eingelesenen Hersteller-PDF) */
  kopf?: string[]
}

/** Lieferschein-Daten im Format des bestehenden Lieferschein-PDFs. Die Vermietungsnummer ist die Lieferscheinnummer. */
export function lieferscheinAusVermietung(v: LieferscheinVermietungEingabe, firma: unknown): { ln: DeliveryNote; leistung: string; einleitung: string } {
  return {
    ln: {
      id: v.nummer, ls_number: v.nummer, project_id: null, customer_name: v.customer_name, customer_address: v.customer_address,
      type: 'aufbau', performed_date: v.mietbeginn, materials: [], notes: v.bemerkung?.trim() || null,
      signed_by_name: null, signature_data_url: null, company_snapshot: firma, created_at: v.mietbeginn,
    },
    leistung: 'Materialvermietung',
    einleitung: 'Folgendes Material wurde zur Miete übergeben. Bitte Menge und Zustand bei Übergabe prüfen und den Empfang unten bestätigen.',
  }
}

/** Gewicht je Stück (kg) aus den Katalog-Attributen („Gewicht (kg)“ o. ä.); nicht lesbar = undefined. */
export function katalogGewichtKg(a: Pick<MjArtikel, 'attribute'>): number | undefined {
  const schluessel = Object.keys(a.attribute).find((k) => /^gewicht/i.test(k))
  if (!schluessel) return undefined
  const roh = a.attribute[schluessel]
  const n = typeof roh === 'number' ? roh : Number(String(roh).replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Art.-Nr. aus Hersteller-Exporten (z. B. „1205285“) in die Schreibweise der Preisliste („1205.285“) bringen; andere Formen bleiben unverändert. */
export function artikelnrWieKatalog(nr: string): string {
  const t = nr.trim()
  return /^\d{7}$/.test(t) ? `${t.slice(0, 4)}.${t.slice(4)}` : t
}

/** Gewicht je Stück aus dem Katalog für eine Art.-Nr. (erster Treffer mit lesbarem Gewicht); ohne Treffer undefined. */
export function katalogGewichtFuerArtikelnr(nr: string, nachNr: (nr: string) => Pick<MjArtikel, 'attribute'>[]): number | undefined {
  for (const a of nachNr(artikelnrWieKatalog(nr))) {
    const g = katalogGewichtKg(a)
    if (g) return g
  }
  return undefined
}

/** Katalogartikel als Fremdmaterial-Position der Vermietung (Menge 1, Mietpreis 0 – der Listenpreis ist ein Kaufpreis und wird nicht übernommen). */
export function positionAusKatalog(a: Pick<MjArtikel, 'nr' | 'untertitel' | 'gruppe' | 'attribute'>): VermietungPosition {
  const gewicht = katalogGewichtKg(a)
  return {
    kategorie: 'fremd', inventory_id: '', sku: a.nr, bezeichnung: (a.untertitel || a.gruppe).trim(), einheit: 'Stk.', menge: 1, preismodell: 'woche', einzelpreis: 0,
    ...(gewicht ? { gewicht_kg: gewicht } : {}),
  }
}
