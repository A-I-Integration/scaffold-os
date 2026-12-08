'use client';

import { Plus, Trash2, User } from 'lucide-react';
import { LEERER_KONTAKT, type KontaktEntwurf } from '@/lib/kunden-kontakte';

const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';

/** Beliebig viele weitere Ansprechpartner schon beim Anlegen eines Kunden erfassen (werden nach dem Speichern des Kunden angelegt). */
export default function KundenKontakteEntwurf({ liste, onChange }: { liste: KontaktEntwurf[]; onChange: (l: KontaktEntwurf[]) => void }) {
  const set = (i: number, feld: keyof KontaktEntwurf, v: string) => onChange(liste.map((k, j) => (j === i ? { ...k, [feld]: v } : k)));
  return (
    <div className="space-y-3" data-testid="kunde-kontakte-entwurf">
      <h3 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5"><User className="h-4 w-4 text-[#e8590c]" /> Weitere Ansprechpartner</h3>
      {liste.length === 0 && <p className="text-xs text-[#86868b]">Optional, z. B. Buchhaltung oder Bauleiter beim Kunden.</p>}
      {liste.map((k, i) => (
        <div key={i} className="bg-[#f5f5f7] rounded-xl p-3 space-y-2" data-testid="kunde-kontakt-zeile">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#424245]">Ansprechpartner {i + 1}</span>
            <button type="button" onClick={() => onChange(liste.filter((_, j) => j !== i))} className="flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" /> Entfernen</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="grid grid-cols-[7rem_1fr] gap-2">
              <select value={k.anrede} onChange={e => set(i, 'anrede', e.target.value)} className={inputCls}><option value="">Anrede</option><option value="Herr">Herr</option><option value="Frau">Frau</option></select>
              <input value={k.name} onChange={e => set(i, 'name', e.target.value)} placeholder="Name *" className={inputCls} data-testid="kontakt-name" />
            </div>
            <input value={k.bezeichnung} onChange={e => set(i, 'bezeichnung', e.target.value)} placeholder="Funktion, z. B. Buchhaltung" className={inputCls} />
            <input value={k.email} onChange={e => set(i, 'email', e.target.value)} placeholder="E-Mail" className={inputCls} data-testid="kontakt-email" />
            <input value={k.phone} onChange={e => set(i, 'phone', e.target.value)} placeholder="Telefon" className={inputCls} />
            <input value={k.mobil} onChange={e => set(i, 'mobil', e.target.value)} placeholder="Mobil" className={inputCls} />
            <input value={k.notiz} onChange={e => set(i, 'notiz', e.target.value)} placeholder="Notiz, z. B. nur vormittags erreichbar" className={inputCls} />
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...liste, LEERER_KONTAKT()])} className="flex items-center gap-1 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] text-white text-xs font-semibold px-3 py-2" data-testid="kontakt-hinzufuegen">
        <Plus className="h-3.5 w-3.5" /> Neuer Ansprechpartner
      </button>
    </div>
  );
}
