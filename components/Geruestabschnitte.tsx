'use client'

import { useCallback, useEffect, useState } from 'react'
import { STATUS, UEBERGAENGE, type AbschnittStatus } from '@/lib/geruest-abschnitte'

// ============================================================
// SCAFFOLD OS – Gerüstabschnitte (im Reiter Baustellenmappe)
// Je Abschnitt: Status, Freigabe durch die befähigte Person (Name, Datum, Uhrzeit), Aushang-PDF und Verlauf.
// ============================================================

interface Ereignis { id: string; von_status: string | null; nach_status: string; durch_name: string | null; befaehigte_person: string | null; notiz: string | null; aushang_url: string | null; aushang_name: string | null; created_at: string }
interface Abschnitt { id: string; bezeichnung: string; status: AbschnittStatus; label: string; hinweis: string; eingeruestete_flaechen: string | null; verwendungszweck: string | null; geplante_arbeiten: string | null; freigegeben_von: string | null; freigegeben_at: string | null; verlauf: Ereignis[] }

const feld = 'border border-black/30 rounded px-2 py-1.5 bg-white text-black'
const knopf = 'rounded border border-black/30 px-3 py-1.5 bg-[#f0f0f0] text-black hover:bg-[#e4e4e4] disabled:opacity-50'
const FARBE = { gruen: '#1a7f3c', orange: '#c25e00', rot: '#b00020', grau: '#6e6e73' } as const
const AKTION: Record<AbschnittStatus, string> = { freigegeben: 'Freigeben', gesperrt: 'Sperren', in_umbau: 'Umbau melden', im_abbau: 'Abbau beginnen', abgebaut: 'Als abgebaut markieren', in_aufbau: 'Im Aufbau' }
const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr'

