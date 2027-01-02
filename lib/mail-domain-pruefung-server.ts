import { resolveTxt } from 'node:dns/promises'
import { gemeinsamesKonto, zugeordnetesKonto } from '@/lib/mail-versand'
import { firmenKontoLesen } from '@/lib/microsoft-mail'
import { leseWunsch } from '@/lib/mail-absender'
import { bewerteSpf, bewerteDmarc, bewerteDkim, befundFuerDomain, domainAusAdresse, DKIM_SELEKTOREN, type Befund } from '@/lib/mail-domain-pruefung'

// ============================================================
// SCAFFOLD OS – Echtheit des Absenders: DNS-Abfrage (nur Lesen) und Bestimmung der Absenderadresse
// Die Adresse wird so bestimmt wie im Versand (lib/mail-versand.ts mailClient): gewähltes oder zugeordnetes Postfach,
// sonst das Microsoft-Firmenpostfach, sonst MAIL_FROM. Ergebnisse werden 10 Minuten zwischengespeichert.
// ============================================================

const ABFRAGE_MS = 3500
const CACHE_MS = 10 * 60 * 1000
const cache = new Map<string, { t: number; befunde: Befund[] }>()

/** TXT-Einträge; [] wenn es keine gibt; null, wenn die Abfrage nicht möglich war (Zeitüberschreitung, Serverfehler). */
export async function txtAbfragen(name: string): Promise<string[][] | null> {
  try {
    return await Promise.race([
      resolveTxt(name),
      new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('Zeitüberschreitung'), { code: 'ETIMEOUT' })), ABFRAGE_MS)),
    ])
  } catch (e) {
    const code = (e as { code?: string })?.code
    return code === 'ENODATA' || code === 'ENOTFOUND' || code === 'NXDOMAIN' ? [] : null
  }
}

export async function befundeFuerDomain(domain: string | null, jetzt: number = Date.now()): Promise<Befund[]> {
  const vorab = befundFuerDomain(domain)
  if (vorab) return vorab.fertig
  const d = domain as string
  const c = cache.get(d)
  if (c && jetzt - c.t < CACHE_MS) return c.befunde
  const [spf, dmarc, dkimAbfragen] = await Promise.all([
    txtAbfragen(d),
    txtAbfragen(`_dmarc.${d}`),
    Promise.all(DKIM_SELEKTOREN.map(async (s) => ({ s, r: await txtAbfragen(`${s}._domainkey.${d}`) }))),
  ])
  const dkimTreffer = dkimAbfragen.filter((x) => x.r && x.r.some((t) => /(^|;)\s*(v=DKIM1|p=)/i.test(t.join('')))).map((x) => x.s)
  const alleFehlgeschlagen = dkimAbfragen.every((x) => x.r === null)
  const befunde = [bewerteSpf(spf), bewerteDkim(alleFehlgeschlagen ? null : dkimTreffer), bewerteDmarc(dmarc)]
  // Abfragefehler nicht zwischenspeichern
  if (!befunde.some((b) => b.status === 'unbekannt' && /nicht abgefragt/.test(b.text))) cache.set(d, { t: jetzt, befunde })
  return befunde
}

/** Adresse, von der eine Rechnungsmail mit dieser Auswahl gesendet würde; null, wenn nicht bestimmbar. */
export async function absenderAdresse(wahl: unknown, zweck: 'rechnung' = 'rechnung'): Promise<string | null> {
  try {
    const wunsch = leseWunsch(wahl)
    if (wunsch.art === 'ungueltig') return null
    const gewaehlt = wunsch.art === 'konto' ? await gemeinsamesKonto(wunsch.id) : wunsch.art === 'zuordnung' ? await zugeordnetesKonto(zweck) : null
    if (gewaehlt) return gewaehlt.email_address
    if (wunsch.art === 'konto') return null // gewähltes Postfach nicht mehr da: der Versand würde scheitern
    const ms = await firmenKontoLesen()
    if (ms) return ms.email_address
    return (process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>')
  } catch {
    return null
  }
}

export { domainAusAdresse }
