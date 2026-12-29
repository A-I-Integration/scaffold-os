import type { Metadata } from 'next'
import { FAQ } from '@/components/landing/seiten-daten'
import LandingHeader from '@/components/LandingHeader'
import LandingFuss from '@/components/landing/LandingFuss'

export const metadata: Metadata = {
  title: 'Häufige Fragen zur Gerüstbausoftware | SCAFFOLD OS',
  description: 'Antworten zu SCAFFOLD OS: Aufmaß, CAD, Kosten, Test, Daten, Kündigung.',
  alternates: { canonical: 'https://scaffoldos.de/faq' },
}


export default function Seite() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.frage, acceptedAnswer: { '@type': 'Answer', text: f.antwort } })),
        }) }}
      />
      <LandingHeader />
      <main className="pt-12">
      <section className="px-6 pb-24">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-2xl md:text-4xl font-semibold tracking-tight text-center">
            Häufige Fragen
          </h2>
          <div className="mt-10 space-y-4">
            {FAQ.map((eintrag) => (
              <details
                key={eintrag.frage}
                className="bg-white rounded-2xl border border-black/5 px-6 py-5 shadow-sm group"
              >
                <summary className="font-semibold tracking-tight cursor-pointer list-none flex items-center justify-between gap-4">
                  {eintrag.frage}
                  <span className="text-[#e8590c] text-xl leading-none transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-[#6e6e73] leading-relaxed text-[15px]">{eintrag.antwort}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      </main>
      <LandingFuss />
    </div>
  )
}
