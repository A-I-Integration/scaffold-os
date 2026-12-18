// ============================================================
// SCAFFOLD OS – Antworten auf Mails, die aus einer Anfrage gesendet wurden (z. B. „Genehmigung anfragen“)
// Reine Funktionen: erkennen, ob eine Mail im Firmenpostfach die Antwort auf eine gesendete Anfrage-Mail ist.
// Eine Mail zählt nur dann als Antwort, wenn Absender UND Betreff (ohne „AW:“/„RE:“ …) passen und sie nach dem Versand ankam.
// ============================================================

export interface GesendeteMail { projektId: string; an: string; betreff: string; gesendetAm: string }
export interface EingegangeneMail { id: string; vonAdresse: string; betreff: string; datum: string | null }

/** Betreff ohne Antwort-Präfixe („AW:“, „RE:“, „WG:“, „FW:“, „Antwort:“) in Kleinbuchstaben, Leerzeichen vereinheitlicht. */
export function betreffKern(betreff: string | null | undefined): string {
  let s = String(betreff ?? '').trim()
  for (let i = 0; i < 6; i++) {
    const n = s.replace(/^\s*(aw|re|wg|fw|fwd|antwort)\s*:\s*/i, '')
    if (n === s) break
    s = n
  }
  return s.replace(/\s+/g, ' ').trim().toLowerCase()
}

export const EMAIL_FORM = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/

/** Die gesendete Mail, auf die diese Mail antwortet, oder null. */
export function antwortAuf(mail: EingegangeneMail, gesendete: GesendeteMail[]): GesendeteMail | null {
  const von = mail.vonAdresse.trim().toLowerCase()
  const kern = betreffKern(mail.betreff)
  const t = mail.datum ? new Date(mail.datum).getTime() : NaN
  if (!von || !kern || Number.isNaN(t)) return null
  const treffer = gesendete
    .filter((g) => g.an.trim().toLowerCase() === von && betreffKern(g.betreff) === kern && new Date(g.gesendetAm).getTime() <= t)
    .sort((a, b) => new Date(b.gesendetAm).getTime() - new Date(a.gesendetAm).getTime())
  return treffer[0] ?? null
}

/** Zähler am Projekt: wie viele Antworten sind seit dem letzten Öffnen der Anfrage neu? */
export interface AntwortStand { neu: number; zuletzt: string; von: string; betreff: string }

export function antwortStandAusData(data: unknown): AntwortStand | null {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>).anfrageAntwort : null
  if (!d || typeof d !== 'object') return null
  const o = d as Record<string, unknown>
  const neu = Number(o.neu)
  if (!Number.isFinite(neu) || neu <= 0) return null
  return { neu: Math.floor(neu), zuletzt: String(o.zuletzt ?? ''), von: String(o.von ?? ''), betreff: String(o.betreff ?? '') }
}

export function antwortStandErhoehen(alt: AntwortStand | null, mail: { von: string; betreff: string; am: string }, anzahl: number): AntwortStand {
  return { neu: (alt?.neu ?? 0) + Math.max(1, anzahl), zuletzt: mail.am, von: mail.von.slice(0, 200), betreff: mail.betreff.slice(0, 300) }
}
