import { redirect } from 'next/navigation'

// Aufmaße werden über Kunde → Baustelle geöffnet, nicht über eine eigene Liste.
export default function AufmassEinstieg() {
  redirect('/kunden')
}
