import * as Sentry from '@sentry/nextjs'

// Sentry im Server-Betrieb (Node und Edge). Ohne SENTRY_DSN passiert nichts.
export async function register() {
  // Änderungsprotokoll: Person an Schreibzugriffe auf die Datenbank hängen (nur Server mit Node)
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try { (await import('./lib/aenderung-wer')).installiereNutzerKopfHook() } catch { /* nie den Start verhindern */ }
  }
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN
  if (!dsn) return
  Sentry.init({ dsn, tracesSampleRate: 0, sendDefaultPii: false, environment: process.env.VERCEL_ENV || process.env.NODE_ENV })
}

// Fehler aus Server-Komponenten und API-Routen an Sentry melden
export const onRequestError = Sentry.captureRequestError
