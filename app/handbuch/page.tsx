'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, BookOpen, ChevronRight } from 'lucide-react'
import { HANDBUCH_THEMEN } from '@/lib/handbuch'

// ============================================================
// SCAFFOLD OS – Handbuch: Themen zum Anklicken, je Thema Schritte mit Bildern.
// Thema steht in der Adresse (?thema=stunden), damit der Zurück-Knopf des Browsers funktioniert.
// ============================================================

export default function HandbuchPage() {
  const [offen, setOffen] = useState<string | null>(null)

  useEffect(() => {
    const lies = () => setOffen(new URLSearchParams(window.location.search).get('thema'))
    lies()
    window.addEventListener('popstate', lies)
    return () => window.removeEventListener('popstate', lies)
  }, [])

  function wechsle(id: string | null) {
    const url = id ? `/handbuch?thema=${encodeURIComponent(id)}` : '/handbuch'
    window.history.pushState(null, '', url)
    setOffen(id)
    window.scrollTo({ top: 0 })
  }

  const thema = HANDBUCH_THEMEN.find((t) => t.id === offen)

  return (
    <div className="min-h-screen bg-[#f5f5f7] p-4 md:p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-[#d9622b]" />
          <h1 className="text-xl font-bold text-[#1d1d1f]">Handbuch</h1>
        </div>

        {!thema && (
          <>
            <p className="mb-4 text-sm text-[#424245]">Tippe auf ein Thema. Dann siehst du Schritt für Schritt, wie es geht.</p>
            <ul className="space-y-2" data-testid="handbuch-liste">
              {HANDBUCH_THEMEN.map((t, i) => (
                <li key={t.id}>
                  <button type="button" onClick={() => wechsle(t.id)} data-testid={`handbuch-thema-${t.id}`}
                    className="flex w-full items-center gap-3 rounded-xl border border-black/5 bg-white p-4 text-left hover:border-[#d9622b]/40">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fbeee7] text-sm font-semibold text-[#d9622b]">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-[#1d1d1f]">{t.titel}</span>
                      <span className="block text-sm text-[#6e6e73]">{t.kurz}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[#86868b]" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {thema && (
          <article data-testid="handbuch-thema-offen">
            <button type="button" onClick={() => wechsle(null)} data-testid="handbuch-zurueck"
              className="mb-3 inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-sm">
              <ArrowLeft className="h-4 w-4" /> Alle Themen
            </button>
            <h2 className="mb-1 text-lg font-bold text-[#1d1d1f]">{thema.titel}</h2>
            <p className="mb-4 text-sm text-[#6e6e73]">{thema.kurz}</p>
            <ol className="mb-4 list-decimal space-y-2 rounded-xl border border-black/5 bg-white p-4 pl-9 text-[15px] leading-relaxed text-[#1d1d1f]">
              {thema.schritte.map((s, k) => <li key={k}>{s}</li>)}
            </ol>
            {thema.hinweis && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{thema.hinweis}</p>}
            {thema.bilder?.map((b) => (
              <figure key={b.datei} className="mb-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/handbuch/${b.datei}`} alt={b.alt} loading="lazy" className="w-full rounded-xl border border-black/10 bg-white" />
                <figcaption className="mt-1 text-xs text-[#6e6e73]">{b.text}</figcaption>
              </figure>
            ))}
            <button type="button" onClick={() => wechsle(null)} className="mt-2 inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-sm">
              <ArrowLeft className="h-4 w-4" /> Alle Themen
            </button>
          </article>
        )}
      </div>
    </div>
  )
}
