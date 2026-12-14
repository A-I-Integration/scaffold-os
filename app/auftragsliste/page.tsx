'use client'

import AuftragslisteSeite from '@/components/auftragsliste/AuftragslisteSeite'

// Projekte: standardmäßig nur bestätigte Aufträge; Anfragen & Angebote stehen unter /anfragen-angebote.
export default function ProjektlisteSeite() { return <AuftragslisteSeite modus="projekte" /> }
