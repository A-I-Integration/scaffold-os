import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowRight, Check } from 'lucide-react'
import { PAKETE } from '@/components/landing/seiten-daten'
import LandingHeader from '@/components/LandingHeader'
import LandingFuss from '@/components/landing/LandingFuss'

export const metadata: Metadata = {
  title: 'Pakete und Preise der Gerüstbausoftware | SCAFFOLD OS',
  description: 'Drei Pakete für Gerüstbau-Betriebe: Starter, Priority und Enterprise. Preise auf Anfrage, persönlicher Demo-Zugang vorab.',
  alternates: { canonical: 'https://scaffoldos.de/pakete' },
}


export default function Seite() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] flex flex-col">
      <LandingHeader />
      <main className="pt-12">
      <section className="px-6 pb-24" id="pakete">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl md:text-4xl font-semibold tracking-tight text-center">
            Drei Pakete. <span className="text-[#86868b]">Passend zu Ihrem Betrieb.</span>
          </h2>
          <p className="mt-4 text-center text-[#6e6e73] max-w-2xl mx-auto">
            Auf Anfrage richten wir Ihnen vorab einen persönlichen Demo-Zugang ein. Danach
            zahlen Sie per SEPA-Lastschrift oder Kreditkarte, nach 36 Monaten monatlich kündbar.
          </p>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {PAKETE.map((paket) => (
              <div
                key={paket.id}
                className={`rounded-3xl p-8 flex flex-col ${
                  paket.hervorgehoben
                    ? 'bg-[#1d1d1f] text-white shadow-2xl shadow-black/15 md:-translate-y-2'
                    : 'bg-white border border-black/5 shadow-sm'
                }`}
              >
                {paket.hervorgehoben && (
                  <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#ff922b] mb-3">
                    Meistgewählt
                  </p>
                )}
                <p className="text-xl font-semibold tracking-tight">{paket.name}</p>
                <p className="mt-4 text-4xl font-semibold tracking-tight">
                  {paket.preis}
                </p>
                <p className={`mt-2 text-sm ${paket.hervorgehoben ? 'text-white/60' : 'text-[#86868b]'}`}>
                  {paket.zielgruppe}
                </p>
                <ul className="mt-6 space-y-2.5 flex-1">
                  {paket.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-sm leading-relaxed">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${paket.hervorgehoben ? 'text-[#ff922b]' : 'text-[#e8590c]'}`} />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/anfrage?art=demo`}
                  className={`mt-8 inline-flex items-center justify-center gap-2 font-semibold px-6 py-3 rounded-full transition-all hover:scale-[1.02] ${
                    paket.hervorgehoben
                      ? 'bg-[#e8590c] hover:bg-[#d9480f] text-white'
                      : 'bg-black/5 hover:bg-black/10 text-[#1d1d1f]'
                  }`}
                >
                  Starten
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-[#86868b]">
            Preise und Konditionen auf Anfrage · Mindestvertragslaufzeit 36 Monate · Optional:
            Onboarding und Schulung · Fragen zu den Paketen?{' '}
            <Link href="/anfrage" className="text-[#e8590c] hover:underline">Kontakt aufnehmen</Link>
          </p>
        </div>
      </section>

      </main>
      <LandingFuss />
    </div>
  )
}
