// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement, Paket 5: inhaltliche Prüfung der ausgefüllten Formblätter (reine Logik)
//
// pruefeInhalt     Pflichtangaben je Formular (Firma, Anschrift, Ort, Datum, Name des Erklärenden, Angebotssumme), Ankreuzgruppen
//                  (genau eine Rolle, höchstens eine Unternehmensgröße, sich ausschließende Erklärungen) und Abgleiche über mehrere
//                  Unterlagen (Angebotssumme = Leistungsverzeichnis brutto, Vergabenummer einheitlich, angekreuzte Anlagen liegen bei).
// pruefeNachweise  beigelegte Unternehmensdokumente: abgelaufen oder vor Ablauf der Angebots-/Bindefrist ablaufend.
// Erkannt wird an den Beschriftungen im Formular, nicht an festen Feldnummern: Die Regeln gelten für jede Fassung der Formblätter.
// Eine Plausibilitätsprüfung ersetzt nicht das Durchlesen: Ob eine Erklärung sachlich zutrifft, kann nur der Betrieb beurteilen.
// ============================================================

import type { Feld } from '@/lib/word-formular'
import { erkenneFelder } from '@/lib/ausschreibung-vorbelegung'
import type { Pruefpunkt } from '@/lib/ausschreibung-abgabe'

export interface FormularStand {
  dateiId: string
  name: string
  /** Formblatt-Nummer (z. B. „213“), falls bekannt */
  formblatt: string | null
  /** Felder des Originals */
  felder: Feld[]
  /** gespeicherte Eintragungen: Feldnummer → Text bzw. angekreuzt */
  werte: Record<string, string | boolean> | null
}
export interface InhaltUmfeld {
  vergabenummer?: string | null
  /** Summe der kalkulierten Leistungsverzeichnisse, netto; null = nichts kalkuliert */
  summeNetto: number | null
  /** Formblatt-Nummern der Unterlagen, die abgegeben werden */
  beiliegend: string[]
  /** Liegt ein kalkuliertes Leistungsverzeichnis bei? */
  lvLiegtBei: boolean
}

