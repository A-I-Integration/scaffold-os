'use client';

// Gebäudeangaben des Aufmaßes (Schritt 2 ohne die Fassadenmaße): Balkone, Dach, Fassadenmaterial, Last- und Breitenklasse,
// Hindernisse und Umgebung am Gebäude. Unverändert aus Schritt 2 herausgelöst – Schritt 2 und das Aufmaß-Cockpit zeigen dasselbe Formular.
import SymbolIcon from '@/components/aufmaß/SymbolIcon';
import { vorschlagLastklasse, LASTKLASSEN, BREITENKLASSEN, breitenklasseText } from '@/lib/geruestklassen';

export interface BalkonEingabe { abschnitt: string; bezeichnung: string; breite: string; anzahl: string; auskragung: string; modus: 'durchlaufend' | 'ausgespart'; abzug: boolean }
export interface FormGebaeude {
  breite: string; traufhoehe: string;
  abschnitte: { bezeichnung: string; laenge: string; hoehe: string }[];
  balkone: BalkonEingabe[];
  dachform: string; dachueberstand: string; fassade: string;
  lastklasse: number; breitenklasse: string;
  garagen: boolean; fluchtwege: boolean; werbeanlagen: boolean; hauseingaenge: string; hindernisse: string[]; durchfahrt: boolean;
}
/** Felder, die dieses Formular bearbeitet (die Fassadenmaße und alles Übrige aus Schritt 2 bleiben unberührt) */
export const GEBAEUDE_FELDER = ['breite', 'traufhoehe', 'balkone', 'dachform', 'dachueberstand', 'fassade', 'lastklasse', 'breitenklasse', 'garagen', 'fluchtwege', 'werbeanlagen', 'hauseingaenge', 'hindernisse', 'durchfahrt'] as const;
export const LEERES_FORM_GEBAEUDE: FormGebaeude = { breite: '', traufhoehe: '', abschnitte: [], balkone: [], dachform: '', dachueberstand: '', fassade: '', lastklasse: 3, breitenklasse: '', garagen: false, fluchtwege: false, werbeanlagen: false, hauseingaenge: '', hindernisse: [], durchfahrt: false };

const hindernisListe = ['Erker', 'Balkon', 'Wintergarten', 'Kamin', 'Gaube', 'Markise'];
const dachformen = ['Satteldach', 'Flachdach', 'Pultdach', 'Walmdach', 'Mansarddach', 'Zeltdach'];
const fassaden = ['Klinker', 'WDVS', 'Beton', 'Naturstein', 'Glas', 'Holz', 'Putz', 'Denkmalschutz'];

