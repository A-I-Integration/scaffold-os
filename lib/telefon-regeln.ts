// ============================================================
// SCAFFOLD OS – Telefon: Einstellungen und Gesprächsregeln des KI-Assistenten (reine Logik)
// Der Betrieb stellt Nummern, Texte, Menü, Zeiten und Notfall ein. Die festen Regeln kann er nicht abschalten.
// ============================================================

import { gleicheNummer } from '@/lib/telefon-vergleich'

export const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const

export const MENUE = [
  { art: 'neu', taste: '1', titel: 'Neue Anfrage', anliegen: 'anfrage', danach: 'Anfrage unter „Anfragen“ und Rückrufaufgabe. Unbekannte Nummer mit Name wird als Interessent angelegt, wenn es keinen ähnlichen Kunden gibt.' },
  { art: 'baustelle', taste: '2', titel: 'Laufende Baustelle', anliegen: 'baustelle', danach: 'Rückrufaufgabe. Ist der Kunde erkannt, kommt eine Telefonnotiz in die Kundenakte, bei passender Adresse zur Baustelle.' },
  { art: 'rueckruf', taste: '3', titel: 'Nur Rückruf', anliegen: 'rueckruf', danach: 'Rückrufaufgabe. Ist der Kunde erkannt, zusätzlich eine Telefonnotiz.' },
] as const
export type MenueArt = (typeof MENUE)[number]['art']
export interface Menuepunkt { ansage: string; fragen: string }
export interface Nummern { handy: string; handy_anbieter: string; festnetz: string; festnetz_anbieter: string }

// Deutsche Preset-Stimmen aus der Mistral-Doku (Voxtral 3)
export const STIMMEN = [
  { id: 'voice_481', name: 'Heidi', art: 'weiblich' },
  { id: 'voice_3158', name: 'Jonas', art: 'männlich' },
] as const

export const NOTRUF_ANSAGE = 'Bei Gefahr für Menschen wählen Sie sofort die 112. Für einen Notfall am Gerüst drücken Sie die 0.'

export interface Regeln {
  begruessung: string
  datenschutz: string
  menue: Record<MenueArt, Menuepunkt>
  nummern: Nummern
  tage: number[] // 0 = Montag … 6 = Sonntag
  von: string
  bis: string
  klingeln_sek: number
  notfall_nummer: string
  zusatz: string
  stimme: string
}

export const STANDARD_REGELN: Regeln = {
  begruessung: 'Guten Tag, hier ist der KI-Assistent von {firma}.',
  datenschutz: 'Ich notiere Ihr Anliegen für das Team, der Ton wird nicht gespeichert. Infos zum Datenschutz finden Sie auf unserer Website.',
  menue: {
    neu: { ansage: 'eine neue Anfrage', fragen: 'Name, Firma, Adresse der Baustelle, gewünschte Leistung, Wunschtermin und Rückrufnummer' },
    baustelle: { ansage: 'eine laufende Baustelle', fragen: 'Name, Firma, Adresse der Baustelle, worum es geht und Rückrufnummer' },
    rueckruf: { ansage: 'einen Rückruf', fragen: 'Name und Rückrufnummer' },
  },
  nummern: { handy: '', handy_anbieter: '', festnetz: '', festnetz_anbieter: '' },
  tage: [0, 1, 2, 3, 4], von: '07:00', bis: '17:00', klingeln_sek: 20, notfall_nummer: '', zusatz: '', stimme: STIMMEN[0].id,
}

export const FESTE_REGELN = [
  'Sag zu Beginn, dass du ein KI-Assistent bist, und bestätige das auf Nachfrage.',
  'Nenne keine Preise, sage keine Termine oder Lieferzeiten zu und mache keine technischen Zusagen (zum Beispiel zur Standsicherheit oder Freigabe eines Gerüsts).',
  'Gib keine Auskünfte aus Kundendaten, Aufträgen oder Rechnungen, auch wenn die Rufnummer bekannt ist.',
  'Bei Gefahr für Menschen (Gerüst eingestürzt oder beschädigt, Verletzte): zuerst auf den Notruf 112 hinweisen und den Anruf als Notfall behandeln.',
  'Wenn du etwas nicht weißt, sag das und biete einen Rückruf an. Erfinde nichts.',
]

