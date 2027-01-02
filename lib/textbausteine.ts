// ============================================================
// SCAFFOLD OS – Textbausteine: Bereiche und Einfügen in ein Textfeld (reine Logik)
// ============================================================

export const BEREICHE = ['angebot', 'bautagebuch'] as const
export type Bereich = (typeof BEREICHE)[number]
export const bereichOk = (v: unknown): v is Bereich => typeof v === 'string' && (BEREICHE as readonly string[]).includes(v)

/** Hängt den Baustein an den bisherigen Text an (neue Zeile, wenn schon Text da ist) und kürzt auf die Höchstlänge. */
export function fuegeBausteinEin(alt: string, baustein: string, max = 4000): string {
  const b = baustein.trim()
  if (!b) return alt
  const basis = alt.replace(/\s+$/, '')
  const neu = basis ? `${basis}\n${b}` : b
  return neu.length > max ? neu.slice(0, max) : neu
}

export const bereichSpalteFehlt = (text: string) => /\bbereich\b/.test(text) && /(column|schema cache|PGRST204|42703)/i.test(text)
