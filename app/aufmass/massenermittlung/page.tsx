'use client'

import { useEffect, useState } from 'react'
import MassenTabelle from '@/components/fachtabelle/MassenTabelle'
import { LEERER_KOPF, leereZeile, normalisiere, zeilenAusAbschnitten, type Massenermittlung } from '@/lib/massenermittlung'
import { erzeugeMassenermittlungPdf } from '@/lib/massenermittlung-pdf'
import { FELD, KNOPF, KNOPF_WARN, LABEL, Feldgruppe, Seitenkopf } from '@/components/fachtabelle/dicht'
import { useRouter } from 'next/navigation'

const SCHLUESSEL = 'scaffold_massenermittlung'


export default function MassenermittlungSeite() {
  const [me, setMe] = useState<Massenermittlung>({ kopf: LEERER_KOPF, zeilen: [] })
  const [geladen, setGeladen] = useState(false)
  // Aufmaß je Auftrag (mit Bereichen, Teilaufbau/Teilabbau und Zusammenstellung): Auftrag wählen und öffnen
  const router = useRouter()
  const [auftraege, setAuftraege] = useState<{ id: string; name: string; kunde: string }[]>([])
  const [auftrag, setAuftrag] = useState('')
  useEffect(() => {
    fetch('/api/auftragsliste', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j?.success && Array.isArray(j.zeilen)) { setAuftraege(j.zeilen.filter((z: { status?: string }) => z.status !== 'completed').map((z: { id: string; name: string; kunde: string }) => ({ id: z.id, name: z.name, kunde: z.kunde }))); return }
      // Bauleitung hat keine Auftragsliste: Aufträge ohne Kundennamen aus den Projekten
      return fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((p) => {
        if (p?.success && Array.isArray(p.projects)) setAuftraege(p.projects.filter((z: { status?: string }) => z.status !== 'completed').map((z: { id: string; name: string | null }) => ({ id: z.id, name: z.name || 'Auftrag', kunde: '' })))
      })
    }).catch(() => {})
  }, [])

  useEffect(() => {
    try { const roh = localStorage.getItem(SCHLUESSEL); if (roh) setMe(normalisiere(JSON.parse(roh))) } catch { /* leer starten */ }
    setGeladen(true)
  }, [])
  useEffect(() => {
    if (!geladen) return
    try { localStorage.setItem(SCHLUESSEL, JSON.stringify(me)) } catch { /* Speicher voll oder gesperrt */ }
  }, [me, geladen])

  const k = me.kopf
  const setKopf = (p: Partial<typeof k>) => setMe({ ...me, kopf: { ...k, ...p } })

  const ausAufmass = () => {
    try {
      const s2 = JSON.parse(localStorage.getItem('scaffold_step2') || '{}')
      const neu = zeilenAusAbschnitten(Array.isArray(s2?.abschnitte) ? s2.abschnitte : [])
      if (neu.length === 0) { window.alert('Im Aufmaß (Schritt 2) sind keine Abschnitte mit Maßen gespeichert.'); return }
      setMe({ ...me, zeilen: [...me.zeilen, leereZeile('TK', { bauteil: 'Aufmaß' }), ...neu] })
    } catch { window.alert('Die Abschnitte aus dem Aufmaß konnten nicht gelesen werden.') }
  }

  const alsPdf = () => {
    if (!me.zeilen.some((z) => z.typ === 'POS')) { window.alert('Keine Positionszeilen vorhanden.'); return }
    erzeugeMassenermittlungPdf({ me }).save(`Massenermittlung_${new Date().toISOString().slice(0, 10)}.pdf`)
  }

  return (
    <div className="p-3 flex flex-col gap-2">
      <Seitenkopf titel="Massenermittlung" hinweis="Strg+Enter neue Zeile · Strg+T Teilkopf · Strg+D duplizieren · Strg+Entf löschen · Enter/Pfeile bewegen" />
      <Feldgruppe className="flex flex-wrap items-end gap-3" >
        <label className={LABEL}>Aufmaß zu einem Auftrag (Bereiche, Teilaufbau und Teilabbau, Zusammenstellung zur Rechnung)
          <select className={`${FELD} w-[420px]`} value={auftrag} onChange={(e) => setAuftrag(e.target.value)} data-testid="aufmass-auftrag-wahl">
            <option value="">Auftrag wählen …</option>
            {auftraege.map((x) => <option key={x.id} value={x.id}>{[x.name, x.kunde].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
        <button type="button" className={KNOPF} disabled={!auftrag} onClick={() => router.push(`/aufmass/massenermittlung/${auftrag}`)} data-testid="aufmass-auftrag-oeffnen">Aufmaß öffnen</button>
        <span className="text-[12px]">Die Tabelle darunter ist die freie Massenermittlung ohne Auftrag (bleibt nur in diesem Browser).</span>
      </Feldgruppe>
      <Feldgruppe className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>Grundposition<input className={`${FELD} w-[110px]`} value={k.grundposition} onChange={(e) => setKopf({ grundposition: e.target.value })} /></label>
        <label className={LABEL}>Mietposition<input className={`${FELD} w-[110px]`} value={k.mietposition} onChange={(e) => setKopf({ mietposition: e.target.value })} /></label>
        <label className={LABEL}>Grundvorhaltung (Wochen)<input type="number" min={0} className={`${FELD} w-[90px] text-right`} value={k.grundvorhaltungWochen} onChange={(e) => setKopf({ grundvorhaltungWochen: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
        <label className={LABEL}>Mietende vorläufig<input type="date" className={`${FELD} w-[130px]`} value={k.mieteEndeVorlaeufig} onChange={(e) => setKopf({ mieteEndeVorlaeufig: e.target.value })} /></label>
        <label className={LABEL}>Mietende endgültig<input type="date" className={`${FELD} w-[130px]`} value={k.mieteEndeEndgueltig} onChange={(e) => setKopf({ mieteEndeEndgueltig: e.target.value })} /></label>
        <span className="ml-auto flex gap-2">
          <button type="button" className={KNOPF} onClick={alsPdf}>PDF</button>
          <button type="button" className={KNOPF} onClick={ausAufmass}>Abschnitte aus Aufmaß übernehmen</button>
          <button type="button" className={KNOPF} onClick={() => setMe({ ...me, zeilen: [...me.zeilen, leereZeile('TK'), leereZeile('POS')] })}>Teilkopf anfügen</button>
          <button type="button" className={KNOPF_WARN} onClick={() => { if (window.confirm('Alle Zeilen dieser Massenermittlung löschen?')) setMe({ ...me, zeilen: [] }) }}>Leeren</button>
        </span>
      </Feldgruppe>
      {geladen && <MassenTabelle me={me} onChange={setMe} />}
    </div>
  )
}
