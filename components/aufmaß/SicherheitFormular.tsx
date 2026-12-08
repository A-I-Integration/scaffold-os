'use client';

import SymbolIcon from '@/components/aufmaß/SymbolIcon';

// Eingabefelder von Schritt 4 (Ankerung, Untergrund, Umgebung, Schutz, Wind, Gefahren) – gemeinsam für den Assistenten und das Cockpit.
export const LEERES_FORM_S4 = {
  // Bestehend
  ankerung: 'fassade',
  ankerAbstand: '2.0',
  schutzdach: false,
  fangnetz: false,
  windzone: '2',
  gefahren: [] as string[],
  notiz: '',
  // Neu: Untergrund
  untergrund: 'beton',
  gefaelle: false,
  tragfaehigkeit: 'normal',
  unterkellert: false,
  lichtschaechte: false,
  lastverteilplatten: false,
  // Neu: Umgebung
  freileitungen: false,
  stromleitungen: false,
  baeume: false,
  nachbargrundstueck: false,
  oeffentlicherVerkehrsraum: false,
  halteverbot: false,
  sondernutzung: false,
  lagerflaeche: false,
  lkwZufahrt: true,
  kranErforderlich: false,
};
export type FormS4 = typeof LEERES_FORM_S4;

const gefahrenListe = ['Hochspannung', 'Bahnstrecke', 'Öffentlicher Weg', 'Nachbargrundstück', 'Glasfassade', 'Denkmalschutz'];

