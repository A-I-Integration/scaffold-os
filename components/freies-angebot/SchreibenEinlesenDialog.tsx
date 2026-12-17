'use client'

import { useState } from 'react'
import DateiAblage from '@/components/DateiAblage'
import { leseSchreiben, type SchreibenPosition } from '@/lib/schreiben-einlesen'
import type { UebernommeneZeile } from '@/lib/lv-pdf-einlesen'

// ============================================================
// SCAFFOLD OS – Freies Angebot: bestehendes Schreiben (aus einer anderen Software) per Drag & Drop einlesen.
// Gelesen werden Positionen mit Menge, Einheit, Text und – wenn rechnerisch bestätigt – Einzelpreis.
// Vor dem Übernehmen lässt sich alles ändern: Zeilen löschen, Zahlen ergänzen, Texte erweitern, Zeilen hinzufügen.
// Die Datei wird im Browser gelesen und verlässt das Gerät nicht.
// ============================================================

const knopf = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50'
const feld = 'w-full rounded border border-slate-300 px-2 py-1 text-sm'
interface Zeile { id: number; hinweis: boolean; text: string; menge: string; einheit: string; ep: string; geprueft: boolean }

const zahlText = (n: number | null, nachkomma: number) => (n == null ? '' : n.toLocaleString('de-DE', { minimumFractionDigits: nachkomma, maximumFractionDigits: nachkomma }))
const mengeText = (n: number | null) => (n == null ? '' : n.toLocaleString('de-DE', { maximumFractionDigits: 3 }))
const leseZahl = (t: string): number | null => { const x = t.trim().replace(/\./g, '').replace(',', '.'); const n = parseFloat(x); return x && Number.isFinite(n) ? n : null }

