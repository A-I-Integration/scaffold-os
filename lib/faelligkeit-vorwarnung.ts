// ============================================================
// SCAFFOLD OS – Frühwarnung vor Fälligkeit (reine Logik)
// Einmal täglich prüft ein Lauf, welche offenen Rechnungen in genau VORWARNUNG_TAGE Tagen fällig werden, und schickt dem Büro EINE
// interne Mail (nicht an den Kunden). Gemerkt wird nichts: Jede Rechnung fällt nur an diesem einen Tag in die Auswahl. Fällt ein Lauf aus,
// entfällt die Warnung für diese Rechnungen; das Mahnwesen greift davon unabhängig erst nach der Fälligkeit.
// ============================================================

export const VORWARNUNG_TAGE = 3

/** Datum plus Tage als JJJJ-MM-TT (Kalendertage, UTC-sicher) */
export function plusKalendertage(iso: string, tage: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Fälligkeitsdatum, das heute vorgewarnt wird */
export const vorwarnZiel = (heuteIso: string): string => plusKalendertage(heuteIso, VORWARNUNG_TAGE)

export interface VorwarnRechnung { nummer: string; kunde: string; faellig: string; offen: number }

const de = (iso: string) => iso.split('-').reverse().join('.')
const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

export function vorwarnBetreff(n: number): string {
  return `Zahlungsziel in ${VORWARNUNG_TAGE} Tagen: ${n} offene Rechnung${n === 1 ? '' : 'en'}`
}

export function vorwarnZeile(r: VorwarnRechnung): string {
  return `<li><strong>${esc(r.nummer)}</strong> · ${esc(r.kunde || '–')}: ${esc(euro(r.offen))} offen, fällig am ${de(r.faellig)}</li>`
}

export function vorwarnHtml(rechnungen: VorwarnRechnung[], appUrl: string): string {
  return `<p>Diese Rechnungen werden in ${VORWARNUNG_TAGE} Tagen fällig und sind noch nicht bezahlt:</p><ul>${rechnungen.map(vorwarnZeile).join('')}</ul><p>Alle Rechnungen sehen Sie unter <a href="${appUrl}/rechnungen">Rechnungen</a>.</p>`
}
