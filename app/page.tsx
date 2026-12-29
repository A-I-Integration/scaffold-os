import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Globe, HardHat } from 'lucide-react';
import LandingHeader from '@/components/LandingHeader';
import StartFilm from '@/components/landing/StartFilm';
import LandingFuss from '@/components/landing/LandingFuss';

// ============================================================
// SCAFFOLD OS – Startseite (Design v2 „Apple", erweitert)
// Hell, ruhig, großzügig. Marke: Sicherheits-Orange (#E8590C).
//
// Inhalt (Stand: Paket-Relaunch):
//  Hero mit Produkt-Aufklärung + Login-Link
//  „Was ist SCAFFOLD OS?" + Prozesskette (7 Schritte)
//  Zeitersparnis (Richtwert, eigene Einschätzung)
//  3 Kernbereiche: Aufmaß, Mitarbeiter, Lager
//  Alle Funktionen im Überblick
//  3 Pakete: Starter / Priority / Enterprise – alle Preise auf Anfrage
//  Pakete, Kontakt, FAQ und Aufmaß-Demo liegen auf eigenen Seiten (Reiter oben)
//  strukturierte Daten (JSON-LD)
// ============================================================

export const metadata: Metadata = {
  metadataBase: new URL('https://scaffoldos.de'),
  title: 'Gerüstbausoftware: KI-Aufmaß, CAD-Planung & Disposition | SCAFFOLD OS',
  description:
    'Gerüstbausoftware: KI-Aufmaß, Angebot, Disposition, Lager, Zeiterfassung & GoBD-Rechnung. Browserbasiert, DSGVO-konform, EU-Hosting. Jetzt Demo anfordern!',
  alternates: { canonical: 'https://scaffoldos.de' },
  openGraph: {
    title: 'Gerüstbausoftware: KI-Aufmaß, CAD-Planung & Disposition | SCAFFOLD OS',
    description:
      'Gerüstbausoftware: KI-Aufmaß, Angebot, Disposition, Lager, Zeiterfassung & GoBD-Rechnung. Browserbasiert, DSGVO-konform, EU-Hosting. Jetzt Demo anfordern!',
    url: 'https://scaffoldos.de',
    siteName: 'SCAFFOLD OS',
    locale: 'de_DE',
    type: 'website',
    images: [
      {
        url: '/og-share.png',
        width: 1200,
        height: 630,
        alt: 'SCAFFOLD OS – Die Gerüstbausoftware für Aufmaß, CAD & Disposition',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Gerüstbausoftware: KI-Aufmaß, CAD-Planung & Disposition | SCAFFOLD OS',
    description:
      'Die All-in-One Software für Gerüstbauer. KI-Aufmaß, Angebote in Minuten, Touren-GPS & GoBD-Rechnung. Jetzt Demo-Zugang anfordern!',
    images: ['/og-share.png'],
  },
};

const JSONLD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://scaffoldos.de/#organization',
      name: 'SCAFFOLD OS GmbH i. G.',
      url: 'https://scaffoldos.de',
      logo: 'https://scaffoldos.de/icon-512.png',
      email: 'info@scaffoldos.de',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Ölbachstr. 48',
        postalCode: '48691',
        addressLocality: 'Vreden',
        addressCountry: 'DE',
      },
    },
    {
      '@type': 'SoftwareApplication',
      name: 'SCAFFOLD OS',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web (Browser, Handy, Tablet, PC)',
      url: 'https://scaffoldos.de',
      description:
        'Komplette Software für Gerüstbau-Betriebe: KI-Aufmaß, Angebot, Disposition, Lager, Touren, Zeiterfassung und Rechnung in einem System.',
      inLanguage: 'de',
      offers: [
        { '@type': 'Offer', name: 'Starter' },
        { '@type': 'Offer', name: 'Priority' },
        { '@type': 'Offer', name: 'Enterprise' },
      ],
      provider: { '@id': 'https://scaffoldos.de/#organization' },
    },
  ],
};

// HINWEIS: Die Screenshot-Sektion („Ein Blick ins System" mit echten
// UI-Bildern aus dem Betrieb) wurde bewusst entfernt – sie zeigte der
// Konkurrenz zu viel vom internen Aufbau. Interessenten sehen das System
// live: interaktive Demo (AufmassDemo), persönlicher Demo-Zugang oder
// Termin im Google Kalender. Auch die Dateien unter public/screenshots/
// wurden gelöscht (sonst weiterhin unter /screenshots/*.webp erreichbar).

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] flex flex-col">

      {/* Strukturierte Daten für Google & KI-Suchmaschinen (SEO/GEO) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSONLD) }}
      />

      {/* ─── Navigation (ausgeblendet, sobald eingeloggt – Sidebar hat das Logo) ─── */}
      <LandingHeader />

      {/* ─── Sieben Abschnitte: 3D-Animation im Wechsel links/rechts mit den Texten (Hero, Funktionen, Säulen; Demo-Daten gekennzeichnet) ─── */}
      <StartFilm />

      {/* ─── Abschluss-CTA ─── */}
      <section className="px-6 pb-24">
        <div className="max-w-3xl mx-auto text-center">
          <HardHat className="w-8 h-8 text-[#e8590c] mx-auto" strokeWidth={1.5} />
          <h2 className="mt-4 text-2xl md:text-4xl font-semibold tracking-tight">
            In 3 Minuten startklar.
          </h2>
          <p className="mt-4 text-lg text-[#6e6e73] leading-relaxed">
            Kurz Ihre Daten eintragen – wir richten Ihnen persönlich einen Demo-Zugang
            ein und schicken Ihnen die Zugangsdaten zu.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/anfrage?art=demo"
              className="inline-flex items-center gap-2 bg-[#e8590c] hover:bg-[#d9480f] text-white font-medium text-lg px-8 py-3.5 rounded-full transition-all hover:scale-[1.02] shadow-lg shadow-orange-600/20"
            >
              Jetzt Demo anfordern
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-[#6e6e73] hover:text-[#1d1d1f] font-medium transition-colors"
            >
              <Globe className="w-4 h-4" />
              Bereits Kunde? Zum Login
            </Link>
          </div>
        </div>
      </section>

      <LandingFuss />
    </div>
  );
}
