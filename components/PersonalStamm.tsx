'use client';

import { useCallback, useEffect, useState } from 'react';
import { AUSWEISARTEN, BESCHAEFTIGUNGSARTEN, KONFESSIONEN, KOSTENSTELLEN } from '@/lib/personalstamm';
import { faelligkeit, faelligkeitText } from '@/lib/personal-dokumente';
import { addEmployeeSkill, deleteSkill } from '@/lib/actions/employees';
import { FUEHRERSCHEIN_KLASSEN } from '@/lib/touren/fuehrerschein';
import PersonalDokumente from '@/components/PersonalDokumente';

// ============================================================
// SCAFFOLD OS – Reiter „Mitarbeiter“ (Personalstamm)
// Alle Angaben, die für Lohn und Finanzamt gebraucht werden. Nur für den Chef (die Route prüft das).
// ============================================================

interface MaListe { id: string; first_name: string; last_name: string; status: string; fuehrerschein_klassen: string[] | null; license_expires: string | null }
type Form = Record<string, string> & { fuehrerschein_klassen_liste?: never };

const FELDER = ['land', 'ausweisart', 'ausweis_gueltig_bis', 'reisepass_gueltig_bis', 'geburtsname', 'geburtsdatum', 'geburtsort', 'staatsangehoerigkeit', 'strasse', 'plz', 'ort', 'telefon_privat', 'notfall_name', 'notfall_telefon', 'sv_nummer', 'steuer_id', 'steuerklasse', 'kinderfreibetraege', 'konfession', 'krankenkasse', 'iban', 'bic', 'eintrittsdatum', 'austrittsdatum', 'beschaeftigungsart', 'taetigkeit', 'kostenstelle', 'notiz'] as const;
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:border-[#e8590c] focus:outline-none';
const leereForm = (): Form => Object.fromEntries([['first_name', ''], ['last_name', ''], ['phone', ''], ['role', 'monteur'], ['status', 'active'], ['weekly_hours', ''], ['zeitkonto_ab', ''], ['personalnummer', ''], ['befaehigte_person', ''], ['license_expires', ''], ['fahrerkarte_gueltig_bis', ''], ['fahrerkarte_nummer', ''], ['fuehrerschein_module_gueltig_bis', ''], ...FELDER.map(f => [f, ''])]) as Form;

export default function PersonalStamm({ festerMitarbeiter }: { festerMitarbeiter?: string } = {}) {
  const [liste, setListe] = useState<MaListe[]>([]);
  const [auswahl, setAuswahl] = useState<string>(festerMitarbeiter || ''); // '' = nichts, 'neu' = neuer Mitarbeiter; in der Mitarbeiterakte steht der Mitarbeiter fest
  useEffect(() => { if (festerMitarbeiter) setAuswahl(festerMitarbeiter); }, [festerMitarbeiter]);
  const [form, setForm] = useState<Form>(leereForm());
  const [klassen, setKlassen] = useState<string[]>([]);
  const [skills, setSkills] = useState<{ id: string; skill_name: string; level: string }[]>([]);
  const [neuerSkill, setNeuerSkill] = useState('');
  const [skillLevel, setSkillLevel] = useState('basic');
  const [verboten, setVerboten] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  const ladeListe = useCallback(async () => {
    const res = await fetch('/api/mitarbeiter-stamm', { cache: 'no-store' });
    if (res.status === 403) { setVerboten(true); return; }
    const j = await res.json().catch(() => ({}));
    if (j.success) setListe(j.mitarbeiter || []);
    else setMeldung({ ok: false, text: j.error || 'Mitarbeiter konnten nicht geladen werden.' });
  }, []);
  useEffect(() => { ladeListe(); }, [ladeListe]);

  useEffect(() => {
    setMeldung(null);
    if (!auswahl) return;
    if (auswahl === 'neu') { setForm(leereForm()); setKlassen([]); setSkills([]); return; }
    (async () => {
      const res = await fetch(`/api/mitarbeiter-stamm?employee_id=${auswahl}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Laden fehlgeschlagen' }); return; }
      const m = j.mitarbeiter, p = j.personal || {};
      const f = leereForm();
      f.first_name = m.first_name || ''; f.last_name = m.last_name || ''; f.phone = m.phone || '';
      f.role = m.role || 'monteur'; f.status = m.status || 'active';
      f.weekly_hours = m.weekly_hours != null ? String(m.weekly_hours) : ''; f.license_expires = m.license_expires || ''; f.fahrerkarte_gueltig_bis = m.fahrerkarte_gueltig_bis || ''; f.fahrerkarte_nummer = m.fahrerkarte_nummer || ''; f.fuehrerschein_module_gueltig_bis = m.fuehrerschein_module_gueltig_bis || ''; f.zeitkonto_ab = m.zeitkonto_ab || ''; f.personalnummer = m.personalnummer || ''; f.befaehigte_person = m.befaehigte_person ? 'ja' : '';
      for (const k of FELDER) f[k] = p[k] != null ? String(p[k]) : '';
      setSkills(j.skills || []);
      setForm(f); setKlassen(Array.isArray(m.fuehrerschein_klassen) ? m.fuehrerschein_klassen : []);
    })();
  }, [auswahl]);

  const set = (k: string) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));
  const feld = (k: string, label: string, opt: { type?: string; ph?: string; testid?: string } = {}) => (
    <div>
      <label className="block text-xs text-[#86868b] mb-1">{label}</label>
      <input type={opt.type || 'text'} value={form[k] ?? ''} onChange={set(k)} placeholder={opt.ph} className={inputCls} data-testid={opt.testid || `stamm-${k}`} />
    </div>
  );

  async function speichern() {
    setLaeuft(true); setMeldung(null);
    try {
      const body = { ...form, employee_id: auswahl === 'neu' ? undefined : auswahl, fuehrerschein_klassen: klassen, license_expires: form.license_expires || null, fahrerkarte_gueltig_bis: form.fahrerkarte_gueltig_bis || null, fahrerkarte_nummer: form.fahrerkarte_nummer || null, fuehrerschein_module_gueltig_bis: form.fuehrerschein_module_gueltig_bis || null };
      const res = await fetch('/api/mitarbeiter-stamm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return; }
      await ladeListe();
      if (auswahl === 'neu') setAuswahl(j.employee_id);
      setMeldung({ ok: true, text: 'Mitarbeiter gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' }); }
    finally { setLaeuft(false); }
  }

  if (verboten) {
    return <section data-testid="stamm-gesperrt" className="bg-white border border-black/5 rounded-2xl p-5 text-sm text-[#86868b]">Der Personalstamm enthält Sozialversicherungs-, Steuer- und Bankdaten und ist nur für den Chef sichtbar.</section>;
  }

  const sek = (titel: string, kinder: React.ReactNode, testid?: string) => (
    <fieldset className="space-y-3" data-testid={testid}>
      <legend className="text-sm font-semibold text-[#424245] mb-1">{titel}</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">{kinder}</div>
    </fieldset>
  );

  return (
    <div className="space-y-6" data-testid="personal-stamm">
      {!festerMitarbeiter && (
      <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-3">
        <h2 className="text-lg font-semibold">👤 Mitarbeiter</h2>
        <div className="flex flex-wrap gap-2">
          <select value={auswahl} onChange={e => setAuswahl(e.target.value)} className={inputCls + ' md:max-w-sm'} data-testid="stamm-auswahl">
            <option value="">– Mitarbeiter wählen –</option>
            <option value="neu">＋ Neuen Mitarbeiter anlegen</option>
            {liste.map(m => <option key={m.id} value={m.id}>{m.last_name}, {m.first_name}{m.status !== 'active' ? ' (inaktiv)' : ''}</option>)}
          </select>
        </div>
      </section>
      )}

      {auswahl && (
        <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-6" data-testid="stamm-formular">
          {sek('Person', <>
            {feld('first_name', 'Vorname *', { testid: 'stamm-vorname' })}{feld('last_name', 'Nachname *', { testid: 'stamm-nachname' })}{feld('geburtsname', 'Geburtsname')}
            {feld('geburtsdatum', 'Geburtsdatum', { type: 'date' })}{feld('geburtsort', 'Geburtsort')}{feld('staatsangehoerigkeit', 'Staatsangehörigkeit')}
          </>)}
          <fieldset className="space-y-3" data-testid="stamm-ausweis">
            <legend className="text-sm font-semibold text-[#424245] mb-1">Ausweisdokument und Pass</legend>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#86868b] mb-1">Ausweisdokument</label>
                <select value={form.ausweisart} onChange={set('ausweisart')} className={inputCls} data-testid="stamm-ausweisart">
                  <option value="">–</option>{AUSWEISARTEN.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </div>
              <div>{feld('ausweis_gueltig_bis', 'Ausweisdokument gültig bis', { type: 'date' })}
                {form.ausweis_gueltig_bis && <p className="text-xs mt-1" data-testid="stamm-ausweis-status">{faelligkeitText(form.ausweis_gueltig_bis, new Date().toLocaleDateString('sv-SE'))}</p>}</div>
              <div>{feld('reisepass_gueltig_bis', 'Reisepass gültig bis', { type: 'date' })}
                {form.reisepass_gueltig_bis && <p className="text-xs mt-1">{faelligkeitText(form.reisepass_gueltig_bis, new Date().toLocaleDateString('sv-SE'))}</p>}</div>
            </div>
            <p className="text-xs text-[#86868b]">Einen Monat vor Ablauf kommt eine Erinnerung per E-Mail an die Firmenadresse aus den Einstellungen und der Eintrag erscheint im Reiter „Dokumente“ unter „Bald fällig“.</p>
          </fieldset>
          {sek('Adresse und Kontakt', <>
            {feld('strasse', 'Straße und Hausnummer')}{feld('plz', 'PLZ')}{feld('ort', 'Ort')}{feld('land', 'Land', { ph: 'z. B. Deutschland' })}
            {feld('phone', 'Telefon (Arbeit/Mobil)', { testid: 'stamm-telefon' })}{feld('telefon_privat', 'Telefon privat')}<span />
            {feld('notfall_name', 'Notfallkontakt: Name')}{feld('notfall_telefon', 'Notfallkontakt: Telefon')}
          </>)}
          {sek('Lohn, Steuer und Sozialversicherung', <>
            {feld('sv_nummer', 'Sozialversicherungsnummer', { ph: '12 010190 A 123' })}
            {feld('steuer_id', 'Steuer-ID (11 Ziffern)', { ph: 'Steuer-Identifikationsnummer' })}
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Steuerklasse</label>
              <select value={form.steuerklasse} onChange={set('steuerklasse')} className={inputCls} data-testid="stamm-steuerklasse">
                <option value="">–</option>{[1, 2, 3, 4, 5, 6].map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            {feld('kinderfreibetraege', 'Kinderfreibeträge', { ph: 'z. B. 0 oder 1,5' })}
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Religion / Konfession (Kirchensteuer)</label>
              <select value={form.konfession} onChange={set('konfession')} className={inputCls} data-testid="stamm-konfession">
                <option value="">–</option>{KONFESSIONEN.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </div>
            {feld('krankenkasse', 'Krankenkasse')}
            {feld('iban', 'IBAN (Lohnüberweisung)')}{feld('bic', 'BIC')}<span />
          </>)}
          {sek('Beschäftigung', <>
            {feld('personalnummer', 'Personalnummer (für den DATEV-Lohn-Export)', { ph: 'z. B. 1001' })}
            {feld('eintrittsdatum', 'Eintritt', { type: 'date' })}{feld('austrittsdatum', 'Austritt', { type: 'date' })}
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Beschäftigungsart</label>
              <select value={form.beschaeftigungsart} onChange={set('beschaeftigungsart')} className={inputCls}>
                <option value="">–</option>{BESCHAEFTIGUNGSARTEN.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Kostenstelle</label>
              <select value={form.kostenstelle} onChange={set('kostenstelle')} className={inputCls} data-testid="stamm-kostenstelle">
                <option value="">–</option>{KOSTENSTELLEN.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Rolle im Einsatz</label>
              <select value={form.role} onChange={set('role')} className={inputCls} data-testid="stamm-rolle">
                <option value="monteur">Monteur</option><option value="fahrer">Fahrer</option><option value="teamleiter">Teamleiter</option><option value="bauleiter">Bauleiter</option><option value="helfer">Helfer</option><option value="lagerist">Lagerist</option><option value="buero">Büro / kaufm. Angestellte</option><option value="geschaeftsfuehrer">Geschäftsführer (angestellt)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Status</label>
              <select value={form.status} onChange={set('status')} className={inputCls} data-testid="stamm-status">
                <option value="active">Aktiv</option><option value="inactive">Inaktiv</option><option value="on_leave">Abwesend</option>
              </select>
            </div>
            {feld('taetigkeit', 'Tätigkeit / Funktion', { ph: 'z. B. Gerüstbauer, Vorarbeiter' })}{feld('weekly_hours', 'Wochenstunden (vertraglich)', { ph: '40' })}{feld('zeitkonto_ab', 'Arbeitszeitkonto ab (leer = kein Konto, keine Plus/Minusstunden)', { type: 'date' })}
            <label className="flex items-center gap-2 text-sm text-[#1d1d1f]" data-testid="stamm-befaehigte-person"><input type="checkbox" checked={form.befaehigte_person === 'ja'} onChange={(e) => set('befaehigte_person')({ target: { value: e.target.checked ? 'ja' : '' } })} /> Befähigte Person (darf Gerüste freigeben)</label>
          </>)}
          <fieldset className="space-y-3" data-testid="stamm-fuehrerschein">
            <legend className="text-sm font-semibold text-[#424245] mb-1">Führerschein, LKW-Module und Fahrerkarte</legend>
            <div className="flex flex-wrap gap-3 items-end">
              {FUEHRERSCHEIN_KLASSEN.map(k => (
                <label key={k} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={klassen.includes(k)} onChange={e => setKlassen(e.target.checked ? [...klassen, k] : klassen.filter(x => x !== k))} data-testid={`stamm-klasse-${k}`} /> {k}
                </label>
              ))}
              <div className="w-44">{feld('license_expires', 'Führerschein „gültig bis“', { type: 'date' })}</div>
              <div className="w-56" data-testid="stamm-module-gueltig">{feld('fuehrerschein_module_gueltig_bis', 'LKW-Module (Code 95) „gültig bis“', { type: 'date' })}</div>
              <div className="w-44">{feld('fahrerkarte_gueltig_bis', 'Fahrerkarte „gültig bis“', { type: 'date' })}</div>
              <div className="w-56">{feld('fahrerkarte_nummer', 'Fahrerkarte Kartennummer', { ph: 'z. B. D 1234567890123456' })}</div>
            </div>
            <p className="text-xs text-[#86868b]">Führerschein „gültig bis“ ist das Datum des Führerscheins selbst. Die LKW-Module (alle 5 Jahre) haben ein eigenes Datum, beide lösen getrennt eine Erinnerung aus. Kranschein, Staplerschein und weitere Bescheinigungen mit Ablaufdatum bitte im Reiter „Dokumente“ eintragen.</p>
            {auswahl !== 'neu' && (
              <div className="space-y-1" data-testid="stamm-fuehrerschein-fotos">
                <p className="text-sm font-semibold text-[#424245]">Fotos von Führerschein und Fahrerkarte</p>
                <p className="text-xs text-[#86868b]">Foto oder Scan einfach auf das gestrichelte Feld ziehen. Bezeichnung z. B. „Fahrerkarte (Foto)“, Kategorie „Führer- und Kranscheine“. Das Ablaufdatum der Fahrerkarte steht oben, hier bei „Gültig bis“ bitte nichts eintragen (sonst gibt es zwei Erinnerungen).</p>
                <PersonalDokumente key={`fs${auswahl}`} employees={liste as never} festerMitarbeiter={auswahl} nurKategorien={['fuehrerschein']} />
              </div>
            )}
          </fieldset>
          {auswahl !== 'neu' && (
            <fieldset className="space-y-2" data-testid="stamm-qualifikationen">
              <legend className="text-sm font-semibold text-[#424245] mb-1">Qualifikationen für die Einsatzplanung</legend>
              <div className="flex flex-wrap gap-2">
                {skills.length === 0 && <span className="text-xs text-[#86868b]">Noch keine eingetragen.</span>}
                {skills.map(sk => (
                  <span key={sk.id} className="px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded-full">
                    {sk.skill_name} ({sk.level}) <button type="button" aria-label="Qualifikation entfernen" onClick={async () => { const r = await deleteSkill(sk.id); if (r.success) setSkills(skills.filter(x => x.id !== sk.id)); else setMeldung({ ok: false, text: r.error || 'Entfernen fehlgeschlagen' }); }}>✕</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 max-w-md">
                <input value={neuerSkill} onChange={e => setNeuerSkill(e.target.value)} placeholder="z. B. Absturzsicherung" className={inputCls} data-testid="stamm-skill-name" />
                <select value={skillLevel} onChange={e => setSkillLevel(e.target.value)} className={inputCls + ' w-28'}><option value="basic">Basic</option><option value="advanced">Fortgeschritten</option><option value="expert">Experte</option></select>
                <button type="button" data-testid="stamm-skill-add" className="rounded-lg bg-black/10 hover:bg-black/15 px-3 text-sm" onClick={async () => {
                  if (!neuerSkill.trim()) return;
                  const fd = new FormData(); fd.set('skill_name', neuerSkill.trim()); fd.set('level', skillLevel);
                  const r = await addEmployeeSkill(auswahl, fd);
                  if (!r.success) { setMeldung({ ok: false, text: r.error || 'Speichern fehlgeschlagen' }); return; }
                  setNeuerSkill('');
                  const res = await fetch(`/api/mitarbeiter-stamm?employee_id=${auswahl}`, { cache: 'no-store' }); const j = await res.json().catch(() => ({}));
                  if (j.success) setSkills(j.skills || []);
                }}>＋</button>
              </div>
            </fieldset>
          )}
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Notiz</label>
            <textarea value={form.notiz} onChange={set('notiz')} rows={2} className={inputCls} />
          </div>
          <div className="flex items-center gap-3">
            <button onClick={speichern} disabled={laeuft} data-testid="stamm-speichern" className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white disabled:opacity-50 px-5 py-2.5 font-semibold transition">
              {laeuft ? '⏳ Speichere…' : 'Speichern'}
            </button>
            {meldung && <span data-testid="stamm-meldung" className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</span>}
          </div>
        </section>
      )}
      {!auswahl && meldung && <div className="text-sm text-red-700">{meldung.text}</div>}
    </div>
  );
}
