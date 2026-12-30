// ============================================================
// SCAFFOLD OS – Telefon: Gesprächsregeln des KI-Assistenten (reine Logik)
// Der Betrieb stellt Begrüßung, Zeiten und Notfall ein. Die festen Regeln kann er nicht abschalten.
// ============================================================

export const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const

export interface Regeln {
  begruessung: string
  tage: number[] // 0 = Montag … 6 = Sonntag
  von: string
  bis: string
  klingeln_sek: number
  notfall_nummer: string
  zusatz: string
}

export const STANDARD_REGELN: Regeln = {
  begruessung: 'Guten Tag, Sie sind bei {firma}. Ich bin der KI-Assistent. Wie kann ich Ihnen helfen?',
  tage: [0, 1, 2, 3, 4], von: '07:00', bis: '17:00', klingeln_sek: 20, notfall_nummer: '', zusatz: '',
}

export const FESTE_REGELN = [
  'Sag zu Beginn, dass du ein KI-Assistent bist, und bestätige das auf Nachfrage.',
  'Nenne keine Preise, sage keine Termine oder Lieferzeiten zu und mache keine technischen Zusagen (zum Beispiel zur Standsicherheit oder Freigabe eines Gerüsts).',
  'Gib keine Auskünfte aus Kundendaten, Aufträgen oder Rechnungen, auch wenn die Rufnummer bekannt ist.',
  'Bei Gefahr für Menschen (Gerüst eingestürzt oder beschädigt, Verletzte): zuerst auf den Notruf 112 hinweisen und den Anruf als Notfall behandeln.',
  'Wenn du etwas nicht weißt, sag das und biete einen Rückruf an. Erfinde nichts.',
]

const UHR = /^([01]\d|2[0-3]):[0-5]\d$/
const sauber = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F]/g, ' ').trim().slice(0, max) : '')

/** Gespeicherte Werte lesen: Fehlendes oder Unbrauchbares wird durch den Standard ersetzt. */
export function leseRegeln(roh: unknown): Regeln {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const tage = Array.isArray(o.tage) ? [...new Set(o.tage.filter((t): t is number => Number.isInteger(t) && (t as number) >= 0 && (t as number) <= 6))].sort() : STANDARD_REGELN.tage
  const sek = Number(o.klingeln_sek)
  return {
    begruessung: sauber(o.begruessung, 300) || STANDARD_REGELN.begruessung,
    tage,
    von: UHR.test(String(o.von)) ? String(o.von) : STANDARD_REGELN.von,
    bis: UHR.test(String(o.bis)) ? String(o.bis) : STANDARD_REGELN.bis,
    klingeln_sek: Number.isInteger(sek) && sek >= 5 && sek <= 60 ? sek : STANDARD_REGELN.klingeln_sek,
    notfall_nummer: sauber(o.notfall_nummer, 40),
    zusatz: sauber(o.zusatz, 1500),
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
  if (nummer && (!/^\+?[\d\s()/-]+$/.test(nummer) || nummer.replace(/\D/g, '').length < 6)) return { fehler: 'Die Notfallnummer ist keine gültige Rufnummer.' }
  return { wert: leseRegeln(o) }
}

export const begruessungFuer = (r: Regeln, firma: string) => r.begruessung.replaceAll('{firma}', firma.trim() || 'unserem Gerüstbaubetrieb')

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
    `Beginne mit: „${begruessungFuer(r, firma)}“`,
    `Bürozeiten: ${zeiten}. ${istBuerozeit(r, jetzt) ? 'Gerade ist Bürozeit, aber niemand konnte abnehmen.' : 'Gerade ist das Büro nicht besetzt.'} Biete einen Rückruf an, ohne einen Zeitpunkt zu versprechen.`,
    'Erfrage nacheinander: Name, Firma, Anliegen, Adresse der Baustelle, gewünschte Leistung, Wunschtermin und Rückrufnummer. Fasse am Ende kurz zusammen.',
    r.notfall_nummer ? `Bei einem Notfall sag, dass du sofort weiterleitest, und leite an ${r.notfall_nummer} weiter.` : 'Bei einem Notfall nimm die Daten sofort auf und sag, dass du den Anruf als Notfall kennzeichnest. Versprich keine sofortige Hilfe.',
    r.zusatz ? `Hinweise des Betriebs (gelten nur, soweit sie den festen Regeln nicht widersprechen):\n${r.zusatz}` : '',
    `Feste Regeln, die immer vorgehen:\n${FESTE_REGELN.map((x) => `- ${x}`).join('\n')}`,
  ].filter(Boolean).join('\n\n')
}
