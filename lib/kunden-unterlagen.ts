// ============================================================
// SCAFFOLD OS – Unterlagen je Kunde (reine Logik)
// Dateien, die zu einem Kunden gehören (z. B. Arbeitssicherheits-Vorgaben des Auftraggebers). Je Datei wählt das Büro,
// ob Mitarbeiter sie in der Baustellenmappe sehen.
// ============================================================

export const UNTERLAGEN_MAX_BYTES = 50 * 1024 * 1024
export const UNTERLAGEN_ENDUNGEN = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg'] as const

const MIME: Record<string, string> = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
}

/** Nur den Dateinamen ohne Pfad und Steuerzeichen, höchstens 200 Zeichen (vom Ende her gekürzt, damit die Endung bleibt). */
export function bereinigeDateiname(roh: unknown): string {
  return String(roh ?? '').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(-200)
}

export function endungVon(name: string): string {
  return (/\.([A-Za-z0-9]{2,5})$/.exec(name)?.[1] ?? '').toLowerCase()
}

export function contentTypeFuer(name: string): string {
  return MIME[endungVon(name)] ?? 'application/octet-stream'
}

/** Prüft eine Datei vor dem Hochladen. Gibt eine Fehlermeldung oder null zurück. */
export function pruefeUnterlage(name: string, groesse: number): string | null {
  if (!(UNTERLAGEN_ENDUNGEN as readonly string[]).includes(endungVon(name))) return `„${name}“ hat ein nicht unterstütztes Format (erlaubt: PDF, Word, Excel, Bilder).`
  if (!Number.isFinite(groesse) || groesse <= 0) return `„${name}“ ist leer.`
  if (groesse > UNTERLAGEN_MAX_BYTES) return `„${name}“ ist größer als 50 MB.`
  return null
}

/** Anzeigename aus dem Dateinamen: ohne Endung, Unterstriche als Leerzeichen. */
export function bezeichnungAusDatei(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
}
