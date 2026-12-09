// ============================================================
// SCAFFOLD OS – Unterschrift am Lieferschein prüfen (reine Logik)
// Name der unterschreibenden Person und Unterschrift als PNG (Data-URL, mit dem Finger gezeichnet).
// ============================================================

export const MAX_UNTERSCHRIFT_ZEICHEN = 600_000
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/

export type UnterschriftPruefung = { ok: true; name: string; dataUrl: string } | { ok: false; error: string }

export function pruefeUnterschrift(name: unknown, dataUrl: unknown): UnterschriftPruefung {
  const n = typeof name === 'string' ? name.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() : ''
  if (n.length < 2) return { ok: false, error: 'Bitte den Namen der unterschreibenden Person eintragen.' }
  if (n.length > 120) return { ok: false, error: 'Der Name ist zu lang (höchstens 120 Zeichen).' }
  if (typeof dataUrl !== 'string' || dataUrl.length < 300) return { ok: false, error: 'Bitte unterschreiben.' }
  if (dataUrl.length > MAX_UNTERSCHRIFT_ZEICHEN) return { ok: false, error: 'Die Unterschrift ist zu groß.' }
  if (!PNG.test(dataUrl)) return { ok: false, error: 'Die Unterschrift hat kein gültiges Format.' }
  return { ok: true, name: n, dataUrl }
}
