// „Wer“ für das Änderungsprotokoll: Der Server schreibt fast alles mit dem Service-Schlüssel, die Datenbank kennt dann die Person nicht.
// Darum hängt ein Hook (instrumentation.ts) an jeden schreibenden Zugriff auf die Datenbank den Kopf „x-app-user“ mit der Nutzer-ID aus der Sitzung.
// Nur zur Zuordnung im Protokoll, keine Berechtigung: gelesen wird die ID ohne Prüfung der Signatur aus dem Anmelde-Cookie.
// Jede Route prüft die Anmeldung selbst; ohne gültige Sitzung läuft kein Schreibzugriff durch. Fehler hier dürfen nie einen Zugriff verhindern.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SCHREIB = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

export const KOPF_NUTZER = 'x-app-user'

/** Nur schreibende Zugriffe auf die Tabellen-Schnittstelle der eigenen Datenbank. */
export function istProtokollZugriff(url: string, methode: string, basis: string): boolean {
  return !!basis && SCHREIB.has(methode.toUpperCase()) && url.startsWith(`${basis.replace(/\/$/, '')}/rest/v1/`)
}

function ausBase64Url(s: string): string {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
}

/** Nutzer-ID aus den Cookies des Supabase-Logins (auch in Teilstücken „.0“, „.1“); null, wenn keine gültige, nicht abgelaufene Sitzung. */
export function nutzerIdAusCookies(cookies: { name: string; value: string }[], jetztSek = Math.floor(Date.now() / 1000)): string | null {
  try {
    const teile = cookies
      .map((c) => ({ m: /^sb-.+-auth-token(?:\.(\d+))?$/.exec(c.name), v: c.value }))
      .filter((c) => c.m)
      .sort((a, b) => Number(a.m![1] ?? 0) - Number(b.m![1] ?? 0))
    if (!teile.length) return null
    let roh = teile.map((t) => t.v).join('')
    try { roh = decodeURIComponent(roh) } catch { /* schon im Klartext */ }
    if (roh.startsWith('base64-')) roh = ausBase64Url(roh.slice(7))
    const sitzung = JSON.parse(roh) as { access_token?: string }
    const jwt = String(sitzung?.access_token ?? '').split('.')
    if (jwt.length !== 3) return null
    const nutzlast = JSON.parse(ausBase64Url(jwt[1])) as { sub?: string; exp?: number }
    if (typeof nutzlast.exp === 'number' && nutzlast.exp < jetztSek) return null
    return typeof nutzlast.sub === 'string' && UUID.test(nutzlast.sub) ? nutzlast.sub : null
  } catch { return null }
}

/** Setzt den Kopf in einen vorhandenen Satz Köpfe (Objekt, Liste oder Headers). */
export function mitNutzerKopf(headers: HeadersInit | undefined, id: string): Headers {
  const h = new Headers(headers)
  h.set(KOPF_NUTZER, id)
  return h
}

let installiert = false
/** Umhüllt globalThis.fetch einmal. Bei jedem Fehler läuft der ursprüngliche Aufruf unverändert weiter. */
export function installiereNutzerKopfHook(): void {
  const basis = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (installiert || !basis || typeof globalThis.fetch !== 'function') return
  installiert = true
  const original = globalThis.fetch.bind(globalThis)
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : ''
      const methode = init?.method ?? 'GET'
      if (url && istProtokollZugriff(url, methode, basis)) {
        const { cookies } = await import('next/headers')
        const id = nutzerIdAusCookies((await cookies()).getAll())
        if (id) return original(input, { ...init, headers: mitNutzerKopf(init?.headers, id) })
      }
    } catch { /* außerhalb einer Anfrage (z. B. Zeitplan) oder Fehler: ohne Kopf weiter */ }
    return original(input, init)
  }) as typeof fetch
}
