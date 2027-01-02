'use client'

// Datenpflege: Textbausteine für Angebotstexte. Im Freien Angebot über „Textbaustein einfügen“ in Einleitung oder Schlusstext.
// Formatierung ([b]fett[/b], [i]kursiv[/i], [u]unterstrichen[/u], [rot] [blau] [gruen] [orange]) ist auch hier möglich.

import { useCallback, useEffect, useState } from 'react'
import type { Bereich } from '@/lib/textbausteine'

interface Baustein { id: string; titel: string; text: string; sortierung: number; is_active: boolean }
const eingabe = 'rounded bg-[#f5f5f7] border border-black/10 px-2 py-1 text-sm focus:border-[#e8590c] focus:outline-none'

export default function TextbausteineEditor() {
  const [liste, setListe] = useState<Baustein[]>([])
  const [laedt, setLaedt] = useState(true)
  const [msg, setMsg] = useState('')
  const [neu, setNeu] = useState({ titel: '', text: '' })
  const [bereich, setBereich] = useState<Bereich>('angebot')

  const laden = useCallback(async () => {
    try {
      const j = await fetch(`/api/textbausteine?alle=1&bereich=${bereich}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Laden fehlgeschlagen')
      setListe(j.bausteine)
      if (j.tabelleFehlt || j.spalteFehlt) setMsg('❌ ' + j.hinweis)
    } catch (e) { setMsg('❌ ' + (e instanceof Error ? e.message : 'Fehler')) } finally { setLaedt(false) }
  }, [bereich])
  useEffect(() => {
    setLaedt(true); setMsg('')
    fetch(`/api/textbausteine?alle=1&bereich=${bereich}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j.success) throw new Error(j.error || 'Laden fehlgeschlagen')
      setListe(j.bausteine)
      if (j.tabelleFehlt || j.spalteFehlt) setMsg('❌ ' + j.hinweis)
    }).catch((e) => setMsg('❌ ' + (e instanceof Error ? e.message : 'Fehler'))).finally(() => setLaedt(false))
  }, [bereich])

  const senden = async (methode: string, body: unknown) => {
    const j = await fetch('/api/textbausteine', { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
    if (!j.success) throw new Error(j.error || 'Fehler')
  }
  const aktion = async (fn: () => Promise<string | void>) => {
    setMsg('')
    try { const t = await fn(); await laden(); if (t) setMsg('✅ ' + t) } catch (e) { setMsg('❌ ' + (e instanceof Error ? e.message : 'Fehler')) }
  }
  const anlegen = () => aktion(async () => {
    if (!neu.titel.trim() || !neu.text.trim()) throw new Error('Bitte Titel und Text ausfüllen.')
    await senden('POST', { titel: neu.titel, text: neu.text, sortierung: liste.length + 1, bereich })
    setNeu({ titel: '', text: '' })
    return 'Textbaustein angelegt.'
  })
  const aendern = (b: Baustein, patch: Partial<Baustein>) => aktion(async () => { await senden('PATCH', { id: b.id, ...patch }) })
  const loeschen = (b: Baustein) => { if (confirm(`Textbaustein „${b.titel}“ löschen?`)) void aktion(async () => { await senden('DELETE', { id: b.id }); return 'Gelöscht.' }) }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#1d1d1f]">Textbausteine</h2>
        <p className="text-sm text-[#6e6e73]">Fertige Absätze für Angebote, zum Beispiel Hinweise zu Aufmaß und Abrechnung. Im Freien Angebot wählst du sie über „Textbaustein einfügen“ über Einleitung oder Schlusstext. Fett, kursiv, unterstrichen und Farben gehen mit den Markierungen [b]…[/b], [i]…[/i], [u]…[/u], [rot]…[/rot], [blau], [gruen], [orange].</p>
      </div>
      <div className="flex gap-2" role="tablist" aria-label="Bereich der Textbausteine">
        {([['angebot', 'Angebote'], ['bautagebuch', 'Bautagebuch']] as const).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={bereich === k} onClick={() => setBereich(k)} data-testid={`baustein-bereich-${k}`} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${bereich === k ? 'bg-[#e8590c] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/10'}`}>{t}</button>
        ))}
      </div>
      {bereich === 'bautagebuch' && <p className="text-sm text-[#6e6e73]">Fertige Sätze fürs Bautagebuch, z. B. „Gerüst aufgebaut“ oder „Arbeiten wegen Regen unterbrochen“. Im Bautagebuch erscheinen sie als Auswahl „Textbaustein einfügen“ bei Tätigkeiten, Besonderheiten und Behinderungen.</p>}
      {msg && <div className={`rounded-xl p-3 text-sm ${msg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>{msg}</div>}

      <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
        <input value={neu.titel} onChange={(e) => setNeu({ ...neu, titel: e.target.value })} placeholder="Titel (erscheint in der Auswahl)" maxLength={120} data-testid="baustein-neu-titel" className={`${eingabe} w-full`} />
        <textarea value={neu.text} onChange={(e) => setNeu({ ...neu, text: e.target.value })} placeholder="Text des Bausteins" rows={3} maxLength={6000} data-testid="baustein-neu-text" className={`${eingabe} w-full`} />
        <button onClick={anlegen} className="rounded bg-[#e8590c] text-white text-sm px-3 py-1 font-semibold" data-testid="baustein-anlegen">Textbaustein anlegen</button>
      </div>

      {laedt ? <p className="text-sm text-[#86868b]">Lade …</p> : liste.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Textbausteine.</p> : (
        <ul className="space-y-3">
          {liste.map((b) => (
            <li key={b.id} className="rounded-lg border border-black/10 p-3 space-y-2" data-testid="baustein-zeile">
              <div className="flex items-center gap-3">
                <input defaultValue={b.titel} maxLength={120} onBlur={(ev) => ev.target.value.trim() && ev.target.value.trim() !== b.titel && aendern(b, { titel: ev.target.value.trim() })} className={`${eingabe} flex-1 font-medium`} aria-label="Titel" />
                <label className="flex items-center gap-1 text-xs text-[#6e6e73]"><input type="checkbox" checked={b.is_active} onChange={(ev) => aendern(b, { is_active: ev.target.checked })} /> aktiv</label>
                <button onClick={() => loeschen(b)} className="text-xs text-red-600 hover:underline">Löschen</button>
              </div>
              <textarea defaultValue={b.text} rows={3} maxLength={6000} onBlur={(ev) => ev.target.value.trim() && ev.target.value.trim() !== b.text && aendern(b, { text: ev.target.value.trim() })} className={`${eingabe} w-full`} aria-label="Text" />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
