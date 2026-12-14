'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Receipt } from 'lucide-react'
import Auftragsstand from '@/components/Auftragsstand'
import SchlussrechnungDialog from '@/components/SchlussrechnungDialog'
import { kundenAnschrift } from '@/lib/land'
import { leseNachaufmass } from '@/lib/nachaufmass'
import { TYPE_LABEL, type Invoice } from '@/lib/invoice-pdf'
import { ABSCHLAG_STANDARD_PROZENT } from '@/lib/freies-angebot'

// Abrechnung im Projekt: Abschlag, Schlussrechnung und die Rechnungen dieses Projekts direkt im Cockpit,
// ohne Wechsel auf die Kundenseite. Dialog und Auftragsstand sind dieselben wie dort (nichts doppelt gerechnet).
const AKZENT = '#e8590c'
const eur = (n: number) => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const datum = (d?: string | null) => { if (!d) return '–'; const x = new Date(String(d).slice(0, 10) + 'T12:00:00'); return Number.isNaN(x.getTime()) ? '–' : x.toLocaleDateString('de-DE') }
const STATUS: Record<string, string> = { offen: 'offen', bezahlt: 'bezahlt', ueberfaellig: 'überfällig', storniert: 'storniert' }
type Art = 'abschlag' | 'schluss' | 'standard'

