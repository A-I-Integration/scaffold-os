// ============================================================
// SCAFFOLD OS – Interessen bei der Terminbuchung (Startseite)
// Der Interessent wählt vorab, was ihn interessiert, damit die
// Vorführung darauf zugeschnitten werden kann. Reine Logik,
// wird von der API-Route und vom Formular gemeinsam genutzt.
// ============================================================

export const LEAD_INTERESSEN = [
  { id: 'aufmass', label: 'Aufmaß & Angebot' },
  { id: 'cad', label: 'CAD & Punktwolke' },
  { id: 'dispo', label: 'Disposition & Touren' },
  { id: 'lager', label: 'Lager & Material' },
  { id: 'zeit', label: 'Zeiterfassung' },
  { id: 'rechnung', label: 'Rechnung & E-Rechnung' },
] as const;

export type LeadInteresseId = (typeof LEAD_INTERESSEN)[number]['id'];

const ERLAUBT = new Set<string>(LEAD_INTERESSEN.map((i) => i.id));

/** Filtert beliebige Eingaben auf bekannte Interessen (keine Duplikate, Reihenfolge wie in der Liste). */
export function interessenBereinigen(roh: unknown): LeadInteresseId[] {
  if (!Array.isArray(roh)) return [];
  const gewaehlt = new Set(roh.filter((x): x is string => typeof x === 'string' && ERLAUBT.has(x)));
  return LEAD_INTERESSEN.filter((i) => gewaehlt.has(i.id)).map((i) => i.id);
}

/** Lesbare Bezeichnungen für die Benachrichtigungs-Mail. */
export function interessenLabels(ids: readonly string[]): string[] {
  return LEAD_INTERESSEN.filter((i) => ids.includes(i.id)).map((i) => i.label);
}
