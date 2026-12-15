'use client'

import { AUFGABEN_VORSCHLAEGE, leererEntwurf, type AufgabeEntwurf } from '@/lib/aufgaben-projekt'

// Aufgaben beim Anlegen einer Anfrage: Titel, Person und Fälligkeit; gespeichert werden sie zusammen mit der Anfrage.
const feld = 'rounded-lg border border-black/10 bg-white px-2 py-1.5 text-sm'

export default function AufgabenEntwurf({ liste, onChange, personen, deaktiviert = false }: {
  liste: AufgabeEntwurf[]
  onChange: (neu: AufgabeEntwurf[]) => void
  /** Personen zum Zuweisen; leer = nur die eigene Person (kein Auswahlfeld) */
  personen: { id: string; name: string }[]
  deaktiviert?: boolean
}) {
  const setze = (i: number, teil: Partial<AufgabeEntwurf>) => onChange(liste.map((e, j) => (j === i ? { ...e, ...teil } : e)))
  const neu = (titel = '') => onChange([...liste, { ...leererEntwurf(), titel }])
  return (
    <div className="space-y-2" data-testid="aufgaben-entwurf">
      {liste.map((e, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2" data-testid="aufgaben-entwurf-zeile">
          <input value={e.titel} onChange={(x) => setze(i, { titel: x.target.value })} disabled={deaktiviert} placeholder="Aufgabe, z. B. Genehmigung einholen" aria-label="Aufgabe" className={feld + ' min-w-[14rem] flex-1'} data-testid="aufgabe-titel" />
          {personen.length > 0 && (
            <select value={e.zugewiesen_an} onChange={(x) => setze(i, { zugewiesen_an: x.target.value })} disabled={deaktiviert} aria-label="Zuständig" className={feld} data-testid="aufgabe-person">
              <option value="">Ich selbst</option>
              {personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <input type="date" value={e.faellig} onChange={(x) => setze(i, { faellig: x.target.value })} disabled={deaktiviert} aria-label="Fällig am" className={feld} data-testid="aufgabe-faellig" />
          <button type="button" onClick={() => onChange(liste.filter((_, j) => j !== i))} disabled={deaktiviert} className="rounded-lg border border-black/10 px-2 py-1.5 text-sm text-[#424245]" aria-label="Aufgabe entfernen">Entfernen</button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {AUFGABEN_VORSCHLAEGE.map((t) => <button key={t} type="button" onClick={() => neu(t)} disabled={deaktiviert} className="rounded-full border border-black/10 px-3 py-1 text-xs text-[#424245] hover:bg-black/5" data-testid="aufgabe-vorschlag">+ {t}</button>)}
        <button type="button" onClick={() => neu()} disabled={deaktiviert} className="rounded-full border border-black/10 px-3 py-1 text-xs font-semibold text-[#424245] hover:bg-black/5" data-testid="aufgabe-neu">+ Eigene Aufgabe</button>
      </div>
    </div>
  )
}