export default function SicherheitFormular({ form, setForm }: { form: FormS4; setForm: (f: FormS4) => void }) {
  function toggleGefahr(g: string) {
    setForm({ ...form, gefahren: form.gefahren.includes(g) ? form.gefahren.filter((x) => x !== g) : [...form.gefahren, g] });
  }
  return (
    <div className="space-y-6">
    {/* Ankerung */}
    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Ankerung</label>
      <div className="grid grid-cols-2 gap-3">
        {[
          { id: 'fassade', name: 'Fassadenanker', desc: 'Standard' },
          { id: 'duesen', name: 'Düsenanker', desc: 'Betonwand' },
          { id: 'dach', name: 'Dachanker', desc: 'Schrägdach' },
          { id: 'gewicht', name: 'Gewichtsanker', desc: 'Ohne Bohren' },
        ].map(a => (
          <button key={a.id} onClick={() => setForm({...form, ankerung: a.id})}
            className={`p-3 rounded-xl border text-left transition ${form.ankerung === a.id ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            <div className="font-semibold text-sm">{a.name}</div>
            <div className="text-xs opacity-70">{a.desc}</div>
          </button>
        ))}
      </div>
    </div>

    {/* Ankerabstand */}
    <div>
      <label className="block text-sm font-medium mb-2 text-[#424245]">Ankerabstand (m)</label>
      <select value={form.ankerAbstand} onChange={e => setForm({...form, ankerAbstand: e.target.value})}
        className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]">
        <option value="2.0">2,00 m</option>
        <option value="2.5">2,50 m</option>
        <option value="3.0">3,00 m</option>
        <option value="3.5">3,50 m</option>
      </select>
    </div>

    {/* Untergrund */}
    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Untergrund</label>
      <div className="grid grid-cols-2 gap-3 mb-3">
        {[
          { id: 'beton', name: 'Beton / Estrich' },
          { id: 'asphalt', name: 'Asphalt' },
          { id: 'pflaster', name: 'Pflaster' },
          { id: 'erdreich', name: 'Erdreich / Rasen' },
          { id: 'schotter', name: 'Schotter' },
          { id: 'kies', name: 'Kies' },
        ].map(u => (
          <button key={u.id} onClick={() => setForm({...form, untergrund: u.id})}
            className={`p-3 rounded-xl border text-sm transition ${form.untergrund === u.id ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            {u.name}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        {[
          { key: 'gefaelle', label: 'Gefälle vorhanden', icon: '📐' },
          { key: 'unterkellert', label: 'Unterkellerte Bereiche', icon: '🏠' },
          { key: 'lichtschaechte', label: 'Lichtschächte', icon: '💡' },
          { key: 'lastverteilplatten', label: 'Lastverteilplatten erforderlich', icon: '⬜' },
        ].map((item: any) => (
          <button key={item.key} onClick={() => setForm({...form, [item.key]: !(form as any)[item.key]})}
            className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${(form as any)[item.key] ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
            <SymbolIcon e={item.icon} />
            <span className="text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </div>
    </div>

    {/* Tragfähigkeit */}
    <div>
      <label className="block text-sm font-medium mb-2 text-[#424245]">Tragfähigkeit Untergrund</label>
      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 'hoch', name: 'Hoch', desc: 'Beton, Asphalt' },
          { id: 'normal', name: 'Normal', desc: 'Pflaster, Kies' },
          { id: 'gering', name: 'Gering', desc: 'Erdreich, Rasen' },
        ].map(t => (
          <button key={t.id} onClick={() => setForm({...form, tragfaehigkeit: t.id})}
            className={`p-3 rounded-xl border text-center transition ${form.tragfaehigkeit === t.id ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            <div className="font-semibold text-sm">{t.name}</div>
            <div className="text-xs opacity-70">{t.desc}</div>
          </button>
        ))}
      </div>
    </div>

    {/* Umgebung */}
    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Umgebung</label>
      <div className="grid grid-cols-1 gap-2">
        {[
          { key: 'freileitungen', label: 'Freileitungen in der Nähe', icon: '⚡' },
          { key: 'stromleitungen', label: 'Stromleitungen / Kabel', icon: '🔌' },
          { key: 'baeume', label: 'Bäume / Vegetation', icon: '🌳' },
          { key: 'nachbargrundstueck', label: 'Nachbargrundstück berühren', icon: '🏘️' },
          { key: 'oeffentlicherVerkehrsraum', label: 'Öffentlicher Verkehrsraum', icon: '🚶' },
          { key: 'halteverbot', label: 'Halteverbotszone nötig', icon: '🚫' },
          { key: 'sondernutzung', label: 'Sondernutzungserlaubnis erforderlich', icon: '📋' },
          { key: 'lagerflaeche', label: 'Lagerfläche vor Ort', icon: '📦' },
          { key: 'lkwZufahrt', label: 'LKW-Zufahrt möglich', icon: '🚛' },
          { key: 'kranErforderlich', label: 'Kran erforderlich', icon: '🏗️' },
        ].map((item: any) => (
          <button key={item.key} onClick={() => setForm({...form, [item.key]: !(form as any)[item.key]})}
            className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${(form as any)[item.key] ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
            <SymbolIcon e={item.icon} />
            <span className="text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </div>
    </div>

    {/* Schutzeinrichtungen */}
    <div className="space-y-3">
      <button onClick={() => setForm({...form, schutzdach: !form.schutzdach})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.schutzdach ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="☂️" />
        <div><div className="font-semibold text-sm">Schutzdach</div><div className="text-xs opacity-70">Für Fußgänger & Nachbarn</div></div>
      </button>
      <button onClick={() => setForm({...form, fangnetz: !form.fangnetz})}
        className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.fangnetz ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
        <SymbolIcon e="🕸️" />
        <div><div className="font-semibold text-sm">Fangnetz</div><div className="text-xs opacity-70">Sturzschutz für Material</div></div>
      </button>
    </div>

    {/* Windzone */}
    <div>
      <label className="block text-sm font-medium mb-2 text-[#424245]">Windlast-Zone (DIN 1055-4)</label>
      <div className="grid grid-cols-4 gap-3">
        {['1','2','3','4'].map(z => (
          <button key={z} onClick={() => setForm({...form, windzone: z})}
            className={`p-3 rounded-xl border text-center transition ${form.windzone === z ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
            Zone {z}
          </button>
        ))}
      </div>
    </div>

    {/* Gefahren */}
    <div>
      <label className="block text-sm font-medium mb-3 text-[#424245]">Besondere Gefahren / Hinweise</label>
      <div className="grid grid-cols-2 gap-3">
        {gefahrenListe.map(g => (
          <button key={g} onClick={() => toggleGefahr(g)}
            className={`p-3 rounded-xl border text-left transition ${form.gefahren.includes(g) ? 'bg-red-600/20 border-red-500 text-red-700' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
            {g}
          </button>
        ))}
      </div>
    </div>

    {/* Notiz */}
    <div>
      <label className="block text-sm font-medium mb-2 text-[#424245]">Zusätzliche Hinweise</label>
      <textarea value={form.notiz} onChange={e => setForm({...form, notiz: e.target.value})}
        className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f] h-24 resize-none"
        placeholder="z.B. Anlieferung nur Mo–Fr ab 7 Uhr..." />
    </div>
    </div>
  );
}
