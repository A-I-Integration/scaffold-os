import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'

const q = readFileSync('app/anfragen-angebote/[projektId]/page.tsx', 'utf8')

describe('Anfrage: Mails ablegen', () => {
  it('bietet „+ Mail ablegen“ im Schriftverkehr an und öffnet den vorhandenen Dialog', () => {
    expect(q).toContain('data-testid="anfrage-mail-ablegen"')
    expect(q).toContain('<MailAblegenDialog projectId={projektId} customerId={kundeId}')
  })
  it('lädt die Liste nach dem Ablegen neu', () => {
    expect(q).toContain('onGespeichert={() => setMailTick((t) => t + 1)}')
  })
  it('zeigt abgelegte Mails mit Richtung und Gegenseite statt „an …“', () => {
    expect(q).toContain("m.type === 'abgelegt' ?")
    expect(q).toContain('RICHTUNG_LABEL[m.richtung')
  })
})
