import { redirect } from 'next/navigation'

// Die Seite ist in die Disposition umgezogen (ein Menüpunkt, Reiter oben).
export default function Umleitung() {
  redirect('/disposition?bereich=mitarbeiter')
}
