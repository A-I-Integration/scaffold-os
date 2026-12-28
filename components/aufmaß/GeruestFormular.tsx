'use client';

import { useState } from 'react';
import SymbolIcon from '@/components/aufmaß/SymbolIcon';
import { CUSTOM_SYSTEM_ID, findeSystem } from '@/lib/calculations/geruest-systeme';
import { herstellerGruppen, herstellerSchluesselVonSystem } from '@/lib/calculations/geruest-hersteller';
import { findeKatalogSerie } from '@/lib/data/katalog-serien';
import type { Geruesttyp } from '@/lib/geruesttypen';

// Eingabefelder von Schritt 3 (Gerüsttyp, System, Feldlänge, Belag, Optionen, Boden) – gemeinsam für den Assistenten und das Cockpit.
export const LEERES_FORM_S3 = {
  geruesttyp: '',
  system: '',          // Gerüstsystem-ID aus geruest-systeme.ts ('' = hersteller-neutral, 'custom' = eigenes)
  customSystem: '',    // Freitext bei system === 'custom'
  feldlange: '3.0',
  belag: 'holz',
  gelander: true,
  diagonale: true,
  fahrbar: false,
  boden: 'beton',
};
export type FormS3 = typeof LEERES_FORM_S3;
export type AbschnittS3 = { bezeichnung: string; laenge: string; hoehe: string; geruesttyp?: string };

const belagTypen = [
  { id: 'holz', name: 'Holzbelag', desc: 'Standard, günstig' },
  { id: 'alu', name: 'Alu-Belag', desc: 'Leicht, korrosionsfrei' },
  { id: 'stahl', name: 'Stahlroste', desc: 'Schwere Last, LK 4-5' },
  { id: 'gitter', name: 'Gitterträger', desc: 'Durchfahrt möglich' },
];
const bodenTypen = [
  { id: 'beton', name: 'Beton / Estrich' },
  { id: 'asphalt', name: 'Asphalt' },
  { id: 'pflaster', name: 'Pflaster / Platten' },
  { id: 'rasen', name: 'Rasen / Erdreich' },
  { id: 'kies', name: 'Schotter / Kies' },
];

const HERSTELLER_GRUPPEN = herstellerGruppen();
const chipAktiv = 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold';
const chipInaktiv = 'bg-white border-black/10 text-[#424245] hover:border-black/20';
const komma = (n: number) => n.toFixed(2).replace('.', ',');

