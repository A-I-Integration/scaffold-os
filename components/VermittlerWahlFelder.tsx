'use client'

import { useEffect, useMemo, useState } from 'react'
import { sucheVermittlerUndKunden, type KundeFuerVermittler } from '@/lib/vermittler-suche'
import { VERMITTLER_ARTEN, VERMITTLER_ART_LABEL, vermittlerLabel, type Vermittler, type VermittlerArt } from '@/lib/vermittler'
import type { VermittlerWahl } from '@/lib/vermittler-client'

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'

/** „Wer fragt an?“: der Kunde selbst oder über einen Architekten / eine Behörde (auswählen oder neu anlegen). */
export default function VermittlerWahlFelder({ wert, onChange }: { wert: VermittlerWahl; onChange: (w: VermittlerWahl) => void }) {
  const [liste, setListe] = useState<Vermittler[]>([])
  const [ladefehler, setLadefehler] = useState('')
  const [kunden, setKunden] = useState<KundeFuerVermittler[]>([])
  const [suche, setSuche] = useState('')
  useEffect(() => {
    // Kunden als Vorschlag: Wurde der Architekt als Kunde angelegt, kann er von dort übernommen werden (kein zweiter Eintrag nötig)
    fetch('/api/kunden').then((r) => r.json()).then((j) => setKunden((j?.kunden || j?.customers || []).filter((x: { is_active?: boolean }) => x.is_active !== false))).catch(() => undefined)
  }, [])
  useEffect(() => {
    fetch('/api/vermittler').then((r) => r.json()).then((j) => { if (j?.success) setListe(j.vermittler || []); else setLadefehler(j?.error || '') }).catch(() => undefined)
  }, [])
  const set = (t: Partial<VermittlerWahl>) => onChange({ ...wert, ...t })
  const setNeu = (t: Partial<VermittlerWahl['neu']>) => onChange({ ...wert, neu: { ...wert.neu, ...t } })
  const ueber = wert.modus !== 'kunde'
  const treffer = useMemo(() => sucheVermittlerUndKunden(liste, kunden, suche), [liste, kunden, suche])
  const ausKunde = (k: KundeFuerVermittler) => { onChange({ ...wert, modus: 'neu', id: '', neu: { art: 'architekt', name: k.name, ansprechpartner: k.contact_person || '', email: k.email || '', phone: k.phone || '' } }); setSuche('') }

  return (
    <div className="space-y-2" data-testid="vermittler-wahl">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => set({ modus: 'kunde' })} className={`rounded-lg border px-3 py-1.5 text-sm ${!ueber ? 'border-[#e8590c] font-semibold' : 'border-black/10'}`} data-testid="vermittler-kunde">Der Kunde fragt selbst an</button>
        <button type="button" onClick={() => set({ modus: liste.length ? 'vorhanden' : 'neu' })} className={`rounded-lg border px-3 py-1.5 text-sm ${ueber ? 'border-[#e8590c] font-semibold' : 'border-black/10'}`} data-testid="vermittler-ueber">Über Architekt / Behörde / Planer</button>
      </div>
      {ueber && (
        <div className="space-y-2 rounded-xl bg-[#f5f5f7] p-3">
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Architekt oder Behörde suchen …" className={inputCls} aria-label="Suchen" data-testid="vermittler-suche" />
          {suche.trim() && (
            <ul className="max-h-48 divide-y divide-black/5 overflow-y-auto rounded-lg border border-black/10 bg-white text-sm" data-testid="vermittler-treffer">
              {treffer.vermittler.map((v) => <li key={v.id}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-[#f5f5f7]" onClick={() => { set({ modus: 'vorhanden', id: v.id }); setSuche('') }} data-testid="vermittler-treffer-vorhanden">{vermittlerLabel(v)}</button></li>)}
              {treffer.kunden.map((k) => <li key={k.id}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-[#f5f5f7]" onClick={() => ausKunde(k)} data-testid="vermittler-treffer-kunde">{k.name} <span className="text-xs text-[#86868b]">(aus den Kunden übernehmen)</span></button></li>)}
              {treffer.vermittler.length === 0 && treffer.kunden.length === 0 && <li className="px-3 py-1.5 text-[#86868b]">Nichts gefunden. Unten „+ Neu anlegen“ wählen.</li>}
            </ul>
          )}
          <select
            value={wert.modus === 'neu' ? '__neu' : wert.id}
            onChange={(e) => e.target.value === '__neu' ? set({ modus: 'neu', id: '' }) : set({ modus: 'vorhanden', id: e.target.value })}
            className={inputCls} aria-label="Architekt oder Behörde" data-testid="vermittler-auswahl"
          >
            <option value="">Auswählen …</option>
            {liste.map((v) => <option key={v.id} value={v.id}>{vermittlerLabel(v)}</option>)}
            <option value="__neu">+ Neu anlegen</option>
          </select>
          {ladefehler && <p className="text-xs text-red-700">{ladefehler}</p>}
          {wert.modus === 'neu' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="vermittler-neu">
              <select value={wert.neu.art} onChange={(e) => setNeu({ art: e.target.value as VermittlerArt })} className={inputCls} aria-label="Art">
                {VERMITTLER_ARTEN.map((a) => <option key={a} value={a}>{VERMITTLER_ART_LABEL[a]}</option>)}
              </select>
              <input value={wert.neu.name} onChange={(e) => setNeu({ name: e.target.value })} placeholder="Büro / Behörde *" className={inputCls} data-testid="vermittler-name" />
              <input value={wert.neu.ansprechpartner} onChange={(e) => setNeu({ ansprechpartner: e.target.value })} placeholder="Ansprechpartner" className={inputCls} />
              <input value={wert.neu.email} onChange={(e) => setNeu({ email: e.target.value })} placeholder="E-Mail" className={inputCls} data-testid="vermittler-email" />
              <input value={wert.neu.phone} onChange={(e) => setNeu({ phone: e.target.value })} placeholder="Telefon" className={inputCls + ' md:col-span-2'} />
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={wert.ueber} onChange={(e) => set({ ueber: e.target.checked })} className="mt-1" data-testid="vermittler-ueber-ihn" />
            <span>Kommunikation, Angebots- und Rechnungsprüfung laufen über ihn <span className="text-xs text-[#86868b]">(Mails gehen an ihn, der Kunde steht in Kopie)</span></span>
          </label>
          <p className="text-xs text-[#86868b]">Das Angebot ist an den Kunden (Bauherr) gerichtet. Der Architekt wird einmal angelegt und kann bei jeder weiteren Anfrage ausgewählt werden.</p>
        </div>
      )}
    </div>
  )
}
