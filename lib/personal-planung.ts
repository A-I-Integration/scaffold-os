// Wer wird NICHT eingeplant: Büro und Geschäftsführung. Sie bleiben als Mitarbeiter angelegt
// (Login, Uploads, Dokumente), tauchen aber in Wochenplanung, Kolonnen, Touren und Teams nicht auf.
export const NICHT_PLANBARE_ROLLEN = ['buero', 'geschaeftsfuehrer'] as const

// Wer erfasst KEINE Stunden: nur die Geschäftsführung. Büro-Kräfte erfassen ihre Stunden (z. B. für den Mindestlohn-Nachweis).
export const OHNE_ZEITERFASSUNG_ROLLEN = ['geschaeftsfuehrer'] as const

export function istPlanbar(rolle: string | null | undefined): boolean {
  return !NICHT_PLANBARE_ROLLEN.includes(String(rolle ?? '') as (typeof NICHT_PLANBARE_ROLLEN)[number])
}

export function erfasstStunden(rolle: string | null | undefined): boolean {
  return !OHNE_ZEITERFASSUNG_ROLLEN.includes(String(rolle ?? '') as (typeof OHNE_ZEITERFASSUNG_ROLLEN)[number])
}

// Fertige PostgREST-Filter für Abfragen auf employees (ohne führendes „&“)
export const REST_FILTER_PLANBAR = `role=not.in.(${NICHT_PLANBARE_ROLLEN.join(',')})`
export const REST_FILTER_ZEITERFASSUNG = `role=not.in.(${OHNE_ZEITERFASSUNG_ROLLEN.join(',')})`
