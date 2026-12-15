// ============================================================
// SCAFFOLD OS – Dateien per Drag and Drop ablegen (reine Logik)
// Liest die Dateien aus einem Drop-Ereignis, filtert nach erlaubten Endungen/Typen (wie das accept des Dateifelds)
// und lässt Dubletten (gleicher Name und gleiche Größe) weg.
// ============================================================

/** Erlaubt-Liste im accept-Format ("application/pdf,.pdf,image/*") prüfen; leer = alles erlaubt */
export function dateiErlaubt(datei: { name: string; type?: string }, accept: string): boolean {
  const regeln = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (!regeln.length) return true
  const name = datei.name.toLowerCase()
  const typ = (datei.type || '').toLowerCase()
  return regeln.some((r) => r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? typ.startsWith(r.slice(0, -1)) : typ === r)
}

/** Neue Dateien an die vorhandenen anhängen: nur erlaubte, keine Dubletten, höchstens `maximal` insgesamt */
export function dateienAnhaengen<T extends { name: string; size: number; type?: string }>(vorhanden: T[], neu: T[], accept: string, maximal = Infinity): { dateien: T[]; abgelehnt: string[]; zuViele: number } {
  const dateien = [...vorhanden]
  const abgelehnt: string[] = []
  let zuViele = 0
  for (const d of neu) {
    if (!dateiErlaubt(d, accept)) { abgelehnt.push(d.name); continue }
    if (dateien.some((x) => x.name === d.name && x.size === d.size)) continue
    if (dateien.length >= maximal) { zuViele += 1; continue }
    dateien.push(d)
  }
  return { dateien, abgelehnt, zuViele }
}

/** Dateien aus einem Drop (DataTransfer) lesen; Ordner und Texte werden übergangen */
export function dateienAusDrop(dt: { files?: ArrayLike<File> | null; items?: ArrayLike<{ kind: string; getAsFile(): File | null }> | null } | null | undefined): File[] {
  if (!dt) return []
  const aus: File[] = []
  if (dt.items && dt.items.length) {
    for (let i = 0; i < dt.items.length; i += 1) { const it = dt.items[i]; if (it.kind === 'file') { const f = it.getAsFile(); if (f) aus.push(f) } }
    if (aus.length) return aus
  }
  if (dt.files) for (let i = 0; i < dt.files.length; i += 1) aus.push(dt.files[i])
  return aus
}
