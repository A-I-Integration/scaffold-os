// ============================================================
// SCAFFOLD OS – Betriebsferien: Texte, Prüfung und Empfänger der Rundmail
// Rundmail: eine Mail je Kunde mit laufenden Aufträgen (nicht als offene Sammel-Mail an alle).
// Abwesenheitsnotiz: fertiger Text zum Einfügen in Outlook (Automatische Antworten); die App liest keine Mails mit.
// Firmenname, Zeitraum und Texte kommen aus den Eingaben, nichts ist fest im Code.
// ============================================================

const ISO = /^\d{4}-\d{2}-\d{2}$/
const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

export const istDatum = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && !Number.isNaN(new Date(s + 'T12:00:00').getTime())
export const datumDe = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}` }
export const wochentagVon = (iso: string) => WOCHENTAGE[new Date(iso + 'T12:00:00').getDay()]

export interface BetriebsferienEingabe { von: string; bis: string; wieder_ab: string; rundmail_betreff: string; rundmail_text: string; abwesenheit_text: string }
export type BetriebsferienErgebnis = { ok: true; daten: BetriebsferienEingabe } | { ok: false; fehler: string }

export function pruefeBetriebsferien(e: Partial<Record<keyof BetriebsferienEingabe, unknown>>): BetriebsferienErgebnis {
  if (!istDatum(e.von) || !istDatum(e.bis)) return { ok: false, fehler: 'Bitte Beginn und Ende der Betriebsferien angeben.' }
  if (e.bis < e.von) return { ok: false, fehler: 'Das Ende liegt vor dem Beginn.' }
  if (!istDatum(e.wieder_ab)) return { ok: false, fehler: 'Bitte angeben, ab wann der Betrieb wieder erreichbar ist.' }
  if (e.wieder_ab <= e.bis) return { ok: false, fehler: 'Das Datum „wieder erreichbar ab“ muss nach dem Ende der Betriebsferien liegen.' }
  const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
  const betreff = text(e.rundmail_betreff, 200), rundmail = text(e.rundmail_text, 4000), abw = text(e.abwesenheit_text, 4000)
  if (!betreff) return { ok: false, fehler: 'Bitte einen Betreff für die Rundmail angeben.' }
  if (!rundmail) return { ok: false, fehler: 'Bitte den Text der Rundmail angeben.' }
  return { ok: true, daten: { von: e.von, bis: e.bis, wieder_ab: e.wieder_ab, rundmail_betreff: betreff, rundmail_text: rundmail, abwesenheit_text: abw } }
}

/** Vorschlagstexte; alles bleibt vor dem Speichern und Senden änderbar. */
export function standardTexte(a: { firma?: string; von: string; bis: string; wiederAb: string }): { betreff: string; rundmail: string; abwesenheit: string } {
  const firma = (a.firma || '').trim()
  const zeitraum = `vom ${datumDe(a.von)} bis ${datumDe(a.bis)}`
  const ab = `${wochentagVon(a.wiederAb)}, den ${datumDe(a.wiederAb)}`
  return {
    betreff: `Betriebsferien ${zeitraum}`,
    rundmail: `Guten Tag,\n\nunser Betrieb${firma ? ` (${firma})` : ''} ist ${zeitraum} geschlossen. Ab ${ab}, sind wir wieder für Sie erreichbar.\n\nBitte planen Sie das bei Ihren laufenden Aufträgen ein. Bei dringenden Fragen melden Sie sich bitte vor Beginn der Betriebsferien bei uns.\n\nMit freundlichen Grüßen\n${firma || ''}`.trimEnd(),
    abwesenheit: `Guten Tag,\n\nvielen Dank für Ihre Nachricht. Unser Betrieb ist ${zeitraum} geschlossen. Ihre Nachricht wird ab ${ab}, bearbeitet.\n\nMit freundlichen Grüßen\n${firma || ''}`.trimEnd(),
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Klartext → einfaches HTML (Absätze und Zeilenumbrüche). */
export const textAlsHtml = (t: string) => t.trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')

/** Phasen, in denen ein Kunde einen laufenden Auftrag hat (nicht Anfrage/Angebot, nicht abgeschlossen oder abgerechnet). */
export const LAUFENDE_PHASEN = ['beauftragt', 'aufmass', 'planung', 'aufbau', 'standzeit', 'umbau', 'abbau']

export interface KundeZeile { id: string; name: string; email?: string | null; is_active?: boolean | null }
export interface ProjektZeile { customer_id?: string | null; dispo_phase?: string | null }
export interface Empfaenger { kundeId: string; name: string; email: string; auftraege: number }

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function rundmailEmpfaenger(kunden: KundeZeile[], projekte: ProjektZeile[]): { empfaenger: Empfaenger[]; ohneEmail: string[] } {
  const anzahl = new Map<string, number>()
  for (const p of projekte) if (p.customer_id && LAUFENDE_PHASEN.includes(String(p.dispo_phase))) anzahl.set(p.customer_id, (anzahl.get(p.customer_id) || 0) + 1)
  const gesehen = new Set<string>(); const empfaenger: Empfaenger[] = []; const ohneEmail: string[] = []
  for (const k of kunden) {
    const n = anzahl.get(k.id); if (!n || k.is_active === false) continue
    const mail = String(k.email ?? '').trim()
    if (!MAIL.test(mail)) { ohneEmail.push(k.name); continue }
    const schluessel = mail.toLowerCase(); if (gesehen.has(schluessel)) continue
    gesehen.add(schluessel); empfaenger.push({ kundeId: k.id, name: k.name, email: mail, auftraege: n })
  }
  empfaenger.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return { empfaenger, ohneEmail }
}
