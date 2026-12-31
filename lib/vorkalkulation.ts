// ============================================================
// SCAFFOLD OS – Vorkalkulation und Soll-Ist je Baustelle (reine Logik)
//
// Sollwerte (vom Büro je Baustelle eingetragen, nie vorbelegt außer dem Stundenvorschlag aus der Kalkulation):
//   sollStunden      geplante Arbeitsstunden
//   sollSatz         kalkulierter Kostensatz je Stunde in € (inkl. Lohnnebenkosten)
//   sollSpesen       geplante Spesen in €
//   sollFremdkosten  geplante externe Rechnungen (netto) in €
//   sollGeraete      geplante Kosten für Kran und Geräte in € (optional; leer = nicht geplant, zählt nicht zur Vollständigkeit)
//   istGeraete       bisher angefallene Kosten für Kran und Geräte in € (von Hand, es gibt dafür keine Buchung)
// Fahrzeuge und Gemeinkosten kommen aus den Kostensätzen des Betriebs (lib/kostensaetze.ts), dieselben wie im Deckungsbeitrag je Kunde:
//   Fahrzeuge  = Stunden × €/Std.          (Soll: Soll-Stunden, Ist: gebuchte Stunden)
//   Gemeinkost = Personalkosten × %        (Soll: Soll-Personalkosten, Ist: Ist-Personalkosten)
// Sind keine Sätze eingetragen und keine Geräte erfasst, bleibt alles wie bisher.
// Soll-Personalkosten = Soll-Stunden × Soll-Satz. Das Soll-Ergebnis = Auftragswert − Soll-Kosten, nur wenn Personal, Spesen und Fremdkosten ein Soll haben.
// Ampel je Kostenzeile: Ist über 100 % vom Soll = gelb, über 115 % = rot (wie beim Stunden-Vergleich).
// Hochrechnung (Annahme!): Ist-Kosten ÷ Abrechnungsfortschritt, nur zwischen 10 % und 100 % abgerechnet.
// ============================================================

export interface Vorkalkulation {
  sollStunden: number | null
  sollSatz: number | null
  sollSpesen: number | null
  sollFremdkosten: number | null
  sollGeraete: number | null
  istGeraete: number | null
}

export const LEERE_VORKALKULATION: Vorkalkulation = { sollStunden: null, sollSatz: null, sollSpesen: null, sollFremdkosten: null, sollGeraete: null, istGeraete: null }

const GRENZE: Record<keyof Vorkalkulation, number> = { sollStunden: 100000, sollSatz: 1000, sollSpesen: 10000000, sollFremdkosten: 100000000, sollGeraete: 100000000, istGeraete: 100000000 }
const NAME: Record<keyof Vorkalkulation, string> = { sollStunden: 'Soll-Stunden', sollSatz: 'Kalkulierter Stundensatz', sollSpesen: 'Soll-Spesen', sollFremdkosten: 'Soll-Fremdkosten', sollGeraete: 'Soll Kran und Geräte', istGeraete: 'Ist Kran und Geräte' }
const SCHLUESSEL = Object.keys(GRENZE) as (keyof Vorkalkulation)[]

const runde = (n: number) => Math.round(n * 100) / 100

/** Deutsche oder englische Schreibweise → Zahl; leer/ungültig → null */
function lese(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const t = v.trim().replace(/\s/g, '').replace(/€/g, '')
  if (!t) return null
  // „1.200“ und „1.234.567“ sind Tausenderpunkte (deutsch), „1234.5“ ist eine englische Dezimalzahl
  const tausender = /^\d{1,3}(\.\d{3})+$/.test(t)
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : tausender ? t.replace(/\./g, '') : t)
  return Number.isFinite(n) ? n : null
}

/** Prüft die Eingabe der Maske: Fehlertext oder null. Leer ist erlaubt (= nicht eingetragen). */
export function pruefeVorkalkulation(roh: unknown): string | null {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  for (const k of SCHLUESSEL) {
    const v = o[k]
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) continue
    const n = lese(v)
    if (n === null || n < 0) return `${NAME[k]}: bitte eine Zahl ab 0 eingeben.`
    if (n > GRENZE[k]) return `${NAME[k]}: höchstens ${GRENZE[k].toLocaleString('de-DE')} erlaubt.`
  }
  return null
}

export function normalisiereVorkalkulation(roh: unknown): Vorkalkulation {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const out = { ...LEERE_VORKALKULATION }
  for (const k of SCHLUESSEL) { const n = lese(o[k]); out[k] = n === null || n < 0 ? null : runde(Math.min(GRENZE[k], n)) }
  return out
}

export const hatVorkalkulation = (v: Vorkalkulation) => SCHLUESSEL.some((k) => v[k] !== null)

export type Ampel = 'ok' | 'gelb' | 'rot'
export interface SollIstZeile {
  schluessel: 'stunden' | 'personal' | 'spesen' | 'fremd' | 'fahrzeug' | 'gemein' | 'geraete' | 'kosten' | 'ergebnis'
  titel: string
  /** null = kein Sollwert eingetragen */
  soll: number | null
  ist: number
  /** Ist − Soll; null ohne Soll */
  differenz: number | null
  /** Ist in % vom Soll; null ohne Soll oder bei Soll 0 */
  prozent: number | null
  ampel: Ampel | null
}

