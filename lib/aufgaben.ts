// ============================================================
// SCAFFOLD OS – interne Aufgabenlisten: Zuweisung an Personen, Fälligkeit, Bezug zu Projekt/Auftrag/Angebot/Anfrage/Kunde.
// Reine Logik (ohne Datenbank), damit sie testbar bleibt.
// ============================================================

export const BEZUG_ARTEN = ['allgemein', 'projekt', 'auftrag', 'angebot', 'anfrage', 'kunde'] as const
export type BezugArt = (typeof BEZUG_ARTEN)[number]
export const BEZUG_LABEL: Record<BezugArt, string> = { allgemein: 'Allgemein', projekt: 'Projekt', auftrag: 'Auftrag', angebot: 'Angebot', anfrage: 'Anfrage', kunde: 'Kunde' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '')
const gueltigesDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s

export interface AufgabeEingabe { titel: string; beschreibung: string | null; zugewiesen_an: string | null; faellig: string | null; bezug_art: BezugArt; bezug_id: string | null; bezug_label: string | null }

/** Prüft und bereinigt die Eingabe; liefert Fehlertext oder die saubere Aufgabe. */
export function pruefeAufgabe(roh: Record<string, unknown>): { fehler: string } | { wert: AufgabeEingabe } {
  const titel = text(roh.titel, 200)
  if (!titel) return { fehler: 'Bitte einen Titel eingeben.' }
  const faellig = text(roh.faellig, 10)
  if (faellig && !gueltigesDatum(faellig)) return { fehler: 'Das Fälligkeitsdatum ist ungültig.' }
  const zu = text(roh.zugewiesen_an, 36)
  if (zu && !UUID.test(zu)) return { fehler: 'Die zugewiesene Person ist ungültig.' }
  const art = (BEZUG_ARTEN as readonly string[]).includes(String(roh.bezug_art)) ? (roh.bezug_art as BezugArt) : 'allgemein'
  const bid = text(roh.bezug_id, 36)
  if (bid && !UUID.test(bid)) return { fehler: 'Der Bezug ist ungültig.' }
  return { wert: { titel, beschreibung: text(roh.beschreibung, 2000) || null, zugewiesen_an: zu || null, faellig: faellig || null, bezug_art: art, bezug_id: bid || null, bezug_label: text(roh.bezug_label, 120) || null } }
}

export type AufgabeStatus = 'erledigt' | 'ueberfaellig' | 'heute' | 'offen'
export function aufgabeStatus(a: { erledigt: boolean; faellig: string | null }, heute: string): AufgabeStatus {
  if (a.erledigt) return 'erledigt'
  if (!a.faellig) return 'offen'
  if (a.faellig < heute) return 'ueberfaellig'
  return a.faellig === heute ? 'heute' : 'offen'
}

/** Link zum Bezug, soweit eine bekannte Seite dafür existiert. */
export function bezugLink(art: string, id: string | null): string | null {
  if (!id) return null
  if (art === 'anfrage') return `/externe-anfragen?id=${id}`
  if (art === 'kunde') return `/kunden/${id}`
  return null
}

/** Sortierung: offene vor erledigten, überfällige zuerst, dann nach Fälligkeit, ohne Datum zuletzt. */
export function sortiereAufgaben<T extends { erledigt: boolean; faellig: string | null; created_at?: string }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => {
    if (a.erledigt !== b.erledigt) return a.erledigt ? 1 : -1
    if (a.faellig !== b.faellig) return !a.faellig ? 1 : !b.faellig ? -1 : a.faellig < b.faellig ? -1 : 1
    return (a.created_at || '') < (b.created_at || '') ? 1 : -1
  })
}

/** Welche Erinnerung ist für diese Aufgabe fällig? 'heute' am Fälligkeitstag, 'ueberfaellig' einmalig danach; jede Stufe nur einmal. */
export function faelligeErinnerung(a: { erledigt: boolean; faellig: string | null; zugewiesen_an: string | null; erinnerungen?: Record<string, string> | null }, heute: string): 'heute' | 'ueberfaellig' | null {
  if (a.erledigt || !a.faellig || !a.zugewiesen_an) return null
  const e = a.erinnerungen || {}
  if (a.faellig === heute) return e.heute ? null : 'heute'
  if (a.faellig < heute) return e.ueberfaellig ? null : 'ueberfaellig'
  return null
}
export const markiereErinnerung = (e: Record<string, string> | null | undefined, stufe: 'heute' | 'ueberfaellig', heute: string) => ({ ...(e || {}), [stufe]: heute })

// ---------- Schnell zuweisen mit @Name im Titel ----------
export interface ErwaehnungErgebnis { /** Titel ohne die Erwähnung */ titel: string; personId: string | null; name: string | null }
const norm = (s: string) => s.toLocaleLowerCase('de').replace(/\s+/g, ' ').trim()
/**
 * „Angebot schreiben @Petra Spanier“ → Titel „Angebot schreiben“, zuständig Petra Spanier.
 * Erkannt wird der volle Name oder ein eindeutiger Namensteil (Vor- oder Nachname) direkt hinter dem @.
 * Passt der Text hinter dem @ zu keiner oder zu mehreren Personen, bleibt der Titel unverändert und niemand wird zugewiesen.
 */
export function leseErwaehnung(titel: string, personen: { id: string; name: string }[]): ErwaehnungErgebnis {
  const ohne: ErwaehnungErgebnis = { titel, personId: null, name: null }
  const at = titel.lastIndexOf('@')
  if (at < 0 || (at > 0 && !/\s/.test(titel[at - 1]))) return ohne   // kein @ oder Teil einer E-Mail-Adresse
  const rest = titel.slice(at + 1)
  const restN = norm(rest)
  if (!restN) return ohne
  // 1) voller Name am Anfang des Rests (längster zuerst, damit „Petra Spanier-Bichler“ vor „Petra Spanier“ greift)
  const voll = [...personen].filter((p) => norm(p.name)).sort((a, b) => b.name.length - a.name.length)
    .find((p) => { const n = norm(p.name); return restN === n || restN.startsWith(n + ' ') })
  let treffer = voll ?? null
  let verbraucht = voll ? norm(voll.name).split(' ').length : 0
  if (!treffer) {
    // 2) erstes Wort hinter dem @ als eindeutiger Namensteil
    const wort = restN.split(' ')[0]
    const kandidaten = personen.filter((p) => norm(p.name).split(/[ -]/).includes(wort))
    if (kandidaten.length !== 1) return ohne
    treffer = kandidaten[0]; verbraucht = 1
  }
  const danach = rest.trim().split(/\s+/).slice(verbraucht).join(' ')
  const sauber = [titel.slice(0, at).trim(), danach].filter(Boolean).join(' ').trim()
  return { titel: sauber, personId: treffer.id, name: treffer.name }
}
