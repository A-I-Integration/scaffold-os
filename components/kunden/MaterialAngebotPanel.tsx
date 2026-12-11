'use client'

import { useEffect, useState } from 'react'
import AbsenderWahl from '@/components/AbsenderWahl';
import { absenderFeld } from '@/lib/mail-absender-wahl';
import { erzeugeMaterialAngebotPdf, standardGueltigBis } from '@/lib/materialangebot-pdf'
import type { VerkaufPosition } from '@/lib/materialverkauf'

export interface AngebotVerkauf {
  nummer: string
  status: 'entwurf' | 'abrechnung' | 'abgerechnet'
  customer_name: string
  customer_address: string | null
  ansprechpartner: string | null
  verkaufsdatum: string
  tax_rate: number | string
  bemerkung: string | null
  positions: VerkaufPosition[] | null
  lieferzeit?: string | null
  hinweise?: string | null
}

/** Reiter „Angebote“ im Materialverkauf: Angebot als PDF aus den Positionen und Preisen des Verkaufs. */
export default function MaterialAngebotPanel({ verkauf, kunde, onGesendet }: { verkauf: AngebotVerkauf; kunde: { id: string; email: string | null }; /** nach erfolgreichem Mailversand (z. B. Herstellerverkauf: Stand „versendet“ setzen) */ onGesendet?: () => void }) {
  const heute = new Date().toISOString().slice(0, 10)
  const [gueltigBis, setGueltigBis] = useState(standardGueltigBis(heute))
  const [firma, setFirma] = useState<Record<string, string | null> | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const positionen = verkauf.positions ?? []
  const [empfaenger, setEmpfaenger] = useState(kunde.email ?? '')
  const [betreff, setBetreff] = useState(`Angebot ${verkauf.nummer}`)
  const [text, setText] = useState('Guten Tag,\n\nanbei erhalten Sie unser Angebot.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen')
  // Datenblätter (PDF), die mit dem Angebot an den Kunden gehen; sie werden nicht gespeichert und müssen vor dem Senden gewählt werden
  const [blaetter, setBlaetter] = useState<{ name: string; content: string; groesse: number }[]>([])
  const blattWaehlen = async (dateien: FileList | null) => {
    if (!dateien) return
    const neu: { name: string; content: string; groesse: number }[] = []
    for (const d of Array.from(dateien)) {
      if (!/\.pdf$/i.test(d.name)) { setMeldung({ ok: false, text: `„${d.name}“ ist keine PDF-Datei.` }); continue }
      const bytes = new Uint8Array(await d.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      neu.push({ name: d.name, content: btoa(bin), groesse: d.size })
    }
    setBlaetter((l) => [...l, ...neu].slice(0, 8))
  }
  const [sendet, setSendet] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    fetch('/api/company').then((r) => r.json()).then((j) => setFirma(j.company ?? null)).catch(() => setFirma(null))
  }, [])

  const baue = () => erzeugeMaterialAngebotPdf({
    nummer: verkauf.nummer, datum: heute, gueltigBis, kundeName: verkauf.customer_name, kundeAdresse: verkauf.customer_address,
    ansprechpartner: verkauf.ansprechpartner, taxRate: Number(verkauf.tax_rate), positions: positionen, bemerkung: verkauf.bemerkung, lieferzeit: verkauf.lieferzeit, hinweise: verkauf.hinweise, firma,
  })

  const senden = async () => {
    setMeldung(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger.trim())) { setMeldung({ ok: false, text: 'Bitte eine gültige Empfänger-Adresse eingeben.' }); return }
    if (!window.confirm(`Angebot ${verkauf.nummer} jetzt an ${empfaenger.trim()} senden?`)) return
    setSendet(true)
    try {
      const pdfBase64 = baue().output('datauristring').split(',')[1]
      const res = await fetch(`/api/kunden/${kunde.id}/mail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: empfaenger.trim(), subject: betreff.trim(), text, pdfBase64, pdfName: `Angebot_${verkauf.nummer}.pdf`, materialAngebot: true, zweck: 'angebot', zusatzAnhaenge: blaetter.map((b) => ({ name: b.name, content: b.content })), ...absenderFeld('angebot') }),
      })
      const j = await res.json().catch(() => ({}))
      if (!j.success) throw new Error(j.error || 'Senden fehlgeschlagen')
      onGesendet?.()
      setMeldung({ ok: true, text: j.protokolliert === false ? `Angebot an ${empfaenger.trim()} gesendet, konnte aber nicht im Mail-Verlauf gespeichert werden.` : `Angebot an ${empfaenger.trim()} gesendet. Es steht im Mail-Verlauf des Kunden.` })
    } catch (e) {
      setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen' })
    } finally { setSendet(false) }
  }

  const laden = () => {
    setFehler(null)
    try {
      baue().save(`Angebot-${verkauf.nummer}.pdf`)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das Angebot konnte nicht erstellt werden.')
    }
  }

  return (
    <div className="bg-white border border-[#b8b8b8] p-4 space-y-3 max-w-xl" data-testid="mv-angebot">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Angebot zu {verkauf.nummer}</h3>
      <p className="text-xs text-[#86868b]">
        Das Angebot nutzt die Positionen und Preise dieses Materialverkaufs. Es bucht nichts aus dem Lager und erzeugt keine Rechnung.
        {verkauf.status === 'abgerechnet' ? ' Dieser Verkauf ist schon abgerechnet.' : ''}
      </p>
      {positionen.length === 0 && <p className="text-sm text-amber-800">Im Reiter „Materialverkauf“ zuerst Material und Preise eintragen und speichern.</p>}
      <label className="block text-xs text-[#86868b]">Gültig bis
        <input type="date" value={gueltigBis} onChange={(e) => setGueltigBis(e.target.value)} className="block mt-1 border border-[#b8b8b8] px-2 py-1 text-sm" />
      </label>
      {fehler && <p className="text-sm text-red-700">{fehler}</p>}
      <button type="button" onClick={laden} disabled={positionen.length === 0 || !gueltigBis} className="px-3 py-1.5 text-sm text-white bg-[#e8590c] disabled:opacity-50" data-testid="mv-angebot-pdf">Angebot als PDF herunterladen</button>

      <div className="border-t border-black/10 pt-3 space-y-2">
        <h4 className="text-sm font-semibold text-[#1d1d1f]">Per E-Mail senden</h4>
        <input value={empfaenger} onChange={(e) => setEmpfaenger(e.target.value)} placeholder="E-Mail des Kunden" aria-label="Empfänger" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <input value={betreff} onChange={(e) => setBetreff(e.target.value)} aria-label="Betreff" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Nachricht" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <div className="space-y-1" data-testid="mv-datenblaetter">
          <label className="inline-block px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white cursor-pointer">
            Datenblätter anhängen (PDF)
            <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" aria-label="Datenblätter als PDF auswählen" onChange={(e) => { void blattWaehlen(e.target.files); e.target.value = '' }} />
          </label>
          {blaetter.map((b, i) => <p key={`${b.name}-${i}`} className="text-xs text-[#1d1d1f]">{b.name} ({(b.groesse / 1024 / 1024).toFixed(1).replace('.', ',')} MB) <button type="button" className="underline ml-2" onClick={() => setBlaetter((l) => l.filter((_, j) => j !== i))}>entfernen</button></p>)}
          <p className="text-xs text-[#86868b]">Die Datenblätter gehen als weitere Anhänge mit dem Angebot an den Kunden (höchstens 8 Dateien, zusammen ca. 10 MB).</p>
        </div>
        <AbsenderWahl zweck="angebot" className="max-w-sm" />
        {meldung && <p role="status" className={`text-sm ${meldung.ok ? 'text-green-800' : 'text-red-700'}`}>{meldung.text}</p>}
        <button type="button" onClick={senden} disabled={sendet || positionen.length === 0 || !gueltigBis || !betreff.trim() || !text.trim()} className="px-3 py-1.5 text-sm text-white bg-slate-800 disabled:opacity-50" data-testid="mv-angebot-mail">{sendet ? 'Sendet …' : 'Angebot per E-Mail senden'}</button>
      </div>
    </div>
  )
}
