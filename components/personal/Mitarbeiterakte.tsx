'use client'

import { useCallback, useEffect, useState } from 'react'
import PersonalStamm from '@/components/PersonalStamm'
import AkteSachbezuege from '@/components/personal/AkteSachbezuege'
import AkteFahrtgeld from '@/components/personal/AkteFahrtgeld'
import PersonalDokumente from '@/components/PersonalDokumente'
import AkteUrlaub from '@/components/personal/AkteUrlaub'
import AkteNotizen, { type Notiz } from '@/components/personal/AkteNotizen'
import AkteInfoTab from '@/components/personal/AkteInfo'
import AkteErstellen from '@/components/personal/AkteErstellen'
import AktePersonalfragebogen from '@/components/personal/AktePersonalfragebogen'
import type { AkteInfo } from '@/lib/akte'

// ============================================================
// SCAFFOLD OS – Personal, Reiter „Mitarbeiterakte“
// Mitarbeiter wählen → alle Stammdaten oben (änderbar) → darunter Reiter: Verträge, Urlaub, Notizen,
// G-Untersuchungen, Unterweisungen, Persönliche Papiere, Info (Eintritt, Probezeit, Kündigung).
// Erstellen aus Vorlage, Mail an den Mitarbeiter und Unterschrift folgen in weiteren Paketen.
// ============================================================

interface Ma { id: string; first_name: string; last_name: string }
type Tab = 'fragebogen' | 'erstellen' | 'vertraege' | 'urlaub' | 'notizen' | 'g' | 'unterweisung' | 'papiere' | 'geschenk' | 'sachbezuege' | 'fahrtgeld' | 'info'
const TABS: { key: Tab; label: string }[] = [
  { key: 'erstellen', label: 'Dokument erstellen' },
  { key: 'fragebogen', label: 'Personalfragebogen' },
  { key: 'vertraege', label: 'Arbeitsvertrag & Verträge' },
  { key: 'urlaub', label: 'Urlaub' },
  { key: 'notizen', label: 'Notizen' },
  { key: 'g', label: 'G-Untersuchungen' },
  { key: 'unterweisung', label: 'Unterweisungen' },
  { key: 'papiere', label: 'Persönliche Papiere' },
  { key: 'geschenk', label: 'Geschenke' },
  { key: 'sachbezuege', label: 'Sachbezüge' },
  { key: 'fahrtgeld', label: 'Fahrtgeld' },
  { key: 'info', label: 'Info' },
]

