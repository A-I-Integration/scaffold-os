'use client'

import MeineDokumenteInhalt from '@/components/MeineDokumenteInhalt'
import { FileText } from 'lucide-react'

// SCAFFOLD OS – Meine Dokumente (eigene Seite, z. B. für Links aus Mails). Im Mitarbeiterbereich liegt derselbe Inhalt als Reiter unter „Meine Touren“.
export default function MeineDokumentePage() {
  return (
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <FileText className="h-8 w-8 text-[#e8590c]" />
          <div>
            <h1 className="text-2xl font-bold text-[#1d1d1f]">Meine Dokumente</h1>
            <p className="text-sm text-[#86868b]">Bescheinigungen, die das Büro für dich hinterlegt hat, zum Ansehen und Herunterladen.</p>
          </div>
        </div>
        <MeineDokumenteInhalt />
      </div>
    </div>
  )
}
