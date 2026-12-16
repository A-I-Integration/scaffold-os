'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { bezeichnungAusDatei, bereinigeDateiname, contentTypeFuer, pruefeUnterlage } from '@/lib/kunden-unterlagen'

// ============================================================
// SCAFFOLD OS – Unterlagen je Kunde (Kundenakte → Reiter „Kunde“)
// Dateien des Auftraggebers ablegen (z. B. Arbeitssicherheits-Vorgaben). Je Datei: für Mitarbeiter sichtbar ja/nein.
// Freigegebene Dateien sehen Mitarbeiter in der Baustellenmappe (Meine Touren) der Baustellen dieses Kunden.
// ============================================================

interface Unterlage { id: string; bezeichnung: string; file_name: string; groesse_bytes: number | null; fuer_mitarbeiter: boolean; url: string | null }

const mb = (b: number | null) => (b ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : '')

export default function KundenUnterlagen({ customerId }: { customerId: string }) {
  const [liste, setListe] = useState<Unterlage[]>([])
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const [stand, setStand] = useState(0)
  const lade = () => setStand((n) => n + 1)
  useEffect(() => {
    let aktiv = true
    fetch(`/api/kunden-unterlagen?customer_id=${customerId}`, { cache: 'no-store' })
      .then(async (r) => ({ r, j: await r.json() }))
      .then(({ r, j }) => {
        if (!aktiv) return
        if (!r.ok || !j.success) { setFehler(j.error || 'Unterlagen konnten nicht geladen werden.'); return }
        setListe(j.unterlagen ?? []); setFehler(null)
      })
      .catch(() => { if (aktiv) setFehler('Unterlagen konnten nicht geladen werden.') })
    return () => { aktiv = false }
  }, [customerId, stand])

  const post = async (b: Record<string, unknown>) => {
    const r = await fetch('/api/kunden-unterlagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
    return j as { path?: string; token?: string }
  }

  async function hochladen(dateien: FileList | null) {
    if (!dateien?.length) return
    setLaeuft(true); setFehler(null)
    try {
      for (const d of Array.from(dateien)) {
        const name = bereinigeDateiname(d.name)
        const problem = pruefeUnterlage(name, d.size)
        if (problem) throw new Error(problem)
        const { path, token } = await post({ aktion: 'upload-url', customer_id: customerId, file_name: name, size: d.size })
        const { error } = await createClient().storage.from('kunden-unterlagen').uploadToSignedUrl(path!, token!, d, { contentType: contentTypeFuer(name) })
        if (error) throw new Error(`„${name}“ konnte nicht hochgeladen werden: ${error.message}`)
        await post({ aktion: 'eintragen', customer_id: customerId, path, file_name: name, size: d.size, bezeichnung: bezeichnungAusDatei(name), fuer_mitarbeiter: false })
      }
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Hochladen fehlgeschlagen.') }
    finally { setLaeuft(false); lade() }
  }

  async function aendern(u: Unterlage, patch: { fuer_mitarbeiter?: boolean; bezeichnung?: string }) {
    const r = await fetch('/api/kunden-unterlagen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: u.id, ...patch }) })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.success) setFehler(j?.error || 'Änderung fehlgeschlagen.')
    lade()
  }

  async function loeschen(u: Unterlage) {
    if (!window.confirm(`„${u.bezeichnung}“ löschen? Mitarbeiter sehen die Datei danach nicht mehr.`)) return
    const r = await fetch(`/api/kunden-unterlagen?id=${u.id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.success) setFehler(j?.error || 'Löschen fehlgeschlagen.')
    lade()
  }

  return (
    <div className="bg-white border border-[#b8b8b8] p-3 space-y-3" data-testid="kunden-unterlagen">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Unterlagen des Kunden</h3>
      <p className="text-xs text-[#86868b]">Zum Beispiel Sicherheitsvorgaben oder Schulungsunterlagen des Auftraggebers. Mit dem Haken „Für Mitarbeiter“ sehen deine Mitarbeiter die Datei in der Baustellenmappe (Meine Touren) der Baustellen dieses Kunden.</p>
      <label className="inline-block cursor-pointer rounded border border-black/15 bg-white px-3 py-2 text-sm font-semibold">
        {laeuft ? 'Lädt hoch …' : 'Dateien hinzufügen'}
        <input type="file" multiple className="hidden" disabled={laeuft} data-testid="kunden-unterlagen-upload"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg" onChange={(e) => { void hochladen(e.target.files); e.target.value = '' }} />
      </label>
      {fehler && <p className="text-sm text-red-700" role="alert">{fehler}</p>}
      {liste.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Unterlagen.</p> : (
        <ul className="divide-y divide-black/5 border border-black/10 text-sm">
          {liste.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid="kunden-unterlage">
              <div className="min-w-0">
                {u.url ? <a href={u.url} target="_blank" rel="noreferrer" className="font-medium text-[#e8590c] break-words">{u.bezeichnung}</a> : <span className="font-medium">{u.bezeichnung}</span>}
                <div className="text-xs text-[#86868b]">{u.file_name}{u.groesse_bytes ? ` · ${mb(u.groesse_bytes)}` : ''}</div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={u.fuer_mitarbeiter} onChange={(e) => void aendern(u, { fuer_mitarbeiter: e.target.checked })} data-testid="kunden-unterlage-freigabe" />
                  Für Mitarbeiter
                </label>
                <button type="button" onClick={() => void loeschen(u)} className="text-xs text-red-700">Löschen</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
