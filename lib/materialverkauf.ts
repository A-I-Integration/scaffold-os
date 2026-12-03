// ============================================================
// SCAFFOLD OS – Materialverkauf (Lager): Positionen, Summen, Prüfung
//
// Beträge werden in Cent gerechnet (keine Fließkomma-Abweichungen). Die Rechnung selbst rechnet die bestehende Rechnungsanlage
// (Menge × Einzelpreis, Steuer auf den Nettobetrag); die Summen hier stimmen damit überein und werden vor dem Abrechnen gegengeprüft.
// ============================================================

export interface VerkaufPosition {
  inventory_id: string
  sku: string
  bezeichnung: string
  einheit: string
  menge: number
  einzelpreis: number
}

export interface VerkaufSummen { nettoCent: number; ustCent: number; bruttoCent: number }

export const UST_SAETZE = [19, 7, 0] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const euroZuCent = (eur: number) => Math.round(eur * 100 + 1e-9)
export const centZuEuro = (c: number) => c / 100

/** Netto = Summe aus Menge × Einzelpreis je Position (auf Cent), Steuer auf den Nettobetrag, kaufmännisch gerundet. */
export function verkaufSummen(positionen: Pick<VerkaufPosition, 'menge' | 'einzelpreis'>[], ustSatz: number): VerkaufSummen {
  const nettoCent = positionen.reduce((s, p) => s + Math.round(p.menge * euroZuCent(p.einzelpreis)), 0)
  const ustCent = Math.round((nettoCent * ustSatz) / 100)
  return { nettoCent, ustCent, bruttoCent: nettoCent + ustCent }
}

/** Fälligkeit aus Verkaufsdatum (JJJJ-MM-TT) und Zahlungsziel in Tagen. */
export function faelligAm(datum: string, tage: number): string {
  const d = new Date(datum + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Positionen aus beliebigen Eingaben bereinigen (nur bekannte Felder, gültige Werte). */
export function bereinigeVerkaufPositionen(roh: unknown): VerkaufPosition[] {
  if (!Array.isArray(roh)) return []
  return roh.slice(0, 200).map((p) => {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const menge = Number(o.menge)
    const preis = Number(typeof o.einzelpreis === 'string' ? o.einzelpreis.replace(',', '.') : o.einzelpreis)
    return {
      inventory_id: String(o.inventory_id ?? ''),
      sku: String(o.sku ?? '').trim().slice(0, 60),
      bezeichnung: String(o.bezeichnung ?? '').trim().slice(0, 300),
      einheit: String(o.einheit ?? '').trim().slice(0, 20) || 'Stk.',
      menge: Number.isFinite(menge) ? menge : 0,
      einzelpreis: Number.isFinite(preis) ? Math.round(preis * 100) / 100 : -1,
    }
  })
}

/** Fehlermeldungen (leer = in Ordnung). `fuerAbrechnung`: strenger – Kunde, Lagerort und mindestens eine Position sind Pflicht. */
export function pruefeVerkauf(
  v: { customer_name?: string; lagerort_id?: string | null; tax_rate?: number; positions: VerkaufPosition[] },
  fuerAbrechnung: boolean,
): string[] {
  const f: string[] = []
  if (!v.customer_name || !v.customer_name.trim()) f.push('Bitte einen Kunden wählen oder anlegen.')
  if (fuerAbrechnung && (!v.lagerort_id || !UUID.test(v.lagerort_id))) f.push('Bitte den Lagerort wählen, aus dem das Material ausgegeben wird.')
  if (v.tax_rate !== undefined && !(UST_SAETZE as readonly number[]).includes(v.tax_rate)) f.push('Umsatzsteuersatz ungültig (19 %, 7 % oder 0 %).')
  if (fuerAbrechnung && v.positions.length === 0) f.push('Bitte mindestens ein Material hinzufügen.')
  const gesehen = new Set<string>()
  v.positions.forEach((p, i) => {
    const n = `Position ${i + 1}`
    if (!UUID.test(p.inventory_id)) f.push(`${n}: Artikel ungültig.`)
    else if (gesehen.has(p.inventory_id)) f.push(`${n}: Der Artikel steht schon in einer anderen Position – bitte die Mengen zusammenfassen.`)
    else gesehen.add(p.inventory_id)
    if (!Number.isInteger(p.menge) || p.menge <= 0) f.push(`${n}: Die Menge muss eine ganze Zahl über 0 sein.`)
    if (!(p.einzelpreis >= 0)) f.push(`${n}: Bitte einen Preis eintragen (0 ist erlaubt).`)
  })
  return f
}
