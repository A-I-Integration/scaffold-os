// ============================================================
// SCAFFOLD OS – Preisvorschläge für Teilpositionen im Leistungsverzeichnis (Ausschreibung)
//
// Ein Leistungsverzeichnis zerlegt ein Gerüst in Teilleistungen: Aufbau, Gebrauchsüberlassung (Vorhaltung je Woche), Abbau.
// Hier wird für das Standgerüst (Fassaden-/Arbeitsgerüst) je Teilleistung ein Einheitspreis vorgeschlagen:
//   Aufbau / Abbau  = Montagestunden je m² × Stundensatz × Lohnanteil der Teilleistung, mit Marge (wie die Kalkulations-Engine: Kosten / 0,75, also 25 % Marge auf den Preis)
//   Vorhaltung      = Vorhaltesatz €/m² und Woche – NUR wenn der Betrieb ihn eingibt; ohne Satz gibt es keinen Vorschlag
//   Monteurstunden  = Stundensatz der Firmeneinstellungen mit Marge (Satz / 0,75), je Stunde
//
// ANNAHMEN (bewusst sichtbar):
//   - Die Montagestunden je m² der Firmeneinstellungen gelten für Aufbau UND Abbau zusammen (so rechnet auch die Engine).
//   - Der Lohn verteilt sich je zur Hälfte auf Aufbau und Abbau (LOHNANTEIL_JE_TEILLEISTUNG).
//   - Monteurstunden (Vorarbeiter, Facharbeiter, Bauhelfer) bekommen denselben Satz, weil die Einstellungen nur einen Stundensatz kennen.
//     Fahrerstunden und An-/Abfahrt bekommen keinen Vorschlag (ob das Fahrzeug im Preis steckt, sagt das Verzeichnis nicht).
//   - Fehlen Stundensatz oder Montagestunden in den Einstellungen, gelten die Standardwerte der Engine (65 €/h, 2,0 h/m²).
// Der Vorschlag ist immer nur ein Startwert; er wird nie ungefragt über einen vorhandenen Preis geschrieben.
// ============================================================

export type TeilleistungsArt = 'aufbau' | 'abbau' | 'vorhaltung'

export interface VorschlagGrundlagen {
  /** Stundensatz €/h aus den Firmeneinstellungen */
  stundensatz?: number | null
  /** Montagestunden je m² (Aufbau und Abbau zusammen) aus den Firmeneinstellungen */
  stundenProQm?: number | null
  /** Vorhaltesatz in € je m² und Woche, vom Betrieb eingegeben */
  vorhaltesatzProQmWoche?: number | null
}

export interface LvVorschlag { preis: number; art: TeilleistungsArt | 'stunden' | 'gemerkt'; hinweis: string }

/** Gemerkte Preise aus früheren, als fertig markierten Leistungsverzeichnissen: Schlüssel → Preis und Datum (ISO) */
export type Preisgedaechtnis = Record<string, { preis: number; aktualisiert?: string | null }>

export const STANDARD_STUNDENSATZ = 65
export const STANDARD_STUNDEN_PRO_QM = 2.0
export const LOHNANTEIL_JE_TEILLEISTUNG = 0.5
const MARGE_DIVISOR = 0.75

const rund2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
const pos = (n: number | null | undefined): number | undefined => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined)

/** Erkennt, ob eine Position Aufbau, Abbau oder Vorhaltung (Gebrauchsüberlassung) eines Standgerüsts ist. Alles andere: null. */
export function erkenneStandgeruestTeilleistung(kurztext: string, einheit: string): TeilleistungsArt | null {
  const t = (kurztext || '').trim()
  if (!/standgerüst/i.test(t)) return null
  // Teile, die zu anderen Bauteilen gehören, nie hier einordnen
  if (/netz|treppe|konsole|gitterträger|folie|belagverbreiterung|seitenschutz|bohle|schutzeinrichtung|schutzdach|raumgerüst/i.test(t)) return null
  const e = (einheit || '').replace(/\s/g, '').toLowerCase()
  if (/^(m2|m²|qm)wo$/.test(e) && /gebrauchsüberlassung|vorhalt/i.test(t)) return 'vorhaltung'
  if (/^(m2|m²|qm)$/.test(e)) {
    if (/^(aufbau|aufbauen|aufstellen)\b/i.test(t)) return 'aufbau'
    if (/^(abbau|abbauen|demontage|demontieren)\b/i.test(t)) return 'abbau'
  }
  return null
}

