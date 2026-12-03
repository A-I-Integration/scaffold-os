import type { MetadataRoute } from 'next';

// ============================================================
// SCAFFOLD OS – robots.txt
// Öffentliche Seiten (Startseite, Kaufen, FAQ, Rechtliches)
// dürfen indexiert werden. Interne App-Bereiche, Kunden-
// Instanzen und API-Routen bleiben für Crawler gesperrt.
// ============================================================

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/aufmass-geruestbau', '/angebot-geruestbau', '/rechnung-geruestbau', '/disposition-geruestbau', '/lager-geruestbau', '/eignungscheck', '/kaufen', '/anfrage', '/login', '/hilfe', '/impressum', '/datenschutz', '/agb'],
      disallow: [
        '/api/',
        '/ansicht/',
        '/statiker',
        '/admin/',
        '/dashboard',
        '/aufmass/',
        '/lager',
        '/touren',
        '/meine-touren',
        '/planung',
        '/disposition',
        '/prognose',
        '/rechnungen',
        '/mitarbeiter',
        '/fahrzeuge',
        '/zeiterfassung',
        '/datenpflege',
        '/einstellungen',
        '/onboarding',
        '/stueckliste',
        '/routenoptimierung',
        '/fahrer/',
        '/abo-verwalten',
        '/kaufen/erfolg',
      ],
    },
    sitemap: 'https://scaffoldos.de/sitemap.xml',
  };
}
