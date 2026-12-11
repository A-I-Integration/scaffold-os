// ============================================================
// SCAFFOLD OS – RWE: aus dem Einsatz (nach dem iSES-Beleg) einen Rechnungsentwurf an RWE bauen (reine Logik)
// Der iSES-Beleg nennt Netto-Werte. Die Umsatzsteuer kommt erst in der Rechnung dazu (Regelsatz 19 %).
// Es entsteht nur ein ENTWURF. Rechnungsnummer, Steuerprüfung und Festschreiben laufen unverändert über die bestehende Rechnungsfunktion.
// ============================================================
import { runde2, type RweZeile } from './rwe'

export interface RechnungsKunde { id: string; name: string; street?: string | null; zip?: string | null; city?: string | null }
export interface RechnungsEinsatz { ses_nr?: string | null; bestellposition?: string | null; werk?: string | null; kontierung?: string | null; zeitraum_von?: string | null; zeitraum_bis?: string | null }

const EINHEIT: Record<string, string> = { STD: 'Std.', ST: 'Stk.', STK: 'Stk.', PA: 'psch.' }
const deDatum = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : '')

export function rechnungsEntwurf(e: RechnungsEinsatz, zeilen: RweZeile[], kunde: RechnungsKunde, projektId: string, artVon: (leistungsnr: string) => string | undefined) {
  const von = deDatum(e.zeitraum_von), bis = deDatum(e.zeitraum_bis)
  const notiz = [
    e.ses_nr && `SES-Nr. ${e.ses_nr}`, e.bestellposition && `Bestellposition ${e.bestellposition}`, e.werk && `Werk ${e.werk}`,
    e.kontierung && `Kontierung ${e.kontierung}`, (von || bis) && `Leistungszeitraum ${von}${von && bis && von !== bis ? ` bis ${bis}` : bis && !von ? bis : ''}`,
  ].filter(Boolean).join('\n')
  return {
    customer_id: kunde.id, customer_name: kunde.name,
    customer_address: [kunde.street, [kunde.zip, kunde.city].filter(Boolean).join(' ')].filter((x) => x && String(x).trim()).join('\n') || null,
    project_id: projektId, invoice_type: 'standard', tax_rate: 19, steuerfall: 'regel',
    notes: notiz || null, leistungsdatum: e.zeitraum_bis || e.zeitraum_von || null,
    positions: zeilen.filter((z) => z.menge > 0).map((z) => ({
      bezeichnung: `${z.leistungstext} (Leistung ${z.leistungsnr})`, menge: z.menge, einheit: EINHEIT[z.einheit.toUpperCase()] || z.einheit, einzelpreis: z.einzelpreis,
      art: artVon(z.leistungsnr) === 'stunden' ? 'regie' : 'sonstiges',
    })),
  }
}

/** Brutto-Vorschau: Netto aus dem Beleg, 19 % dazu (nur Anzeige; die Rechnung rechnet selbst). */
export function bruttoVorschau(netto: number, satz = 19): { netto: number; ust: number; brutto: number } {
  const n = runde2(netto), u = runde2(n * satz / 100)
  return { netto: n, ust: u, brutto: runde2(n + u) }
}
