import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Seit Phase 130 lehnt die Rechnungs-API einen mitgesendeten Betrag bei Status
// „storniert“/„überfällig“ ab. Die Oberflächen dürfen ihn dort nicht mehr schicken.
const dateien = [
  'components/rechnungen/RechnungenInhalt.tsx',
  'app/kunden/[id]/page.tsx',
  'app/rechnungen/[id]/page.tsx',
];

describe('Rechnungsstatus ändern: Betrag nur bei bezahlt/offen mitsenden', () => {
  for (const d of dateien) {
    it(d, () => {
      const q = readFileSync(join(process.cwd(), d), 'utf8');
      expect(q).not.toMatch(/paid_amount: (neuerStatus|neu|status) === 'bezahlt' \? Number\(inv\.gross_amount\) : 0 \}\)/);
      expect(q).toMatch(/(bezahlt' \|\| (neuerStatus|neu|status) === 'offen')/);
    });
  }
});
