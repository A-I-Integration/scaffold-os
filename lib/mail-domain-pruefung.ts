// ============================================================
// SCAFFOLD OS – Echtheit des Absenders (SPF, DKIM, DMARC): reine Bewertung der DNS-Einträge
// Wozu: Rechnungen per Mail werden häufig gefälscht (geänderte Bankdaten). Empfänger und ihre Mailserver vertrauen einer Rechnungsmail
// eher, wenn die Absenderdomain SPF, DKIM und DMARC sauber eingerichtet hat. Die App prüft nur die Einträge im DNS und sperrt nichts.
// Grenzen: DKIM liegt unter einem Selektor, den nur der Mail-Anbieter kennt. Gefunden wird nur, was unter gängigen Selektoren steht;
// „nicht gefunden“ heißt deshalb „nicht bestätigt“, nicht „fehlt“.
// ============================================================

export type BefundArt = 'spf' | 'dkim' | 'dmarc' | 'absender'
export type BefundStatus = 'ok' | 'warnung' | 'unbekannt'
export interface Befund { art: BefundArt; status: BefundStatus; text: string }

/** Gängige DKIM-Selektoren (Resend, Google Workspace, Microsoft 365, allgemein). Nicht vollständig. */
export const DKIM_SELEKTOREN = ['resend', 'google', 'selector1', 'selector2', 'default', 's1', 's2', 'k1', 'mail', 'dkim'] as const

/** Freemail-Anbieter: SPF, DKIM und DMARC liegen beim Anbieter, dort gibt es nichts einzurichten. */
export const FREEMAIL_DOMAINS = ['gmail.com', 'googlemail.com', 'outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'live.de', 'gmx.de', 'gmx.net', 'web.de', 't-online.de', 'icloud.com', 'me.com', 'yahoo.com', 'yahoo.de', 'freenet.de', 'posteo.de', 'proton.me', 'protonmail.com'] as const

export function domainAusAdresse(adresse: string | null | undefined): string | null {
  const m = /<([^<>]+)>/.exec(String(adresse ?? ''))
  const a = (m ? m[1] : String(adresse ?? '')).trim().toLowerCase()
  const i = a.lastIndexOf('@')
  if (i < 1) return null
  const d = a.slice(i + 1)
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d) ? d : null
}

const text = (txts: string[][]): string[] => txts.map((t) => t.join('').trim())

export function bewerteSpf(txts: string[][] | null): Befund {
  if (txts === null) return { art: 'spf', status: 'unbekannt', text: 'SPF konnte gerade nicht abgefragt werden.' }
  const r = text(txts).filter((t) => /^v=spf1(\s|$)/i.test(t))
  if (r.length === 0) return { art: 'spf', status: 'warnung', text: 'Kein SPF-Eintrag gefunden. Empfänger können nicht prüfen, ob dieser Mailserver für Ihre Domain senden darf. Bitte beim Domain- oder Mail-Anbieter einrichten lassen.' }
  if (r.length > 1) return { art: 'spf', status: 'warnung', text: 'Es gibt mehrere SPF-Einträge. Das ist ungültig, Empfänger können SPF dann ablehnen. Es darf nur einer bestehen.' }
  const s = r[0].toLowerCase()
  if (/\s\+all(\s|$)/.test(s) || /\s\?all(\s|$)/.test(s)) return { art: 'spf', status: 'warnung', text: 'Der SPF-Eintrag erlaubt (fast) jedem Server das Senden (+all oder ?all). Er sollte mit ~all oder -all enden.' }
  if (/\s[-~]all(\s|$)/.test(s) || /(^|\s)redirect=/.test(s)) return { art: 'spf', status: 'ok', text: 'SPF-Eintrag vorhanden.' }
  return { art: 'spf', status: 'warnung', text: 'Der SPF-Eintrag hat keinen Abschluss (~all oder -all). Bitte vom Anbieter prüfen lassen.' }
}

export function bewerteDmarc(txts: string[][] | null): Befund {
  if (txts === null) return { art: 'dmarc', status: 'unbekannt', text: 'DMARC konnte gerade nicht abgefragt werden.' }
  const r = text(txts).filter((t) => /^v=DMARC1(\s*;|\s|$)/i.test(t))
  if (r.length === 0) return { art: 'dmarc', status: 'warnung', text: 'Kein DMARC-Eintrag gefunden. Mit DMARC sagt Ihre Domain Empfängern, wie sie gefälschte Mails behandeln sollen. Bitte beim Domain- oder Mail-Anbieter einrichten lassen.' }
  const p = /(?:^|;)\s*p\s*=\s*(none|quarantine|reject)/i.exec(r[0])
  if (!p) return { art: 'dmarc', status: 'warnung', text: 'Der DMARC-Eintrag enthält keine Richtlinie (p=). Bitte vom Anbieter prüfen lassen.' }
  return { art: 'dmarc', status: 'ok', text: p[1].toLowerCase() === 'none' ? 'DMARC-Eintrag vorhanden (Richtlinie: nur beobachten).' : 'DMARC-Eintrag vorhanden.' }
}

/** `treffer`: Selektoren, unter denen ein DKIM-Schlüssel (v=DKIM1 oder p=) gefunden wurde; null = DNS nicht abfragbar. */
export function bewerteDkim(treffer: string[] | null): Befund {
  if (treffer === null) return { art: 'dkim', status: 'unbekannt', text: 'DKIM konnte gerade nicht abgefragt werden.' }
  if (treffer.length > 0) return { art: 'dkim', status: 'ok', text: `DKIM-Schlüssel gefunden (Selektor ${treffer.join(', ')}).` }
  return { art: 'dkim', status: 'unbekannt', text: 'Unter den gängigen Selektoren wurde kein DKIM-Schlüssel gefunden. Das muss nicht heißen, dass er fehlt, denn jeder Anbieter hat einen eigenen Selektor. Bitte beim Mail-Anbieter bestätigen lassen, dass DKIM aktiv ist.' }
}

/** Für den Absender relevante Vorab-Befunde: Freemail (nichts einzurichten) und der Testabsender von Resend. */
export function befundFuerDomain(domain: string | null): { fertig: Befund[] } | null {
  if (!domain) return { fertig: [{ art: 'absender', status: 'unbekannt', text: 'Die Absenderadresse konnte nicht bestimmt werden. SPF, DKIM und DMARC wurden nicht geprüft.' }] }
  if (domain === 'resend.dev') return { fertig: [{ art: 'absender', status: 'warnung', text: 'Rechnungen gehen derzeit über den Test-Absender von Resend (resend.dev). Für echte Rechnungen bitte ein eigenes Postfach verbinden oder eine eigene Domain bei Resend einrichten.' }] }
  if ((FREEMAIL_DOMAINS as readonly string[]).includes(domain)) return { fertig: [] }
  return null
}
