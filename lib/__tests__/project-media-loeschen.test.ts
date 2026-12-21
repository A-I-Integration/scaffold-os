import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

describe('Hochgeladene Dateien einer Baustelle löschen', () => {
  const api = readFileSync(join(process.cwd(), 'app/api/project-media/route.ts'), 'utf8')
  const seite = readFileSync(join(process.cwd(), 'app/kunden/[id]/page.tsx'), 'utf8')
  it('die Schnittstelle löscht nur für Admin/Disposition, prüft die ID und räumt auch den Speicher auf', () => {
    const d = api.slice(api.indexOf('export async function DELETE'))
    expect(d).toContain('pruefeRolle(ROLLEN.ADMIN_DISPO)')
    expect(d).toContain('UUID.test(id)')
    expect(d).toContain('/rest/v1/project_media?id=eq.')
    expect(d).toContain('/storage/v1/object/project-media/')
  })
  it('im Reiter Dokumente gibt es zu jeder Datei „Löschen“ mit Rückfrage', () => {
    expect(seite).toContain('data-testid="datei-loeschen"')
    expect(seite).toContain('endgültig löschen? Das lässt sich nicht rückgängig machen.')
    expect(seite).toContain('/api/project-media?id=')
  })
  it('auch Vertragsdokumente, zentrale Dokumente, Arbeitsschutz-Vorlagen und Bilder haben „Löschen“', () => {
    for (const d of ['components/VertragsDokumente.tsx', 'app/dokumente/page.tsx', 'app/arbeitsschutz/page.tsx']) {
      const q = readFileSync(join(process.cwd(), d), 'utf8')
      expect(q, d).toContain('loescheDatei(')
      expect(q, d).toContain('data-testid="datei-loeschen"')
    }
    expect(seite).toContain('aria-label="Bild löschen"')
    const h = readFileSync(join(process.cwd(), 'lib/datei-loeschen-client.ts'), 'utf8')
    expect(h).toContain("method: 'DELETE'")
  })
})
