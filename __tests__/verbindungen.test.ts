import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';

// Verbindungsprüfung über den ganzen Code:
// 1. Jeder fest geschriebene Aufruf fetch('/api/…') trifft eine vorhandene Route mit passender Methode.
// 2. Jede Datenbankfunktion, die per /rest/v1/rpc/… oder .rpc('…') aufgerufen wird, steht im Kunden-Schema.
// 3. Jeder Cron aus vercel.json hat eine Route und umgekehrt.
const root = process.cwd();
function alle(dir: string, treffer: (p: string) => boolean, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '__tests__' || n.startsWith('.')) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) alle(p, treffer, out); else if (treffer(p)) out.push(p);
  }
  return out;
}
const quellen = ['app', 'components', 'lib'].flatMap((d) => alle(join(root, d), (p) => /\.tsx?$/.test(p) && !/\.test\./.test(p) && !p.endsWith('kunden-schema.ts')));
const routen = alle(join(root, 'app'), (p) => /[\\/]route\.ts$/.test(p)).map((p) => {
  const teile = relative(join(root, 'app'), dirname(p)).split(sep).filter((t) => t && !/^\(.*\)$/.test(t));
  const text = readFileSync(p, 'utf8');
  const methoden = new Set([...text.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]));
  return { methoden, pfad: '/' + teile.join('/') };
});

describe('Verbindungen: Oberfläche → Schnittstellen', () => {
  it('jeder fetch(\'/api/…\') trifft eine vorhandene Route mit passender Methode', () => {
    const fehler: string[] = [];
    for (const q of quellen) {
      const s = readFileSync(q, 'utf8');
      for (const m of s.matchAll(/fetch\(\s*([`'"])(\/api\/[^`'"]*)\1/g)) {
        let u = m[2];
        // Adresse, die mit einem eingesetzten Wert weitergeht (z. B. `/api/x${query ? …`): nur der feste Teil davor zählt
        const offen = u.lastIndexOf('${'); if (offen >= 0 && u.indexOf('}', offen) < 0) u = u.slice(0, offen);
        const schnitt = u.search(/\?|#/); if (schnitt >= 0) u = u.slice(0, schnitt);
        u = u.replace(/\$\{[^}]*\}$/, (t) => (u.endsWith('/' + t) ? t : ''));
        const segs = u.replace(/\/$/, '').split('/').filter(Boolean);
        const rest = (s.slice(m.index! + m[0].length, m.index! + m[0].length + 400).split('fetch(')[0]);
        const mm = rest.match(/method:\s*['"`](\w+)['"`]/);
        const methode = mm ? mm[1].toUpperCase() : /method\s*[:,}]/.test(rest) ? null : 'GET';
        const r = routen.find((x) => { const rs = x.pfad.split('/').filter(Boolean); return rs.length === segs.length && rs.every((t, i) => t.startsWith('[') || segs[i].includes('${') || t === segs[i]); });
        const wo = `${relative(root, q)}: ${methode ?? '?'} ${m[2]}`;
        if (!r) fehler.push(`${wo} → Route fehlt`);
        else if (methode && !r.methoden.has(methode)) fehler.push(`${wo} → Route kennt nur ${[...r.methoden].join(', ')}`);
      }
    }
    expect(fehler).toEqual([]);
  });
});

describe('Verbindungen: Schnittstellen → Datenbank', () => {
  const schema = readFileSync(join(root, 'supabase', 'kunden-schema.sql'), 'utf8');
  const funktionen = new Set([...schema.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)/gi)].map((m) => m[1]));
  it('jede aufgerufene Datenbankfunktion steht im Schema für neue Instanzen', () => {
    const fehler: string[] = [];
    for (const q of quellen) {
      const s = readFileSync(q, 'utf8');
      const namen = [...s.matchAll(/\/rest\/v1\/rpc\/([a-z_0-9]+)/g), ...s.matchAll(/\brpc\(\s*['"`]([a-z_0-9]+)['"`]/g)].map((m) => m[1]);
      for (const n of namen) if (!funktionen.has(n)) fehler.push(`${relative(root, q)}: ${n}`);
    }
    expect(fehler).toEqual([]);
  });
});

describe('Verbindungen: zeitgesteuerte Läufe', () => {
  it('vercel.json und app/api/cron stimmen überein', () => {
    const geplant: string[] = (JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).crons || []).map((c: { path: string }) => c.path).sort();
    const vorhanden = routen.map((r) => r.pfad).filter((p) => p.startsWith('/api/cron/')).sort();
    expect(geplant).toEqual(vorhanden);
    for (const p of geplant) expect(existsSync(join(root, 'app', ...p.split('/').filter(Boolean), 'route.ts'))).toBe(true);
  });
  it('neue Instanzen bekommen ein eigenes CRON_SECRET', () => {
    expect(readFileSync(join(root, 'lib', 'provision', 'orchestrate.ts'), 'utf8')).toMatch(/key: 'CRON_SECRET', value: randomBytes\(32\)/);
  });
});
