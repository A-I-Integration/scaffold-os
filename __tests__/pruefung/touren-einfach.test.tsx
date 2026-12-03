import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import TourenEinfach from '@/components/disposition/TourenEinfach'

const mk = (id: string, status: string, datum: string) => ({
  id, name: 'Tour ' + id, status, planned_date: datum, planned_start_time: '07:00:00',
  vehicle: { name: 'Sprinter 1' }, driver: { name: 'Anna Müller' }, stops: [{ id: 's' + id, address: 'Markt 5, Ahaus' }],
})
const noop = () => {}

describe('Einfache Tourenansicht', () => {
  it('zeigt unterwegs und kommende Touren, blendet ältere geplante aus und weist darauf hin', () => {
    const html = renderToStaticMarkup(
      <TourenEinfach heute="2026-12-03" onStatus={noop} onErweitert={noop} onAktualisieren={noop}
        tours={[mk('a', 'in_progress', '2026-12-02'), mk('b', 'planned', '2026-12-05'), mk('c', 'planned', '2026-10-01'), mk('d', 'completed', '2026-12-05'), mk('e', 'cancelled', '2026-12-06')]} />,
    )
    expect((html.match(/data-testid="dispo-tour-karte"/g) || []).length).toBe(2)
    expect(html).toContain('Jetzt unterwegs')
    expect(html).toContain('Abschließen')
    expect(html).toContain('Starten')
    expect(html).toContain('1 ältere geplante Touren')
    expect(html).toContain('Anna Müller')
    expect(html).toContain('Erweiterte Ansicht')
  })
  it('zeigt einen Hinweis ohne Touren und erklärt, wie eine Tour entsteht', () => {
    const html = renderToStaticMarkup(<TourenEinfach heute="2026-12-03" tours={[]} onStatus={noop} onErweitert={noop} onAktualisieren={noop} />)
    expect(html).toContain('Keine geplanten Touren')
    expect(html).toContain('Tour für den Fahrer anlegen')
  })
})
