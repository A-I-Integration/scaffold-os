'use client'

import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – KI-Schalter im Browser: true = an, false = aus, null = noch nicht bekannt.
// Wird einmal je Seitenaufruf geladen (company_settings.ki_aktiv über /api/company). Die eigentliche Sperre sitzt auf dem Server (lib/ki-schalter.ts);
// das hier blendet nur die KI-Knöpfe aus. Bei Fehler gilt „an“ (der Server sperrt trotzdem).
// ============================================================

let geladen: Promise<boolean> | null = null

function lade(): Promise<boolean> {
  if (!geladen) {
    geladen = fetch('/api/company')
      .then((r) => r.json())
      .then((j) => !(j?.success && j.company && j.company.ki_aktiv === false))
      .catch(() => true)
  }
  return geladen
}

export function useKiAktiv(): boolean | null {
  const [aktiv, setAktiv] = useState<boolean | null>(null)
  useEffect(() => {
    let a = true
    lade().then((v) => { if (a) setAktiv(v) })
    return () => { a = false }
  }, [])
  return aktiv
}
