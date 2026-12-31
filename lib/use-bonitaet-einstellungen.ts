'use client'

import { useEffect, useState } from 'react'
import { STANDARD_EINSTELLUNGEN, normalisiereBonitaetEinstellungen, type BonitaetEinstellungen } from '@/lib/bonitaet-einstellungen'

/** Lädt die Bewertungseinstellungen des Betriebs; bis dahin (und bei Fehlern) gelten die Standardwerte. */
export function useBonitaetEinstellungen(): BonitaetEinstellungen {
  const [e, setE] = useState<BonitaetEinstellungen>(STANDARD_EINSTELLUNGEN)
  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success && j.company) setE(normalisiereBonitaetEinstellungen(j.company.bonitaet_einstellungen)) }).catch(() => undefined)
    return () => { aktiv = false }
  }, [])
  return e
}
