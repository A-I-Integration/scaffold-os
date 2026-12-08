import { redirect } from 'next/navigation'

// Alte Adresse: das Menü führt direkt ins Aufmaß, es gibt keine eigene Listenseite.
export default function AufmassEinstieg() {
  redirect('/aufmass/schritt1')
}
