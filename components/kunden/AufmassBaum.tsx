'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, FileText, FolderOpen, Receipt, Ruler, User } from 'lucide-react'
import { baueAufmassBaum, baumSummen, type BaumProjekt, type BaumRechnungEin } from '@/lib/aufmass-baum'
import { fmtEur, fmtDate } from '@/lib/invoice-pdf'
import { lokalesDatumIso } from '@/lib/datum'

// Kundenakte, Reiter „Aufmaß“: Kunde → Baustelle → Aufmaß, Angebot und Rechnungen als aufklappbarer Baum mit Abrechnungsstand je Baustelle.
type Props = {
  kundeName: string
  projekte: BaumProjekt[]
  rechnungen: BaumRechnungEin[]
  /** false, solange die Rechnungen noch laden: Beträge zeigen dann „…“ statt 0 */
  rechnungenBereit: boolean
  /** Sprung in die Faktura der Baustelle */
  onRechnungen: (projektId: string) => void
  /** Bisherige Detailkarte der Baustelle (Maße, Team, Versionen) */
  details?: (projektId: string) => ReactNode
}

const euro = (n: number) => `${fmtEur(n)} €`
const SPALTEN = ['Auftragswert', 'Abgerechnet', 'Noch abzurechnen', 'Offen (unbezahlt)'] as const

