'use client';

import SymbolIcon from '@/components/aufmaß/SymbolIcon';
import { GERUEST_SYSTEME, CUSTOM_SYSTEM_ID, findeSystem } from '@/lib/calculations/geruest-systeme';
import { angeboteneKatalogSerien, findeKatalogSerie, katalogSerienHersteller } from '@/lib/data/katalog-serien';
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

export default function GeruestFormular({ form, setForm, abschnitte, abschnittTypAendern, geruestTypen }: {
  form: FormS3;
  setForm: (f: FormS3) => void;
  abschnitte: AbschnittS3[];
  abschnittTypAendern: (index: number, typ: string) => void;
  geruestTypen: Geruesttyp[];
}) {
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
      <p className="text-xs text-[#86868b] mb-3">Leer lassen = hersteller-neutral rechnen. Bei Auswahl werden Feldlänge & Bauteil-Bezeichnungen ans System angepasst.</p>
      <div className="grid grid-cols-1 gap-2">
        {GERUEST_SYSTEME.map(s => (
          <button
            key={s.id}
            onClick={() => setForm({
              ...form,
              system: form.system === s.id ? '' : s.id,
              customSystem: form.system === s.id ? form.customSystem : '',
              // Standard-Feldlänge des Systems vorschlagen
              feldlange: form.system === s.id ? form.feldlange : String(s.standardFeldlangeM),
            })}
            className={`p-3 rounded-xl border text-left transition flex items-center gap-3 ${
              form.system === s.id
                ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]'
                : 'bg-black/10 border-black/10 text-[#424245] hover:border-black/20'
            }`}
          >
            <SymbolIcon e={s.bauart === 'modul' ? '🧩' : '🖼️'} />
            <div className="flex-1">
              <div className="font-semibold text-sm">{s.hersteller} {s.systemName}</div>
              <div className="text-xs opacity-70">
                {s.bauart === 'modul' ? 'Modulsystem' : 'Rahmensystem'} · Raster {s.rasterHoeheM.toFixed(2).replace('.', ',')} m · Felder {s.feldlangenM.map(f => f.toFixed(2).replace('.', ',')).join(' / ')} m
              </div>
              <div className="text-xs opacity-60">{s.hinweis}</div>
            </div>
          </button>
        ))}
        <div className="p-3 rounded-xl border border-black/10 bg-black/5 space-y-2">
          <div className="text-sm font-semibold text-[#1d1d1f]">Weitere Serien aus dem Katalog</div>
          <p className="text-xs text-[#86868b]">Für Serien ohne fertige Systemdaten: Marke und Serie wählen. Die Feldlängen sind aus den Katalogartikeln abgeleitet (keine Herstellerangabe), Rahmenbreite und Höhenraster sind nicht hinterlegt – bitte beim Hersteller prüfen.</p>
          {katalogSerienHersteller().map((h) => (
            <div key={h}>
              <div className="text-xs font-medium text-[#424245] mb-1">{h}</div>
              <div className="flex flex-wrap gap-2">
                {angeboteneKatalogSerien().filter((s) => s.hersteller === h).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setForm({
                      ...form,
                      system: form.system === s.id ? '' : s.id,
                      customSystem: '',
                      feldlange: form.system === s.id ? form.feldlange : String(s.standardFeldlangeM),
                    })}
                    className={`px-3 py-1.5 rounded-lg border text-xs transition ${
                      form.system === s.id
                        ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold'
                        : 'bg-white border-black/10 text-[#424245] hover:border-black/20'
                    }`}
                  >
                    {s.name} · {s.bauart === 'modul' ? 'Modul' : 'Rahmen'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button
          onClick={() => setForm({ ...form, system: form.system === CUSTOM_SYSTEM_ID ? '' : CUSTOM_SYSTEM_ID })}
          className={`p-3 rounded-xl border text-left transition flex items-center gap-3 ${
            form.system === CUSTOM_SYSTEM_ID
              ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]'
              : 'bg-black/10 border-black/10 text-[#424245] hover:border-black/20'
          }`}
        >
          <SymbolIcon e="✏️" />
          <div className="flex-1">
            <div className="font-semibold text-sm">Eigenes System / anderer Hersteller</div>
            <div className="text-xs opacity-70">Namen frei eintragen – Feldlänge bleibt frei wählbar</div>
          </div>
        </button>
        {form.system === CUSTOM_SYSTEM_ID && (
          <input
            type="text"
            value={form.customSystem}
            onChange={(e) => setForm({ ...form, customSystem: e.target.value })}
            placeholder="z. B. Altrad, Betco, Gebrauchtes Misch-System …"
            className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]"
          />
        )}
      </div>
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
