'use client'

import AuftragslisteSeite from '@/components/auftragsliste/AuftragslisteSeite'

// Interne Anfragen und Angebote (Phase Anfrage/Angebot), „Auftrag erteilt“ übernimmt sie in die Projekte. Nicht das Kundenportal (/externe-anfragen).
export default function AnfragenAngeboteSeite() { return <AuftragslisteSeite modus="anfragen" /> }
