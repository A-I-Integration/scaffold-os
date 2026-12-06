import { describe, it, expect, beforeEach } from 'vitest'
import { stateErzeugen } from '@/lib/microsoft-mail'
import { GET } from '../route'

beforeEach(() => { process.env.MS_CLIENT_ID = 'c'; process.env.MS_CLIENT_SECRET = 'geheim' })
const call = (qs: string) => GET(new Request(`https://scaffoldos.de/api/microsoft/callback?${qs}`) as never)
const st = (h: string) => stateErzeugen({ h, n: 'n', u: 'u', g: true, t: Date.now() }, 'geheim')

describe('Microsoft-Callback (zentral)', () => {
  it('leitet mit Code an die Instanz zurück', async () => {
    const r = await call(`code=ABC&state=${encodeURIComponent(st('spanier-bichler.scaffoldos.de'))}`)
    expect(r.status).toBe(307)
    const ziel = new URL(r.headers.get('location')!)
    expect(ziel.origin).toBe('https://spanier-bichler.scaffoldos.de')
    expect(ziel.pathname).toBe('/api/microsoft/abschluss')
    expect(ziel.searchParams.get('code')).toBe('ABC')
  })
  it('leitet nie an fremde Hosts weiter, auch nicht bei gültiger Signatur', async () => {
    const r = await call(`code=ABC&state=${encodeURIComponent(st('boese.example.com'))}`)
    expect(r.status).toBe(400)
  })
  it('lehnt unsignierten oder fehlenden state ab', async () => {
    expect((await call('code=ABC&state=x.y')).status).toBe(400)
    expect((await call('code=ABC')).status).toBe(400)
  })
  it('reicht Microsoft-Fehler (Abbruch) an die Instanz weiter', async () => {
    const r = await call(`error=access_denied&error_description=Abbruch&state=${encodeURIComponent(st('x.scaffoldos.de'))}`)
    expect(new URL(r.headers.get('location')!).searchParams.get('error')).toBe('access_denied')
  })
})
