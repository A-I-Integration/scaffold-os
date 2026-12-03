import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const sql = readFileSync(join(process.cwd(), 'supabase/phase-150-disposition-datenmodell.sql'), 'utf8');

describe('phase-150 Disposition-Datenmodell', () => {
  it('ist rein additiv (kein drop/delete/truncate)', () => {
    expect(sql).not.toMatch(/\b(drop|truncate)\b/i);
    expect(sql).not.toMatch(/\bdelete\s+from\b/i);
  });
  it('legt jede Tabelle idempotent an und aktiviert RLS', () => {
    const tabellen = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
    expect(tabellen.length).toBe(7);
    for (const t of tabellen) expect(sql).toContain(`alter table public.${t} enable row level security`);
  });
  it('trägt die Migration ein', () => {
    expect(sql).toContain("'phase-150-disposition-datenmodell'");
  });
});