export default function Mitarbeiterakte({ employees }: { employees: Ma[] }) {
  const [id, setId] = useState('')
  const [tab, setTab] = useState<Tab>('vertraege')
  const [daten, setDaten] = useState<{ notizen: Notiz[]; info: AkteInfo | null; eintritt: string | null; rolle: string } | null>(null)
  const [fehler, setFehler] = useState('')

  const lade = useCallback(async () => {
    if (!id) return
    setFehler('')
    try {
      const r = await fetch(`/api/mitarbeiter-akte?employee_id=${id}&t=${Date.now()}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setFehler(j.error || 'Akte konnte nicht geladen werden.'); setDaten(null); return }
      setDaten({ notizen: j.notizen || [], info: j.info ?? null, eintritt: j.eintritt ?? null, rolle: j.rolle })
    } catch { setFehler('Akte konnte nicht geladen werden.') }
  }, [id])
  useEffect(() => { setDaten(null); void lade() }, [lade])

  const istChef = daten?.rolle === 'admin'
  const ma = employees.find((e) => e.id === id)

  return (
    <div className="space-y-5" data-testid="akte">
      <section className="rounded-2xl bg-white border border-black/10 p-4">
        <label className="block text-sm font-semibold text-[#424245] mb-1">Mitarbeiter</label>
        <select value={id} onChange={(e) => { setId(e.target.value); setTab('vertraege') }} className="w-full md:w-96 rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm" data-testid="akte-wahl">
          <option value="">– Mitarbeiter wählen –</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.last_name}, {e.first_name}</option>)}
        </select>
      </section>

      {!id && <p className="text-sm text-[#86868b]" data-testid="akte-leer">Bitte oben einen Mitarbeiter wählen. Dann erscheinen seine Daten und die Akte.</p>}
      {fehler && <p className="text-sm text-red-700" data-testid="akte-fehler">{fehler}</p>}

      {id && (
        <>
          <section className="rounded-2xl bg-white border border-black/10 p-4" data-testid="akte-stamm">
            <h2 className="text-lg font-bold mb-3">Stammdaten {ma ? `– ${ma.first_name} ${ma.last_name}` : ''}</h2>
            {daten === null && !fehler ? <p className="text-sm text-[#86868b]">Lade …</p> : istChef
              ? <PersonalStamm key={id} festerMitarbeiter={id} />
              : <p className="text-sm text-[#86868b]">Die Stammdaten (Adresse, Bank, Steuer-ID usw.) kann nur der Chef einsehen und ändern.</p>}
          </section>

          <section className="rounded-2xl bg-white border border-black/10 p-4 space-y-4">
            <nav className="flex flex-wrap gap-2 border-b border-black/10 pb-2" role="tablist" data-testid="akte-reiter">
              {TABS.map((t) => (
                <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} data-testid={`akte-reiter-${t.key}`}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t.key ? 'bg-[#e8590c] text-white' : 'bg-black/5 text-[#424245] hover:bg-black/10'}`}>{t.label}</button>
              ))}
            </nav>
            {tab === 'erstellen' && (istChef ? <AkteErstellen key={`e${id}`} employeeId={id} /> : <p className="text-sm text-[#86868b]">Dokumente aus Vorlagen erstellt der Chef.</p>)}
            {tab === 'fragebogen' && (istChef ? <AktePersonalfragebogen key={`f${id}`} employeeId={id} /> : <p className="text-sm text-[#86868b]">Den Personalfragebogen verwaltet der Chef.</p>)}
            {tab === 'vertraege' && <><PersonalDokumente key={`v${id}`} employees={employees} festerMitarbeiter={id} nurKategorien={['vertrag']} /><p className="text-xs text-[#86868b]">Dokumente aus Vorlage erstellen: Reiter „Dokument erstellen“. Mailversand an den Mitarbeiter und digitale Unterschrift folgen.</p></>}
            {tab === 'urlaub' && <AkteUrlaub key={`u${id}`} employeeId={id} />}
            {tab === 'notizen' && <AkteNotizen key={`n${id}`} employeeId={id} notizen={daten?.notizen || []} neuLaden={lade} />}
            {tab === 'g' && <PersonalDokumente key={`g${id}`} employees={employees} festerMitarbeiter={id} nurKategorien={['g_untersuchung']} />}
            {tab === 'unterweisung' && <PersonalDokumente key={`w${id}`} employees={employees} festerMitarbeiter={id} nurKategorien={['unterweisung', 'lehrgang']} />}
            {tab === 'papiere' && <PersonalDokumente key={`p${id}`} employees={employees} festerMitarbeiter={id} nurKategorien={['personalien', 'fuehrerschein', 'a1']} />}
            {tab === 'geschenk' && <PersonalDokumente key={`s${id}`} employees={employees} festerMitarbeiter={id} nurKategorien={['geschenk']} />}
            {tab === 'sachbezuege' && (istChef ? <AkteSachbezuege key={`sb${id}`} employeeId={id} employees={employees} /> : <p className="text-sm text-[#86868b]">Sachbezüge verwaltet der Chef.</p>)}
            {tab === 'fahrtgeld' && (istChef ? <AkteFahrtgeld key={`fg${id}`} employeeId={id} /> : <p className="text-sm text-[#86868b]">Das Fahrtgeld verwaltet der Chef.</p>)}
            {tab === 'info' && <AkteInfoTab key={`i${id}`} employeeId={id} eintritt={daten?.eintritt ?? null} info={daten?.info ?? null} istChef={!!istChef} neuLaden={lade} />}
          </section>
        </>
      )}
    </div>
  )
}
