'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { STATUS_TEXT, rechnungsPositionen, type AngebotStatus, type FreiePosition } from '@/lib/freies-angebot'

// ============================================================
// SCAFFOLD OS – Freie Angebote eines Kunden bzw. einer Baustelle (Kundenakte). Zeigt nichts, solange es keine gibt und
// kein Knopf zum Anlegen gewünscht ist. Mit `abrechnen` (Reiter Faktura) lässt sich ein angenommenes Angebot an das Rechnungsformular übergeben.
// ============================================================

interface Zeile { id: string; nummer: string; objekt: string | null; datum: string; netto: number | string; status: AngebotStatus; projects: { name: string } | null; project_id: string | null; positionen?: FreiePosition[]; ab_nummer?: string | null; bestellnummer?: string | null; customers?: { name: string; street?: string | null; zip?: string | null; city?: string | null } | null }
const FARBE: Record<AngebotStatus, string> = { entwurf: 'bg-slate-100 text-slate-700', versendet: 'bg-blue-100 text-blue-800', angenommen: 'bg-green-100 text-green-800', abgelehnt: 'bg-red-100 text-red-700' }
const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`

export default function FreieAngeboteBlock({ customerId, projectId, abrechnen = false }: { customerId?: string; projectId?: string; /** Knopf „Rechnung vorbereiten“ bei angenommenen Angeboten */ abrechnen?: boolean }) {
  const router = useRouter()
  const [liste, setListe] = useState<Zeile[]>([])
  const [meldung, setMeldung] = useState('')
  /** Übergibt die festen Positionen an das Rechnungsformular; Steuerfall, Datum und Zahlungsziel werden dort gewählt. */
  function rechnung(a: Zeile) {
    const pos = rechnungsPositionen(a.positionen || [])
    if (!pos.length) { setMeldung(`Angebot ${a.nummer} hat keine feste Position, die berechnet werden kann.`); return }
    const k = a.customers
    try {
      sessionStorage.setItem('scaffold_invoice_draft', JSON.stringify({
        customer_name: k?.name || '', customer_address: [k?.street || '', [k?.zip, k?.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
        notes: `Zu Angebot ${a.nummer}${a.ab_nummer ? `, Auftragsbestätigung ${a.ab_nummer}` : ''}${a.bestellnummer ? `, Ihre Bestellnummer ${a.bestellnummer}` : ''}${a.objekt ? `\nObjekt: ${a.objekt}` : ''}`,
        positions: pos, project_id: a.project_id || null,
      }))
    } catch { setMeldung('Der Rechnungsentwurf konnte nicht zwischengespeichert werden.'); return }
    router.push('/rechnungen?neu=1')
  }
  useEffect(() => {
    let aktuell = true
    const filter = projectId ? `project_id=${projectId}` : customerId ? `customer_id=${customerId}` : ''
    if (!filter) return
    // fehlt die Datenbank-Erweiterung oder die Berechtigung, bleibt der Block einfach leer
    fetch(`/api/freie-angebote?${filter}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j.success) setListe(j.angebote) }).catch(() => {})
    return () => { aktuell = false }
  }, [customerId, projectId])
  if (!liste.length) return null
  return (
    <div className="mb-4 rounded-lg border border-slate-200 bg-white" data-testid="freie-angebote-block">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-3 py-2">
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">Freie Angebote ({liste.length})</h3>
        <Link href="/freies-angebot/neu" className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">Neues freies Angebot</Link>
      </div>
      {meldung && <p className="px-3 py-2 text-sm text-red-700">{meldung}</p>}
      <table className="w-full text-sm text-slate-900">
        <tbody>
          {liste.map((a) => (
            <tr key={a.id} className="border-t border-slate-100 first:border-t-0">
              <td className="px-3 py-1.5"><Link href={`/freies-angebot/${a.id}`} className="font-medium text-blue-700 hover:underline">{a.nummer}</Link></td>
              <td className="px-2 py-1.5 whitespace-nowrap">{tag(a.datum)}</td>
              <td className="px-2 py-1.5">{a.objekt || ''}{!projectId && a.projects?.name ? <span className="block text-xs text-slate-500">Baustelle: {a.projects.name}</span> : null}</td>
              <td className="px-2 py-1.5 text-right whitespace-nowrap">{Number(a.netto).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € netto</td>
              <td className="px-3 py-1.5 text-right whitespace-nowrap"><span className={`rounded px-2 py-0.5 text-xs ${FARBE[a.status]}`}>{STATUS_TEXT[a.status]}</span>
                {abrechnen && (a.status === 'angenommen'
                  ? <button type="button" className="ml-2 rounded bg-[#e8590c] px-2 py-1 text-xs font-semibold text-white hover:bg-[#d9480f]" onClick={() => rechnung(a)} data-testid="fa-block-rechnung">Rechnung vorbereiten</button>
                  : <span className="ml-2 text-xs text-slate-500">abrechenbar nach Annahme</span>)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
