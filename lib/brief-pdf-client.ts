// ============================================================
// SCAFFOLD OS – Schreiben aus der Mitarbeiterakte im Browser öffnen (PDF auf dem Briefpapier des Dokumenten-Makers)
// Das Fenster wird sofort geöffnet (sonst blockt der Browser es nach dem Laden) und danach mit dem PDF gefüllt.
// ============================================================
import { stelleLayoutSicher } from './dokument-layout-client'
import { erzeugeBriefPdf, type BriefUnterschrift } from './brief-pdf'

export async function oeffneBriefPdf(titel: string, text: string, unterschrift?: BriefUnterschrift): Promise<void> {
  const fenster = window.open('', '_blank')
  try {
    await stelleLayoutSicher()
    const firma = await fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
    const cs = (firma?.success && firma.company ? firma.company : {}) as Record<string, unknown>
    const blob = erzeugeBriefPdf(titel, text, cs, unterschrift).output('blob')
    const adresse = URL.createObjectURL(blob)
    if (fenster) fenster.location.href = adresse
    else window.location.href = adresse
  } catch (e) {
    fenster?.close()
    throw e
  }
}