export default function Geruestabschnitte({ projectId, onAbgelegt }: { projectId: string; onAbgelegt?: () => void }) {
  const [liste, setListe] = useState<Abschnitt[]>([])
  const [fehlt, setFehlt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState('')
  const [neu, setNeu] = useState({ bezeichnung: '', flaechen: '', verwendungszweck: '', geplante_arbeiten: '' })
  const [freigabe, setFreigabe] = useState<{ id: string; name: string; empId: string } | null>(null)
  const [befaehigte, setBefaehigte] = useState<{ id: string; name: string }[]>([])

  const lade = useCallback(async () => {
    try {
      const j = await fetch(`/api/geruest-abschnitte?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error)
      setListe(j.abschnitte); setBefaehigte(j.befaehigte || []); setFehlt(!!j.tabelleFehlt); setFehler('')
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
  }, [projectId])
  useEffect(() => { void lade() }, [lade])

  const senden = async (body: Record<string, unknown>) => {
    setBusy(true); setFehler('')
    try {
      const j = await fetch('/api/geruest-abschnitte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Fehlgeschlagen')
      await lade(); onAbgelegt?.()
      return true
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehlgeschlagen'); return false } finally { setBusy(false) }
  }

  return (
    <section className="space-y-3" data-testid="geruestabschnitte">
      <h3 className="font-bold text-base">Gerüstabschnitte</h3>
      {fehlt && <p className="rounded border border-amber-400 bg-amber-50 px-3 py-2">Die Tabellen für Gerüstabschnitte fehlen noch. Bitte die SQL „phase-geruest-abschnitte.sql“ einmalig im Supabase SQL-Editor ausführen.</p>}
      {fehler && <p className="text-red-600">❌ {fehler}</p>}
      {liste.length === 0 && !fehlt && <p className="text-black/70">Noch kein Abschnitt. Lege unten den ersten an, z. B. „Nordseite“ oder „Gesamtgerüst“.</p>}

      {liste.map((a) => {
        const f = FARBE[STATUS[a.status]?.ton ?? 'grau']
        return (
          <div key={a.id} className="rounded border border-black/30 p-3 space-y-2" data-testid="geruestabschnitt">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-base">{a.bezeichnung}</span>
              <span className="rounded px-2 py-0.5 text-white text-sm font-semibold" style={{ background: f }} data-testid="abschnitt-status">{a.label}</span>
            </div>
            <p className="text-sm" style={{ color: f }}>{a.hinweis}</p>
            {(a.eingeruestete_flaechen || a.verwendungszweck || a.geplante_arbeiten) && (
              <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                {a.eingeruestete_flaechen && <><dt className="text-black/60">Eingerüstete Flächen</dt><dd>{a.eingeruestete_flaechen}</dd></>}
                {a.verwendungszweck && <><dt className="text-black/60">Verwendungszweck</dt><dd>{a.verwendungszweck}</dd></>}
                {a.geplante_arbeiten && <><dt className="text-black/60">Geplante Arbeiten</dt><dd>{a.geplante_arbeiten}</dd></>}
              </dl>
            )}
            {a.freigegeben_von && a.freigegeben_at && <p className="text-sm">Freigegeben durch (befähigte Person): <b>{a.freigegeben_von}</b> am {zeit(a.freigegeben_at)}</p>}

            <div className="flex flex-wrap gap-2">
              {UEBERGAENGE[a.status].map((nach) => nach === 'freigegeben'
                ? <button key={nach} className={knopf} disabled={busy} onClick={() => setFreigabe({ id: a.id, name: '', empId: '' })}>{AKTION[nach]}…</button>
                : <button key={nach} className={knopf} disabled={busy} onClick={() => senden({ action: 'status', id: a.id, nach })}>{AKTION[nach]}</button>)}
            </div>
            {freigabe?.id === a.id && (
              <div className="flex flex-wrap items-center gap-2 rounded bg-[#f3f9f5] border border-[#1a7f3c]/40 p-2">
                {befaehigte.length > 0
                  ? <select className={`${feld} min-w-[16rem]`} value={freigabe.empId} onChange={(e) => setFreigabe({ ...freigabe, empId: e.target.value })} aria-label="Befähigte Person">
                      <option value="">Befähigte Person wählen</option>{befaehigte.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  : <input className={`${feld} min-w-[16rem]`} placeholder="Name der befähigten Person" value={freigabe.name} onChange={(e) => setFreigabe({ ...freigabe, name: e.target.value })} maxLength={80} autoFocus />}
                <button className={knopf} disabled={busy || (befaehigte.length > 0 ? !freigabe.empId : freigabe.name.trim().length < 3)} onClick={async () => { if (await senden({ action: 'status', id: a.id, nach: 'freigegeben', befaehigte_person: freigabe.name, befaehigte_employee_id: freigabe.empId })) setFreigabe(null) }}>Freigeben und Aushang erzeugen</button>
                <button className={knopf} onClick={() => setFreigabe(null)}>Abbrechen</button>
              </div>
            )}

            <details>
              <summary className="cursor-pointer text-sm underline">Verlauf und Aushänge ({a.verlauf.length})</summary>
              <ul className="mt-1 space-y-1 text-sm">
                {a.verlauf.map((e) => (
                  <li key={e.id} className="flex flex-wrap gap-x-3">
                    <span className="text-black/60">{zeit(e.created_at)}</span>
                    <b>{STATUS[e.nach_status as AbschnittStatus]?.label ?? e.nach_status}</b>
                    <span>{e.nach_status === 'freigegeben' && e.befaehigte_person ? `durch ${e.befaehigte_person}` : e.durch_name ? `von ${e.durch_name}` : ''}</span>
                    {e.aushang_url && <a href={e.aushang_url} target="_blank" rel="noreferrer" className="underline">Aushang (PDF)</a>}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )
      })}

      <div className="rounded border border-dashed border-black/30 p-3 space-y-2">
        <div className="font-semibold text-sm">Neuer Abschnitt</div>
        <div className="flex flex-wrap gap-2">
          <input className={feld} placeholder="Bezeichnung, z. B. Nordseite" value={neu.bezeichnung} onChange={(e) => setNeu({ ...neu, bezeichnung: e.target.value })} maxLength={100} />
          <input className={feld} placeholder="Eingerüstete Flächen" value={neu.flaechen} onChange={(e) => setNeu({ ...neu, flaechen: e.target.value })} maxLength={200} />
          <input className={feld} placeholder="Verwendungszweck" value={neu.verwendungszweck} onChange={(e) => setNeu({ ...neu, verwendungszweck: e.target.value })} maxLength={200} />
          <input className={feld} placeholder="Geplante Arbeiten" value={neu.geplante_arbeiten} onChange={(e) => setNeu({ ...neu, geplante_arbeiten: e.target.value })} maxLength={300} />
          <button className={knopf} disabled={busy || fehlt || !neu.bezeichnung.trim()} onClick={async () => { if (await senden({ action: 'anlegen', project_id: projectId, ...neu })) setNeu({ bezeichnung: '', flaechen: '', verwendungszweck: '', geplante_arbeiten: '' }) }}>Abschnitt anlegen</button>
        </div>
      </div>
      <p className="text-sm text-black/70">Die Freigabe hält den Namen der befähigten Person mit Datum und Uhrzeit fest (wer als „Befähigte Person“ im Mitarbeiter-Stamm markiert ist, steht zur Auswahl) und erzeugt ein Aushang-PDF für den Gerüstzugang. Auch bei Sperre, Umbau und Abbau entsteht ein Aushang (rot oder orange, „Arbeiten und Betreten verboten“). Es ersetzt die Prüfung vor Ort nicht. Frühere Aushänge bleiben im Verlauf abrufbar, in der Baustellenmappe (QR) liegt immer der neueste.</p>
    </section>
  )
}
