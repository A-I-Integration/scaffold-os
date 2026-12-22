'use client'

import AuftragslisteSeite from '@/components/auftragsliste/AuftragslisteSeite'
import MaterialAngebote from '@/components/auftragsliste/MaterialAngebote'

// Interne Anfragen und Angebote (Phase Anfrage/Angebot), „Auftrag erteilt“ übernimmt sie in die Projekte. Nicht das Kundenportal (/externe-anfragen).
// Darunter: die Material-Angebote (Verkauf und Miete), damit man sie nicht erst beim Kunden suchen muss.
export default function AnfragenAngeboteSeite() {
  return (
    <>
      <AuftragslisteSeite modus="anfragen" />
      <MaterialAngebote />
    </>
  )
}
