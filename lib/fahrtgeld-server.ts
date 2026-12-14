// ============================================================
// SCAFFOLD OS – Fahrtgeld für die Lohn-Auswertungen (nur Server)
// Liefert die Fahrtgeld-Zeilen eines Monats als Sonderzahlungs-Zeilen, damit Lohnübersicht, Brutto-Vorschau und
// Steuerberater-Paket sie ohne weiteren Umbau mitzählen. Fehlt die Tabelle noch, bleibt alles wie bisher.
// ============================================================
import { fahrtgeldImMonat, trenneLohnSaetze, FAHRTGELD_BEHANDLUNG_SCHLUESSEL, type FahrtgeldErgebnis, type FahrtgeldEinstellung, type KmSatzZeile, type TagesBuchung } from './fahrtgeld'
import { leseAlleZeilen } from './zeit-validierung'

export async function fahrtgeldFuerMonat(opts: { url: string; headers: Record<string, string>; monat: string; buchungen?: TagesBuchung[]; namen?: Record<string, string> }): Promise<FahrtgeldErgebnis> {
  const { url, headers, monat } = opts
  const leer: FahrtgeldErgebnis = { zeilen: [], hinweise: [] }
  try {
    const r = await fetch(`${url}/rest/v1/employee_fahrtgeld?aktiv=eq.true&select=employee_id,aktiv,entfernung_km,hin_rueck`, { headers })
    if (!r.ok) return leer
    const einst = ((await r.json()) as { employee_id: string; aktiv: boolean; entfernung_km: number | string | null; hin_rueck: boolean | null }[]).map((e): FahrtgeldEinstellung => ({ employee_id: e.employee_id, aktiv: !!e.aktiv, entfernung_km: e.entfernung_km == null ? null : Number(e.entfernung_km), hin_rueck: e.hin_rueck !== false }))
    if (!einst.length) return leer
    const sr = await fetch(`${url}/rest/v1/lohn_saetze?schluessel=in.(kilometergeld,${FAHRTGELD_BEHANDLUNG_SCHLUESSEL})&select=schluessel,wert,gueltig_ab`, { headers })
    const { kmSaetze: saetze, behandlungen } = trenneLohnSaetze(sr.ok ? ((await sr.json()) as (KmSatzZeile & { schluessel?: string })[]) : [])
    let buchungen = opts.buchungen
    if (!buchungen) {
      const [j, m] = monat.split('-').map(Number)
      const bis = `${monat}-${String(new Date(j, m, 0).getDate()).padStart(2, '0')}`
      buchungen = await leseAlleZeilen<TagesBuchung>(`${url}/rest/v1/time_entries?select=employee_id,work_date,hours&work_date=gte.${monat}-01&work_date=lte.${bis}&order=work_date.asc`, headers)
    }
    return fahrtgeldImMonat(einst, buchungen, saetze, monat, opts.namen, behandlungen)
  } catch {
    return leer
  }
}