export interface SollIst {
  zeilen: SollIstZeile[]
  /** true, wenn nicht alle Kostenarten ein Soll haben (Soll-Kosten und Soll-Ergebnis sind dann unvollständig) */
  unvollstaendig: boolean
  /** Hochrechnung der Endkosten bei gleichem Abrechnungsfortschritt (Annahme), sonst null */
  prognose: { kosten: number; ergebnis: number | null } | null
}

export interface IstWerte { stunden: number; personalkosten: number; spesen: number; fremdkosten: number; kostenGesamt: number }

function ampel(ist: number, soll: number | null): Ampel | null {
  if (soll === null || soll <= 0) return null
  const p = (ist / soll) * 100
  return p > 115 ? 'rot' : p > 100 ? 'gelb' : 'ok'
}

export interface SollIstSaetze { fahrzeugProStunde: number; gemeinkostenProzent: number }

export function berechneSollIst(vk: Vorkalkulation, ist: IstWerte, auftragswertNetto: number, prozentAbgerechnet: number | null, saetze?: SollIstSaetze | null): SollIst {
  const fzp = Math.max(0, saetze?.fahrzeugProStunde ?? 0)
  const gkp = Math.max(0, saetze?.gemeinkostenProzent ?? 0)
  const sollPersonal = vk.sollStunden !== null && vk.sollSatz !== null ? runde(vk.sollStunden * vk.sollSatz) : null
  const teile = [sollPersonal, vk.sollSpesen, vk.sollFremdkosten]
  const bekannt = teile.filter((t): t is number => t !== null)
  const unvollstaendig = bekannt.length < teile.length
  // Zusatzkosten: aus den Sätzen des Betriebs (Fahrzeuge, Gemeinkosten) und von Hand (Kran/Geräte). Sie zählen nicht zur Vollständigkeit.
  const sollFahrzeug = fzp > 0 && vk.sollStunden !== null ? runde(vk.sollStunden * fzp) : null
  const sollGemein = gkp > 0 && sollPersonal !== null ? runde(sollPersonal * (gkp / 100)) : null
  const sollGeraete = vk.sollGeraete
  const istFahrzeug = fzp > 0 ? runde(ist.stunden * fzp) : 0
  const istGemein = gkp > 0 ? runde(ist.personalkosten * (gkp / 100)) : 0
  const istGeraete = vk.istGeraete ?? 0
  const istZusatz = runde(istFahrzeug + istGemein + istGeraete)
  const sollZusatz = [sollFahrzeug, sollGemein, sollGeraete].filter((t): t is number => t !== null)
  const istKostenGesamt = runde(ist.kostenGesamt + istZusatz)
  const sollKosten = bekannt.length > 0 ? runde(bekannt.reduce((a, b) => a + b, 0) + sollZusatz.reduce((a, b) => a + b, 0)) : null
  const sollErgebnis = !unvollstaendig && sollKosten !== null && auftragswertNetto > 0 ? runde(auftragswertNetto - sollKosten) : null
  const zeile = (schluessel: SollIstZeile['schluessel'], titel: string, soll: number | null, istWert: number, mitAmpel = true): SollIstZeile => ({
    schluessel, titel, soll, ist: runde(istWert),
    differenz: soll === null ? null : runde(istWert - soll),
    prozent: soll === null || soll <= 0 ? null : Math.round((istWert / soll) * 1000) / 10,
    ampel: mitAmpel ? ampel(istWert, soll) : null,
  })
  const istErgebnis = auftragswertNetto > 0 ? runde(auftragswertNetto - istKostenGesamt) : 0
  const zeilen = [
    zeile('stunden', 'Arbeitsstunden', vk.sollStunden, ist.stunden),
    zeile('personal', 'Personalkosten', sollPersonal, ist.personalkosten),
    zeile('spesen', 'Spesen', vk.sollSpesen, ist.spesen),
    zeile('fremd', 'Externe Rechnungen (netto)', vk.sollFremdkosten, ist.fremdkosten),
    ...(fzp > 0 ? [zeile('fahrzeug', 'Fahrzeuge (Satz je Stunde)', sollFahrzeug, istFahrzeug)] : []),
    ...(gkp > 0 ? [zeile('gemein', 'Gemeinkosten (Zuschlag)', sollGemein, istGemein)] : []),
    ...(vk.sollGeraete !== null || vk.istGeraete !== null ? [zeile('geraete', 'Kran und Geräte', sollGeraete, istGeraete)] : []),
    zeile('kosten', 'Kosten gesamt', unvollstaendig ? null : sollKosten, istKostenGesamt),
    { schluessel: 'ergebnis' as const, titel: 'Ergebnis bei voller Abrechnung', soll: sollErgebnis, ist: istErgebnis, differenz: sollErgebnis === null ? null : runde(istErgebnis - sollErgebnis), prozent: null, ampel: null },
  ]
  let prognose: SollIst['prognose'] = null
  if (prozentAbgerechnet !== null && prozentAbgerechnet >= 10 && prozentAbgerechnet <= 100 && istKostenGesamt > 0) {
    const kosten = runde(istKostenGesamt / (prozentAbgerechnet / 100))
    prognose = { kosten, ergebnis: auftragswertNetto > 0 ? runde(auftragswertNetto - kosten) : null }
  }
  return { zeilen, unvollstaendig, prognose }
}
