import type { Metadata } from 'next'

// Öffentliche Seite für Lieferanten (Bestellung bestätigen): nicht in Suchmaschinen aufnehmen.
export const metadata: Metadata = {
  title: 'Bestellung bestätigen · SCAFFOLD OS',
  robots: { index: false, follow: false },
}

export default function LieferantLayout({ children }: { children: React.ReactNode }) {
  return children
}
