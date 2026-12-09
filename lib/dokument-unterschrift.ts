// ============================================================
// SCAFFOLD OS – digitale Unterschrift unter erstellten Mitarbeiter-Dokumenten
// Eine gezeichnete Unterschrift mit Zeitpunkt und Prüfsumme des Textes: einfache elektronische Unterschrift.
// Sie ersetzt keine gesetzliche Schriftform (z. B. Kündigung, befristeter Arbeitsvertrag).
// ============================================================

export const MAX_UNTERSCHRIFT_BYTES = 150_000
const PNG_PRAEFIX = 'data:image/png;base64,'

export function pruefeUnterschriftBild(v: unknown): { ok: true; dataUrl: string } | { ok: false; fehler: string } {
  if (typeof v !== 'string' || !v.startsWith(PNG_PRAEFIX)) return { ok: false, fehler: 'Unterschrift fehlt oder hat ein ungültiges Format.' }
  const b64 = v.slice(PNG_PRAEFIX.length)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, fehler: 'Unterschrift ist beschädigt.' }
  if (b64.length < 200) return { ok: false, fehler: 'Die Unterschrift ist zu klein oder leer.' }
  if (Math.floor((b64.length * 3) / 4) > MAX_UNTERSCHRIFT_BYTES) return { ok: false, fehler: 'Die Unterschrift ist zu groß.' }
  return { ok: true, dataUrl: v }
}
