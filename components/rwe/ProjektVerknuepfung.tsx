'use client'

import { useEffect, useState } from 'react'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL, Feldgruppe } from '@/components/fachtabelle/dicht'

// RWE-Einsatz mit einem Projekt (Kunde RWE) verbinden und die Anforderung dort ablegen.
// Ein Projekt gehört zu einem Kraftwerk; mehrere Einsätze können am selben Projekt hängen.
interface Kunde { id: string; name: string }
interface Projekt { id: string; name: string; adresse?: string | null; customer_id?: string | null }
export interface AblageDatei { id: string; name: string; am: string; art: string; url: string }

const istRwe = (k: Kunde) => /\brwe\b/i.test(k.name)

export default function ProjektVerknuepfung({ einsatzId, projektId, werk, bezeichnung, gespeichert, onProjekt, kannAblegen, onAblegen, dateien, meldung }: {
  einsatzId?: string; projektId: string; werk: string; bezeichnung: string; gespeichert: boolean
  onProjekt: (id: string) => void
  kannAblegen: { anforderung: boolean; unterschrieben: boolean }
  onAblegen: (art: 'anforderung' | 'unterschrieben') => void
  dateien: AblageDatei[]; meldung: string
}) {
  const [kunden, setKunden] = useState<Kunde[]>([]); const [projekte, setProjekte] = useState<Projekt[]>([])
  const [kundeId, setKundeId] = useState(''); const [fehler, setFehler] = useState(''); const [laedt, setLaedt] = useState(true); const [arbeitet, setArbeitet] = useState(false)
  const [adresse, setAdresse] = useState('')

  useEffect(() => {
    let weg = false
    ;(async () => {
      try {
        const [k, p] = await Promise.all([fetch('/api/kunden', { cache: 'no-store' }).then((r) => r.json()), fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json())])
        if (weg) return
        const ks: Kunde[] = (k.kunden || []).map((x: Kunde) => ({ id: x.id, name: x.name }))
        const ps: Projekt[] = (p.projects || []).map((x: Projekt) => ({ id: x.id, name: x.name, adresse: x.adresse, customer_id: x.customer_id }))
        setKunden(ks); setProjekte(ps)
        const aktuell = ps.find((x) => x.id === projektId)?.customer_id
        const rwe = ks.filter(istRwe)
        setKundeId(aktuell || (rwe.length === 1 ? rwe[0].id : ''))
      } catch { if (!weg) setFehler('Kunden und Projekte konnten nicht geladen werden.') } finally { if (!weg) setLaedt(false) }
    })()
    return () => { weg = true }
  }, [projektId])

  const meine = projekte.filter((p) => p.customer_id === kundeId)
  const aktuell = projekte.find((p) => p.id === projektId)
  const passend = werk.trim() ? meine.filter((p) => p.name.toLowerCase().includes(werk.trim().toLowerCase().replace(/^kw\s+/, ''))) : []

  const neuAnlegen = async () => {
    if (!kundeId) { setFehler('Bitte zuerst den Kunden wählen.'); return }
    const name = `RWE ${werk.trim() || bezeichnung.trim() || 'Einsatz'}`.slice(0, 120)
    setArbeitet(true); setFehler('')
    try {
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, adresse: adresse.trim() || undefined, customer_id: kundeId, status: 'active', data: { rwe: true } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.id) throw new Error(typeof j.error === 'string' ? j.error : 'Projekt konnte nicht angelegt werden.')
      setProjekte((l) => [{ id: j.id, name, adresse: adresse.trim() || null, customer_id: kundeId }, ...l]); onProjekt(j.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }

  return (
    <div data-testid="rwe-projekt"><Feldgruppe className="space-y-2">
      <div className="font-semibold">Projekt (Kunde RWE)</div>
      {fehler && <div className="text-red-700" data-testid="rwe-projekt-fehler">{fehler}</div>}
      {laedt ? <div className="text-slate-500">Lade Kunden und Projekte …</div> : (
        <>
          {aktuell && (
            <div data-testid="rwe-projekt-aktuell">Verknüpft mit <a className="underline" href={`/aufmass/cockpit/${aktuell.id}`}>{aktuell.name}</a>{aktuell.adresse ? ` · ${aktuell.adresse}` : ''}
              <button className={`${KNOPF} ml-2`} onClick={() => onProjekt('')}>Verknüpfung lösen</button></div>
          )}
          {!aktuell && projektId && <div className="text-slate-500">Verknüpftes Projekt wurde nicht gefunden.</div>}
          <div className="grid gap-2 sm:grid-cols-3">
            <label className={LABEL}>Kunde
              <select className={FELD} value={kundeId} data-testid="rwe-projekt-kunde" onChange={(e) => setKundeId(e.target.value)}>
                <option value="">Bitte wählen</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select></label>
            <label className={LABEL}>Bestehendes Projekt
              <select className={FELD} value={projektId} data-testid="rwe-projekt-wahl" disabled={!kundeId} onChange={(e) => onProjekt(e.target.value)}>
                <option value="">{kundeId ? (meine.length ? 'Bitte wählen' : 'Noch kein Projekt für diesen Kunden') : 'Zuerst Kunde wählen'}</option>
                {meine.map((p) => <option key={p.id} value={p.id}>{p.name}{p.adresse ? ` · ${p.adresse}` : ''}</option>)}
              </select></label>
            <label className={LABEL}>Adresse des Kraftwerks (für ein neues Projekt)<input className={FELD} value={adresse} data-testid="rwe-projekt-adresse" onChange={(e) => setAdresse(e.target.value)} /></label>
          </div>
          {!projektId && passend.length > 0 && <div className="text-slate-600">Passend zum Werk „{werk}“: {passend.map((p) => <button key={p.id} className="underline mr-2" onClick={() => onProjekt(p.id)}>{p.name}</button>)}</div>}
          {!projektId && <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet || !kundeId} data-testid="rwe-projekt-neu" onClick={neuAnlegen}>Neues Projekt für dieses Kraftwerk anlegen</button>}
          {projektId && !gespeichert && <div className="text-slate-600">Die Verknüpfung gilt, sobald der Einsatz gespeichert ist.</div>}
        </>
      )}
      {projektId && (
        <div className="space-y-1" data-testid="rwe-ablage">
          <div className="font-semibold">Dateien am Projekt</div>
          <div className="flex gap-2 flex-wrap">
            <button className={KNOPF} disabled={!gespeichert || !kannAblegen.anforderung} data-testid="rwe-ablegen-anf" onClick={() => onAblegen('anforderung')}>Anforderung am Projekt ablegen</button>
            <button className={KNOPF} disabled={!gespeichert || !kannAblegen.unterschrieben} data-testid="rwe-ablegen-unt" onClick={() => onAblegen('unterschrieben')}>Unterschriebene Anforderung ablegen</button>
          </div>
          {!gespeichert && <div className="text-slate-500">Zum Ablegen den Einsatz zuerst speichern.</div>}
          {meldung && <div className="text-slate-700" data-testid="rwe-ablage-meldung">{meldung}</div>}
          {einsatzId && (dateien.length ? <ul className="list-disc pl-5">{dateien.map((d) => <li key={d.id}><a className="underline" href={d.url} target="_blank" rel="noreferrer">{d.name}</a> · {d.art === 'unterschrieben' ? 'unterschrieben' : 'Anforderung'} · {new Date(d.am).toLocaleDateString('de-DE')}</li>)}</ul> : <div className="text-slate-500">Noch keine Datei abgelegt.</div>)}
        </div>
      )}
    </Feldgruppe></div>
  )
}
