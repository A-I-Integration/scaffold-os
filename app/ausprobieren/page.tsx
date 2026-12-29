import type { Metadata } from 'next'
import dynamic from 'next/dynamic'

import LandingHeader from '@/components/LandingHeader'
import LandingFuss from '@/components/landing/LandingFuss'

export const metadata: Metadata = {
  title: 'Aufmaß zum Ausprobieren | SCAFFOLD OS',
  description: 'Aufmaß für Gerüstbau zum Durchklicken, ohne Login: von der Baustelle bis zum fertigen Angebot.',
  alternates: { canonical: 'https://scaffoldos.de/ausprobieren' },
}


// Aufmaß-Demo wird als eigener JS-Chunk nachgeladen (Code-Splitting).
const AufmassDemo = dynamic(() => import('@/components/AufmassDemo'))

export default function Seite() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] flex flex-col">
      <LandingHeader />
      <main className="pt-12">
      <section className="px-6 pb-24">
        <div className="max-w-4xl mx-auto text-center mb-10">
          <p className="text-sm font-semibold tracking-widest text-[#e8590c] uppercase mb-3">
            Ausprobieren ohne Login
          </p>
          <h2 className="text-2xl md:text-4xl font-semibold tracking-tight">
            Das Aufmaß zum Durchklicken
          </h2>
          <p className="mt-4 text-lg text-[#6e6e73] leading-relaxed max-w-2xl mx-auto">
            So fühlt sich SCAFFOLD OS an: Klick dich durch ein echtes
            Beispiel-Aufmaß – vom Projekt bis zum fertigen Angebot.
          </p>
        </div>
        <AufmassDemo />
      </section>

      </main>
      <LandingFuss />
    </div>
  )
}
