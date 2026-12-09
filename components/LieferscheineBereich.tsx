'use client'

import { useEffect, useState } from 'react'
import SignaturePad from '@/components/aufmaß/SignaturePad'
import { uploadVertragsdokument } from '@/lib/vertrag-upload-client'
import type { DeliveryNote } from '@/lib/invoice-pdf'

// ============================================================
// SCAFFOLD OS – Lieferscheine einer Baustelle: ansehen, vor Ort unterschreiben lassen, Fotos ergänzen
// Wird in „Mein Bereich → Baustellenmappe“ und in der Kundenakte (Ausführung) verwendet.
// Unterschreiben: erst Name der Person, dann Unterschriftsfeld (mit dem Finger). Nach dem Speichern ist der Lieferschein
// unveränderlich; das unterschriebene PDF wird in den Unterlagen der Baustelle abgelegt.
// ============================================================

interface Medium { id: string; file_name: string; file_type: string | null; created_at: string; url: string; metadata: { kind?: string; lieferschein_id?: string; kategorie?: string } | null }
type Lieferschein = DeliveryNote & { signed_at?: string | null }

const tag = (d?: string | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '')
const art = (t: string) => (t === 'abbau' ? 'Abbau' : 'Aufbau')

async function pdfBlob(ln: Lieferschein): Promise<Blob> {
  const [{ generateLieferscheinPDF }, { stelleLayoutSicher }] = await Promise.all([import('@/lib/lieferschein-pdf'), import('@/lib/dokument-layout-client')])
  await stelleLayoutSicher()
  return generateLieferscheinPDF(ln).output('blob')
}