export default function ProjektAbrechnung({ projektId, projekt, darfBuero, onRechnungAngelegt }: {
  projektId: string
  projekt: { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }
  /** Büro (Chef, Disposition): darf Rechnungen anlegen und sehen */
  darfBuero: boolean
  /** nach einer neuen Rechnung: die Seite kann z. B. den Projektablauf aktualisieren */
  onRechnungAngelegt?: () => void
}) {
  const kundeId = projekt.customer_id || null
  const [kunde, setKunde] = useState<{ name: string; anschrift: string } | null>(null)
  const [kundeFehler, setKundeFehler] = useState('')
  const [rechnungen, setRechnungen] = useState<Invoice[]>([])
  const [rechnungenStand, setRechnungenStand] = useState<'laedt' | 'ok' | 'fehler'>('laedt')
  const [dialog, setDialog] = useState<{ art: Art; prozent?: number } | null>(null)

  useEffect(() => {
    if (!darfBuero || !kundeId) return
    let aktuell = true
    fetch(`/api/kunden?id=${encodeURIComponent(kundeId)}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => {
        if (!aktuell) return
        const k = j?.success && Array.isArray(j.kunden) ? j.kunden[0] : null
        if (k) { setKunde({ name: String(k.name || ''), anschrift: kundenAnschrift(k) }); setKundeFehler('') }
        else setKundeFehler('Der Kunde des Projekts konnte nicht geladen werden.')
      })
      .catch(() => { if (aktuell) setKundeFehler('Der Kunde des Projekts konnte nicht geladen werden.') })
    return () => { aktuell = false }
  }, [kundeId, darfBuero])

  const ladeRechnungen = useCallback(() => fetch(`/api/invoices?project_id=${projektId}`, { cache: 'no-store' }).then((r) => r.json())
    .then((j) => { if (!j?.success || !Array.isArray(j.invoices)) throw new Error(); setRechnungen(j.invoices); setRechnungenStand('ok') })
    .catch(() => setRechnungenStand('fehler')), [projektId])
  useEffect(() => { if (darfBuero) void ladeRechnungen() }, [ladeRechnungen, darfBuero])

  const sichtbar = useMemo(() => [...rechnungen].sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date))), [rechnungen])
  const nachaufmass = useMemo(() => leseNachaufmass(projekt.data?.nachaufmass), [projekt.data])

  const kundeAktiv = kundeId ? kunde : null
  if (!darfBuero) return null
  const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50'
  return (
    <section id='cockpit-abrechnung' className='scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]' data-testid='cockpit-abrechnung'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-[15px] font-semibold text-slate-900'>Abrechnung</h2>
          <p className='text-[12px] text-slate-500'>Abschlag nach dem Aufbau, Schlussrechnung und alle Rechnungen zu diesem Projekt. Es wird erst gespeichert, wenn du die Rechnung im Dialog anlegst.</p>
        </div>
        {kundeAktiv && (
          <div className='flex flex-wrap gap-2' data-testid='abrechnung-knoepfe'>
            <button type='button' onClick={() => setDialog({ art: 'abschlag', prozent: ABSCHLAG_STANDARD_PROZENT })} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white' style={{ background: AKZENT }} data-testid='abrechnung-abschlag'><Receipt className='h-4 w-4' aria-hidden='true' />Abschlag {ABSCHLAG_STANDARD_PROZENT} % (Miete 100 %)</button>
            <button type='button' onClick={() => setDialog({ art: 'abschlag' })} className={knopf} data-testid='abrechnung-abschlag-frei'>Abschlag frei (Prozent oder Betrag)</button>
            <button type='button' onClick={() => setDialog({ art: 'schluss' })} className={knopf} data-testid='abrechnung-schluss'><FileText className='h-4 w-4' aria-hidden='true' />Schlussrechnung</button>
            <button type='button' onClick={() => setDialog({ art: 'standard' })} className={knopf} data-testid='abrechnung-rechnung'>Rechnung</button>
          </div>
        )}
      </div>

      {!kundeId && (
        <p className='mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900' data-testid='abrechnung-ohne-kunde'>
          Für eine Rechnung fehlt der Kunde am Projekt. <Link href={`/aufmass/schritt1?id=${projektId}`} className='font-semibold underline'>Kunde in Schritt 1 eintragen</Link>
        </p>
      )}
      {kundeId && kundeFehler && <p role='alert' className='mt-3 text-sm text-red-700'>{kundeFehler}</p>}

      {nachaufmass && nachaufmass.stand === 'offen' && (
        <p className='mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900' data-testid='abrechnung-nachaufmass-offen'>
          Das Nachaufmaß vom {datum(nachaufmass.angelegtAm)} ist noch nicht entschieden. Eine Rechnung nach Aufmaß rechnet bis dahin mit dem Angebots-Aufmaß. Entscheide oben im Block „Nachaufmaß nach dem Aufbau“, ob es das Angebots-Aufmaß ersetzt.
        </p>
      )}
      {nachaufmass && nachaufmass.stand === 'ersetzt' && (
        <p className='mt-3 text-[12.5px] text-slate-600' data-testid='abrechnung-nachaufmass-ersetzt'>Rechnungen nach Aufmaß rechnen mit dem Nachaufmaß vom {datum(nachaufmass.angelegtAm)}.</p>
      )}

      <div className='mt-3'>
        <Auftragsstand project={{ id: projektId, name: typeof projekt.name === 'string' ? projekt.name : null, data: projekt.data ?? {} }} invoices={rechnungen as never[]} rechnungenBereit={rechnungenStand === 'ok'} />
      </div>

      <div className='mt-3'>
        <h3 className='text-xs font-semibold uppercase tracking-wide text-slate-500'>Rechnungen zu diesem Projekt</h3>
        {rechnungenStand === 'fehler' && <p role='alert' className='mt-1 text-sm text-red-700'>Die Rechnungen konnten nicht geladen werden.</p>}
        {rechnungenStand === 'ok' && sichtbar.length === 0 && <p className='mt-1 text-sm text-slate-600' data-testid='abrechnung-keine'>Noch keine Rechnung.</p>}
        {sichtbar.length > 0 && (
          <table className='mt-1 w-full text-sm' data-testid='abrechnung-liste'>
            <thead><tr className='text-left text-[11px] uppercase tracking-wide text-slate-500'><th className='py-1 pr-2 font-medium'>Nummer</th><th className='py-1 pr-2 font-medium'>Art</th><th className='py-1 pr-2 font-medium'>Datum</th><th className='py-1 pr-2 text-right font-medium'>Netto</th><th className='py-1 pr-2 text-right font-medium'>Brutto</th><th className='py-1 font-medium'>Status</th></tr></thead>
            <tbody>
              {sichtbar.map((r) => (
                <tr key={r.id} className='border-t border-slate-100'>
                  <td className='py-1.5 pr-2'><Link href={`/rechnungen/${r.id}`} className='font-semibold hover:underline' style={{ color: AKZENT }}>{r.invoice_number}</Link></td>
                  <td className='py-1.5 pr-2 text-slate-700'>{(TYPE_LABEL[r.invoice_type || 'standard'] || 'Rechnung').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</td>
                  <td className='py-1.5 pr-2 text-slate-700'>{datum(r.invoice_date)}</td>
                  <td className='py-1.5 pr-2 text-right text-slate-700'>{eur(r.net_amount)}</td>
                  <td className='py-1.5 pr-2 text-right text-slate-700'>{eur(r.gross_amount)}</td>
                  <td className={`py-1.5 ${r.status === 'storniert' ? 'text-slate-400 line-through' : r.status === 'bezahlt' ? 'text-emerald-700' : 'text-slate-700'}`}>{STATUS[r.status] || r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {dialog && kundeAktiv && (
        <SchlussrechnungDialog
          projectId={projektId}
          startArt={dialog.art}
          startProzent={dialog.prozent}
          customerName={kundeAktiv.name}
          customerAddress={kundeAktiv.anschrift || undefined}
          onClose={() => setDialog(null)}
          onCreated={() => { void ladeRechnungen(); onRechnungAngelegt?.() }}
        />
      )}
    </section>
  )
}
