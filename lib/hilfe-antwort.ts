// Antwort des Hilfe-Assistenten prüfen: nur Quellennummern, die es gab; Links kommen aus dem Code, nie von der KI.
import { sichtbarFuer, KEINE_ANTWORT, type WissensEintrag } from '@/lib/hilfe-wissen'
import type { Rolle } from '@/components/shell/nav-config'

export interface HilfeAntwort { antwort: string; links: { titel: string; pfad: string }[]; gefunden: boolean; /** Seite, die sofort geöffnet wird (nur bei eindeutiger Ortsfrage), sonst null */ oeffnen: string | null }

/** Fragt der Satz nach einem Ort in der App („Wo finde ich …“, „öffne …“)? Nur dann darf die Seite von selbst aufgehen. */
export function istOrtsfrage(frage: string): boolean {
  const f = frage.toLowerCase().trim()
  return /^(wo|wohin)(?![a-zäöüß])/.test(f) || /(^|[^a-zäöüß])(öffne|oeffne|öffnen|oeffnen|aufmachen|aufrufen|bring mich|bringe mich|geh zu|gehe zu|zeig mir|zeige mir)(?![a-zäöüß])/.test(f)
}

export function pruefeHilfeAntwort(roh: unknown, quellen: readonly WissensEintrag[], rolle: Rolle, frage = ''): HilfeAntwort {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const text = typeof r.antwort === 'string' ? r.antwort.trim().slice(0, 1500) : ''
  const nrn = Array.isArray(r.quellen) ? r.quellen.map((n) => (typeof n === 'number' ? n : parseInt(String(n), 10))).filter((n) => Number.isInteger(n) && n >= 1 && n <= quellen.length) : []
  if (r.gefunden !== true || !text || nrn.length === 0) return { antwort: KEINE_ANTWORT, links: [], gefunden: false, oeffnen: null }
  const links: { titel: string; pfad: string }[] = []
  for (const n of [...new Set(nrn)]) {
    const e = quellen[n - 1]
    if (e.pfad && sichtbarFuer(e, rolle) && !links.some((l) => l.pfad === e.pfad)) links.push({ titel: e.titel, pfad: e.pfad })
  }
  // Nennt eine Quelle eine Seite, die diese Rolle nicht sieht, sagen wir das ehrlich dazu
  const verborgen = [...new Set(nrn)].map((n) => quellen[n - 1]).some((e) => e.pfad && !sichtbarFuer(e, rolle))
  // Von selbst öffnen nur bei Ortsfrage, genau einer Seite und ohne verborgene Zusatzquelle
  const oeffnen = istOrtsfrage(frage) && !verborgen && links.length === 1 ? links[0].pfad : null
  return { oeffnen, antwort: verborgen ? `${text}\n\nHinweis: Eine der genannten Seiten ist für deine Rolle nicht freigeschaltet. Der Chef kann das unter Zugänge ändern.` : text, links: links.slice(0, 3), gefunden: true }
}
