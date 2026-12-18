import { createClient } from '@/lib/supabase/server'

// ============================================================
// SCAFFOLD OS – „Zuletzt bearbeitet von“ am Projekt (Anfrage)
// Spalten projects.zuletzt_bearbeitet_von / _am (supabase/phase-220-projekt-bearbeiter.sql).
// Best effort: ein Fehler hier (zum Beispiel fehlende Spalten) darf nie das Speichern des Projekts beeinflussen.
// ============================================================

/** Anzeigename: Vollname, sonst der Teil der E-Mail-Adresse vor dem @. */
export function bearbeiterName(fullName: string | null | undefined, email: string | null | undefined): string {
  const n = String(fullName ?? '').trim()
  if (n) return n.slice(0, 120)
  const e = String(email ?? '').trim()
  return (e.includes('@') ? e.split('@')[0] : e).slice(0, 120) || 'Unbekannt'
}

/** Name der angemeldeten Person (aus der Sitzung). Muss im Request gestartet werden. */
export async function aktuellerBearbeiter(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: profil } = await supabase.from('profiles').select('full_name,email').eq('id', user.id).single()
    return bearbeiterName(profil?.full_name, profil?.email || user.email)
  } catch { return null }
}

export async function merkeBearbeiter(projektId: string, wer: string | null | Promise<string | null>): Promise<void> {
  try {
    const name = await wer
    if (!name || !/^[0-9a-f-]{36}$/i.test(projektId)) return
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}`, Prefer: 'return=minimal' },
      body: JSON.stringify({ zuletzt_bearbeitet_von: name, zuletzt_bearbeitet_am: new Date().toISOString() }),
    })
    if (!r.ok) console.warn('[Projekt-Bearbeiter] nicht gespeichert (Spalten fehlen noch?):', r.status)
  } catch (e) { console.warn('[Projekt-Bearbeiter]', e) }
}
