// ============================================================
// SCAFFOLD OS – Abwesenheitsarten (gemeinsame Liste)
// Schlechtwetter und Gleitzeit sind Anträge mit Genehmigung durch die Disposition.
// Es wird kein Zeitkonto geführt; wie der Tag verbucht wird, entscheidet der Betrieb außerhalb der Software.
// ============================================================

export const ABSENCE_TYPES = ['vacation', 'vacation_unpaid', 'sick', 'sick_unpaid', 'rehab', 'special_leave', 'training', 'other', 'weather', 'flextime'] as const
export type AbsenceTypeId = (typeof ABSENCE_TYPES)[number]

export const ABSENCE_TYPE_LABEL: Record<AbsenceTypeId, string> = {
  vacation: 'Urlaub',
  vacation_unpaid: 'Urlaub unbezahlt',
  sick: 'Krank',
  sick_unpaid: 'Krank ohne Lohnfortzahlung',
  rehab: 'Reha / Kur mit Entgeltfortzahlung',
  special_leave: 'Sonderurlaub',
  training: 'Schulung',
  other: 'Sonstiges',
  weather: 'Schlechtwetter',
  flextime: 'Gleitzeit',
}

/** Badge-Farben für Listen (Tailwind-Klassen). */
export const ABSENCE_TYPE_BADGE: Record<AbsenceTypeId, string> = {
  vacation: 'bg-blue-100 text-blue-800',
  vacation_unpaid: 'bg-amber-100 text-amber-800',
  sick: 'bg-red-100 text-red-800',
  sick_unpaid: 'bg-rose-100 text-rose-800',
  rehab: 'bg-emerald-100 text-emerald-800',
  special_leave: 'bg-indigo-100 text-indigo-800',
  training: 'bg-purple-100 text-purple-800',
  other: 'bg-gray-100 text-gray-800',
  weather: 'bg-sky-100 text-sky-800',
  flextime: 'bg-teal-100 text-teal-800',
}

export const istAbsenceType = (t: unknown): t is AbsenceTypeId => typeof t === 'string' && (ABSENCE_TYPES as readonly string[]).includes(t)

export const absenceLabel = (t: string): string => (istAbsenceType(t) ? ABSENCE_TYPE_LABEL[t] : 'Sonstiges')
export const absenceBadge = (t: string): string => (istAbsenceType(t) ? ABSENCE_TYPE_BADGE[t] : ABSENCE_TYPE_BADGE.other)

/** Nach Genehmigung werden Einsätze nicht automatisch auf Kollegen verteilt: Bei Schlechtwetter fällt der Einsatz meist insgesamt aus, das entscheidet die Disposition. */
export const planeNachGenehmigungUm = (t: string): boolean => t !== 'weather'

/** Krankmeldungen (mit und ohne Lohnfortzahlung): wirken sofort, ohne Genehmigung, und sperren den Tag für die Planung. */
export const istKrankArt = (t: string): boolean => t === 'sick' || t === 'sick_unpaid'

/** Arten, bei denen kein Entgelt für den Tag gezahlt wird (Hinweis für die Lohnbuchhaltung; die Software rechnet keinen Lohn dafür). */
export const istUnbezahlteArt = (t: string): boolean => t === 'vacation_unpaid' || t === 'sick_unpaid'

/** Urlaubsarten, die den Urlaubsanspruch (Urlaubskonto) verbrauchen: nur normaler Urlaub. Unbezahlter Urlaub und Sonderurlaub zählen nicht. */
export const verbrauchtUrlaubsanspruch = (t: string): boolean => t === 'vacation'
