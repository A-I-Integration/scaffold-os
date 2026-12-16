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

/** Höchstlänge der Notiz beim Erledigen */
export const NOTIZ_MAX = 1000
/** Notiz beim Erledigen bereinigen: Steuerzeichen raus, gekürzt, leer = null (Zeilenumbrüche bleiben). */
export function bereinigeErledigtNotiz(v: unknown): string | null {
  return text(v, NOTIZ_MAX) || null
}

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

export type ErinnerungStufe = 'heute' | 'ueberfaellig' | 'offen3'
/** Tage, nach denen an eine noch offene Aufgabe erinnert wird */
export const ERINNERUNG_NACH_TAGEN = 3
const tagePlus = (iso: string, n: number) => { const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/**
 * Welche Erinnerung ist für diese Aufgabe fällig? Jede Stufe nur einmal:
 *   'heute' am Fälligkeitstag · 'ueberfaellig' einmalig danach ·
 *   'offen3' wenn die Aufgabe drei Tage nach dem Anlegen noch offen ist (auch ohne Fälligkeitsdatum).
 * Fällt 'offen3' mit einer Fälligkeits-Erinnerung zusammen, geht nur die Fälligkeits-Erinnerung raus; 'offen3' folgt dann nicht mehr doppelt am selben Tag.
 */
export function faelligeErinnerung(a: { erledigt: boolean; faellig: string | null; zugewiesen_an: string | null; created_at?: string | null; erinnerungen?: Record<string, string> | null }, heute: string): ErinnerungStufe | null {
  if (a.erledigt || !a.zugewiesen_an) return null
  const e = a.erinnerungen || {}
  if (a.faellig === heute && !e.heute) return 'heute'
  if (a.faellig && a.faellig < heute && !e.ueberfaellig) return 'ueberfaellig'
  const heuteSchonErinnert = e.heute === heute || e.ueberfaellig === heute
  if (!e.offen3 && !heuteSchonErinnert && a.created_at && tagePlus(a.created_at, ERINNERUNG_NACH_TAGEN) <= heute) return 'offen3'
  return null
}
export const markiereErinnerung = (e: Record<string, string> | null | undefined, stufe: ErinnerungStufe, heute: string) => ({ ...(e || {}), [stufe]: heute })
/** Text je Stufe für die Erinnerungs-Mail */
export function erinnerungText(stufe: ErinnerungStufe, a: { faellig: string | null; created_at?: string | null }): string {
  const de = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.')
  if (stufe === 'heute') return 'heute fällig'
  if (stufe === 'ueberfaellig') return `überfällig seit ${de(a.faellig as string)}`
  return `noch offen${a.created_at ? `, angelegt am ${de(a.created_at)}` : ''}`
}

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

// ---------- Benachrichtigung bei Zuweisung ----------
/** Mail nur, wenn die Aufgabe einer ANDEREN Person neu zugewiesen wird (nicht an sich selbst, nicht bei unveränderter Zuständigkeit, nicht bei erledigten). */
export function sollBenachrichtigen(e: { neuZu: string | null | undefined; altZu?: string | null; akteur: string; erledigt?: boolean }): boolean {
  return !!e.neuZu && e.neuZu !== e.akteur && e.neuZu !== (e.altZu ?? null) && !e.erledigt
}
/** Adresse der Aufgabe in der App; die Seite hebt die Aufgabe hervor. */
export const aufgabeLink = (basis: string, id: string) => `${basis.replace(/\/+$/, '')}/aufgaben?aufgabe=${encodeURIComponent(id)}`

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
/** Betreff und Inhalt der Mail „Neue Aufgabe zugewiesen“. Alle Angaben werden für HTML maskiert. */
export function zuweisungsMail(e: { id: string; titel: string; beschreibung?: string | null; faellig?: string | null; bezug_label?: string | null; vonName?: string | null; basis: string }): { subject: string; html: string } {
  const link = aufgabeLink(e.basis, e.id)
  const zeile = (name: string, wert: string) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b;vertical-align:top">${name}</td><td style="padding:4px 0;color:#0f172a">${wert}</td></tr>`
  const zeilen = [
    e.vonName ? zeile('Von', escHtml(e.vonName)) : '',
    e.faellig ? zeile('Fällig am', escHtml(e.faellig.split('-').reverse().join('.'))) : '',
    e.bezug_label ? zeile('Bezug', escHtml(e.bezug_label)) : '',
    e.beschreibung ? zeile('Beschreibung', escHtml(e.beschreibung).replace(/\r?\n/g, '<br>')) : '',
  ].join('')
  return {
    subject: `Neue Aufgabe: ${e.titel}`.slice(0, 200),
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
<h2 style="color:#e8590c;margin:0 0 4px">SCAFFOLD OS</h2>
<p style="color:#0f172a;margin:0 0 12px">Dir wurde eine Aufgabe zugewiesen:</p>
<p style="font-size:18px;font-weight:bold;color:#0f172a;margin:0 0 12px">${escHtml(e.titel)}</p>
${zeilen ? `<table style="border-collapse:collapse;font-size:14px;margin:0 0 16px">${zeilen}</table>` : ''}
<p style="margin:0 0 16px"><a href="${escHtml(link)}" style="display:inline-block;background:#e8590c;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px">Aufgabe öffnen</a></p>
<p style="font-size:12px;color:#64748b;margin:0">Falls der Knopf nicht funktioniert: ${escHtml(link)}</p>
</div>`,
  }
}

// ---------- Noch abzurechnen: Punkte aus der Monatsabrechnung als Aufgaben ----------
export interface AbrechnungsPunkt { projectId: string; name: string; kunde: string; fehlt: string[]; beginn?: string; customerId?: string | null }
export interface AbrechnungsAufgabe extends AbrechnungsPunkt {
  /** Titel der Aufgabe, wenn sie zugewiesen wird */
  titel: string
  bezugLabel: string
  /** schon vorhandene offene Aufgabe zu dieser Baustelle (dann ist der Punkt verteilt) */
  aufgabe: { id: string; titel: string; zugewiesenName: string | null } | null
}
/**
 * Baustellen mit gestelltem Gerüst ohne Rechnung als Aufgabenliste. Ein Punkt verschwindet von selbst, sobald die Rechnung
 * geschrieben ist (er kommt dann nicht mehr aus der Monatsabrechnung). Gibt es zur Baustelle schon eine offene Aufgabe,
 * steht dabei, wer sie hat – so wird nichts doppelt verteilt. Unverteilte Punkte stehen oben.
 */
export function abrechnungsAufgaben(punkte: AbrechnungsPunkt[], offene: { id: string; titel: string; bezug_id: string | null; erledigt: boolean; zugewiesen_name?: string | null }[]): AbrechnungsAufgabe[] {
  const jeProjekt = new Map<string, { id: string; titel: string; zugewiesenName: string | null }>()
  for (const a of offene) if (!a.erledigt && a.bezug_id && !jeProjekt.has(a.bezug_id)) jeProjekt.set(a.bezug_id, { id: a.id, titel: a.titel, zugewiesenName: a.zugewiesen_name ?? null })
  return punkte.map((p) => ({
    ...p,
    titel: p.fehlt.length ? `Rechnung vorbereiten, es fehlt: ${p.fehlt.join(', ')}`.slice(0, 200) : 'Rechnung schreiben',
    bezugLabel: [p.name, p.kunde].filter(Boolean).join(' · ').slice(0, 120),
    aufgabe: jeProjekt.get(p.projectId) ?? null,
  })).sort((a, b) => Number(!!a.aufgabe) - Number(!!b.aufgabe))
}

/** Wohin ein Abrechnungspunkt führt: in den Kundenordner der Baustelle; ohne zugeordneten Kunden ins Aufmaß des Auftrags. */
export const abrechnungLink = (p: { projectId: string; customerId?: string | null }): string =>
  p.customerId ? `/kunden/${p.customerId}?baustelle=${p.projectId}` : `/aufmass/cockpit/${p.projectId}`

/**
 * Ampel der eigenen offenen Aufgaben, je nach Fälligkeit der einzelnen Aufgabe:
 * grün = noch im Plan (bis einschließlich Fälligkeitstag, später fällig oder ohne Datum),
 * orange = seit mindestens 1 Tag überfällig, rot = seit mindestens 3 Tagen überfällig.
 */
export interface AufgabenAmpel { rot: number; orange: number; gruen: number }
export const AMPEL_ORANGE_TAGE = 1
export const AMPEL_ROT_TAGE = 3
export function aufgabenAmpel(aufgaben: { erledigt: boolean; faellig: string | null }[], heute: string): AufgabenAmpel {
  const vor = (n: number) => { const d = new Date(`${heute}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10) }
  const rotAb = vor(AMPEL_ROT_TAGE), orangeAb = vor(AMPEL_ORANGE_TAGE)
  const a: AufgabenAmpel = { rot: 0, orange: 0, gruen: 0 }
  for (const x of aufgaben) {
    if (x.erledigt) continue
    if (x.faellig && x.faellig <= rotAb) a.rot++
    else if (x.faellig && x.faellig <= orangeAb) a.orange++
    else a.gruen++
  }
  return a
}
