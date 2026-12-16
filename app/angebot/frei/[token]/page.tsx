'use client'

import { MENGEN_CA_TEXT } from '@/lib/freies-angebot'

import { use, useEffect, useState } from 'react'
import RichText from '@/components/RichText'

// ============================================================
// SCAFFOLD OS – Freies Angebot online ansehen, annehmen oder ablehnen. Öffentlich, kein Login: Zugriff nur über den Token im Link.
// ============================================================

interface Position { nr: string; text: string; menge: number; einheit: string; epCent: number; gesamtCent: number | null; titel?: boolean; hinweis?: boolean }
interface TitelSumme { nr: string; text: string; summeCent: number }
interface Angebot {
  nummer: string; datum: string; gueltigBis: string | null; objekt: string | null; kunde: string | null; einleitung: string | null; zahlungsbedingung: string | null; schlusstext: string | null; mengenCa?: boolean
  positionen: Position[]; titelSummen?: TitelSumme[]; nettoCent: number; ustCent: number; bruttoCent: number; ustSatz: number; lage: 'offen' | 'angenommen' | 'abgelehnt'; angenommenAm: string | null; angenommenVon: string | null
}
interface Firma { company_name?: string | null; street?: string | null; zip?: string | null; city?: string | null; phone?: string | null; email?: string | null }
const eur = (cent: number) => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
const feld = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm'

