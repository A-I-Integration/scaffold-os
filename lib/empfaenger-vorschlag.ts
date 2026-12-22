import { empfaengerFuer, type KontaktKurz, type Vorgangsart } from '@/lib/kunden-zustaendigkeit'

// ============================================================
// SCAFFOLD OS – Empfänger-Vorschlag im Browser: Kunde und Ansprechpartner laden, Regel aus kunden-zustaendigkeit anwenden.
// Nur ein Vorschlag: schlägt eine Abfrage fehl (z. B. fehlende Rolle), kommt '' zurück bzw. das, was schon geladen war.
// ============================================================

export async function ladeEmpfaengerVorschlag(customerId: string | null | undefined, art: Vorgangsart): Promise<string> {
  if (!customerId) return ''
  const id = encodeURIComponent(customerId)
  let kunde: { email?: string | null; rechnungs_email?: string | null } | null = null
  let kontakte: KontaktKurz[] = []
  try { const j = await fetch(`/api/kunden?id=${id}`).then((x) => x.json()); kunde = j?.kunden?.[0] ?? null } catch { /* keine Vorbelegung */ }
  try { const j = await fetch(`/api/kunden-kontakte?customer_id=${id}`).then((x) => x.json()); if (j?.success && Array.isArray(j.contacts)) kontakte = j.contacts } catch { /* ohne Ansprechpartner weiter */ }
  return empfaengerFuer(art, kontakte, kunde)?.email ?? ''
}
