'use client';

import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import MailAbsender from '@/components/MailAbsender';
import PostfachEinstellungen from '@/components/PostfachEinstellungen';
import MicrosoftPostfach from '@/components/MicrosoftPostfach';

// ============================================================
// SCAFFOLD OS – "Meine E-Mail" (Menüpunkt in der Seitenleiste)
//
// Hier verbindet JEDER eingeloggte Nutzer sein eigenes Firmenpostfach.
// Die Verbindung gehört nur diesem Nutzer (email_accounts.employee_id).
// ============================================================

export default function MeineEmailPage() {
  // Reiter: Postfächer verbinden | Versand-Zuordnung (nur Admin und Disposition)
  const [reiter, setReiter] = useState<'postfaecher' | 'versand'>('postfaecher');
  const [buero, setBuero] = useState(false);
  useEffect(() => { fetch('/api/me', { cache: 'no-store' }).then((r) => r.json()).then((j) => setBuero(j?.role === 'admin' || j?.role === 'disponent')).catch(() => undefined); }, []);
  const tab = (an: boolean) => `rounded-lg px-4 py-2 text-sm font-semibold ${an ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;
  return (
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Mail className="h-8 w-8 text-[#e8590c]" />
          <div>
            <h1 className="text-2xl font-bold text-[#1d1d1f]">E-Mail</h1>
            <p className="text-sm text-[#86868b]">Dein Firmenpostfach – für Versand und Anzeige beim Kunden</p>
          </div>
        </div>
        {buero && (
          <div className="flex flex-wrap gap-2" role="tablist">
            <button type="button" role="tab" aria-selected={reiter === 'postfaecher'} className={tab(reiter === 'postfaecher')} onClick={() => setReiter('postfaecher')} data-testid="email-reiter-postfaecher">Postfächer</button>
            <button type="button" role="tab" aria-selected={reiter === 'versand'} className={tab(reiter === 'versand')} onClick={() => setReiter('versand')} data-testid="email-reiter-versand">Versand</button>
          </div>
        )}
        {reiter === 'versand' && buero ? <MailAbsender /> : <>
          <MicrosoftPostfach />
          <PostfachEinstellungen />
        </>}
      </div>
    </div>
  );
}
