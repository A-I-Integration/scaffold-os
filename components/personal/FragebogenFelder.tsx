'use client'

import { ABSCHNITTE, FELDER, type FragebogenDaten } from '@/lib/personalfragebogen'

// ============================================================
// SCAFFOLD OS – Personalfragebogen: Eingabefelder, abschnittsweise (Mitarbeiter-Teil oder Arbeitgeber-Teil)
// ============================================================

const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm disabled:opacity-70'

export default function FragebogenFelder({ wer, werte, aendern, gesperrt }: { wer: 'ma' | 'buero'; werte: FragebogenDaten; aendern: (key: string, wert: string | boolean) => void; gesperrt?: boolean }) {
  return (
    <div className="space-y-6">
      {ABSCHNITTE.map((a) => {
        const felder = FELDER.filter((f) => f.abschnitt === a && f.wer === wer)
        if (!felder.length) return null
        return (
          <section key={a} className="space-y-3" data-testid={`fb-abschnitt-${wer}`}>
            <h3 className="text-sm font-semibold text-[#424245] border-b border-black/10 pb-1">{a}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {felder.map((f) => {
                const v = werte[f.key]
                const id = `fb-${f.key}`
                if (f.typ === 'haken') return (
                  <label key={f.key} className="md:col-span-2 flex items-start gap-2 text-sm"><input type="checkbox" disabled={gesperrt} checked={v === true} onChange={(e) => aendern(f.key, e.target.checked)} className="mt-1" data-testid={id} /> {f.label}</label>
                )
                return (
                  <label key={f.key} className={`text-xs text-[#86868b] ${f.breit ? 'md:col-span-2' : ''}`}>{f.label}{f.pflicht ? ' *' : ''}
                    {f.typ === 'wahl' ? (
                      <select disabled={gesperrt} value={typeof v === 'string' ? v : ''} onChange={(e) => aendern(f.key, e.target.value)} className={inputCls} data-testid={id}>
                        <option value="">–</option>{f.optionen!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : (
                      <input disabled={gesperrt} type={f.typ === 'datum' ? 'date' : 'text'} inputMode={f.typ === 'zahl' ? 'decimal' : undefined} value={typeof v === 'string' ? v : ''} onChange={(e) => aendern(f.key, e.target.value)} className={inputCls} data-testid={id} />
                    )}
                  </label>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