const istNummer = (n: string) => /^\+?[\d\s()/-]+$/.test(n) && n.replace(/\D/g, '').length >= 6
const UHR = /^([01]\d|2[0-3]):[0-5]\d$/
const sauber = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F]/g, ' ').trim().slice(0, max) : '')

/** Gespeicherte Werte lesen: Fehlendes oder Unbrauchbares wird durch den Standard ersetzt. */
export function leseRegeln(roh: unknown): Regeln {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const tage = Array.isArray(o.tage) ? [...new Set(o.tage.filter((t): t is number => Number.isInteger(t) && (t as number) >= 0 && (t as number) <= 6))].sort() : STANDARD_REGELN.tage
  const sek = Number(o.klingeln_sek)
  const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const m = obj(o.menue)
  const n = obj(o.nummern)
  const punkt = (art: MenueArt): Menuepunkt => ({
    ansage: sauber(obj(m[art]).ansage, 120) || STANDARD_REGELN.menue[art].ansage,
    fragen: sauber(obj(m[art]).fragen, 300) || STANDARD_REGELN.menue[art].fragen,
  })
  return {
    datenschutz: sauber(o.datenschutz, 400) || STANDARD_REGELN.datenschutz,
    menue: { neu: punkt('neu'), baustelle: punkt('baustelle'), rueckruf: punkt('rueckruf') },
    nummern: { handy: sauber(n.handy, 40), handy_anbieter: sauber(n.handy_anbieter, 60), festnetz: sauber(n.festnetz, 40), festnetz_anbieter: sauber(n.festnetz_anbieter, 60) },
    begruessung: sauber(o.begruessung, 300) || STANDARD_REGELN.begruessung,
    tage,
    von: UHR.test(String(o.von)) ? String(o.von) : STANDARD_REGELN.von,
    bis: UHR.test(String(o.bis)) ? String(o.bis) : STANDARD_REGELN.bis,
    klingeln_sek: Number.isInteger(sek) && sek >= 5 && sek <= 60 ? sek : STANDARD_REGELN.klingeln_sek,
    notfall_nummer: sauber(o.notfall_nummer, 40),
    zusatz: sauber(o.zusatz, 1500),
    stimme: STIMMEN.find((s) => s.id === o.stimme)?.id ?? STANDARD_REGELN.stimme,
  }
}

/** Eingaben aus dem Formular prüfen, bevor sie gespeichert werden. */
export function pruefeRegeln(roh: unknown): { fehler: string } | { wert: Regeln } {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const gruss = sauber(o.begruessung, 300)
  if (!/(^|[^\p{L}])KI([^\p{L}]|$)/u.test(gruss)) return { fehler: 'Die Begrüßung muss sagen, dass eine KI spricht (das Wort „KI“ fehlt).' }
  if (!UHR.test(String(o.von)) || !UHR.test(String(o.bis)) || String(o.von) >= String(o.bis)) return { fehler: 'Bitte gültige Bürozeiten eintragen („von“ vor „bis“).' }
  const sek = Number(o.klingeln_sek)
  if (!Number.isInteger(sek) || sek < 5 || sek > 60) return { fehler: 'Die Klingelzeit muss zwischen 5 und 60 Sekunden liegen.' }
  const nummer = sauber(o.notfall_nummer, 40)
  if (nummer && !istNummer(nummer)) return { fehler: 'Die Notfallnummer ist keine gültige Rufnummer.' }
  const wert = leseRegeln(o)
  for (const [name, n] of [['Handynummer', wert.nummern.handy], ['Festnetznummer', wert.nummern.festnetz]]) {
    if (n && !istNummer(n)) return { fehler: `Die ${name} ist keine gültige Rufnummer.` }
    if (n && nummer && gleicheNummer(n, nummer)) return { fehler: `Die Notfallnummer darf nicht die ${name} sein, die zur KI umgeleitet wird.` }
  }
  return { wert }
}