export default function FreiesAngebotOeffentlich({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [a, setA] = useState<Angebot | null>(null)
  const [firma, setFirma] = useState<Firma | null>(null)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [name, setName] = useState('')
  const [notiz, setNotiz] = useState('')
  const [ablehnen, setAblehnen] = useState(false)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    fetch(`/api/public/freies-angebot?token=${encodeURIComponent(token)}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) { setA(j.angebot); setFirma(j.firma) } else setFehler(j.error || 'Das Angebot konnte nicht geladen werden.') })
      .catch(() => setFehler('Das Angebot konnte nicht geladen werden.'))
  }, [token])

  async function antworte(art: 'annehmen' | 'ablehnen') {
    setMeldung('')
    if (art === 'annehmen' && name.trim().length < 2) { setMeldung('Bitte Ihren Namen eintragen.'); return }
    setLaeuft(true)
    try {
      const r = await fetch('/api/public/freies-angebot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, art, name: name.trim(), notiz: notiz.trim() }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Antwort konnte nicht gespeichert werden.')
      setA((alt) => (alt ? { ...alt, lage: j.lage, angenommenVon: art === 'annehmen' ? name.trim() : alt.angenommenVon, angenommenAm: art === 'annehmen' ? new Date().toISOString() : alt.angenommenAm } : alt))
    } catch (e) { setMeldung((e as Error).message) } finally { setLaeuft(false) }
  }

  if (fehler) return <main className="mx-auto max-w-2xl p-6"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{fehler}</div></main>
  if (!a) return <main className="mx-auto max-w-2xl p-6 text-sm text-slate-500">Lade Angebot …</main>
  const absender = [firma?.company_name, firma?.street, [firma?.zip, firma?.city].filter(Boolean).join(' ')].filter(Boolean).join(' · ')

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold">{firma?.company_name || ''}</p>
        <p className="mb-4 text-xs text-slate-500">{absender}{firma?.phone ? ` · Tel. ${firma.phone}` : ''}{firma?.email ? ` · ${firma.email}` : ''}</p>
        <h1 className="text-xl font-bold" data-testid="fa-oeffentlich-titel">Angebot {a.nummer}</h1>
        <p className="mb-4 text-sm text-slate-600">vom {tag(a.datum)}{a.gueltigBis ? ` · gültig bis ${tag(a.gueltigBis)}` : ''}{a.kunde ? ` · für ${a.kunde}` : ''}</p>
        {a.objekt && <p className="mb-3 text-sm"><strong>Objekt:</strong> {a.objekt}</p>}
        {a.einleitung && <p className="mb-4 whitespace-pre-wrap text-sm"><RichText text={a.einleitung} /></p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs text-slate-500"><th className="py-2 pr-2">Pos.</th><th className="py-2 pr-2 text-right">Menge</th><th className="py-2 pr-2">EH</th><th className="py-2 pr-2">Beschreibung</th><th className="py-2 pr-2 text-right">Einzelpreis</th><th className="py-2 text-right">Gesamt</th></tr></thead>
            <tbody>
              {a.positionen.flatMap((p, i) => {
                const summeFuer = (t?: TitelSumme) => t ? [<tr key={`s${i}`} className="border-b border-slate-200 bg-slate-50 font-semibold"><td className="py-2 pr-2 text-right" colSpan={5}>Summe {t.text}</td><td className="py-2 text-right whitespace-nowrap">{eur(t.summeCent)}</td></tr>] : []
                if (p.titel) {
                  const vorher = i > 0 ? summeFuer((a.titelSummen || [])[(a.titelSummen || []).findIndex((t) => t.nr === p.nr) - 1]) : []
                  return [...vorher, <tr key={i} className="border-b border-slate-200 bg-slate-50 font-semibold"><td className="py-2 pr-2">{p.nr}</td><td className="py-2" colSpan={5}>{p.text}</td></tr>]
                }
                if (p.hinweis) {
                  const zeileH = <tr key={i} className="border-b border-slate-100 align-top"><td className="py-2 pr-2" /><td className="py-2 pr-2 italic whitespace-pre-wrap" colSpan={5}>{p.text}</td></tr>
                  return i === a.positionen.length - 1 ? [zeileH, ...summeFuer((a.titelSummen || [])[(a.titelSummen || []).length - 1])] : [zeileH]
                }
                const zeile = (
                  <tr key={i} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2">{p.nr}</td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{p.menge.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{p.einheit}</td>
                    <td className="py-2 pr-2 whitespace-pre-wrap">{p.gesamtCent === null && <span className="block text-xs text-slate-500">Eventuell kommt zur Ausführung:</span>}<RichText text={p.text} /></td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{eur(p.epCent)}</td>
                    <td className="py-2 text-right whitespace-nowrap">{p.gesamtCent === null ? 'nur Einzelpreis' : eur(p.gesamtCent)}</td>
                  </tr>
                )
                // letzte Position: Summe des letzten Titels anhängen
                return i === a.positionen.length - 1 ? [zeile, ...summeFuer((a.titelSummen || [])[(a.titelSummen || []).length - 1])] : [zeile]
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 ml-auto max-w-xs text-sm" data-testid="fa-oeffentlich-summen">
          <div className="flex justify-between"><span>Nettosumme</span><span>{eur(a.nettoCent)}</span></div>
          <div className="flex justify-between"><span>USt. {a.ustSatz.toLocaleString('de-DE')} %</span><span>{eur(a.ustCent)}</span></div>
          <div className="flex justify-between border-t border-slate-300 pt-1 font-bold"><span>Bruttosumme</span><span>{eur(a.bruttoCent)}</span></div>
        </div>
        {a.zahlungsbedingung && <p className="mt-4 whitespace-pre-wrap text-sm">{a.zahlungsbedingung}</p>}
        {a.mengenCa && <p className="mt-3 text-sm text-slate-700">{MENGEN_CA_TEXT}</p>}
        {a.schlusstext && <details className="mt-3 text-sm"><summary className="cursor-pointer text-blue-700">Bedingungen und Hinweise anzeigen</summary><p className="mt-2 whitespace-pre-wrap text-slate-700"><RichText text={a.schlusstext} /></p></details>}
        <p className="mt-3 text-xs text-slate-500">Das vollständige Angebot liegt als PDF im Anhang der E-Mail.</p>

        <div className="mt-6 border-t border-slate-200 pt-4" data-testid="fa-oeffentlich-antwort">
          {a.lage === 'angenommen' && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">✓ Dieses Angebot wurde angenommen{a.angenommenAm ? ` am ${new Date(a.angenommenAm).toLocaleDateString('de-DE')}` : ''}. Vielen Dank für Ihren Auftrag.</p>}
          {a.lage === 'abgelehnt' && <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">Dieses Angebot wurde abgelehnt. Vielen Dank für Ihre Rückmeldung.</p>}
          {a.lage === 'offen' && (
            <>
              {meldung && <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{meldung}</p>}
              {!ablehnen ? (
                <div className="space-y-3">
                  <label className="block text-sm">Ihr Name (wer das Angebot annimmt)<input className={feld} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
                  <label className="block text-sm">Bemerkung (optional, z. B. Ihre Bestellnummer)<textarea rows={2} className={feld} maxLength={1000} value={notiz} onChange={(e) => setNotiz(e.target.value)} /></label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" disabled={laeuft} onClick={() => void antworte('annehmen')} className="rounded-md bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50" data-testid="fa-oeffentlich-annehmen">Angebot verbindlich annehmen</button>
                    <button type="button" disabled={laeuft} onClick={() => setAblehnen(true)} className="text-sm text-slate-600 underline">Angebot ablehnen</button>
                  </div>
                  <p className="text-xs text-slate-500">Mit dem Klick nehmen Sie das Angebot {a.nummer} über {eur(a.bruttoCent)} brutto zu den genannten Bedingungen an.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block text-sm">Möchten Sie uns einen Grund nennen? (optional)<textarea rows={3} className={feld} maxLength={1000} value={notiz} onChange={(e) => setNotiz(e.target.value)} /></label>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={laeuft} onClick={() => void antworte('ablehnen')} className="rounded-md border border-red-300 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">Ablehnung senden</button>
                    <button type="button" disabled={laeuft} onClick={() => setAblehnen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Zurück</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