export default function GeruestFormular({ form, setForm, abschnitte, abschnittTypAendern, geruestTypen }: {
  form: FormS3;
  setForm: (f: FormS3) => void;
  abschnitte: AbschnittS3[];
  abschnittTypAendern: (index: number, typ: string) => void;
  geruestTypen: Geruesttyp[];
}) {
  // Hersteller, dessen Systeme gerade offen sind (solange noch kein System gewählt ist)
  const [herstellerWahl, setHerstellerWahl] = useState('');
  const aktiverHersteller = herstellerSchluesselVonSystem(form.system) ?? herstellerWahl;
  const gruppe = HERSTELLER_GRUPPEN.find((g) => g.schluessel === aktiverHersteller) ?? null;

  const herstellerAntippen = (schluessel: string) => {
    if (aktiverHersteller === schluessel) {
      // zweiter Tipp: Auswahl aufheben (zurück zu hersteller-neutral)
      setHerstellerWahl('');
      setForm({ ...form, system: '', customSystem: '' });
      return;
    }
    setHerstellerWahl(schluessel);
    // System eines anderen Herstellers bzw. "eigenes System" wird verlassen
    if (herstellerSchluesselVonSystem(form.system) !== schluessel) setForm({ ...form, system: '', customSystem: '' });
  };
  const systemAntippen = (id: string, schluessel: string) => {
    const s = findeSystem(id) ?? findeKatalogSerie(id);
    setHerstellerWahl(schluessel);
    setForm({
      ...form,
      system: form.system === id ? '' : id,
      customSystem: '',
      // Standard-Feldlänge des Systems vorschlagen
      feldlange: form.system === id || !s ? form.feldlange : String(s.standardFeldlangeM),
    });
  };
  const eigenesAntippen = () => {
    setHerstellerWahl('');
    setForm({ ...form, system: form.system === CUSTOM_SYSTEM_ID ? '' : CUSTOM_SYSTEM_ID });
  };

  const gewaehltesSystem = findeSystem(form.system);
  const gewaehlteSerie = findeKatalogSerie(form.system);
  const systemInfo = gewaehltesSystem
    ? {
        titel: `${gewaehltesSystem.hersteller} ${gewaehltesSystem.systemName}`,
        zeile: `${gewaehltesSystem.bauart === 'modul' ? 'Modulsystem' : 'Rahmensystem'} · Raster ${komma(gewaehltesSystem.rasterHoeheM)} m · Felder ${gewaehltesSystem.feldlangenM.map(komma).join(' / ')} m`,
        hinweis: gewaehltesSystem.hinweis,
      }
    : gewaehlteSerie
      ? {
          titel: `${gewaehlteSerie.hersteller} ${gewaehlteSerie.name} (Katalog)`,
          zeile: `${gewaehlteSerie.bauart === 'modul' ? 'Modulsystem' : 'Rahmensystem'} · Felder ${gewaehlteSerie.feldlangenM.map(komma).join(' / ')} m`,
          hinweis: gewaehlteSerie.hinweis,
        }
      : null;

  return (
    <div className="space-y-6">
    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Gerüsttyp *</label>
      <div className="grid grid-cols-1 gap-3">
        {geruestTypen.map(g => (
          <button
            key={g.id}
            onClick={() => setForm({...form, geruesttyp: g.id})}
            className={`p-4 rounded-xl border text-left transition flex items-center gap-4 ${
              form.geruesttyp === g.id
                ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]'
                : 'bg-black/10 border-black/10 text-[#424245] hover:border-black/20'
            }`}
          >
            <SymbolIcon e={g.icon} />
            <div>
              <div className="font-semibold">{g.name}</div>
              <div className="text-xs opacity-70">{g.desc}</div>
            </div>
          </button>
        ))}
      </div>
    </div>

    {/* NEU: Eigener Gerüsttyp je zusätzlichem Abschnitt (z.B.
        Fassadengerüst am Hauptgebäude, Dachgerüst am Anbau) – die
        Auswahl oben gilt für Abschnitt 1 (Hauptgebäude), zusätzliche
        Abschnitte aus Schritt 2 können hier individuell abweichen. */}
    {abschnitte.length > 0 && (
      <div>
        <label className="block text-sm font-medium mb-3 text-[#424245]">Gerüsttyp je zusätzlichem Abschnitt</label>
        <div className="space-y-2">
          {abschnitte.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-sm text-[#424245] w-40 truncate">{a.bezeichnung || `Abschnitt ${i + 2}`}</span>
              <select
                value={a.geruesttyp || ''}
                onChange={(e) => abschnittTypAendern(i, e.target.value)}
                className="flex-1 px-3 py-2 border rounded-xl text-sm"
              >
                <option value="">wie oben ({geruestTypen.find((g) => g.id === form.geruesttyp)?.name || 'Hauptauswahl'})</option>
                {geruestTypen.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#86868b] mt-1">Ohne eigene Auswahl gilt für diesen Abschnitt die Hauptauswahl oben.</p>
      </div>
    )}

    <div>
      <label className="block text-sm font-medium mb-1 text-[#424245]">Gerüstsystem / Hersteller (optional)</label>
      <p className="text-xs text-[#86868b] mb-3">Leer lassen = hersteller-neutral rechnen. Erst den Hersteller wählen, dann sein System. Feldlänge und Bauteil-Bezeichnungen passen sich dem System an. Nochmal antippen hebt die Auswahl auf.</p>
      <div className="flex flex-wrap gap-2">
        {HERSTELLER_GRUPPEN.map((g) => (
          <button
            key={g.schluessel}
            type="button"
            onClick={() => herstellerAntippen(g.schluessel)}
            className={`px-3 py-1.5 rounded-lg border text-sm transition ${
              aktiverHersteller === g.schluessel ? chipAktiv : chipInaktiv
            }`}
          >
            {g.name}
          </button>
        ))}
        <button
          type="button"
          onClick={eigenesAntippen}
          className={`px-3 py-1.5 rounded-lg border text-sm transition ${
            form.system === CUSTOM_SYSTEM_ID ? chipAktiv : chipInaktiv
          }`}
        >
          Eigenes System / anderer Hersteller
        </button>
      </div>

      {gruppe && (
        <div className="mt-3">
          <div className="text-xs font-medium text-[#424245] mb-1">Systeme von {gruppe.name}</div>
          <div className="flex flex-wrap gap-2">
            {gruppe.systeme.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => systemAntippen(s.id, gruppe.schluessel)}
                className={`px-3 py-1.5 rounded-lg border text-sm transition ${
                  form.system === s.id ? chipAktiv : chipInaktiv
                }`}
              >
                {s.name} <span className="font-normal opacity-70">· {s.bauart === 'modul' ? 'Modul' : 'Rahmen'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {systemInfo && (
        <div className="mt-3 p-3 rounded-xl border border-black/10 bg-black/5 text-xs text-[#424245] space-y-0.5">
          <div className="font-semibold text-sm text-[#1d1d1f]">{systemInfo.titel}</div>
          <div>{systemInfo.zeile}</div>
          <div className="opacity-70">{systemInfo.hinweis}</div>
        </div>
      )}

      {form.system === CUSTOM_SYSTEM_ID && (
        <input
          type="text"
          value={form.customSystem}
          onChange={(e) => setForm({ ...form, customSystem: e.target.value })}
          placeholder="z. B. Altrad, Betco, Gebrauchtes Misch-System …"
          className="mt-3 w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]"
        />
      )}
    </div>

    <div>
      <label className="block text-sm font-medium mb-2 text-[#424245]">Standard-Feldlänge (m)</label>
      <select
        value={form.feldlange}
        onChange={(e) => setForm({...form, feldlange: e.target.value})}
        className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]"
      >
        {(() => {
          const sys = findeSystem(form.system);
          const serie = findeKatalogSerie(form.system);
          const basis = sys ? sys.feldlangenM : serie ? serie.feldlangenM : [2.0, 2.5, 3.0, 3.5];
          const werte = [...new Set([...basis.map(String), form.feldlange])].sort((a, b) => parseFloat(a) - parseFloat(b));
          return werte.map((w) => {
            const n = parseFloat(w);
            const std = (sys && n === sys.standardFeldlangeM) || (serie && n === serie.standardFeldlangeM);
            return (
              <option key={w} value={w}>
                {n.toFixed(2).replace('.', ',')} m{std ? (sys ? ' (System-Standard)' : ' (Katalog-Standard)') : !sys && !serie && n === 3.0 ? ' (Standard)' : ''}
              </option>
            );
          });
        })()}
      </select>
    </div>

    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Belagtyp</label>
      <div className="grid grid-cols-2 gap-3">
        {belagTypen.map(b => (
          <button
            key={b.id}
            onClick={() => setForm({...form, belag: b.id})}
            className={`p-3 rounded-xl border text-left transition ${
              form.belag === b.id
                ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]'
                : 'bg-black/10 border-black/10 text-[#424245]'
            }`}
          >
            <div className="font-semibold text-sm">{b.name}</div>
            <div className="text-xs opacity-70">{b.desc}</div>
          </button>
        ))}
      </div>
    </div>

    <div className="space-y-3">
      <button onClick={() => setForm({...form, gelander: !form.gelander})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.gelander ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🛡️" />
        <div><div className="font-semibold text-sm">Geländer & Brüstung</div><div className="text-xs opacity-70">DIN EN 12811-1 vorgeschrieben</div></div>
      </button>
      <button onClick={() => setForm({...form, diagonale: !form.diagonale})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.diagonale ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="📐" />
        <div><div className="font-semibold text-sm">Diagonale Aussteifung</div><div className="text-xs opacity-70">Empfohlen ab 6 m Höhe</div></div>
      </button>
      <button onClick={() => setForm({...form, fahrbar: !form.fahrbar})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.fahrbar ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🛞" />
        <div><div className="font-semibold text-sm">Fahrbar / Rollbar</div><div className="text-xs opacity-70">Rollen unter den Standardfüßen</div></div>
      </button>
    </div>

    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Bodenverhältnisse</label>
      <div className="grid grid-cols-2 gap-3">
        {bodenTypen.map(b => (
          <button key={b.id} onClick={() => setForm({...form, boden: b.id})}
            className={`p-3 rounded-xl border text-left transition ${form.boden === b.id ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
            {b.name}
          </button>
        ))}
      </div>
    </div>
    </div>
  );
}