export default function AufmassBaum({ kundeName, projekte, rechnungen, rechnungenBereit, onRechnungen, details }: Props) {
  const [kranSatz, setKranSatz] = useState(850)
  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success) setKranSatz(Number(j.company?.calc_crane_day) || 850) }).catch(() => { /* Standardwert */ })
    return () => { aktiv = false }
  }, [])
  const knoten = useMemo(() => baueAufmassBaum(projekte, rechnungen, kranSatz, lokalesDatumIso()), [projekte, rechnungen, kranSatz])
  const summen = useMemo(() => baumSummen(knoten), [knoten])
  // Eine einzelne Baustelle ist von Anfang an aufgeklappt
  const [offen, setOffen] = useState<Record<string, boolean>>({})
  const [detailOffen, setDetailOffen] = useState<Record<string, boolean>>({})
  const istOffen = (id: string) => offen[id] ?? knoten.length === 1
  const betrag = (n: number, rot?: boolean) => <span className={`tabular-nums ${rot && n > 0 ? 'font-semibold text-red-600' : ''}`}>{rechnungenBereit ? euro(n) : '…'}</span>
  const zahlen = 'hidden w-[130px] shrink-0 text-right text-[13px] md:block'
  const ast = 'ml-[18px] border-l border-[#c9cdd2] pl-4'

  if (projekte.length === 0) return <p className="text-sm text-[#86868b]" data-testid="aufmass-baum-leer">Noch keine Baustelle für diesen Kunden.</p>

  return (
    <div className="border border-[#b8b8b8] bg-white text-[#1d1d1f]" data-testid="aufmass-baum">
      {/* Kopf: Kunde und Summen über alle Baustellen */}
      <div className="flex items-center gap-2 border-b border-[#b8b8b8] bg-[#f3f5f7] px-3 py-2">
        <User className="h-4 w-4 shrink-0 text-[#e8590c]" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-bold">{kundeName}<span className="ml-2 font-normal text-[#86868b]">{knoten.length} {knoten.length === 1 ? 'Baustelle' : 'Baustellen'}</span></p>
        {SPALTEN.map((s, i) => (
          <div key={s} className={zahlen}><p className="text-[10px] uppercase text-[#86868b]">{s}</p><p className="font-semibold" data-testid={`baum-summe-${i}`}>{betrag([summen.auftragswert, summen.abgerechnet, summen.restZuAbrechnen, summen.offenBrutto][i], i === 3)}</p></div>
        ))}
        <span className="hidden w-[132px] shrink-0 md:block" aria-hidden="true" />
      </div>

      <ul>
        {knoten.map((k) => (
          <li key={k.projektId} className="border-b border-[#e3e5e8] last:border-b-0" data-testid="baum-baustelle">
            <div className="flex items-center gap-2 px-3 py-2 hover:bg-[#f8f9fa]">
              <button type="button" onClick={() => setOffen((o) => ({ ...o, [k.projektId]: !istOffen(k.projektId) }))} aria-expanded={istOffen(k.projektId)} className="flex min-w-0 flex-1 items-center gap-2 text-left" data-testid="baum-auf">
                {istOffen(k.projektId) ? <ChevronDown className="h-4 w-4 shrink-0 text-[#86868b]" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[#86868b]" aria-hidden="true" />}
                <FolderOpen className="h-4 w-4 shrink-0 text-[#e8590c]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{k.titel}{k.entwurf && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Entwurf</span>}</span>
                  <span className="block truncate text-xs text-[#86868b]">{k.adresse || 'Adresse fehlt'} · Aufmaß {k.fertig} von {k.schritte} Schritten</span>
                </span>
              </button>
              <div className={zahlen}>{k.hatAngebot ? betrag(k.auftragswert) : <span className="text-[#86868b]">kein Angebot</span>}</div>
              <div className={zahlen}>{betrag(k.abgerechnet)}{rechnungenBereit && k.prozentAbgerechnet !== null && <span className="ml-1 text-[11px] text-[#86868b]">{Math.round(k.prozentAbgerechnet)} %</span>}</div>
              <div className={zahlen}>{k.hatAngebot ? betrag(k.restZuAbrechnen) : <span className="text-[#86868b]">–</span>}</div>
              <div className={zahlen}>{betrag(k.offenBrutto, true)}</div>
              <Link href={`/aufmass/cockpit/${k.projektId}`} className="inline-flex h-8 w-[132px] shrink-0 items-center justify-center gap-1.5 bg-[#e8590c] px-2 text-xs font-semibold text-white hover:bg-[#d9480f]" data-testid="kunde-aufmass-oeffnen"><Ruler className="h-3.5 w-3.5" aria-hidden="true" />Aufmaß öffnen</Link>
            </div>

            {istOffen(k.projektId) && (
              <div className="pb-3 pl-3 pr-3 text-[13px]">
                <div className={ast}>
                  {/* Zahlen auf schmalen Bildschirmen */}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 py-2 md:hidden">
                    <dt className="text-[#86868b]">Auftragswert</dt><dd className="text-right">{k.hatAngebot ? betrag(k.auftragswert) : 'kein Angebot'}</dd>
                    <dt className="text-[#86868b]">Abgerechnet</dt><dd className="text-right">{betrag(k.abgerechnet)}</dd>
                    <dt className="text-[#86868b]">Noch abzurechnen</dt><dd className="text-right">{k.hatAngebot ? betrag(k.restZuAbrechnen) : '–'}</dd>
                    <dt className="text-[#86868b]">Offen (unbezahlt)</dt><dd className="text-right">{betrag(k.offenBrutto, true)}</dd>
                  </dl>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                    <Ruler className="h-3.5 w-3.5 shrink-0 text-[#86868b]" aria-hidden="true" />
                    <span className="font-medium">Aufmaß</span>
                    <span className="text-[#86868b]">{k.fertig} von {k.schritte} Schritten{k.flaecheM2 !== null ? ` · ${String(k.flaecheM2).replace('.', ',')} m² Fassade` : ''}{k.naechster ? ` · als Nächstes: ${k.naechster}` : ' · vollständig'}</span>
                    <Link href={`/aufmass/cockpit/${k.projektId}`} className="font-semibold text-[#e8590c] hover:underline">öffnen</Link>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#86868b]" aria-hidden="true" />
                    <span className="font-medium">Angebot</span>
                    <span className="text-[#86868b]">{k.hatAngebot ? <>{betrag(k.auftragswert)} netto</> : 'noch nicht erstellt'}</span>
                    <Link href={`/aufmass/schritt6?id=${k.projektId}`} className="font-semibold text-[#e8590c] hover:underline" data-testid="baum-angebot">{k.hatAngebot ? 'öffnen' : 'erstellen'}</Link>
                  </div>
                  <div className="py-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Receipt className="h-3.5 w-3.5 shrink-0 text-[#86868b]" aria-hidden="true" />
                      <span className="font-medium">Rechnungen</span>
                      <span className="text-[#86868b]">{!rechnungenBereit ? '…' : k.rechnungen.length === 0 ? 'noch keine' : k.rechnungen.length}</span>
                      <button type="button" onClick={() => onRechnungen(k.projektId)} className="font-semibold text-[#e8590c] hover:underline" data-testid="baum-faktura">zur Faktura</button>
                    </div>
                    {rechnungenBereit && k.rechnungen.length > 0 && (
                      <ul className={`${ast} mt-1`}>
                        {k.rechnungen.map((r) => (
                          <li key={r.id} className={`flex flex-wrap items-baseline gap-x-3 py-0.5 ${r.storniert ? 'text-[#86868b] line-through' : ''}`} data-testid="baum-rechnung">
                            <span className="w-[110px] font-medium">{r.nummer}</span>
                            <span className="w-[170px] text-[#86868b]">{r.art}</span>
                            <span className="w-[80px] text-[#86868b]">{fmtDate(r.datum)}</span>
                            <span className="tabular-nums">{euro(r.netto)} netto</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {details && (
                    <div className="py-1.5">
                      <button type="button" onClick={() => setDetailOffen((o) => ({ ...o, [k.projektId]: !o[k.projektId] }))} aria-expanded={!!detailOffen[k.projektId]} className="flex items-center gap-1 font-semibold text-[#e8590c] hover:underline" data-testid="baum-details">
                        {detailOffen[k.projektId] ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}Maße, Team und Versionen
                      </button>
                      {detailOffen[k.projektId] && <div className="mt-2">{details(k.projektId)}</div>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
