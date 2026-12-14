import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { projektGruppe, phaseLabel, ANFRAGE_PHASEN, VORLAUF_PHASEN, GERUEST_PHASEN, BEENDET_PHASEN } from '@/lib/projekt-phasen';
import { PHASEN } from '@/lib/disposition/konstanten';

describe('Projektgruppen für das Dashboard', () => {
  it('jede Dispo-Phase gehört zu genau einer Gruppe', () => {
    const alle = [...ANFRAGE_PHASEN, ...VORLAUF_PHASEN, ...GERUEST_PHASEN, ...BEENDET_PHASEN];
    expect([...alle].sort()).toEqual([...PHASEN].sort());
    expect(new Set(alle).size).toBe(alle.length);
  });

  it('Anfrage und Angebot sind keine Projekte', () => {
    expect(projektGruppe({ phase: 'anfrage' })).toBe('anfrage');
    expect(projektGruppe({ phase: 'angebot' })).toBe('anfrage');
    expect(projektGruppe({ phase: '' })).toBe('anfrage');
    expect(projektGruppe({ phase: null })).toBe('anfrage');
  });

  it('Auftrag ohne weitergestellte Phase zählt als Projekt im Vorlauf', () => {
    expect(projektGruppe({ phase: 'anfrage', istAuftrag: true })).toBe('vorlauf');
  });

  it('Beauftragt, Aufmaß, Planung: beauftragt, aber noch kein Gerüst', () => {
    for (const phase of VORLAUF_PHASEN) expect(projektGruppe({ phase })).toBe('vorlauf');
  });

  it('Aufbau bis Abbau: Gerüst steht', () => {
    for (const phase of GERUEST_PHASEN) expect(projektGruppe({ phase })).toBe('geruest_steht');
  });

  it('Abgeschlossen, abgerechnet oder Status completed: beendet', () => {
    for (const phase of BEENDET_PHASEN) expect(projektGruppe({ phase })).toBe('beendet');
    expect(projektGruppe({ phase: 'standzeit', status: 'completed' })).toBe('beendet');
  });

  it('Phasenname ist lesbar', () => {
    expect(phaseLabel('aufmass')).toBe('Aufmaß');
    expect(phaseLabel('')).toBe('Anfrage');
    expect(phaseLabel('irgendwas')).toBe('irgendwas');
  });

  it('Dashboard-Route und Dashboard-Seite benutzen die zentrale Regel', () => {
    const route = readFileSync(join(process.cwd(), 'app/api/dashboard/stats/route.ts'), 'utf8');
    expect(route).toContain("from '@/lib/projekt-phasen'");
    expect(route).toContain('vorlaufCount');
    expect(route).toContain('geruestStehtCount');
    expect(route).toMatch(/istAuftrag && istAnfragePhase\(p\.phase\) \? GRUPPE_LABEL\.vorlauf/);
    const seite = readFileSync(join(process.cwd(), 'app/dashboard/page.tsx'), 'utf8');
    expect(seite).toContain('label="Anfragen"');
    expect(seite).toContain('label="Projekte im Vorlauf"');
    expect(seite).toContain('label="Gerüst steht"');
    expect(seite).not.toContain('label="Aktive Projekte"');
  });
});
