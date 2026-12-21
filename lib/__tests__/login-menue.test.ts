import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

describe('Menü direkt nach dem Login', () => {
  const q = readFileSync(join(process.cwd(), 'components/SidebarLayout.tsx'), 'utf8')
  it('prüft nach Seitenwechsel, ob jetzt eine Sitzung da ist', () => {
    expect(q).toContain('supabase.auth.getSession()')
    expect(q).toMatch(/\}, \[pathname, user\]\)/)
  })
  it('lädt Nutzer und Rolle nach, wenn eine Sitzung da ist', () => {
    expect(q).toMatch(/if \(user\) return/)
    expect(q).toContain("setProfile(data)")
  })
})