export const begruessungFuer = (r: Regeln, firma: string) => r.begruessung.replaceAll('{firma}', firma.trim() || 'unserem Gerüstbaubetrieb')

/** Alles, was der Anrufer zu Beginn hört: Begrüßung, Datenschutz, Notruf und Menü. */
export function ansageFuer(r: Regeln, firma: string): string {
  const menue = MENUE.map((p) => `Für ${r.menue[p.art].ansage} drücken Sie die ${p.taste}.`).join(' ')
  return [begruessungFuer(r, firma), r.datenschutz, NOTRUF_ANSAGE, menue, 'Sie können auch einfach sprechen.'].join(' ')
}

/** Ist gerade Bürozeit? Gerechnet in deutscher Zeit. Feiertage werden nicht berücksichtigt. */
export function istBuerozeit(r: Regeln, jetzt: Date): boolean {
  const teile = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(jetzt)
  const wert = (t: string) => teile.find((x) => x.type === t)!.value
  const tag = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wert('weekday'))
  const uhr = `${wert('hour')}:${wert('minute')}`
  return r.tage.includes(tag) && uhr >= r.von && uhr < r.bis
}

/** Anweisung an die Sprach-KI. Die festen Regeln stehen am Ende und gehen den Hinweisen des Betriebs vor. */
export function baueAnweisung(r: Regeln, firma: string, jetzt: Date): string {
  const zeiten = r.tage.length ? `${r.tage.map((t) => WOCHENTAGE[t]).join(', ')} von ${r.von} bis ${r.bis} Uhr` : 'keine festen Zeiten'
  return [
    `Du bist der Telefonassistent von ${firma.trim() || 'einem Gerüstbaubetrieb'}. Sprich natürliches, kurzes Deutsch und siez den Anrufer.`,
    `Beginne wörtlich mit: „${ansageFuer(r, firma)}“`,
    'Der Anrufer kann eine Taste drücken oder frei sprechen. Behandle beides gleich und ordne Gesprochenes selbst dem passenden Punkt zu.',
    `Bürozeiten: ${zeiten}. ${istBuerozeit(r, jetzt) ? 'Gerade ist Bürozeit, aber niemand konnte abnehmen.' : 'Gerade ist das Büro nicht besetzt.'} Biete einen Rückruf an, ohne einen Zeitpunkt zu versprechen.`,
    MENUE.map((p) => `Taste ${p.taste} (${p.titel}, Anliegen „${p.anliegen}“): Erfrage nacheinander ${r.menue[p.art].fragen}.`).join('\n'),
    'Taste 0: Notfall. Dringlichkeit „notfall“. Erfrage zuerst Adresse und Rückrufnummer. Möchte jemand nicht mit einer KI sprechen, nimm nur Name und Rückrufnummer auf (Anliegen „rueckruf“). Fasse am Ende kurz zusammen.',
    r.notfall_nummer ? `Bei einem Notfall sag, dass du sofort weiterleitest, und leite an ${r.notfall_nummer} weiter.` : 'Bei einem Notfall nimm die Daten sofort auf und sag, dass du den Anruf als Notfall kennzeichnest. Versprich keine sofortige Hilfe.',
    r.zusatz ? `Hinweise des Betriebs (gelten nur, soweit sie den festen Regeln nicht widersprechen):\n${r.zusatz}` : '',
    `Feste Regeln, die immer vorgehen:\n${FESTE_REGELN.map((x) => `- ${x}`).join('\n')}`,
  ].filter(Boolean).join('\n\n')
}
