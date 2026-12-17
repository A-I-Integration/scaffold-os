'use client'

import { useCallback, useEffect, useState } from 'react'
import MailAblegenDialog from '@/components/MailAblegenDialog'
import EmailVerlaufDialog, { type EmailVerlaufEintrag } from '@/components/EmailVerlaufDialog'
import { RICHTUNG_LABEL } from '@/lib/mail-ablegen'
import { gegenseiteAnzeige } from '@/lib/projekt-korrespondenz'

// ============================================================
// SCAFFOLD OS – Korrespondenz am Projekt / an der Anfrage (Cockpit)
// Alle Mails zu diesem Projekt an einer Stelle: aus der App gesendet und abgelegt (auch aus Outlook).
// Von der Anfrage bis zur Montage, in zeitlicher Reihenfolge. Zeigt dasselbe wie der E-Mail-Verlauf beim Auftrag.
// ============================================================

const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50'
const TYP: Record<string, string> = { angebot: 'Angebot', rechnung: 'Rechnung', mahnung: 'Mahnung', auftragsbestaetigung: 'Auftragsbestätigung' }

export default function ProjektKorrespondenz({ projectId, customerId, projekt }: { projectId: string; customerId?: string | null; projekt: { name?: unknown; adresse?: unknown } }) {
  const [mails, setMails] = useState<EmailVerlaufEintrag[]>([])
  const [offen, setOffen] = useState(false)
  const [ansicht, setAnsicht] = useState<EmailVerlaufEintrag | null>(null)
  const [fehler, setFehler] = useState('')
  const laden = useCallback(() => {
    fetch(`/api/email-log?project_id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j?.success) { setMails(j.emails || []); setFehler('') } else setFehler(j?.error || 'Die Korrespondenz konnte nicht geladen werden.')
    }).catch(() => setFehler('Die Korrespondenz konnte nicht geladen werden.'))
  }, [projectId])
  useEffect(() => { laden() }, [laden])

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2" data-testid="projekt-korrespondenz">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Korrespondenz</h2>
          <p className="text-xs text-slate-500">Alle Mails zu diesem Projekt an einer Stelle, von der Anfrage bis zur Montage. Mails aus Outlook legst du hier ab.</p>
        </div>
        <button type="button" className={knopf} onClick={() => setOffen(true)} data-testid="korrespondenz-ablegen">+ Mail ablegen</button>
      </div>
      {fehler && <p className="text-xs text-red-600">{fehler}</p>}
      {mails.length === 0 && !fehler && <p className="text-xs text-slate-500">Noch keine Mails zu diesem Projekt.</p>}
      {mails.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 overflow-hidden" data-testid="korrespondenz-liste">
          {mails.map((m) => (
            <li key={m.id} onClick={() => setAnsicht(m)} className="text-xs bg-white px-2.5 py-2 flex flex-wrap items-center gap-2 cursor-pointer hover:bg-slate-50" data-testid="korrespondenz-zeile">
              <span>{m.type === 'abgelegt' ? (RICHTUNG_LABEL[m.richtung || ''] || 'Abgelegt') : (TYP[m.type] || m.type)}</span>
              {m.attachment_path && <span title="Mit Anhang">📎</span>}
              <span className="font-medium text-slate-900">{gegenseiteAnzeige(m)}</span>
              <span className="text-slate-500 truncate flex-1 min-w-[120px]">{m.subject}</span>
              <span className="text-slate-500 whitespace-nowrap">{new Date(m.sent_at).toLocaleString('de-DE')}</span>
            </li>
          ))}
        </ul>
      )}
      {offen && <MailAblegenDialog projectId={projectId} customerId={customerId} kontext={{ projektName: String(projekt.name ?? ''), adresse: String(projekt.adresse ?? '') }} onClose={() => setOffen(false)} onGespeichert={laden} />}
      {ansicht && <EmailVerlaufDialog mail={ansicht} onClose={() => setAnsicht(null)} onResent={laden} onEntfernt={() => { setAnsicht(null); laden() }} />}
    </section>
  )
}
