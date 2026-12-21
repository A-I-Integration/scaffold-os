// Löschen einer hochgeladenen Datei (Eintrag und Datei im Speicher). Die Schnittstelle erlaubt es nur Admin und Disposition.
// Liefert 'abgebrochen', wenn die Rückfrage verneint wurde, sonst ok oder die Fehlermeldung.
export async function loescheDatei(id: string, name: string): Promise<'abgebrochen' | { ok: true } | { ok: false; fehler: string }> {
  if (!window.confirm(`„${name}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return 'abgebrochen'
  try {
    const res = await fetch(`/api/project-media?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    const json = await res.json().catch(() => null)
    if (!res.ok || !json?.success) return { ok: false, fehler: json?.error || 'Löschen fehlgeschlagen.' }
    return { ok: true }
  } catch { return { ok: false, fehler: 'Löschen fehlgeschlagen.' } }
}
