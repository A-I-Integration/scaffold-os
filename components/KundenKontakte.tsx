'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, User } from 'lucide-react';
import { VORGANGSARTEN, VORGANGSART_LABEL, normalisiereZustaendigkeit, type Vorgangsart } from '@/lib/kunden-zustaendigkeit';

// ============================================================
// SCAFFOLD OS – Mehrere Kunden-Ansprechpartner (Phase 28)
// ============================================================

interface Kontakt { id: string; name: string; bezeichnung: string | null; email: string | null; phone: string | null; mobil?: string | null; anrede?: string | null; notiz?: string | null; is_primary: boolean; zustaendig_fuer?: string[] | null }

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';

export default function KundenKontakte({ customerId }: { customerId: string }) {
  const [kontakte, setKontakte] = useState<Kontakt[]>([]);
  const [loading, setLoading] = useState(true);
  const [neuOffen, setNeuOffen] = useState(false);
  const [form, setForm] = useState({ anrede: '', name: '', bezeichnung: '', email: '', phone: '', mobil: '', notiz: '' });
  const [formZust, setFormZust] = useState<Vorgangsart[]>([]);
  const [speichern, setSpeichern] = useState(false);
  // Zuständigkeit je Ansprechpartner (SQL phase-227): wird direkt gespeichert; ohne die SQL kommt die Meldung aus der API
  const [zustOffen, setZustOffen] = useState<string | null>(null);
  const [zustFehler, setZustFehler] = useState<string | null>(null);
  async function zustAendern(k: Kontakt, art: Vorgangsart) {
    const alt = normalisiereZustaendigkeit(k.zustaendig_fuer ?? []);
    const neu = alt.includes(art) ? alt.filter((a) => a !== art) : [...alt, art];
    setZustFehler(null);
    try {
      const res = await fetch('/api/kunden-kontakte', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: k.id, zustaendig_fuer: neu }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setKontakte((liste) => liste.map((x) => (x.id === k.id ? { ...x, zustaendig_fuer: normalisiereZustaendigkeit(neu) } : x)));
    } catch (e) { setZustFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'); }
  }

  const lade = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/kunden-kontakte?customer_id=${customerId}`);
      const json = await res.json();
      if (json.success) setKontakte(json.contacts || []);
    } catch { /* still */ }
    setLoading(false);
  }, [customerId]);
  useEffect(() => { lade(); }, [lade]);

  async function hinzufuegen() {
    if (!form.name.trim()) { alert('Bitte Name eingeben.'); return; }
    setSpeichern(true);
    try {
      const res = await fetch('/api/kunden-kontakte', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId, ...form, zustaendig_fuer: formZust }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      if (json.warnung) setZustFehler(json.warnung);
      setForm({ anrede: '', name: '', bezeichnung: '', email: '', phone: '', mobil: '', notiz: '' });
      setFormZust([]);
      setNeuOffen(false);
      lade();
    } catch (e: any) { alert('❌ ' + e.message); }
    setSpeichern(false);
  }

  async function loeschen(id: string) {
    if (!confirm('Ansprechpartner wirklich entfernen?')) return;
    try {
      const res = await fetch(`/api/kunden-kontakte?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      lade();
    } catch (e: any) { alert('❌ ' + e.message); }
  }

  return (
    <div className="bg-white rounded-xl border border-black/10 p-5 space-y-3">
      <h3 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5"><User className="h-4 w-4 text-[#e8590c]" /> Weitere Ansprechpartner</h3>
      {zustFehler && <p className="text-xs text-red-700" role="alert">{zustFehler}</p>}
      {loading ? <p className="text-xs text-[#86868b]">Lade…</p> : kontakte.length === 0 ? (
        <p className="text-xs text-[#86868b]">Noch keine weiteren Ansprechpartner (z. B. Buchhaltung, Bauleiter beim Kunden).</p>
      ) : (
        <ul className="divide-y divide-black/5">
          {kontakte.map(k => (
            <li key={k.id} className="py-2 flex items-center gap-2 text-sm">
              <div className="flex-1 min-w-0">
                <span className="font-medium text-[#1d1d1f]">{[k.anrede, k.name].filter(Boolean).join(' ')}</span>
                {k.bezeichnung && <span className="text-[#86868b]"> · {k.bezeichnung}</span>}
                <div className="text-xs text-[#86868b]">{[k.email, k.phone, k.mobil].filter(Boolean).join(' · ')}</div>
                {k.notiz && <div className="text-xs text-[#86868b] italic">{k.notiz}</div>}
                <div className="mt-1 flex flex-wrap items-center gap-1" data-testid="kontakt-zustaendigkeit">
                  {normalisiereZustaendigkeit(k.zustaendig_fuer ?? []).map((a) => <span key={a} className="rounded-full bg-[#e8590c]/10 px-2 py-0.5 text-[11px] font-medium text-[#9a3b06]">{VORGANGSART_LABEL[a]}</span>)}
                  <button type="button" onClick={() => setZustOffen(zustOffen === k.id ? null : k.id)} className="text-[11px] underline text-[#86868b]">{zustOffen === k.id ? 'fertig' : normalisiereZustaendigkeit(k.zustaendig_fuer ?? []).length ? 'Zuständigkeit ändern' : 'Zuständigkeit festlegen'}</button>
                </div>
                {zustOffen === k.id && (
                  <div className="mt-1 flex flex-wrap gap-1" data-testid="kontakt-zustaendigkeit-wahl">
                    {VORGANGSARTEN.map((a) => { const an = normalisiereZustaendigkeit(k.zustaendig_fuer ?? []).includes(a); return (
                      <button key={a} type="button" onClick={() => void zustAendern(k, a)} className={`rounded-full border px-2 py-0.5 text-[11px] ${an ? 'border-[#e8590c] bg-[#e8590c] text-white' : 'border-black/15 bg-white text-[#1d1d1f]'}`} aria-pressed={an}>{VORGANGSART_LABEL[a]}</button>
                    ); })}
                  </div>
                )}
              </div>
              <button onClick={() => loeschen(k.id)} className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/30 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}

      {!neuOffen ? (
        <button onClick={() => setNeuOffen(true)} className="flex items-center gap-1 text-xs text-[#e8590c] font-semibold hover:underline">
          <Plus className="h-3.5 w-3.5" /> Ansprechpartner hinzufügen
        </button>
      ) : (
        <div className="bg-[#f5f5f7] rounded-xl p-3 space-y-2">
          <div className="grid grid-cols-[7rem_1fr] gap-2">
            <select value={form.anrede} onChange={e => setForm({ ...form, anrede: e.target.value })} className={inputCls}><option value="">Anrede</option><option value="Herr">Herr</option><option value="Frau">Frau</option></select>
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Name *" className={inputCls} />
          </div>
          <input value={form.bezeichnung} onChange={e => setForm({ ...form, bezeichnung: e.target.value })} placeholder="Bezeichnung, z.B. Buchhaltung" className={inputCls} />
          <div className="grid grid-cols-2 gap-2">
            <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="E-Mail" className={inputCls} />
            <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Telefon" className={inputCls} />
            <input value={form.mobil} onChange={e => setForm({ ...form, mobil: e.target.value })} placeholder="Mobil" className={inputCls} />
          </div>
          <input value={form.notiz} onChange={e => setForm({ ...form, notiz: e.target.value })} placeholder="Notiz, z. B. nur vormittags erreichbar" className={inputCls} />
          <div>
            <p className="text-[11px] text-[#86868b] mb-1">Zuständig für (Vorschlag beim Erstellen)</p>
            <div className="flex flex-wrap gap-1" data-testid="neu-zustaendigkeit">
              {VORGANGSARTEN.map((a) => { const an = formZust.includes(a); return (
                <button key={a} type="button" onClick={() => setFormZust(an ? formZust.filter((x) => x !== a) : [...formZust, a])} className={`rounded-full border px-2 py-0.5 text-[11px] ${an ? 'border-[#e8590c] bg-[#e8590c] text-white' : 'border-black/15 bg-white text-[#1d1d1f]'}`} aria-pressed={an}>{VORGANGSART_LABEL[a]}</button>
              ); })}
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={hinzufuegen} disabled={speichern} className="px-3 py-1.5 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 text-white text-xs font-semibold">{speichern ? 'Speichert…' : 'Hinzufügen'}</button>
            <button onClick={() => setNeuOffen(false)} className="px-3 py-1.5 rounded-lg bg-black/5 hover:bg-black/10 text-xs">Abbrechen</button>
          </div>
        </div>
      )}
    </div>
  );
}
