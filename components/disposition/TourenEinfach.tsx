'use client';

// Einfache Tourenansicht für den Alltag: nur die Touren, die jetzt zählen, mit großen Karten.
// Alles Weitere (Neue Tour von Hand, Fahrer verknüpfen, Stunden, offene Baustellen) bleibt unter „Erweiterte Ansicht".

interface EinfachTour {
  id: string; name: string; status: string; planned_date: string; planned_start_time: string | null;
  vehicle: { name: string; license_plate?: string } | null;
  driver: { name: string } | null;
  stops: { id: string; address: string }[];
}

const tagISO = (t: EinfachTour) => String(t.planned_date ?? '').slice(0, 10)

function datumText(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function TourenEinfach({ tours, heute, onStatus, onErweitert, onAktualisieren }: {
  tours: EinfachTour[]
  heute: string
  onStatus: (tourId: string, status: string) => void
  onErweitert: () => void
  onAktualisieren: () => void
}) {
  const unterwegs = tours.filter((t) => t.status === 'in_progress')
  const kommende = tours
    .filter((t) => t.status === 'planned' && tagISO(t) >= heute)
    .sort((a, b) => (tagISO(a) + (a.planned_start_time ?? '')).localeCompare(tagISO(b) + (b.planned_start_time ?? '')))
  const aelter = tours.filter((t) => t.status === 'planned' && tagISO(t) < heute).length

  const karte = (t: EinfachTour) => {
    const stopps = (t.stops ?? []).map((s) => s.address).filter(Boolean)
    return (
      <div key={t.id} className="rounded-2xl border border-black/10 bg-[#f5f5f7] p-4 space-y-2" data-testid="dispo-tour-karte">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-base font-semibold">{datumText(tagISO(t))}{t.planned_start_time ? ` · ${t.planned_start_time.slice(0, 5)} Uhr` : ''}</div>
            <div className="text-sm text-[#424245]">{stopps.length ? stopps.slice(0, 3).join(' → ') : t.name}{stopps.length > 3 ? ` (+${stopps.length - 3})` : ''}</div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold text-white ${t.status === 'in_progress' ? 'bg-amber-600' : 'bg-blue-600'}`}>{t.status === 'in_progress' ? 'Unterwegs' : 'Geplant'}</span>
        </div>
        <div className="text-sm text-[#424245]">🚛 {t.vehicle?.name ?? '–'} · 👷 {t.driver?.name ?? '–'}</div>
        <div className="flex gap-2 pt-1">
          {t.status === 'planned' && (
            <>
              <button onClick={() => onStatus(t.id, 'in_progress')} className="bg-[#e8590c] hover:bg-[#d9480f] text-white rounded-xl px-4 py-2 text-sm font-medium">Starten</button>
              <button onClick={() => { if (window.confirm('Diese Tour wirklich absagen?')) onStatus(t.id, 'cancelled') }} className="border border-black/15 hover:bg-black/5 rounded-xl px-4 py-2 text-sm" data-testid="dispo-tour-absagen">Absagen</button>
            </>
          )}
          {t.status === 'in_progress' && (
            <button onClick={() => onStatus(t.id, 'completed')} className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl px-4 py-2 text-sm font-medium">Abschließen</button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-5" data-testid="dispo-touren-einfach">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Touren</h1>
          <p className="text-sm text-[#6e6e73]">Hier siehst du, was als Nächstes fährt.</p>
        </div>
        <button onClick={onAktualisieren} className="text-xs border rounded-lg px-3 py-1.5 bg-white hover:bg-[#f5f5f7]">Aktualisieren</button>
      </div>

      {unterwegs.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[#6e6e73] uppercase tracking-wide">Jetzt unterwegs</h2>
          {unterwegs.map(karte)}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[#6e6e73] uppercase tracking-wide">Als Nächstes</h2>
        {kommende.length === 0 && <p className="text-sm text-[#6e6e73]">Keine geplanten Touren.</p>}
        {kommende.map(karte)}
      </section>

      <div className="rounded-xl bg-[#f5f5f7] p-3 text-sm text-[#424245]">
        <b>Neue Tour:</b> Im Reiter <b>Plan</b> einen Einsatz mit Fahrzeug und Fahrer anlegen, dann im Reiter <b>Fahrten</b> auf „Tour für den Fahrer anlegen" klicken.
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-[#6e6e73]">
        {aelter > 0 && <span>{aelter} ältere geplante Touren sind nur in der erweiterten Ansicht sichtbar.</span>}
        <button onClick={onErweitert} className="underline underline-offset-2 hover:text-[#1d1d1f]" data-testid="dispo-touren-erweitert">Erweiterte Ansicht</button>
      </div>
    </div>
  )
}