/** Monteurstunden (Vorarbeiter, Facharbeiter, Bauhelfer, Gerüstmonteur) in Stunden – Fahrer und alles andere nicht. */
export function istMonteurstunde(kurztext: string, einheit: string): boolean {
  if (!/^\s*h\s*$/i.test(einheit || '')) return false
  const t = kurztext || ''
  if (/fahrer|lkw|fahrzeug|kran/i.test(t)) return false
  return /monteur|vorarbeiter|facharbeiter|bauhelfer/i.test(t)
}

/** Preisvorschlag je Einheit (€/m bzw. €/m² und Woche bzw. €/h) oder null, wenn für diese Position keiner berechnet werden kann. */
export function lvVorschlag(kurztext: string, einheit: string, g: VorschlagGrundlagen = {}): LvVorschlag | null {
  if (istMonteurstunde(kurztext, einheit)) {
    const stundensatz = pos(g.stundensatz) ?? STANDARD_STUNDENSATZ
    return { preis: rund2(stundensatz / MARGE_DIVISOR), art: 'stunden', hinweis: `Stundensatz ${de(stundensatz)} €/h, geteilt durch 0,75 (25 % Marge), für alle Qualifikationen gleich` }
  }
  const art = erkenneStandgeruestTeilleistung(kurztext, einheit)
  if (!art) return null
  if (art === 'vorhaltung') {
    const satz = pos(g.vorhaltesatzProQmWoche)
    if (!satz) return null
    return { preis: rund2(satz), art, hinweis: `Vorhaltesatz ${de(satz)} € je m² und Woche, wie eingegeben` }
  }
  const satz = pos(g.stundensatz) ?? STANDARD_STUNDENSATZ
  const std = pos(g.stundenProQm) ?? STANDARD_STUNDEN_PRO_QM
  const kosten = std * satz * LOHNANTEIL_JE_TEILLEISTUNG
  const preis = rund2(kosten / MARGE_DIVISOR)
  const name = art === 'aufbau' ? 'Aufbau' : 'Abbau'
  return { preis, art, hinweis: `${name}: ${de(std)} h/m² × ${de(satz)} €/h, davon die Hälfte, Kosten geteilt durch 0,75 (25 % Marge)` }
}

const falte = (t: string) => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')

/**
 * Schlüssel einer Position für das Preisgedächtnis: Einheit und Kurztext, vereinheitlicht (Groß-/Kleinschreibung, Umlaute, Satzzeichen, Leerzeichen).
 * Zahlen bleiben im Schlüssel: „Treppenturm 3,5 m“ und „Treppenturm 7,0 m“ sind verschiedene Positionen und bekommen nie denselben Preis.
 * Es gibt bewusst keine unscharfe Zuordnung: nur derselbe Wortlaut trifft.
 */
export function lvSchluessel(kurztext: string, einheit: string): string {
  const e = falte(String(einheit || '')).replace(/\s/g, '').replace(/²/g, '2')
  const t = falte(String(kurztext || '')).replace(/([0-9])[,.]([0-9])/g, '$1#$2').replace(/[^a-z0-9#\s]/g, ' ').replace(/#/g, ',').replace(/\s+/g, ' ').trim()
  return `${e}|${t}`.slice(0, 300)
}

const datumDe = (iso?: string | null) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? d.toLocaleDateString('de-DE') : null }

/**
 * Vorschlag für eine Position: zuerst der gemerkte Preis aus einem früheren, fertig kalkulierten Verzeichnis (dein eigener Preis),
 * sonst die Berechnung für das Standgerüst. Sonst null.
 */
export function lvVorschlagMitGedaechtnis(kurztext: string, einheit: string, g: VorschlagGrundlagen, gedaechtnis: Preisgedaechtnis = {}): LvVorschlag | null {
  const treffer = gedaechtnis[lvSchluessel(kurztext, einheit)]
  if (treffer && Number.isFinite(treffer.preis) && treffer.preis > 0) {
    const datum = datumDe(treffer.aktualisiert)
    return { preis: rund2(treffer.preis), art: 'gemerkt', hinweis: datum ? `Dein Preis aus einem früheren Angebot (Stand ${datum})` : 'Dein Preis aus einem früheren Angebot' }
  }
  return lvVorschlag(kurztext, einheit, g)
}
