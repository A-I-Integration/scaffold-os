'use client';

import { lieferMengenAusMaterialliste } from '@/lib/lieferung-mengen';

// Eingabefelder von Schritt 5 (Material und Termine) samt Vorschlägen aus den früheren Schritten – gemeinsam für den Assistenten und das Cockpit.
export const LEERES_FORM_S5 = {
  arbeitsbuehnen: '',
  rahmen: '',
  diagonale: '',
  spindeltreppe: '',
  gelander: '',
  anker: '',
  liefertermin: '',
  abholtermin: '',
};
export type FormS5 = typeof LEERES_FORM_S5;

const normDatum = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 10) : '');
const alsZahl = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };
export function mitVorschlaegen(s5: any, s1: any, s2: any, s4: any) {
  const form: any = { ...LEERES_FORM_S5, ...(s5 || {}) };
  if (!form.liefertermin) form.liefertermin = normDatum(s1?.projektbeginn);
  if (!form.abholtermin) form.abholtermin = normDatum(s1?.projektende);
  // 1) Mengen aus der KI-Materialliste (Schritt 4)
  const liste: any[] = s4?.kiResult?.materialList || s4?.ki_result?.materialList || [];
  // Rahmen/Bühnen/Diagonalen/Geländer werden über alle Zeilen addiert (gemischte
  // Feldlängen), "Anker" zählt nur Anker – Regeln siehe lib/lieferung-mengen.ts.
  const m = lieferMengenAusMaterialliste(liste);
  if (!form.arbeitsbuehnen) form.arbeitsbuehnen = m.arbeitsbuehnen;
  if (!form.rahmen) form.rahmen = m.rahmen;
  if (!form.diagonale) form.diagonale = m.diagonale;
  if (!form.spindeltreppe) form.spindeltreppe = m.spindeltreppe;
  if (!form.gelander) form.gelander = m.gelander;
  if (!form.anker) form.anker = m.anker;
  // 2) Fallback: Schätzung aus Schritt 2 (nur was die KI nicht lieferte)
  const L = alsZahl(s2?.laenge), H = alsZahl(s2?.hoehe);
  if (L > 0 && H > 0) {
    const felder = Math.ceil((L * H) / 3);
    if (!form.rahmen) form.rahmen = String(felder + 1);
    if (!form.diagonale) form.diagonale = String(Math.max(2, Math.ceil((felder * 2) / 3)));
    if (!form.gelander) form.gelander = String(felder + 1);
    if (!form.arbeitsbuehnen) form.arbeitsbuehnen = String(Math.max(1, Math.ceil(L / 3)));
    if (!form.spindeltreppe) form.spindeltreppe = String(Math.max(1, Math.ceil(L / 6)));
    if (!form.anker) form.anker = String(Math.ceil(felder / 2));
  }
  return form;
}

export default function MaterialFormular({ form, setForm }: { form: FormS5; setForm: (f: FormS5) => void }) {
  return (
    <div className="space-y-4">
    {[
      { key: 'arbeitsbuehnen', label: 'Arbeitsbühnen (Stk)', placeholder: 'z.B. 12' },
      { key: 'rahmen', label: 'Rahmen (Stk)', placeholder: 'z.B. 24' },
      { key: 'diagonale', label: 'Diagonalen (Stk)', placeholder: 'z.B. 16' },
      { key: 'spindeltreppe', label: 'Spindeltreppen (Stk)', placeholder: 'z.B. 2' },
      { key: 'gelander', label: 'Geländer (Stk)', placeholder: 'z.B. 8' },
      { key: 'anker', label: 'Anker / Verbindungen (Stk)', placeholder: 'z.B. 20' },
    ].map((field: any) => (
      <div key={field.key}>
        <label className="block text-sm font-medium mb-2 text-[#424245]">{field.label}</label>
        <input type="number" value={(form as any)[field.key]}
          onChange={e => setForm({...form, [field.key]: e.target.value})}
          className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]"
          placeholder={field.placeholder} />
      </div>
    ))}

    <div className="grid grid-cols-2 gap-4 pt-2">
      <div>
        <label className="block text-sm font-medium mb-2 text-[#424245]">Liefertermin</label>
        <input type="date" value={form.liefertermin}
          onChange={e => setForm({...form, liefertermin: e.target.value})}
          className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]" />
      </div>
      <div>
        <label className="block text-sm font-medium mb-2 text-[#424245]">Abholtermin</label>
        <input type="date" value={form.abholtermin}
          onChange={e => setForm({...form, abholtermin: e.target.value})}
          className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-2 text-[#1d1d1f]" />
      </div>
    </div>
    </div>
  );
}
