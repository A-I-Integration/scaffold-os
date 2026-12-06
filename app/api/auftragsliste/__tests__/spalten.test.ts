import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Die Tabelle projects hat keine Spalte updated_at (siehe supabase/kunden-schema.sql).
// Ein Select darauf liefert 42703 und die Auftragsliste bleibt leer. „Geändert“ fällt auf created_at zurück.
describe('Auftragsliste: nur vorhandene Projekt-Spalten abfragen', () => {
  it('fragt updated_at nicht ab', () => {
    const q = readFileSync(join(process.cwd(), 'app', 'api', 'auftragsliste', 'route.ts'), 'utf8');
    const zeile = q.split('\n').find((l) => l.includes('/rest/v1/projects?select='))!;
    expect(zeile).toBeTruthy();
    expect(zeile).not.toContain('updated_at');
  });
  it('das Schema kennt updated_at an projects nicht', () => {
    const s = readFileSync(join(process.cwd(), 'supabase', 'kunden-schema.sql'), 'utf8');
    const block = s.split('CREATE TABLE public.projects (')[1].split(');')[0];
    expect(block).not.toContain('updated_at');
  });
});
