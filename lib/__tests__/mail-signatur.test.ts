import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { haengeSignaturAn, signaturHtml, signaturZeilen } from '../mail-signatur'
import { normalisiereLayout, STANDARD_LAYOUT } from '../dokument-layout'

const firma = { company_name: 'Spanier & Bichler GmbH', street: 'Im Paesch 17-18', zip: '54340', city: 'Longuich', phone: '06502994220', email: 'info@spanier-bichler.de', website: 'www.spanier-bichler.de' }
const an = (extra: object = {}, logo: string | null = 'firma/logo-1.png') => normalisiereLayout({ ...STANDARD_LAYOUT, logo: { ...STANDARD_LAYOUT.logo, pfad: logo }, mailsignatur: { an: true, text: '', ...extra } })

describe('Mail-Signatur', () => {
  it('ist standardmäßig aus und ändert dann keine Mail', () => {
    expect(STANDARD_LAYOUT.mailsignatur).toEqual({ an: false, text: '' })
    expect(signaturHtml(normalisiereLayout({}), firma, 'https://x.supabase.co')).toBe('')
    expect(signaturHtml(null, firma, 'https://x.supabase.co')).toBe('')
    expect(haengeSignaturAn('<div>Hallo</div>', '')).toBe('<div>Hallo</div>')
  })
  it('ohne eigenen Text kommen die Firmendaten, mit Text der eigene', () => {
    expect(signaturZeilen(an(), firma)).toEqual(['Spanier & Bichler GmbH', 'Im Paesch 17-18, 54340 Longuich', 'Tel. 06502994220 • info@spanier-bichler.de', 'www.spanier-bichler.de'])
    expect(signaturZeilen(an({ text: 'Jeanette Spanier-Stark\nGeschäftsführung' }), firma)).toEqual(['Jeanette Spanier-Stark', 'Geschäftsführung'])
  })
  it('Logo als Bild-Link aus dem öffentlichen Speicher; Text wird maskiert', () => {
    const h = signaturHtml(an({ text: 'A <b>&</b> B' }), firma, 'https://x.supabase.co')
    expect(h).toContain('src="https://x.supabase.co/storage/v1/object/public/project-media/firma/logo-1.png"')
    expect(h).toContain('A &lt;b&gt;&amp;&lt;/b&gt; B')
    expect(signaturHtml(an({}, null), firma, 'https://x.supabase.co')).not.toContain('<img')
  })
  it('Signatur steht innerhalb des äußeren Rahmens, am Ende', () => {
    const r = haengeSignaturAn('<div style="a"><p>Text</p></div>', '<div>SIG</div>')
    expect(r).toBe('<div style="a"><p>Text</p><div>SIG</div></div>')
    expect(haengeSignaturAn('<p>Text</p>', '<div>SIG</div>')).toBe('<p>Text</p><div>SIG</div>')
  })
  it('Versandwege hängen die Signatur an, Einstellungen haben das Feld', () => {
    for (const f of ['app/api/kunden/[id]/mail/route.ts', 'app/api/email/route.ts', 'app/api/freie-angebote/senden/route.ts', 'app/api/freie-angebote/ab-senden/route.ts', 'app/api/auftragsbestaetigung/[projectId]/senden/route.ts']) expect(readFileSync(f, 'utf8')).toContain('ladeMailSignaturHtml()')
    expect(readFileSync('app/einstellungen/dokumente/page.tsx', 'utf8')).toContain("set('mailsignatur'")
  })
})
