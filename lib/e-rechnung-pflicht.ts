import { istInland } from '@/lib/land'

// ============================================================
// SCAFFOLD OS – E-Rechnung: darf eine Rechnung als „nur PDF“ per E-Mail raus?
//
// Grundlage (UStG § 14 Abs. 1 und § 27 Abs. 38): Zwischen inländischen Unternehmern ist die Rechnung als E-Rechnung
// (strukturiertes Format nach EN 16931, z. B. ZUGFeRD oder XRechnung) auszustellen. Eine PDF per E-Mail ist eine „sonstige Rechnung“.
// Übergang: Bis 31.12.2026 (Umsätze 2025/2026): Papier oder, mit Zustimmung des Empfängers, ein anderes elektronisches Format.
// 2027 (Umsätze 2027): nur für Aussteller mit Gesamtumsatz im Vorjahr (2026) von höchstens 800.000 € – mit Zustimmung des Empfängers.
// Ab 1.1.2028: keine Ausnahme mehr. Privatkunden sind von der Pflicht nicht betroffen.
//
// Die Regel sperrt nur „nur PDF“. ZUGFeRD und XRechnung bleiben immer erlaubt.
// Nicht abgebildet (bewusst, Stand der Prüfung): Kleinbetragsrechnungen, Fahrausweise, steuerfreie Umsätze nach § 4 Nr. 8–29 UStG.
// Diese Fälle werden hier wie normale Geschäftskunden-Rechnungen behandelt (also eher strenger als nötig).
// ============================================================

export const UMSATZGRENZE_EURO = 800_000

export type PflichtFall = 'frei' | 'zustimmung' | 'verboten' | 'unbekannt'
export interface PflichtErgebnis {
  fall: PflichtFall
  text: string
  /** Datum (JJJJ-MM-TT), an dem der Kunde dem PDF-Versand zugestimmt hat (Kundenakte); nur im Fall „zustimmung“ gefüllt */
  zustimmungAm?: string | null
}

export interface PflichtEingabe {
  /** Gesamtumsatz des Betriebs 2026 über 800.000 €? true = ja, false = nein, leer = nicht festgelegt */
  ueberGrenze: boolean | null | undefined
  /** 'gewerblich' oder 'privat' (Kundentyp); leer gilt wie gewerblich */
  kundentyp?: string | null
  /** Land des Kunden; leer gilt als Inland */
  land?: string | null
  /** Datum der Leistung (sonst Rechnungsdatum), Format JJJJ-MM-TT */
  stichtag?: string | null
  /** Tag des Versands, Format JJJJ-MM-TT */
  heute: string
}

const DATUM = /^\d{4}-\d{2}-\d{2}/

export const heuteBerlin = (jetzt: Date = new Date()): string => jetzt.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })

export function bewertePdfVersand(e: PflichtEingabe): PflichtErgebnis {
  if ((e.kundentyp || '').toLowerCase() === 'privat') {
    return { fall: 'frei', text: 'Privatkunden sind von der E-Rechnungspflicht nicht betroffen. Eine PDF ist erlaubt.' }
  }
  if (e.land && e.land.trim() && !istInland(e.land)) {
    return { fall: 'frei', text: 'Die Pflicht gilt nur zwischen inländischen Unternehmern. Für diesen Kunden (Ausland) ist eine PDF erlaubt.' }
  }
  const heute = DATUM.test(e.heute) ? e.heute.slice(0, 10) : heuteBerlin()
  const stichtag = e.stichtag && DATUM.test(e.stichtag) ? e.stichtag.slice(0, 10) : heute
  const zustimmungText = 'Eine PDF per E-Mail ist eine „sonstige Rechnung“. Sie ist nur mit Zustimmung des Kunden erlaubt.'

  if (heute >= '2028-01-01') {
    return { fall: 'verboten', text: 'Ab 1.1.2028 müssen alle Betriebe an inländische Geschäftskunden eine E-Rechnung (ZUGFeRD oder XRechnung) senden. „Nur PDF“ ist nicht mehr erlaubt.' }
  }
  if (heute < '2027-01-01') return { fall: 'zustimmung', text: zustimmungText }

  // Versand im Jahr 2027
  if (stichtag < '2027-01-01') {
    return { fall: 'verboten', text: 'Die Leistung liegt vor 2027, der Versand aber im Jahr 2027. Die Übergangsregel für 2025/2026 endete mit dem 31.12.2026. Bitte ZUGFeRD oder XRechnung senden. Im Zweifel beim Steuerberater nachfragen.' }
  }
  if (e.ueberGrenze === true) {
    return { fall: 'verboten', text: 'Dieser Betrieb hatte 2026 mehr als 800.000 € Gesamtumsatz. Seit 1.1.2027 muss er an inländische Geschäftskunden eine E-Rechnung (ZUGFeRD oder XRechnung) senden. „Nur PDF“ ist nicht erlaubt.' }
  }
  if (e.ueberGrenze === false) return { fall: 'zustimmung', text: zustimmungText + ' Diese Übergangsregel endet am 31.12.2027.' }
  return { fall: 'unbekannt', text: 'Für 2027 hängt es vom Gesamtumsatz 2026 ab (Grenze 800.000 €). Bitte unter Einstellungen → Zahlungen & Mahnwesen → E-Rechnung festlegen. Bis dahin ist „Nur PDF“ gesperrt. ZUGFeRD und XRechnung gehen immer.' }
}

/** Darf mit diesem Ergebnis als „nur PDF“ gesendet werden? (bei „zustimmung“ nur mit bestätigter Zustimmung) */
export const pdfErlaubt = (erg: PflichtErgebnis, zustimmungBestaetigt: boolean): boolean =>
  erg.fall === 'frei' || (erg.fall === 'zustimmung' && zustimmungBestaetigt)

/** Fehlende Kundenspalte (phase-246 noch nicht eingespielt) erkennen */
export const zustimmungSpalteFehlt = (text: string): boolean => /pdf_zustimmung_am/.test(text) && /(column|schema cache|PGRST204|PGRST200|42703)/i.test(text)

/** Fehlende Spalte (phase-245 noch nicht eingespielt) erkennen */
export const erechnungSpalteFehlt = (text: string): boolean => /erechnung_ueber_grenze/.test(text) && /(column|schema cache|PGRST204|PGRST200|42703)/i.test(text)

/** Wert aus der Datenbank: nur ein ausdrückliches true/false zählt, alles andere ist „nicht festgelegt“ */
export const grenzeAusWert = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null)

/**
 * Prüft das Datum einer vermerkten Zustimmung (JJJJ-MM-TT): muss ein echtes Datum sein, nicht in der Zukunft, nicht vor 2000.
 * Rückgabe: Fehlertext oder null, wenn in Ordnung.
 */
export function zustimmungDatumPruefen(wert: string, heute: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wert)
  if (!m) return 'Datum ungültig (erwartet JJJJ-MM-TT).'
  const [j, mo, t] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(j, mo - 1, t))
  if (d.getUTCFullYear() !== j || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== t) return 'Datum ungültig.'
  if (j < 2000) return 'Datum liegt zu weit zurück.'
  if (wert > heute) return 'Die Zustimmung kann nicht in der Zukunft liegen.'
  return null
}
