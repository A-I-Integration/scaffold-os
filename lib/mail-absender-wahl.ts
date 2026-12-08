// ============================================================
// SCAFFOLD OS – Auswahl des sendenden Postfachs beim einzelnen Versand (Browser)
//
// Überall, wo eine Mail an Kunden hinausgeht, zeigt <AbsenderWahl zweck="…"/> eine Auswahl. Vorausgewählt ist,
// was unter „E-Mail → Versand“ zugeordnet ist. Die aktuelle Auswahl liegt hier je Zweck im Speicher der Seite;
// die Versandstellen hängen sie mit `absenderFuer(zweck)` an ihre Anfrage. Ohne sichtbare Auswahl (kein Recht,
// noch nicht geladen) wird nichts mitgegeben – dann gilt auf dem Server die Zuordnung.
// ============================================================

import type { Zweck } from '@/lib/mail-absender'

const wahl = new Map<Zweck, string>()
const hoerer = new Set<() => void>()

export function setzeAbsender(zweck: Zweck, wert: string | null): void {
  if (wert) wahl.set(zweck, wert); else wahl.delete(zweck)
  hoerer.forEach((h) => h())
}
/** Aktuelle Auswahl für den Zweck; undefined = keine Auswahl getroffen (Server nimmt die Zuordnung). */
export const absenderFuer = (zweck: Zweck): string | undefined => wahl.get(zweck)
/** Zum Anhängen an eine Anfrage: `{ ...absenderFeld('rechnung') }` ergibt `{ absender_id }` oder nichts. */
export const absenderFeld = (zweck: Zweck): { absender_id?: string } => { const v = wahl.get(zweck); return v ? { absender_id: v } : {} }
export function abonniereAbsender(h: () => void): () => void { hoerer.add(h); return () => { hoerer.delete(h) } }
