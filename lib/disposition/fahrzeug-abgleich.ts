// ============================================================
// SCAFFOLD OS – Disposition: Fahrzeuge aus der Fahrzeugverwaltung (Tabelle fahrzeuge) und der Dispo-Fuhrpark (Tabelle vehicles) abgleichen
//
// Die Fahrzeugverwaltung (Kennzeichen, Bezeichnung, Art, Prüffristen) und die Disposition (Einsätze, Touren, Sperren) führen getrennte Tabellen.
// Damit in der Disposition der ganze Fuhrpark mit dem Namen erscheint, wie er in der Fahrzeugverwaltung angelegt wurde, gleicht dieser Plan
// beide über das Kennzeichen ab: fehlende Dispo-Fahrzeuge werden angelegt, Name und „aktiv“ nachgezogen. Es wird nie etwas gelöscht.
// ============================================================

export interface QuelleFahrzeug { id: string; kennzeichen: string; bezeichnung?: string | null; art?: string | null; aktiv?: boolean | null; kategorie?: string | null }
export interface DispoFahrzeug { id: string; name: string; license_plate: string | null; is_active: boolean | null }

const ART_LABEL: Record<string, string> = { lkw: 'LKW', transporter: 'Transporter', pkw: 'PKW', anhaenger: 'Anhänger', sonstiges: 'Fahrzeug' }

export const kennzeichenSchluessel = (k: string | null | undefined): string => String(k ?? '').toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g, '')

/** Name in der Disposition: so, wie in der Fahrzeugverwaltung angelegt (Bezeichnung); ohne Bezeichnung die Art. */
export const dispoName = (f: QuelleFahrzeug): string => {
  const b = String(f.bezeichnung ?? '').trim()
  return (b || ART_LABEL[String(f.art ?? '').toLowerCase()] || 'Fahrzeug').slice(0, 120)
}

export interface AbgleichPlan {
  neu: { name: string; license_plate: string; is_active: boolean }[]
  aendern: { id: string; felder: { name?: string; is_active?: boolean } }[]
}

export function planeFahrzeugAbgleich(quelle: QuelleFahrzeug[], dispo: DispoFahrzeug[]): AbgleichPlan {
  const plan: AbgleichPlan = { neu: [], aendern: [] }
  const nachKennzeichen = new Map(dispo.map((d) => [kennzeichenSchluessel(d.license_plate), d]))
  const gesehen = new Set<string>()
  for (const f of quelle) {
    if ((f.kategorie ?? 'fahrzeug') !== 'fahrzeug') continue
    const schluessel = kennzeichenSchluessel(f.kennzeichen)
    if (!schluessel || gesehen.has(schluessel)) continue
    gesehen.add(schluessel)
    const aktiv = f.aktiv !== false
    const name = dispoName(f)
    const twin = nachKennzeichen.get(schluessel)
    if (!twin) { plan.neu.push({ name, license_plate: String(f.kennzeichen).trim(), is_active: aktiv }); continue }
    const felder: { name?: string; is_active?: boolean } = {}
    if (String(f.bezeichnung ?? '').trim() && twin.name !== name) felder.name = name
    if ((twin.is_active !== false) !== aktiv) felder.is_active = aktiv
    if (Object.keys(felder).length) plan.aendern.push({ id: twin.id, felder })
  }
  return plan
}
