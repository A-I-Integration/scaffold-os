import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KUNDEN_SCHEMA } from '../kunden-schema';

describe('Kunden-Schema für neue Instanzen', () => {
  it('enthält die Microsoft-Postfach-Spalten (Phase 152)', () => {
    expect(KUNDEN_SCHEMA).toContain('ms_refresh_token');
    expect(KUNDEN_SCHEMA).toContain('email_accounts_provider_check');
  });
  it('enthält die Genehmigungs-Verknüpfung (Phase 151)', () => {
    expect(KUNDEN_SCHEMA).toContain('genehmigung_id');
  });
  it('ist aktuell zur SQL-Quelle (kunden-schema.ts neu erzeugt)', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase', 'kunden-schema.sql'), 'utf8');
    expect(KUNDEN_SCHEMA).toBe(sql);
  });
});

describe('Provisionierung: Postfach-Schlüssel', () => {
  it('erzeugt je Instanz einen eigenen Zufallsschlüssel und markiert ihn als geheim', () => {
    const quelle = readFileSync(join(process.cwd(), 'lib', 'provision', 'orchestrate.ts'), 'utf8');
    expect(quelle).toMatch(/key: 'EMAIL_ENCRYPTION_KEY', value: randomBytes\(32\)\.toString\('hex'\), secret: true/);
    // nicht vom Master durchgereicht
    expect(quelle).not.toMatch(/'MS_REDIRECT_BASE'[^\]]*'EMAIL_ENCRYPTION_KEY'/);
  });
});