export default function SchreibenEinlesenDialog({ onUebernehmen, onSchliessen }: { onUebernehmen: (zeilen: UebernommeneZeile[]) => void; onSchliessen: () => void }) {
  const [arbeit, setArbeit] = useState('')
  const [fehler, setFehler] = useState('')
  const [zeilen, setZeilen] = useState<Zeile[] | null>(null)
  const [hinweise, setHinweise] = useState<string[]>([])
  const [meta, setMeta] = useState<{ name: string; ocr: boolean; netto: number | null } | null>(null)

  async function lies(dateien: File[]) {
    const datei = dateien[0]
    if (!datei) return
    setFehler(''); setZeilen(null); setHinweise([]); setArbeit('PDF wird gelesen …')
    try {
      const { leseLvDatei } = await import('@/lib/lv-datei-lesen')
      const t = await leseLvDatei(datei, setArbeit)
      const l = leseSchreiben(t.seiten)
      const pos: SchreibenPosition[] = l.positionen
      if (!pos.length) { setFehler(l.hinweise[0] || 'Im Schreiben wurde nichts erkannt.'); return }
      setZeilen(pos.map((p, i) => ({ id: i, hinweis: !!p.hinweis, text: p.text, menge: mengeText(p.menge), einheit: p.einheit, ep: zahlText(p.ep, 2), geprueft: !!p.preisGeprueft })))
      setHinweise([...l.hinweise, ...(t.ocr ? ['Das Schreiben ist ein Scan und wurde per Texterkennung gelesen. Bitte Texte, Einheiten und Zahlen besonders genau prüfen.'] : [])])
      setMeta({ name: datei.name, ocr: t.ocr, netto: l.netto })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Datei konnte nicht gelesen werden.') } finally { setArbeit('') }
  }

  const set = (id: number, t: Partial<Zeile>) => setZeilen((l) => l && l.map((z) => (z.id === id ? { ...z, ...t } : z)))
  const neu = (hinweis: boolean) => setZeilen((l) => [...(l || []), { id: Math.max(-1, ...(l || []).map((z) => z.id)) + 1, hinweis, text: '', menge: hinweis ? '' : '1,00', einheit: hinweis ? '' : 'Stk', ep: '', geprueft: false }])
  const summe = (zeilen || []).filter((z) => !z.hinweis).reduce((s, z) => s + (leseZahl(z.menge) ?? 0) * (leseZahl(z.ep) ?? 0), 0)

  function uebernehmen() {
    const aus = (zeilen || []).filter((z) => z.text.trim() || (!z.hinweis && leseZahl(z.ep) != null))
    if (!aus.length) { setFehler('Es sind keine Zeilen zum Übernehmen da.'); return }
    onUebernehmen(aus.map((z): UebernommeneZeile => z.hinweis
      ? { text: z.text.trim(), menge: '', einheit: '', ep: '', eventual: false, hinweis: true }
      : { text: z.text.trim().slice(0, 3000), menge: z.menge.trim(), einheit: z.einheit.trim(), ep: z.ep.trim(), eventual: false }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Schreiben einlesen" data-testid="schreiben-einlesen">
      <div className="mt-8 w-full max-w-5xl rounded-lg bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold">Bestehendes Schreiben einlesen (Angebot, Auftragsbestätigung …)</h2>
          <button type="button" className={knopf} onClick={onSchliessen}>Schließen</button>
        </div>
        <p className="mt-1 text-xs text-slate-600">PDF aus der bisherigen Software hier ablegen. Positionen, Mengen, Einheiten und Einzelpreise werden gelesen. Danach kannst du Zeilen löschen, Zahlen ergänzen oder Texte erweitern, bevor du sie ins Angebot übernimmst. Preise werden nur übernommen, wenn Menge × Einzelpreis = Gesamtpreis stimmt.</p>
        {!zeilen && (
          <div className="mt-3">
            <DateiAblage accept="application/pdf,.pdf" mehrere={false} deaktiviert={!!arbeit} onDateien={(d) => void lies(d)} testId="schreiben-ablage">
              <span className="font-semibold text-[#e8590c]">PDF hierher ziehen oder klicken</span>
              <span className="text-xs text-[#86868b]">{arbeit || 'Textebene oder Scan, bis 25 MB'}</span>
            </DateiAblage>
          </div>
        )}
        {fehler && <p role="alert" className="mt-2 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{fehler}</p>}
        {zeilen && (
          <div className="mt-3 space-y-2">
            <p className="text-sm" data-testid="schreiben-info">{meta?.name}: {zeilen.filter((z) => !z.hinweis).length} Positionen gelesen{meta?.netto != null ? `, Nettosumme laut Schreiben ${zahlText(meta.netto, 2)} €` : ''}.</p>
            {hinweise.map((h, i) => <p key={i} className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">{h}</p>)}
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="schreiben-tabelle">
                <thead><tr className="text-left text-xs text-slate-500"><th className="w-8" /><th className="w-24">Menge</th><th className="w-24">Einheit</th><th>Text</th><th className="w-28">Einzelpreis €</th><th className="w-16" /></tr></thead>
                <tbody>
                  {zeilen.map((z) => (
                    <tr key={z.id} className="border-t border-slate-200 align-top" data-testid="schreiben-zeile">
                      <td className="py-1 text-xs text-slate-400">{z.hinweis ? 'Text' : ''}</td>
                      <td className="py-1 pr-1">{z.hinweis ? null : <input className={feld} value={z.menge} onChange={(e) => set(z.id, { menge: e.target.value })} aria-label="Menge" />}</td>
                      <td className="py-1 pr-1">{z.hinweis ? null : <input className={feld} value={z.einheit} onChange={(e) => set(z.id, { einheit: e.target.value })} aria-label="Einheit" />}</td>
                      <td className="py-1 pr-1"><textarea rows={Math.min(6, Math.max(1, z.text.split('\n').length))} className={feld} value={z.text} onChange={(e) => set(z.id, { text: e.target.value })} aria-label="Text" /></td>
                      <td className="py-1 pr-1">{z.hinweis ? null : <input className={feld + (z.ep.trim() ? '' : ' border-amber-400 bg-amber-50')} value={z.ep} onChange={(e) => set(z.id, { ep: e.target.value, geprueft: false })} aria-label="Einzelpreis" title={z.geprueft ? 'Preis rechnerisch bestätigt' : 'Bitte prüfen'} />}</td>
                      <td className="py-1"><button type="button" className="text-xs text-red-700 underline" onClick={() => setZeilen((l) => (l ? l.filter((x) => x.id !== z.id) : l))} data-testid="schreiben-zeile-loeschen">Löschen</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={knopf} onClick={() => neu(false)}>+ Position</button>
              <button type="button" className={knopf} onClick={() => neu(true)}>+ Textzeile</button>
              <span className="ml-auto text-sm text-slate-700" data-testid="schreiben-summe">Netto der Zeilen mit Preis: {zahlText(summe, 2)} €</span>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" className="rounded-md bg-green-700 px-4 py-2 text-sm font-semibold text-white" onClick={uebernehmen} data-testid="schreiben-uebernehmen">Ins Angebot übernehmen</button>
              <button type="button" className={knopf} onClick={() => { setZeilen(null); setHinweise([]); setMeta(null) }}>Andere Datei wählen</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
