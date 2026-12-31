'use client'

import { useEffect, useState } from 'react'
import { absageHinweis, absageKennzahlen, type AbsageKennzahlen } from '@/lib/absage-kunde'

/** Absage-Kennzahlen eines Kunden aus seinen Projekten (nur wenn aktiv; ohne Kunde oder bei Fehler: null). */
export function useKundenAbsagen(customerId: string | null | undefined, aktiv: boolean): { k: AbsageKennzahlen | null; hinweis: string | null } {
  const [k, setK] = useState<AbsageKennzahlen | null>(null)
  useEffect(() => {
    if (!aktiv || !customerId) { setK(null); return }
    let lebt = true
    fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!lebt || !j?.success) return
      const eigene = (j.projects as { customer_id?: string | null; data?: unknown }[] ?? []).filter((p) => p.customer_id === customerId)
      setK(absageKennzahlen(eigene))
    }).catch(() => { /* ohne Hinweis */ })
    return () => { lebt = false }
  }, [customerId, aktiv])
  return { k, hinweis: k ? absageHinweis(k) : null }
}