const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase()
const kurz = (s: string, n = 70) => { const t = (s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t }
const BEZEICHNUNG: Record<string, string> = {
  firma: 'Name des Unternehmens', strasse: 'Straße', plzOrt: 'PLZ und Ort', anschrift: 'Name und Anschrift des Unternehmens', ort: 'Ort', datum: 'Datum',
  erklaerender: 'Name des Erklärenden', angebotssumme: 'Angebotssumme', telefon: 'Telefon', email: 'E-Mail', vergabenummer: 'Vergabenummer',
}
const PFLICHT = ['firma', 'strasse', 'plzOrt', 'anschrift', 'ort', 'datum', 'erklaerender', 'angebotssumme']
const EMPFOHLEN = ['telefon', 'email']

/** Betrag aus einer Eingabe wie „166.666,43 €“, „166666.43“ oder „150.000“. */
export function leseBetrag(eingabe: string): number | null {
  let t = (eingabe || '').replace(/[€\s]|eur(o)?/gi, '')
  if (!t) return null
  if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
/** Formblatt-Nummern am Anfang einer Anlagenzeile: „221 / 222 223 | Angaben zur Kalkulation“ → 221, 222, 223. */
export function anlagenNummern(rechts: string): string[] {
  const erste = (rechts || '').split('|')[0].trim()
  return /^\d{3}(\s*[/,]?\s*\d{3})*$/.test(erste) ? erste.match(/\d{3}/g) ?? [] : []
}

interface Stand { f: Feld; text: string; an: boolean; label: string }
function standVon(s: FormularStand): Stand[] {
  return s.felder.map((f) => {
    const w = s.werte?.[String(f.index)]
    const text = typeof w === 'string' ? w : f.wert
    const an = typeof w === 'boolean' ? w : f.angekreuzt
    // Beschriftung eines Kästchens: Text dahinter, sonst die Zelle rechts daneben
    return { f, text: (text || '').trim(), an, label: norm(f.kontext.danach) || norm(f.kontext.rechts) }
  })
}

/** Inhaltliche Prüfung aller ausgefüllten Formulare. Punkte ohne Befund werden nicht gemeldet. */
export function pruefeInhalt(formulare: FormularStand[], u: InhaltUmfeld): Pruefpunkt[] {
  const punkte: Pruefpunkt[] = []
  const brutto = u.summeNetto != null && u.summeNetto > 0 ? Math.round(u.summeNetto * 119) / 100 : null
  const sollNr = norm(u.vergabenummer || '').replace(/\s/g, '')

  for (const s of formulare) {
    const stand = standVon(s)
    const jeIndex = new Map(stand.map((x) => [x.f.index, x]))
    const melde = (schwere: 'fehler' | 'warnung', text: string) => punkte.push({ schwere, text: `${s.name}: ${text}`, dateiId: s.dateiId })

    // 1. Pflichtangaben
    // Steht dieselbe Angabe mehrfach im Formular (eine Zeile je Nachunternehmer oder je Mitglied einer Bietergemeinschaft), müssen nicht
    // alle Zeilen gefüllt sein: Dann genügt eine.
    const treffer = erkenneFelder(s.felder)
    const gefuellt = new Map<string, number>(), anzahl = new Map<string, number>()
    for (const t of treffer) { if (t.ueberName) continue; anzahl.set(t.schluessel, (anzahl.get(t.schluessel) ?? 0) + 1); if (jeIndex.get(t.index)?.text) gefuellt.set(t.schluessel, (gefuellt.get(t.schluessel) ?? 0) + 1) }
    const gemeldet = new Set<string>()
    for (const t of treffer) {
      const x = jeIndex.get(t.index)
      if (!x) continue
      if (!x.text) {
        if (!t.ueberName && (anzahl.get(t.schluessel) ?? 0) > 1) {
          if ((gefuellt.get(t.schluessel) ?? 0) > 0 || gemeldet.has(t.schluessel)) continue
          gemeldet.add(t.schluessel)
        }
        if (PFLICHT.includes(t.schluessel)) melde('fehler', `„${BEZEICHNUNG[t.schluessel]}“ ist leer.`)
        else if (EMPFOHLEN.includes(t.schluessel)) melde('warnung', `„${BEZEICHNUNG[t.schluessel]}“ ist leer.`)
        continue
      }
      if (t.schluessel === 'datum' && !/\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}/.test(x.text)) melde('warnung', `„Datum“ sieht nicht nach einem Datum aus („${kurz(x.text, 20)}“).`)
      // von der Vergabestelle vorbelegte Nummern bleiben unberührt: geprüft wird nur, was im Betrieb eingetragen wurde
      if (t.schluessel === 'vergabenummer' && sollNr && typeof s.werte?.[String(t.index)] === 'string' && x.text !== (x.f.wert || '').trim() && norm(x.text).replace(/\s/g, '') !== sollNr) melde('fehler', `Die Vergabenummer „${kurz(x.text, 30)}“ weicht von der Ausschreibung ab („${u.vergabenummer}“).`)
      if (t.schluessel === 'angebotssumme') {
        const b = leseBetrag(x.text)
        if (b == null) melde('fehler', `Die Angebotssumme „${kurz(x.text, 25)}“ ist kein Betrag.`)
        else if (brutto != null && Math.abs(b - brutto) > 0.01) melde('fehler', `Die Angebotssumme ${eur(b)} stimmt nicht mit dem Leistungsverzeichnis überein (${eur(brutto)} einschließlich 19 % Umsatzsteuer).`)
      }
    }

    // 2. Ankreuzgruppen
    const kreuze = stand.filter((x) => x.f.art === 'kreuz')
    const gruppe = (re: RegExp) => kreuze.filter((x) => re.test(x.label))
    // Rolle des Unternehmens: genau eine
    const rolle = gruppe(/^(bewerber|bieter|mitglied der bewerber- bzw\. bietergemeinschaft|nachunternehmer|anderes unternehmen\d?)$/)
    if (rolle.length >= 3) {
      const an = rolle.filter((x) => x.an)
      if (an.length === 0) melde('fehler', 'Es ist nicht angekreuzt, als was das Unternehmen auftritt (Bewerber, Bieter, Mitglied einer Bietergemeinschaft, Nachunternehmer oder anderes Unternehmen).')
      else if (an.length > 1) melde('fehler', `Bei der Rolle des Unternehmens sind ${an.length} Kästchen angekreuzt, es darf nur eines sein.`)
    }
    // Unternehmensgröße: höchstens eine
    const groesse = gruppe(/^(kleinst-,?|klein- oder|mittleres unternehmen)$/)
    if (groesse.length >= 2 && groesse.filter((x) => x.an).length > 1) melde('fehler', 'Bei der Unternehmensgröße (Kleinst-, Klein- oder Mittleres Unternehmen) ist mehr als ein Kästchen angekreuzt.')
    // Erklärungen, die sich ausschließen
    const PAARE: { name: string; ja: RegExp; nein: RegExp; eineNoetig: boolean }[] = [
      { name: 'Handelsregister', ja: /im handelsregister eingetragen/, nein: /nicht zur eintragung in das handelsregister verpflichtet/, eineNoetig: true },
      { name: 'Handwerksrolle', ja: /in der handwerksrolle/, nein: /nicht zur eintragung in die handwerksrolle verpflichtet/, eineNoetig: false },
      { name: 'Berufsgenossenschaft', ja: /mitglied der berufsgenossenschaft/, nein: /keine verpflichtung zur mitgliedschaft in der berufsgenossenschaft/, eineNoetig: true },
      { name: 'Ausschlussgründe', ja: /^für mein\/unser unternehmen keine ausschlussgründe/, nein: /^(zwar )?für mein\/unser unternehmen ein ausschlussgrund/, eineNoetig: true },
    ]
    for (const p of PAARE) {
      const nein = kreuze.filter((x) => p.nein.test(x.label)), ja = kreuze.filter((x) => p.ja.test(x.label) && !p.nein.test(x.label))
      if (!ja.length || !nein.length) continue
      const jaAn = ja.some((x) => x.an), neinAn = nein.some((x) => x.an)
      if (jaAn && neinAn) melde('fehler', `${p.name}: Es sind Erklärungen angekreuzt, die sich gegenseitig ausschließen.`)
      else if (!jaAn && !neinAn && p.eineNoetig) melde('warnung', `${p.name}: Es ist nichts angekreuzt.`)
      if (p.name === 'Ausschlussgründe' && neinAn) melde('warnung', 'Es ist angekreuzt, dass ein Ausschlussgrund vorliegt. Bitte genau prüfen.')
    }
    // Angekreuzt, aber die Angabe direkt dahinter fehlt (z. B. Handelsregisternummer, Mitgliedsnummer)
    for (let i = 0; i < stand.length - 1; i++) {
      const k = stand[i], t = stand[i + 1]
      if (k.f.art !== 'kreuz' || !k.an || t.f.art !== 'text' || t.text) continue
      const davor = norm(t.f.kontext.davor), danach = norm(k.f.kontext.danach)
      if (davor.length >= 8 && danach.length >= 8 && (danach.startsWith(davor) || davor.endsWith(danach) || danach.startsWith(davor.slice(-30)))) melde('warnung', `Angekreuzt, aber die Angabe dahinter fehlt: „${kurz(t.f.kontext.davor)}“.`)
    }

    // 3. Anlagenverzeichnis (Angebotsschreiben): Angekreuztes muss beiliegen, Beiliegendes sollte angekreuzt sein
    const anlagen = kreuze.filter((x) => /^anlagen, die/.test(norm(x.f.kontext.oben)))
    const gesehen = new Set<string>()
    for (const x of anlagen) {
      const nummern = anlagenNummern(x.f.kontext.rechts).filter((n) => n !== s.formblatt)
      const titel = kurz((x.f.kontext.rechts || '').split('|').slice(1).join(' ').trim() || x.f.kontext.rechts, 50)
      if (nummern.length) {
        nummern.forEach((n) => gesehen.add(n))
        const dabei = nummern.filter((n) => u.beiliegend.includes(n))
        if (x.an && !dabei.length) melde('fehler', `Als Anlage ist „${nummern.join(' / ')} ${titel}“ angekreuzt, das Formblatt liegt aber nicht fertig bei.`)
        if (!x.an && dabei.length) melde('warnung', `Das Formblatt ${dabei.join(' / ')} liegt bei, ist im Anlagenverzeichnis aber nicht angekreuzt.`)
      } else if (/^leistungsverzeichnis/.test(norm(x.f.kontext.rechts))) {
        if (x.an && !u.lvLiegtBei) melde('warnung', 'Als Anlage ist das Leistungsverzeichnis angekreuzt, es liegt aber kein kalkuliertes Leistungsverzeichnis bei.')
        if (!x.an && u.lvLiegtBei) melde('warnung', 'Das Leistungsverzeichnis liegt bei, ist im Anlagenverzeichnis aber nicht angekreuzt.')
      }
    }
  }
  return punkte
}

export interface NachweisKurz { bezeichnung: string; gueltig_bis: string | null }
/** Beigelegte Nachweise: abgelaufen = Fehler; läuft vor Ende der Angebots- oder Bindefrist ab = Hinweis. */
export function pruefeNachweise(nachweise: NachweisKurz[], heute: string, a: { angebotsfrist?: string | null; bindefrist?: string | null }): Pruefpunkt[] {
  const punkte: Pruefpunkt[] = []
  const de = (d: string) => d.split('-').reverse().join('.')
  for (const n of nachweise) {
    const bis = (n.gueltig_bis || '').slice(0, 10)
    if (!bis) continue
    if (bis < heute) punkte.push({ schwere: 'fehler', text: `Nachweis „${n.bezeichnung}“ ist seit ${de(bis)} abgelaufen.` })
    else if (a.angebotsfrist && bis < a.angebotsfrist.slice(0, 10)) punkte.push({ schwere: 'fehler', text: `Nachweis „${n.bezeichnung}“ läuft am ${de(bis)} ab, also vor Ende der Angebotsfrist.` })
    else if (a.bindefrist && bis < a.bindefrist.slice(0, 10)) punkte.push({ schwere: 'warnung', text: `Nachweis „${n.bezeichnung}“ läuft am ${de(bis)} ab, also vor Ende der Bindefrist.` })
  }
  return punkte
}
