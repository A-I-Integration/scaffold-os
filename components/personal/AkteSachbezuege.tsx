'use client'

import { useCallback, useEffect, useState } from 'react'
import PersonalDokumente from '@/components/PersonalDokumente'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Sachbezüge“ (nur Chef)
// 1) Dauerhafter monatlicher Sachbezug (z. B. Tankgutschein): Betrag, ab Monat, optional bis Monat.
//    Zählt jeden Monat automatisch in Lohnübersicht, Steuerberater-Paket und Brutto-Vorschau mit.
// 2) Monatlicher Gutschein-Code mit Gruß: erscheint im Zugang des Mitarbeiters unter „Meine Dokumente“.
// ============================================================

interface Ma { id: string; first_name: string; last_name: string }
interface Sb { id: string; bezeichnung: string; betrag: number; ab_monat: string; bis_monat: string | null; notiz: string | null }
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm'
const monatText = (m: string) => { const [j, mm] = m.split('-'); return `${mm}/${j}` }
const euro = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const aktuellerMonat = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7)

export default function AkteSachbezuege({ employeeId, employees }: { employeeId: string; employees: Ma[] }) {
  const [liste, setListe] = useState<Sb[] | null>(null)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [neu, setNeu] = useState({ bezeichnung: '', betrag: '', ab_monat: aktuellerMonat(), bis_monat: '', notiz: '' })

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/mitarbeiter-sachbezuege?employee_id=${employeeId}`, { cache: 'no-store' })
      const j = await r.json()
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Die Sachbezüge konnten nicht geladen werden.' }); setListe([]); return }
      setListe(j.sachbezuege || [])
    } catch { setMeldung({ ok: false, text: 'Die Sachbezüge konnten nicht geladen werden.' }); setListe([]) }
  }, [employeeId])
  useEffect(() => { void lade() }, [lade])

  async function speichern() {
    setMeldung(null)
    const r = await fetch('/api/mitarbeiter-sachbezuege', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId, ...neu }) })
    const j = await r.json().catch(() => ({ success: false, error: 'Speichern fehlgeschlagen.' }))
    if (!j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen.' }); return }
    setNeu({ bezeichnung: '', betrag: '', ab_monat: aktuellerMonat(), bis_monat: '', notiz: '' })
    await lade()
    setMeldung({ ok: true, text: 'Sachbezug gespeichert. Er zählt ab dem gewählten Monat jeden Monat mit.' })
  }
  async function beenden(z: Sb) {
    setMeldung(null)
    const bis = z.bis_monat ? '' : (z.ab_monat > aktuellerMonat() ? z.ab_monat : aktuellerMonat())
    const r = await fetch('/api/mitarbeiter-sachbezuege', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: z.id, bis_monat: bis }) })
    const j = await r.json().catch(() => ({ success: false, error: 'Aktion fehlgeschlagen.' }))
    if (!j.success) { setMeldung({ ok: false, text: j.error || 'Aktion fehlgeschlagen.' }); return }
    await lade()
  }
  async function loeschen(z: Sb) {
    if (!window.confirm(`„${z.bezeichnung}“ wirklich löschen? Der Sachbezug fällt dann auch in bereits ausgewerteten Monaten weg.`)) return
    setMeldung(null)
    const r = await fetch(`/api/mitarbeiter-sachbezuege?id=${z.id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => ({ success: false, error: 'Löschen fehlgeschlagen.' }))
    if (!j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen.' }); return }
    await lade()
  }

  return (
    <div className="space-y-6" data-testid="akte-sachbezuege">
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-[#424245]">Monatlicher Sachbezug (dauerhaft)</h3>
          <p className="text-xs text-[#86868b]">Einmal eintragen, zählt jeden Monat automatisch mit (Lohnübersicht, Steuerberater-Paket, Brutto-Vorschau). Bei Gutscheinen, Tankrabatt und Sachbezügen zusammen über 50 € im Monat erscheint ein Hinweis zur Freigrenze.</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
          <label className="text-xs text-[#86868b] col-span-2">Bezeichnung<input value={neu.bezeichnung} onChange={(e) => setNeu({ ...neu, bezeichnung: e.target.value })} list="sachbezug-vorschlaege" maxLength={120} placeholder="z. B. Tankgutschein" className={inputCls} data-testid="sachbezug-bezeichnung" /></label>
          <datalist id="sachbezug-vorschlaege"><option value="Tankgutschein" /><option value="Sachbezug" /></datalist>
          <label className="text-xs text-[#86868b]">Betrag je Monat (€)<input value={neu.betrag} onChange={(e) => setNeu({ ...neu, betrag: e.target.value })} inputMode="decimal" placeholder="50" className={inputCls} data-testid="sachbezug-betrag" /></label>
          <label className="text-xs text-[#86868b]">Ab Monat<input type="month" value={neu.ab_monat} onChange={(e) => setNeu({ ...neu, ab_monat: e.target.value })} className={inputCls} data-testid="sachbezug-ab" /></label>
          <label className="text-xs text-[#86868b]">Bis Monat (leer = unbefristet)<input type="month" value={neu.bis_monat} onChange={(e) => setNeu({ ...neu, bis_monat: e.target.value })} className={inputCls} data-testid="sachbezug-bis" /></label>
          <button type="button" onClick={speichern} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white px-4 py-2 text-sm font-semibold" data-testid="sachbezug-speichern">Speichern</button>
        </div>
        <label className="block text-xs text-[#86868b]">Notiz (optional)<input value={neu.notiz} onChange={(e) => setNeu({ ...neu, notiz: e.target.value })} maxLength={300} className={inputCls} /></label>
        {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="sachbezug-meldung">{meldung.text}</p>}
        {liste === null ? <p className="text-sm text-[#86868b]">Lade …</p> : liste.length === 0 ? <p className="text-sm text-[#86868b]" data-testid="sachbezug-leer">Noch kein Sachbezug eingetragen.</p> : (
          <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white overflow-hidden" data-testid="sachbezug-liste">
            {liste.map((z) => (
              <li key={z.id} data-testid="sachbezug-zeile" className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="font-semibold min-w-[8rem]">{z.bezeichnung}</span>
                <span className="tabular-nums">{euro(z.betrag)} je Monat</span>
                <span className="text-[#6e6e73]">ab {monatText(z.ab_monat)}{z.bis_monat ? `, bis ${monatText(z.bis_monat)}` : ', unbefristet'}</span>
                <span className="text-[#6e6e73] flex-1 min-w-[4rem]">{z.notiz || ''}</span>
                <span className="flex gap-3 text-xs font-medium">
                  <button type="button" onClick={() => beenden(z)} className="underline" data-testid="sachbezug-beenden">{z.bis_monat ? 'Wieder unbefristet' : 'Zum Monatsende beenden'}</button>
                  <button type="button" onClick={() => loeschen(z)} className="text-red-700 underline" data-testid="sachbezug-loeschen">Löschen</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2" data-testid="sachbezug-gutscheine">
        <div>
          <h3 className="text-sm font-semibold text-[#424245]">Gutscheincode für den Mitarbeiter</h3>
          <p className="text-xs text-[#86868b]">Pro Monat einen Eintrag mit Code, Gruß und „sichtbar ab“. Der Mitarbeiter sieht ihn unter „Meine Dokumente“.</p>
        </div>
        <PersonalDokumente key={`sb${employeeId}`} employees={employees} festerMitarbeiter={employeeId} nurKategorien={['sachbezug']} />
      </section>
    </div>
  )
}
