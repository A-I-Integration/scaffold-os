// ============================================================
// SCAFFOLD OS – Materialvermietung: Positionen, Mietzeit, Preisvorschau, Prüfung (reine Logik, Beträge in Cent)
//
// Jede Position hat ein Preismodell: Woche, Monat, Tag oder Pauschale. Woche und Monat ergeben auf Basis der vorgesehenen
// Mietzeit einen Vorschauwert; ohne vorgesehenes Ende bleibt der Wert dieser Position offen. Die endgültige Summe berechnet
// die Rechnung später aus der tatsächlichen Rückgabe (Bundle 4).
// ============================================================

export type VermietungStatus = 'entwurf' | 'angeboten' | 'aktiv' | 'zurueckgegeben' | 'abgerechnet'
export const STATUS_LABEL: Record<VermietungStatus, string> = {
  entwurf: 'Entwurf', angeboten: 'Angeboten', aktiv: 'Aktiv – Material draußen', zurueckgegeben: 'Zurück im Lager', abgerechnet: 'Abgerechnet',
}
export const UST_SAETZE = [19, 7, 0] as const

export type VermietungKategorie = 'lager' | 'fremd'
export type Preismodell = 'woche' | 'monat' | 'tag' | 'pauschale' | 'listenanteil'
export const PREISMODELL_LABEL: Record<Preismodell, string> = { woche: 'je Woche', monat: 'je Monat', tag: 'je Tag', pauschale: 'Pauschale', listenanteil: '% vom Listenpreis je Woche' }
export const PREISMODELLE: Preismodell[] = ['woche', 'monat', 'tag', 'pauschale', 'listenanteil']
/** Üblicher Mietsatz bei „% vom Listenpreis je Woche“ (im Angebot je Position änderbar). */
export const STANDARD_MIETSATZ = 0.625

export interface VermietungPosition {
  kategorie: VermietungKategorie
  /** Lagerartikel (Pflicht bei kategorie = 'lager') – '' bei Fremdmaterial */
  inventory_id: string
  sku: string
  bezeichnung: string
  einheit: string
  /** Menge (ganze Zahl bei Lager, auch Dezimalzahlen bei Fremdmaterial wie Länge) */
  menge: number
  preismodell: Preismodell
  /** Preis je Einheit und Zeitperiode bzw. Pauschalpreis je Einheit; bei „% vom Listenpreis“ der Listenpreis je Einheit */
  einzelpreis: number
  /** Nur Preismodell „listenanteil“: Mietsatz in Prozent des Listenpreises je Woche (z. B. 0,625) */
  satz?: number
  /** Gewicht je Einheit in kg (z. B. aus der Teileliste des Herstellers); fehlt = unbekannt */
  gewicht_kg?: number
  /** Eigener Mietzeitraum dieser Position (JJJJ-MM-TT). Fehlt `von`, gilt der Zeitraum des Angebots. `bis` leer = Ende offen. */
  von?: string
  bis?: string
}

