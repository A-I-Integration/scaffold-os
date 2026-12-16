'use client'

import { useEffect, useState } from 'react'
import LieferscheineBereich from '@/components/LieferscheineBereich'
import { uploadVertragsdokument } from '@/lib/vertrag-upload-client'

// ============================================================
// SCAFFOLD OS – Baustellenmappe für Mitarbeiter („Mein Bereich“, neben den Werkzeugen)
// Je Baustelle: Aufbauplan (aus CAD/Aufmaß), Lieferscheine zum Unterschreiben, Fotos und Unterlagen der Baustelle.
// Ohne Preise. Die Unterlagen für Auftraggeber per QR-Code bleiben unverändert (Arbeitsschutz → Baustellenmappe).
// ============================================================

export interface MappeProjekt { id: string; name: string | null; adresse: string | null }
interface Medium { id: string; file_name: string; file_type: string | null; created_at: string; url: string; metadata: { kind?: string; kategorie?: string; bezeichnung?: string; lieferschein_id?: string } | null }

interface KundenUnterlage { id: string; bezeichnung: string; file_name: string; url: string | null }

const tag = (d?: string | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '')

export default function BaustellenmappeMitarbeiter({ projekte, vorgewaehlt, onWahl }: { projekte: MappeProjekt[]; vorgewaehlt?: string; onWahl?: (id: string) => void }) {
  const [gewaehlt, setGewaehlt] = useState('')
  // Ohne eigene Wahl gilt die Vorauswahl (heutiger Einsatz bzw. zuletzt gewählte Baustelle)
  const projektId = gewaehlt || (vorgewaehlt && projekte.some((p) => p.id === vorgewaehlt) ? vorgewaehlt : '')
  const [stand, setStand] = useState(0)
  const [medien, setMedien] = useState<Medium[]>([])
  const [kundenUnterlagen, setKundenUnterlagen] = useState<KundenUnterlage[]>([])
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    if (!projektId) return
    let aktiv = true
    ;(async () => {
      try {
        const j = await fetch(`/api/project-media?project_id=${projektId}`, { cache: 'no-store' }).then((r) => r.json())
        if (aktiv) setMedien(j.success ? (j.media ?? []) : [])
      } catch { if (aktiv) setMedien([]) }
    })()
    return () => { aktiv = false }
  }, [projektId, stand])

  // Vom Büro für Mitarbeiter freigegebene Unterlagen des Kunden dieser Baustelle (z. B. Sicherheitsvorgaben des Auftraggebers)
  useEffect(() => {
    if (!projektId) return
    let aktiv = true
    ;(async () => {
      try {
        const j = await fetch(`/api/kunden-unterlagen?project_id=${projektId}`, { cache: 'no-store' }).then((r) => r.json())
        if (aktiv) setKundenUnterlagen(j.success ? (j.unterlagen ?? []) : [])
      } catch { if (aktiv) setKundenUnterlagen([]) }
    })()
    return () => { aktiv = false }
  }, [projektId])

  const sichtbar = projektId ? medien : []
  const aufbauplan = sichtbar.find((m) => m.metadata?.kategorie === 'Aufbauplan')
  // Fotos der Baustelle (ohne die, die zu einem Lieferschein gehören) und übrige Unterlagen
  const fotos = sichtbar.filter((m) => m.metadata?.kind === 'foto' && !m.metadata?.lieferschein_id)
  const unterlagen = sichtbar.filter((m) => m.metadata?.kind !== 'foto' && m.metadata?.kategorie !== 'Aufbauplan')

  async function fotoHoch(datei: File | undefined) {
    if (!datei || !projektId) return
    setLaeuft(true); setMeldung('')
    try {
      const h = await uploadVertragsdokument(datei, projektId, 'fotos')
      const r = await fetch('/api/project-media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projektId, storage_path: h.storage_path, file_name: h.file_name, file_type: h.file_type, metadata: { kind: 'foto' } }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Das Foto konnte nicht gespeichert werden.')
      setStand((n) => n + 1)
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Das Foto konnte nicht hochgeladen werden.') }
    setLaeuft(false)
  }

  const feld = 'w-full bg-[#f5f5f7] border border-black/10 rounded-lg px-3 py-3 text-base text-[#1d1d1f] focus:border-[#e8590c] focus:outline-none'
  const kasten = 'bg-[#f5f5f7] border border-black/10 rounded-xl p-4 space-y-3'

  return (
    <div className="space-y-5" data-testid="baustellenmappe">
      <section className={kasten}>
        <h2 className="font-semibold">📁 Baustellenmappe</h2>
        <label className="block text-sm text-[#86868b]">Baustelle</label>
        <select value={projektId} onChange={(e) => { setGewaehlt(e.target.value); onWahl?.(e.target.value) }} className={feld} data-testid="mappe-baustelle">
          <option value="">– Baustelle wählen –</option>
          {projekte.map((p) => <option key={p.id} value={p.id}>{p.name || 'Ohne Namen'}{p.adresse ? ` – ${p.adresse}` : ''}</option>)}
        </select>
      </section>

      {!projektId ? (
        <p className="text-sm text-[#86868b]">Wähle oben eine Baustelle, dann siehst du Aufbauplan, Lieferscheine und Fotos.</p>
      ) : (
        <>
          <section className={kasten}>
            <h3 className="font-semibold">🧱 Aufbauplan</h3>
            {aufbauplan
              ? <a href={aufbauplan.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-white px-4 py-3 text-sm font-semibold" data-testid="mappe-aufbauplan"><span>{aufbauplan.metadata?.bezeichnung || aufbauplan.file_name}<span className="block text-xs font-normal text-[#86868b]">{tag(aufbauplan.created_at)}</span></span><span>Öffnen</span></a>
              : <p className="text-sm text-[#86868b]">Für diese Baustelle liegt noch kein Aufbauplan vor. Er entsteht im CAD unter „Aufbau Schritt für Schritt“ und wird dort automatisch hier abgelegt.</p>}
          </section>

          <section className={kasten}>
            <h3 className="font-semibold">📋 Lieferscheine</h3>
            <LieferscheineBereich projectId={projektId} />
          </section>

          <section className={kasten}>
            <h3 className="font-semibold">📷 Fotos der Baustelle</h3>
            <label className="inline-block cursor-pointer rounded-xl border border-black/15 bg-white px-4 py-3 text-sm font-semibold">
              Foto aufnehmen oder auswählen
              <input type="file" accept="image/*" capture="environment" className="hidden" disabled={laeuft} onChange={(e) => { void fotoHoch(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            {laeuft && <p className="text-sm text-[#86868b]">Lädt hoch …</p>}
            {meldung && <p className="text-sm text-red-700">{meldung}</p>}
            {fotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {fotos.slice(0, 30).map((f) => <a key={f.id} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.file_name} className="h-20 w-20 rounded-lg border border-black/10 object-cover" /></a>)}
              </div>
            )}
          </section>

          {kundenUnterlagen.length > 0 && (
            <section className={kasten} data-testid="mappe-kunden-unterlagen">
              <h3 className="font-semibold">🦺 Vorgaben des Auftraggebers</h3>
              <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white text-sm">
                {kundenUnterlagen.map((u) => <li key={u.id}>{u.url ? <a href={u.url} target="_blank" rel="noreferrer" className="flex justify-between gap-3 px-3 py-2.5"><span>{u.bezeichnung}</span><span className="text-[#e8590c]">Öffnen</span></a> : <span className="block px-3 py-2.5">{u.bezeichnung}</span>}</li>)}
              </ul>
            </section>
          )}

          {unterlagen.length > 0 && (
            <section className={kasten}>
              <h3 className="font-semibold">📄 Weitere Unterlagen</h3>
              <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white text-sm">
                {unterlagen.slice(0, 30).map((u) => <li key={u.id}><a href={u.url} target="_blank" rel="noreferrer" className="flex justify-between gap-3 px-3 py-2.5"><span>{u.metadata?.bezeichnung || u.file_name}</span><span className="text-[#86868b]">{tag(u.created_at)}</span></a></li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