export default function GebaeudeAngabenFormular<T extends FormGebaeude>({ form, setForm, gewerke, mitBreite }: {
  form: T; setForm: (f: T) => void;
  /** Gewerke aus Schritt 1 (für den Vorschlag der Lastklasse) */
  gewerke: string[];
  /** Gebäudebreite und Traufhöhe mit anzeigen (im Cockpit; in Schritt 2 stehen sie bei Länge und Höhe) */
  mitBreite?: boolean;
}) {
  return (
    <>
      {mitBreite && (
        <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div>
            <label className="block text-sm font-medium mb-2 text-[#424245]">Breite des Gebäudes (m)</label>
            <input type="number" value={form.breite} onChange={(e) => setForm({ ...form, breite: e.target.value })} className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]" placeholder="z.B. 8" data-testid="gebaeude-breite" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-[#424245]">Traufhöhe (m)</label>
            <input type="number" value={form.traufhoehe} onChange={(e) => setForm({ ...form, traufhoehe: e.target.value })} className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]" placeholder="z.B. 8.5" />
          </div>
        </div>
      )}
    {/* NEU: Balkone je Abschnitt */}
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <p className="text-sm font-medium text-[#424245]">
        Balkone an der Fassade? Hier erfassen, damit Material und Aufmaß-Fläche stimmen. Ein Eintrag gilt für
        Balkone gleicher Breite, die als Stapel über die ganze Abschnittshöhe angenommen werden.
      </p>
      {(form.balkone || []).map((b, idx) => {
        const set = (patch: Partial<typeof b>) => { const neu = [...form.balkone]; neu[idx] = { ...neu[idx], ...patch }; setForm({ ...form, balkone: neu }); };
        return (
          <div key={idx} className="rounded-xl border border-black/10 bg-white/60 p-3 space-y-2">
            <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
              <select value={b.abschnitt} onChange={(e) => set({ abschnitt: e.target.value })}
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]">
                <option value="0">Abschnitt 1 (Hauptfassade)</option>
                {(form.abschnitte || []).map((a, i) => (
                  <option key={i} value={String(i + 1)}>{a.bezeichnung || `Abschnitt ${i + 2}`}</option>
                ))}
              </select>
              <button type="button" onClick={() => setForm({ ...form, balkone: form.balkone.filter((_, i) => i !== idx) })}
                className="text-red-600 text-sm px-2">✕</button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" value={b.anzahl} onChange={(e) => set({ anzahl: e.target.value })} placeholder="Anzahl"
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
              <input type="number" value={b.breite} onChange={(e) => set({ breite: e.target.value })} placeholder="Breite m"
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
              <input type="number" value={b.auskragung} onChange={(e) => set({ auskragung: e.target.value })} placeholder="Auskragung m"
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
            </div>
            <select value={b.modus} onChange={(e) => set({ modus: e.target.value as 'durchlaufend' | 'ausgespart' })}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]">
              <option value="durchlaufend">Gerüst läuft davor durch (mit Konsolen)</option>
              <option value="ausgespart">Balkon wird ausgespart (kein Gerüstfeld davor)</option>
            </select>
            {b.modus === 'durchlaufend' ? (
              <label className="flex items-center gap-2 text-sm text-[#424245]">
                <input type="checkbox" checked={b.abzug} onChange={(e) => set({ abzug: e.target.checked })} />
                Balkonfläche im Aufmaß abziehen
              </label>
            ) : (
              <p className="text-xs text-[#86868b]">Ausgesparte Balkone werden im Aufmaß immer abgezogen.</p>
            )}
          </div>
        );
      })}
      <button type="button"
        onClick={() => setForm({ ...form, balkone: [...(form.balkone || []), { abschnitt: '0', bezeichnung: '', breite: '', anzahl: '1', auskragung: '', modus: 'durchlaufend', abzug: false }] })}
        className="text-sm text-[#e8590c] font-semibold hover:underline">
        + Balkon hinzufügen
      </button>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-3 text-[#424245]">Dachform</label>
      <div className="grid grid-cols-3 gap-3">
        {dachformen.map(d => (
          <button type="button" key={d} onClick={() => setForm({...form, dachform: d})}
            className={`p-3 rounded-xl border text-sm transition ${form.dachform === d ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            {d}
          </button>
        ))}
      </div>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-2 text-[#424245]">Dachüberstand (m)</label>
      <input type="number" value={form.dachueberstand}
        onChange={(e) => setForm({...form, dachueberstand: e.target.value})}
        className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
        placeholder="z.B. 0.5" />
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-3 text-[#424245]">Fassadenmaterial</label>
      <div className="grid grid-cols-2 gap-3">
        {fassaden.map(f => (
          <button type="button" key={f} onClick={() => setForm({...form, fassade: f})}
            className={`p-3 rounded-xl border text-sm transition ${form.fassade === f ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            {f}
          </button>
        ))}
      </div>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-1 text-[#424245]">Lastklasse (DIN EN 12811-1)</label>
      {(() => {
        const v = vorschlagLastklasse(gewerke);
        return v.grund && (form.lastklasse ?? 3) !== v.klasse ? (
          <p className="text-[11px] text-[#86868b] mb-2">
            Vorschlag für {v.grund}: Lastklasse {v.klasse}.{' '}
            <button type="button" onClick={() => setForm({ ...form, lastklasse: v.klasse })} className="text-[#e8590c] font-medium underline">LK {v.klasse} übernehmen</button>
          </p>
        ) : null;
      })()}
      <div className="grid grid-cols-3 gap-2">
        {LASTKLASSEN.map((l) => (
          <button key={l.klasse} type="button" onClick={() => setForm({ ...form, lastklasse: l.klasse })}
            className={`p-2 rounded-xl border text-sm transition ${(form.lastklasse ?? 3) === l.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            <div>LK {l.klasse}</div>
            <div className="text-[10px] text-[#86868b]">{l.q1KnM2.toLocaleString('de-DE')} kN/m²</div>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-[#86868b] mt-1">Du wählst die Lastklasse selbst. Der Vorschlag richtet sich nur nach dem Gewerk (Dacharbeiten meist LK 4, Putz/Fassade meist LK 3, Maler meist LK 2).</p>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-1 text-[#424245]">Breitenklasse (DIN EN 12811-1)</label>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {BREITENKLASSEN.map((b) => (
          <button key={b.klasse} type="button" onClick={() => setForm({ ...form, breitenklasse: form.breitenklasse === b.klasse ? '' : b.klasse })}
            className={`p-2 rounded-xl border text-sm transition ${form.breitenklasse === b.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            <div>{b.klasse}</div>
            <div className="text-[10px] text-[#86868b]">{breitenklasseText(b).replace(b.klasse + ' ', '')}</div>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-[#86868b] mt-1">Optional. Nochmal klicken hebt die Auswahl auf. Gilt für die Belagbreite der Arbeitsebene.</p>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-3 text-[#424245]">Hindernisse an der Fassade</label>
      <div className="grid grid-cols-2 gap-3">
        {hindernisListe.map(h => (
          <button type="button" key={h} onClick={() => setForm({ ...form, hindernisse: form.hindernisse.includes(h) ? form.hindernisse.filter((x) => x !== h) : [...form.hindernisse, h] })}
            className={`p-3 rounded-xl border text-left transition ${form.hindernisse.includes(h) ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            {h}
          </button>
        ))}
      </div>
    </div>

    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <button type="button" onClick={() => setForm({...form, garagen: !form.garagen})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.garagen ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🚗" />
        <div><div className="font-semibold text-sm">Garagen / Nebengebäude vorhanden</div></div>
      </button>

      <button type="button" onClick={() => setForm({...form, fluchtwege: !form.fluchtwege})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.fluchtwege ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🚪" />
        <div><div className="font-semibold text-sm">Fluchtwege beachten</div></div>
      </button>

      <button type="button" onClick={() => setForm({...form, werbeanlagen: !form.werbeanlagen})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.werbeanlagen ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="📢" />
        <div><div className="font-semibold text-sm">Werbeanlagen vorhanden</div><div className="text-xs opacity-70">Müssen berücksichtigt werden</div></div>
      </button>

      <button type="button" onClick={() => setForm({...form, durchfahrt: !form.durchfahrt})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.durchfahrt ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🛣️" />
        <div><div className="font-semibold text-sm">Durchfahrt / Eingang freizuhalten</div><div className="text-xs opacity-70">Gitterträger erforderlich</div></div>
      </button>
    </div>

    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <label className="block text-sm font-medium mb-2 text-[#424245]">Anzahl Hauseingänge</label>
      <input type="number" value={form.hauseingaenge}
        onChange={(e) => setForm({...form, hauseingaenge: e.target.value})}
        className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
        placeholder="z.B. 2" />
    </div>
    </>
  );
}
