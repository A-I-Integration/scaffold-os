// Wer wird NICHT eingeplant und erfasst keine Stunden: Büro und Geschäftsführung.
// Diese Personen bleiben als Mitarbeiter angelegt (Login, Uploads, Dokumente), tauchen aber in Planung und Zeiterfassung nicht auf.
export const NICHT_PLANBARE_ROLLEN = ['buero', 'geschaeftsfuehrer'] as const

export function istPlanbar(rolle: string | null | undefined): boolean {
  return !NICHT_PLANBARE_ROLLEN.includes(String(rolle ?? '') as (typeof NICHT_PLANBARE_ROLLEN)[number])
}

// Fertiger PostgREST-Filter für Abfragen auf employees (ohne führendes „&“)
export const REST_FILTER_PLANBAR = `role=not.in.(${NICHT_PLANBARE_ROLLEN.join(',')})`
