import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import FristAblaufPanel from '@/components/auftragsliste/FristAblaufPanel'
import AbsageAuswertungPanel from '@/components/auftragsliste/AbsageAuswertungPanel'

describe('Angebot nachverfolgen: Anzeige', () => {
  it('Fristablauf zeigt alle vier Möglichkeiten und die Vorschau des neuen Datums', () => {
    const h = renderToStaticMarkup(<FristAblaufPanel name="Neubau Müller" gueltigBis="2026-12-10" heute="2026-12-21" standardTage={30} beschaeftigt={false} onAktion={() => {}} onSchliessen={() => {}} />)
    for (const t of ['frist-nachfassen', 'frist-verlaengern', 'frist-neu_kalkulieren', 'frist-abschliessen']) expect(h).toContain(`data-testid="${t}"`)
    expect(h).toContain('gültig bis 10.12.2026')
    expect(h).toContain('neu gültig bis 20.01.2027')
  })
  it('Auswertung zeigt Summe und drei Tabellen; ohne Absagen einen Hinweis', () => {
    const z = [{ kunde: 'A GmbH', angebotNetto: 5000, nichtBeauftragt: { grund: 'sonstiges' as const, text: 'Zu teuer', am: '2026-03-01', preisabstandProzent: 8 } }]
    const h = renderToStaticMarkup(<AbsageAuswertungPanel zeilen={z} onSchliessen={() => {}} />)
    expect(h).toContain('1 Absage')
    for (const t of ['absage-grund', 'absage-objektart', 'absage-volumen', 'absage-kunde']) expect(h).toContain(`data-testid="${t}"`)
    expect(h).toContain('Mittlerer Preisabstand 8 %')
    expect(renderToStaticMarkup(<AbsageAuswertungPanel zeilen={[]} onSchliessen={() => {}} />)).toContain('absage-leer')
  })
})