function Karte({ ln, fotos, projectId, onGeaendert }: { ln: Lieferschein; fotos: Medium[]; projectId: string; onGeaendert: () => void }) {
  const [offen, setOffen] = useState(false)
  const [schritt, setSchritt] = useState<'' | 'name' | 'feld'>('')
  const [name, setName] = useState('')
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const unterschrieben = !!ln.signature_data_url

  async function pdfOeffnen() {
    setLaeuft(true); setFehler('')
    try {
      const blob = await pdfBlob(ln)
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Lieferschein_${ln.ls_number}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Das PDF konnte nicht erstellt werden.') }
    setLaeuft(false)
  }

  async function speichern(dataUrl: string) {
    setLaeuft(true); setFehler('')
    try {
      const r = await fetch('/api/delivery-notes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ln.id, signed_by_name: name, signature_data_url: dataUrl }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Die Unterschrift konnte nicht gespeichert werden.')
      setSchritt('')
      // Unterschriebenes PDF bei den Unterlagen der Baustelle ablegen (Fehler hier verhindern die Unterschrift nicht)
      try {
        const blob = await pdfBlob(j.delivery_note)
        const datei = new File([blob], `Lieferschein_${ln.ls_number}_unterschrieben.pdf`, { type: 'application/pdf' })
        const h = await uploadVertragsdokument(datei, projectId, 'lieferscheine')
        await fetch('/api/project-media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, storage_path: h.storage_path, file_name: h.file_name, file_type: h.file_type, metadata: { kind: 'dokument', kategorie: 'Lieferschein', bezeichnung: `Lieferschein ${ln.ls_number} (unterschrieben)`, lieferschein_id: ln.id } }) })
      } catch { /* Ablage optional: der Lieferschein selbst ist gespeichert */ }
      onGeaendert()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Unterschrift konnte nicht gespeichert werden.') }
    setLaeuft(false)
  }

  async function foto(datei: File | undefined) {
    if (!datei) return
    setLaeuft(true); setFehler('')
    try {
      const h = await uploadVertragsdokument(datei, projectId, 'fotos')
      const r = await fetch('/api/project-media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, storage_path: h.storage_path, file_name: h.file_name, file_type: h.file_type, metadata: { kind: 'foto', lieferschein_id: ln.id } }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Das Foto konnte nicht gespeichert werden.')
      onGeaendert()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Das Foto konnte nicht hochgeladen werden.') }
    setLaeuft(false)
  }

  const knopf = 'rounded-xl border border-black/15 bg-white px-4 py-3 text-sm font-semibold disabled:opacity-50'
  return (
    <li className="rounded-xl border border-black/10 bg-white" data-testid="ls-karte">
      <button type="button" onClick={() => setOffen((x) => !x)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
        <span>
          <span className="block font-semibold">{ln.ls_number} · {art(ln.type)}</span>
          <span className="block text-sm text-[#86868b]">{tag(ln.performed_date)} · {ln.customer_name}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${unterschrieben ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{unterschrieben ? 'unterschrieben' : 'Unterschrift fehlt'}</span>
      </button>
      {offen && (
        <div className="space-y-3 border-t border-black/10 px-4 py-3">
          {ln.materials?.length > 0 && (
            <ul className="divide-y divide-black/5 rounded-lg border border-black/10 text-sm">
              {ln.materials.map((m, i) => <li key={i} className="flex justify-between gap-3 px-3 py-1.5"><span>{m.name}</span><span className="font-semibold tabular-nums">{m.quantity} {m.unit}</span></li>)}
            </ul>
          )}
          {ln.notes && <p className="text-sm text-[#424245]">{ln.notes}</p>}

          {unterschrieben ? (
            <div className="rounded-lg border border-green-200 bg-green-50 p-3">
              <p className="text-sm font-semibold text-green-900">Unterschrieben von {ln.signed_by_name}{ln.signed_at ? ` am ${tag(ln.signed_at)}` : ''}</p>
              
              <img src={ln.signature_data_url!} alt="Unterschrift" className="mt-2 h-20 rounded border border-black/10 bg-white" />
            </div>
          ) : schritt === '' ? (
            <button type="button" className="w-full rounded-xl bg-[#e8590c] px-4 py-3.5 text-base font-semibold text-white" onClick={() => { setSchritt('name'); setFehler('') }} data-testid="ls-unterschreiben">✍️ Unterschreiben lassen</button>
          ) : schritt === 'name' ? (
            <div className="space-y-2 rounded-lg border border-black/10 bg-[#f5f5f7] p-3">
              <label className="block text-sm font-medium">Wer unterschreibt? (Name der Person)</label>
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Vor- und Nachname" className="w-full rounded-lg border border-black/15 bg-white px-3 py-3 text-base" data-testid="ls-name" />
              <div className="flex gap-2">
                <button type="button" className={knopf} onClick={() => setSchritt('')}>Abbrechen</button>
                <button type="button" className="flex-1 rounded-xl bg-[#e8590c] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={name.trim().length < 2} onClick={() => setSchritt('feld')}>Weiter zur Unterschrift</button>
              </div>
            </div>
          ) : (
            <div className="fixed inset-0 z-50 flex flex-col bg-white p-4" data-testid="ls-feld">
              <p className="mb-1 text-base font-semibold">Unterschrift: {name.trim()}</p>
              <p className="mb-3 text-sm text-[#86868b]">Bitte mit dem Finger im Feld unterschreiben.</p>
              <div className="flex-1 overflow-auto"><SignaturePad onSave={(d) => void speichern(d)} onCancel={() => setSchritt('name')} /></div>
              {laeuft && <p className="mt-2 text-sm text-[#86868b]">Speichert …</p>}
              {fehler && <p className="mt-2 text-sm text-red-700">{fehler}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className={knopf} disabled={laeuft} onClick={() => void pdfOeffnen()}>📄 PDF</button>
            <label className={`${knopf} cursor-pointer`}>
              📷 Foto hinzufügen
              <input type="file" accept="image/*" capture="environment" className="hidden" disabled={laeuft} onChange={(e) => { void foto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </div>
          {fotos.length > 0 && (
            <div className="flex flex-wrap gap-2" data-testid="ls-fotos">
              {fotos.map((f) => <a key={f.id} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.file_name} className="h-16 w-16 rounded-lg border border-black/10 object-cover" /></a>)}
            </div>
          )}
          {fehler && schritt !== 'feld' && <p className="text-sm text-red-700">{fehler}</p>}
        </div>
      )}
    </li>
  )
}

export default function LieferscheineBereich({ projectId, einklappbar = false }: { projectId: string; einklappbar?: boolean }) {
  const [zu, setZu] = useState(einklappbar)
  const [liste, setListe] = useState<Lieferschein[] | null>(null)
  const [medien, setMedien] = useState<Medium[]>([])
  const [fehler, setFehler] = useState('')
  const [stand, setStand] = useState(0)

  useEffect(() => {
    if (zu) return
    let aktiv = true
    ;(async () => {
      try {
        const [a, b] = await Promise.all([
          fetch(`/api/delivery-notes?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json()),
          fetch(`/api/project-media?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json()),
        ])
        if (!a.success) throw new Error(a.error || 'Die Lieferscheine konnten nicht geladen werden.')
        if (aktiv) { setListe(a.delivery_notes ?? []); setMedien(b.success ? (b.media ?? []) : []); setFehler('') }
      } catch (e) { if (aktiv) setFehler(e instanceof Error ? e.message : 'Die Lieferscheine konnten nicht geladen werden.') }
    })()
    return () => { aktiv = false }
  }, [projectId, zu, stand])

  if (zu) return <button type="button" onClick={() => setZu(false)} className="text-xs font-semibold text-blue-700 hover:underline" data-testid="ls-aufklappen">Lieferscheine dieser Baustelle anzeigen (Unterschrift, PDF, Fotos)</button>
  if (fehler) return <p className="text-sm text-red-700">{fehler}</p>
  if (liste === null) return <p className="text-sm text-[#86868b]">Lade Lieferscheine …</p>
  if (liste.length === 0) return <p className="text-sm text-[#86868b]">Für diese Baustelle gibt es noch keinen Lieferschein. Er wird in der Kundenakte unter „Ausführung“ erstellt.</p>
  return (
    <ul className="space-y-2" data-testid="ls-liste">
      {liste.map((ln) => <Karte key={ln.id} ln={ln} projectId={projectId} fotos={medien.filter((m) => m.metadata?.lieferschein_id === ln.id && m.metadata?.kind === 'foto')} onGeaendert={() => setStand((n) => n + 1)} />)}
    </ul>
  )
}
