import type { Metadata } from 'next'
import { ArrowRight, CalendarCheck } from 'lucide-react'
import { TERMIN_URL } from '@/components/landing/seiten-daten'
import LandingHeader from '@/components/LandingHeader'
import LandingFuss from '@/components/landing/LandingFuss'

export const metadata: Metadata = {
  title: 'Kontakt und Termin | SCAFFOLD OS',
  description: 'Kostenlose Erstberatung zu SCAFFOLD OS: Termin im Online-Kalender buchen oder Demo anfordern.',
  alternates: { canonical: 'https://scaffoldos.de/kontakt' },
}


export default function Seite() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] flex flex-col">
      <LandingHeader />
      <main className="pt-12">
      <section className="px-6 pb-24" id="termin">
        <div className="max-w-4xl mx-auto text-center mb-10">
          <p className="text-sm font-semibold tracking-widest text-[#e8590c] uppercase mb-3">
            Persönliche Beratung
          </p>
          <h2 className="text-2xl md:text-4xl font-semibold tracking-tight">
            Fragen? Termin machen.{' '}
            <span className="text-[#86868b]">Direkt im Kalender.</span>
          </h2>
          <p className="mt-4 text-lg text-[#6e6e73] leading-relaxed max-w-2xl mx-auto">
            Wähl Datum und Uhrzeit. Wir zeigen dir SCAFFOLD OS live, beantworten
            deine Fragen und rechnen gemeinsam deinen Fall durch.
          </p>
        </div>
        <div className="max-w-2xl mx-auto text-center bg-[#f5f5f7] rounded-3xl border border-black/5 px-8 py-12">
          <CalendarCheck className="h-12 w-12 text-[#e8590c] mx-auto mb-5" />
          <p className="text-lg font-semibold text-[#1d1d1f] mb-1">Kostenlose Erstberatung</p>
          <p className="text-sm text-[#86868b] mb-8">30 Minuten · Telefon oder Videocall · unverbindlich</p>
          <a
            href={TERMIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-[#e8590c] hover:bg-[#d9480f] px-8 py-4 text-lg font-bold text-white transition-colors"
          >
            Kostenlosen Termin buchen <ArrowRight className="h-5 w-5" />
          </a>
          <p className="mt-6 text-xs text-[#86868b]">
            Die Buchung läuft über unseren Online-Kalender – du bekommst sofort eine Bestätigung per E-Mail.
          </p>
        </div>
      </section>

      </main>
      <LandingFuss />
    </div>
  )
}
