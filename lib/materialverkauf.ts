// ============================================================
// SCAFFOLD OS – Materialverkauf (Lager): Positionen, Summen, Prüfung
//
// Beträge werden in Cent gerechnet (keine Fließkomma-Abweichungen). Die Rechnung selbst rechnet die bestehende Rechnungsanlage
// (Menge × Einzelpreis, Steuer auf den Nettobetrag); die Summen hier stimmen damit überein und werden vor dem Abrechnen gegengeprüft.
// ============================================================

/** Unterposition einer Hauptposition (z. B. Einzelteile eines Fahrgerüsts im Herstellerangebot): Menge und Bezeichnung, aber ohne eigenen Preis. */
export interface VerkaufUnterposition { pos: string; sku: string; bezeichnung: string; einheit: string; menge: number; beschreibung?: string }

export interface VerkaufPosition {
  inventory_id: string
  sku: string
  bezeichnung: string
  einheit: string
  menge: number
  einzelpreis: number
  /** Position ohne Lagerbezug (Material direkt vom Hersteller): wird nicht aus dem Lager gebucht, inventory_id ist leer. */
  ohne_lager?: boolean
  /** Listenpreis (€) und Nachlass (%) des Kunden; Einzelpreis = Listenpreis abzüglich Nachlass. Nur zur Anzeige, gerechnet wird mit dem Einzelpreis. */
  listenpreis?: number
  nachlass?: number
  /** Einkaufsbetrag der ganzen Position (€, Menge × Einkaufspreis) für die Marge-Anzeige. Erscheint nie auf Angebot oder Rechnung. */
  ek_betrag?: number
  /** Alternativposition (Variante zum Vergleich): steht auf dem Angebot, zählt aber nicht in die Summe und kommt nicht auf die Rechnung. */
  alternativ?: boolean
  /** Unterpositionen laut Herstellerangebot; stehen im Angebot unter der Position, zählen nicht in die Summe */
  unterpositionen?: VerkaufUnterposition[]
  /** Positionsnummer laut Herstellerangebot (z. B. „10“ oder „10.1“): steht im Angebot an Stelle der laufenden Nummer, damit es dem Herstellerangebot 1:1 entspricht */
  hersteller_pos?: string
  /** Beschreibung und enthaltene Artikel der Position (mehrzeilig), erscheint unter der Position im Angebot */
  beschreibung?: string
}

export interface VerkaufSummen { nettoCent: number; ustCent: number; bruttoCent: number }

export const UST_SAETZE = [19, 7, 0] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const euroZuCent = (eur: number) => Math.round(eur * 100 + 1e-9)
export const centZuEuro = (c: number) => c / 100

/** Netto = Summe aus Menge × Einzelpreis je Position (auf Cent), Steuer auf den Nettobetrag, kaufmännisch gerundet. */
export function verkaufSummen(positionen: Pick<VerkaufPosition, 'menge' | 'einzelpreis' | 'alternativ'>[], ustSatz: number): VerkaufSummen {
  const nettoCent = positionen.filter((p) => !p.alternativ).reduce((s, p) => s + Math.round(p.menge * euroZuCent(p.einzelpreis)), 0)
  const ustCent = Math.round((nettoCent * ustSatz) / 100)
  return { nettoCent, ustCent, bruttoCent: nettoCent + ustCent }
}