export interface VermietungSummen { nettoCent: number; ustCent: number; bruttoCent: number; offenePositionen: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const euroZuCent = (eur: number) => Math.round(eur * 100 + 1e-9)
export const centZuEuro = (c: number) => c / 100
const istIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Mietdauer zwischen zwei Daten (inklusive), in Tagen. Fehlt eines, null. Beginn nach Ende → 0. */
export function mietTage(beginn: string, ende: string | null): number | null {
  if (!istIso(beginn) || !ende || !istIso(ende)) return null
  const a = Date.UTC(+beginn.slice(0, 4), +beginn.slice(5, 7) - 1, +beginn.slice(8, 10))
  const b = Date.UTC(+ende.slice(0, 4), +ende.slice(5, 7) - 1, +ende.slice(8, 10))
  return Math.max(0, Math.round((b - a) / 86400000) + 1)
}
/** Mietende aus Mietbeginn und Anzahl voller Wochen (Beginn und Ende zählen mit: 1 Woche = 7 Miettage). null bei ungültiger Eingabe. */
export function mietendeAusWochen(beginn: string, wochen: number): string | null {
  if (!istIso(beginn) || !Number.isInteger(wochen) || wochen < 1 || wochen > 520) return null
  const d = new Date(Date.UTC(+beginn.slice(0, 4), +beginn.slice(5, 7) - 1, +beginn.slice(8, 10)) + (wochen * 7 - 1) * 86400000)
  return d.toISOString().slice(0, 10)
}
/** Mietwochen: jede angefangene Woche zählt voll (aufrunden). */
export const mietWochen = (tage: number) => Math.ceil(tage / 7)
/** Mietmonate: jeder angefangene Monat zählt voll (aufrunden); ein Monat = 30 Tage pauschal. */
export const mietMonate = (tage: number) => Math.ceil(tage / 30)

/** Menge der Zeitperioden je Preismodell. null = offenes Ende, pauschale ist immer 1. */
export function zeitFaktor(modell: Preismodell, tage: number | null): number | null {
  if (modell === 'pauschale') return 1
  if (tage === null) return null
  if (modell === 'tag') return Math.max(0, tage)
  if (modell === 'woche' || modell === 'listenanteil') return mietWochen(tage)
  return mietMonate(tage)
}

/** Mietdauer in Tagen für eine Position: eigener Zeitraum, sonst die Tage des ganzen Angebots. */
export const tageFuerPosition = (p: { von?: string; bis?: string }, standardTage: number | null): number | null =>
  p.von ? mietTage(p.von, p.bis || null) : standardTage

/** Gesamtwert des vermieteten Materials nach Herstellerpreisliste (Stück × Listenpreis, netto, Cent). Nur Positionen „% vom Listenpreis“. */
export const herstellerWertCent = (positionen: Pick<VermietungPosition, 'menge' | 'einzelpreis' | 'preismodell'>[]): number =>
  positionen.reduce((summe, p) => (p.preismodell === 'listenanteil' ? summe + Math.round(p.menge * euroZuCent(p.einzelpreis)) : summe), 0)

/** Netto je Position (Cent). null = offen (Mietzeit fehlt und das Modell braucht sie). */
/** Mietpreis je Einheit und Woche in Euro bei „% vom Listenpreis“ (ungerundet, 4 Nachkommastellen genügen für die Anzeige). */
export const wochenmieteJeEinheit = (listenpreis: number, satz: number) => (listenpreis * satz) / 100

export function positionNettoCent(p: Pick<VermietungPosition, 'menge' | 'einzelpreis' | 'preismodell'> & { satz?: number }, tage: number | null): number | null {
  const f = zeitFaktor(p.preismodell, tage)
  if (f === null) return null
  // Listenanteil: Menge × Wochen × Listenpreis × Satz %, erst am Ende auf Cent gerundet (wie im bisherigen Angebot der Firma)
  if (p.preismodell === 'listenanteil') return Math.round(p.menge * f * euroZuCent(p.einzelpreis) * (p.satz ?? STANDARD_MIETSATZ) / 100 + 1e-9)
  return Math.round(p.menge * f * euroZuCent(p.einzelpreis))
}

/** Vorschau-Summen. offenePositionen = Positionen ohne feste Mietzeit. */
export function vermietungSummen(positionen: (Pick<VermietungPosition, 'menge' | 'einzelpreis' | 'preismodell'> & { satz?: number; von?: string; bis?: string })[], tage: number | null, ustSatz: number): VermietungSummen {
  let netto = 0, offen = 0
  for (const p of positionen) {
    const n = positionNettoCent(p, tageFuerPosition(p, tage))
    if (n === null) offen++; else netto += n
  }
  const ust = Math.round((netto * ustSatz) / 100)
  return { nettoCent: netto, ustCent: ust, bruttoCent: netto + ust, offenePositionen: offen }
}

/** Rohdaten in saubere Positionen. Unbekannte Felder werden verworfen. */
export function bereinigePositionen(roh: unknown): VermietungPosition[] {
  if (!Array.isArray(roh)) return []
  return roh.slice(0, 200).map((p) => {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const kat: VermietungKategorie = o.kategorie === 'fremd' ? 'fremd' : 'lager'
    const modell = PREISMODELLE.includes(o.preismodell as Preismodell) ? (o.preismodell as Preismodell) : 'woche'
    const menge = Number(o.menge)
    const preis = Number(typeof o.einzelpreis === 'string' ? o.einzelpreis.replace(',', '.') : o.einzelpreis)
    const satzRoh = Number(typeof o.satz === 'string' ? o.satz.replace(',', '.') : o.satz)
    const gew = Number(typeof o.gewicht_kg === 'string' ? o.gewicht_kg.replace(',', '.') : o.gewicht_kg)
    return {
      kategorie: kat,
      inventory_id: String(o.inventory_id ?? ''),
      sku: String(o.sku ?? '').trim().slice(0, 60),
      bezeichnung: String(o.bezeichnung ?? '').trim().slice(0, 300),
      einheit: String(o.einheit ?? '').trim().slice(0, 20) || (kat === 'lager' ? 'Stk.' : ''),
      menge: Number.isFinite(menge) ? menge : 0,
      preismodell: modell,
      einzelpreis: Number.isFinite(preis) ? Math.round(preis * 100) / 100 : -1,
      ...(modell === 'listenanteil' ? { satz: Number.isFinite(satzRoh) && satzRoh >= 0 && satzRoh <= 100 ? Math.round(satzRoh * 10000) / 10000 : STANDARD_MIETSATZ } : {}),
      ...(Number.isFinite(gew) && gew > 0 ? { gewicht_kg: Math.round(gew * 1000) / 1000 } : {}),
      ...(istIso(o.von) ? { von: o.von, ...(istIso(o.bis) ? { bis: o.bis } : {}) } : {}),
    }
  })
}

/** Fehlermeldungen für Entwurf oder Angebot. `fuerAngebot` = Kunde und mindestens eine Position Pflicht. */
export function pruefeVermietung(
  v: { customer_name?: string; mietbeginn?: string; mietende_vorgesehen?: string | null; tax_rate?: number; positions: VermietungPosition[] },
  fuerAngebot: boolean,
): string[] {
  const f: string[] = []
  if (!v.customer_name || !v.customer_name.trim()) f.push('Bitte einen Kunden wählen oder anlegen.')
  if (!v.mietbeginn || !istIso(v.mietbeginn)) f.push('Bitte den Mietbeginn eintragen.')
  if (v.mietende_vorgesehen) {
    if (!istIso(v.mietende_vorgesehen)) f.push('Mietende ungültig.')
    else if (v.mietbeginn && istIso(v.mietbeginn) && v.mietende_vorgesehen < v.mietbeginn) f.push('Das Mietende liegt vor dem Mietbeginn.')
  }
  if (v.tax_rate !== undefined && !(UST_SAETZE as readonly number[]).includes(v.tax_rate)) f.push('Umsatzsteuersatz ungültig (19 %, 7 % oder 0 %).')
  if (fuerAngebot && v.positions.length === 0) f.push('Bitte mindestens eine Position hinzufügen.')
  const gesehen = new Set<string>()
  v.positions.forEach((p, i) => {
    const n = `Position ${i + 1}`
    if (p.kategorie === 'lager') {
      // Derselbe Artikel darf mehrfach stehen, wenn die Positionen verschiedene Mietzeiträume haben
      const schluessel = `${p.inventory_id}|${p.von ?? ''}|${p.bis ?? ''}`
      if (!UUID.test(p.inventory_id)) f.push(`${n}: Lagerartikel ungültig – bitte aus dem Lager wählen.`)
      else if (gesehen.has(schluessel)) f.push(`${n}: Der Lagerartikel steht schon in einer Position mit demselben Mietzeitraum – bitte die Mengen zusammenfassen.`)
      else gesehen.add(schluessel)
      if (!Number.isInteger(p.menge) || p.menge <= 0) f.push(`${n}: Die Menge muss eine ganze Zahl über 0 sein.`)
    } else {
      if (!p.bezeichnung.trim()) f.push(`${n}: Bitte die Bezeichnung des Fremdmaterials eintragen.`)
      if (!(p.menge > 0)) f.push(`${n}: Die Menge muss größer als 0 sein.`)
    }
    if (p.von && p.bis && p.bis < p.von) f.push(`${n}: Das Mietende liegt vor dem Mietbeginn.`)
    if (!(p.einzelpreis >= 0)) f.push(`${n}: Bitte einen Preis eintragen (0 ist erlaubt).`)
    if (p.preismodell === 'listenanteil' && !(p.satz !== undefined && p.satz >= 0 && p.satz <= 100)) f.push(`${n}: Der Mietsatz muss zwischen 0 und 100 % liegen.`)
  })
  return f
}
