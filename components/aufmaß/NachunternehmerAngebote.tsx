'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { berechneAngebot } from '@/lib/fremdangebot'
import type { FremdPosition } from '@/lib/fremdangebot-lesen'
import { STATUS_TEXT, type FremdStatus } from '@/lib/fremdangebot-status'

// Angebote dieser Baustelle, die aus einem Nachunternehmer-Angebot entstanden sind (PDF des Lieferanten mit Aufschlag).
// Sie werden in der Kundenakte bearbeitet; hier stehen sie, damit im Projekt kein Angebot „fehlt“. Nur Büro (Preise).
interface Zeile { id: string; bezeichnung: string; angebotsnummer: string | null; status: FremdStatus; positionen: FremdPosition[]; aufschlag_prozent: number | string; created_at: string }
const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`

export default function NachunternehmerAngebote({ projectId, customerId }: { projectId: string; customerId?: string | null }) {
  const [liste, setListe] = useState<Zeile[]>([])
  useEffect(() => {
    let aktuell = true
    fetch(`/api/fremdangebote?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktuell && j?.success && Array.isArray(j.angebote)) setListe(j.angebote) })
      .catch(() => { /* fehlt die Berechtigung oder die Tabelle, bleibt der Block weg */ })
    return () => { aktuell = false }
  }, [projectId])
  if (!liste.length) return null
  const ziel = customerId ? `/kunden/${customerId}?baustelle=${projectId}&tab=subangebote` : null
  return (
    <div className="rounded-lg border border-slate-200 bg-white" data-testid="nachunternehmer-angebote">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-3 py-2">
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">Angebote aus Nachunternehmer-Angeboten ({liste.length})</h3>
        {ziel && <Link href={ziel} className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">In der Kundenakte öffnen</Link>}
      </div>
      <table className="w-full text-sm text-slate-900">
        <tbody>
          {liste.map((a) => {
            const netto = berechneAngebot(Array.isArray(a.positionen) ? a.positionen : [], Number(a.aufschlag_prozent) || 0).vkNettoCent / 100
            return (
              <tr key={a.id} className="border-t border-slate-100 first:border-t-0" data-testid="nu-zeile">
                <td className="px-3 py-1.5 font-medium">{a.angebotsnummer || 'ohne Nummer'}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{tag(a.created_at)}</td>
                <td className="px-2 py-1.5">{a.bezeichnung}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">{netto.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € netto</td>
                <td className="px-3 py-1.5 text-right"><span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700" title="Stand gegenüber dem Nachunternehmer">Nachunternehmer: {STATUS_TEXT[a.status] ?? a.status}</span>{ziel && <Link href={ziel} className="ml-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 hover:bg-slate-50" data-testid="nu-oeffnen">Öffnen / bearbeiten</Link>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