/** Fälligkeit aus Verkaufsdatum (JJJJ-MM-TT) und Zahlungsziel in Tagen. */
export function faelligAm(datum: string, tage: number): string {
  const d = new Date(datum + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Einzelpreis aus Listenpreis und Nachlass in Prozent, auf Cent gerundet. */
export const preisMitNachlass = (listenpreis: number, nachlassProzent: number) =>
  Math.round(listenpreis * (1 - nachlassProzent / 100) * 100 + 1e-9) / 100

export const istLagerPosition = (p: Pick<VerkaufPosition, 'ohne_lager'>) => !p.ohne_lager

const kurz = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
export function bereinigeUnter(roh: unknown): VerkaufUnterposition[] {
  if (!Array.isArray(roh)) return []
  return roh.slice(0, 300).map((u) => {
    const o = (u && typeof u === 'object' ? u : {}) as Record<string, unknown>
    const m = Number(typeof o.menge === 'string' ? o.menge.replace(',', '.') : o.menge)
    const pos = kurz(o.pos, 12)
    const bes = typeof o.beschreibung === 'string' ? o.beschreibung.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, 1000) : ''
    return { pos: /^\d+(?:\.\d+){0,3}$/.test(pos) ? pos : '', sku: kurz(o.sku, 60), bezeichnung: kurz(o.bezeichnung, 300), einheit: kurz(o.einheit, 20) || 'Stk.', menge: Number.isFinite(m) && m >= 0 ? m : 0, ...(bes ? { beschreibung: bes } : {}) }
  }).filter((u) => u.bezeichnung || u.sku)
}

/** Positionen aus beliebigen Eingaben bereinigen (nur bekannte Felder, gültige Werte). */
export function bereinigeVerkaufPositionen(roh: unknown): VerkaufPosition[] {
  if (!Array.isArray(roh)) return []
  return roh.slice(0, 200).map((p) => {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const menge = Number(o.menge)
    const preis = Number(typeof o.einzelpreis === 'string' ? o.einzelpreis.replace(',', '.') : o.einzelpreis)
    const ohneLager = o.ohne_lager === true
    const optZahl = (v: unknown, min: number, max: number) => {
      if (v === undefined || v === null || v === '') return undefined
      const n = Number(typeof v === 'string' ? v.replace(',', '.') : v)
      return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : undefined
    }
    const listenpreis = optZahl(o.listenpreis, 0, 10_000_000)
    const nachlass = optZahl(o.nachlass, 0, 100)
    const ek = optZahl(o.ek_betrag, 0, 100_000_000)
    return {
      ...(ohneLager ? { ohne_lager: true } : {}),
      ...(listenpreis !== undefined ? { listenpreis } : {}),
      ...(nachlass !== undefined ? { nachlass } : {}),
      ...(ek !== undefined ? { ek_betrag: ek } : {}),
      ...(o.alternativ === true ? { alternativ: true } : {}),
      ...(bereinigeUnter(o.unterpositionen).length ? { unterpositionen: bereinigeUnter(o.unterpositionen) } : {}),
      ...(typeof o.hersteller_pos === 'string' && /^\d+(?:\.\d+){0,3}$/.test(o.hersteller_pos.trim()) ? { hersteller_pos: o.hersteller_pos.trim() } : {}),
      ...(typeof o.beschreibung === 'string' && o.beschreibung.trim() ? { beschreibung: o.beschreibung.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, 3000) } : {}),
      inventory_id: ohneLager ? '' : String(o.inventory_id ?? ''),
      sku: String(o.sku ?? '').trim().slice(0, 60),
      bezeichnung: String(o.bezeichnung ?? '').trim().slice(0, 300),
      einheit: String(o.einheit ?? '').trim().slice(0, 20) || 'Stk.',
      menge: Number.isFinite(menge) ? menge : 0,
      einzelpreis: Number.isFinite(preis) ? Math.round(preis * 100) / 100 : -1,
    }
  })
}

/** Fehlermeldungen (leer = in Ordnung). `fuerAbrechnung`: strenger – Kunde, mindestens eine Position und (nur bei Lagerpositionen) der Lagerort sind Pflicht. */
export function pruefeVerkauf(
  v: { customer_name?: string; lagerort_id?: string | null; tax_rate?: number; positions: VerkaufPosition[] },
  fuerAbrechnung: boolean,
): string[] {
  const f: string[] = []
  if (!v.customer_name || !v.customer_name.trim()) f.push('Bitte einen Kunden wählen oder anlegen.')
  const hatLager = v.positions.some(istLagerPosition)
  if (fuerAbrechnung && hatLager && (!v.lagerort_id || !UUID.test(v.lagerort_id))) f.push('Bitte den Lagerort wählen, aus dem das Material ausgegeben wird.')
  if (v.tax_rate !== undefined && !(UST_SAETZE as readonly number[]).includes(v.tax_rate)) f.push('Umsatzsteuersatz ungültig (19 %, 7 % oder 0 %).')
  if (fuerAbrechnung && v.positions.length === 0) f.push('Bitte mindestens ein Material hinzufügen.')
  if (fuerAbrechnung && v.positions.length > 0 && v.positions.every((p) => p.alternativ)) f.push('Alle Positionen sind Alternativen. Bitte die gewählte Variante auf normal stellen (Haken bei „Alternativ“ entfernen).')
  const gesehen = new Set<string>()
  v.positions.forEach((p, i) => {
    const n = `Position ${i + 1}`
    if (p.ohne_lager) {
      if (!p.bezeichnung.trim()) f.push(`${n}: Bitte eine Bezeichnung eintragen.`)
      if (!(p.menge > 0)) f.push(`${n}: Die Menge muss größer als 0 sein.`)
    } else {
      if (!UUID.test(p.inventory_id)) f.push(`${n}: Artikel ungültig.`)
      else if (gesehen.has(p.inventory_id)) f.push(`${n}: Der Artikel steht schon in einer anderen Position – bitte die Mengen zusammenfassen.`)
      else gesehen.add(p.inventory_id)
      if (!Number.isInteger(p.menge) || p.menge <= 0) f.push(`${n}: Die Menge muss eine ganze Zahl über 0 sein.`)
    }
    if (!(p.einzelpreis >= 0)) f.push(`${n}: Bitte einen Preis eintragen (0 ist erlaubt).`)
  })
  return f
}
