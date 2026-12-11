// CSV-Export der Kundenliste (Excel: Semikolon, mit BOM beim Speichern).
export interface KundeCsv {
  kundennummer?: string | null; name: string; anrede?: string | null; contact_person?: string | null
  street?: string | null; zip?: string | null; city?: string | null; land?: string | null
  phone?: string | null; mobil?: string | null; email?: string | null; webseite?: string | null; branche?: string | null
  kundentyp?: string | null; is_active?: boolean
}

export const KUNDEN_CSV_KOPF = ['Kd.-Nr.', 'Name / Firma', 'Anrede', 'Ansprechpartner', 'Straße', 'PLZ', 'Ort', 'Land', 'Telefon', 'Mobil', 'E-Mail', 'Webseite', 'Branche', 'Typ', 'Status']

// Schutz vor Formeln in Excel: Zellen, die mit = + - @ beginnen, bekommen ein führendes Apostroph.
const feld = (s: string | null | undefined) => {
  let t = (s ?? '').replace(/\r?\n/g, ' ').trim()
  if (/^[=+\-@]/.test(t) && !/^[+\-]?\d[\d\s/().-]*$/.test(t)) t = `'${t}`
  return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

export function kundenAlsCsv(kunden: KundeCsv[]): string {
  const zeilen = kunden.map((k) => [
    k.kundennummer, k.name, k.anrede, k.contact_person, k.street, k.zip, k.city, k.land, k.phone, k.mobil, k.email, k.webseite, k.branche,
    k.kundentyp === 'privat' ? 'Privat' : 'Gewerblich', k.is_active === false ? 'inaktiv' : 'aktiv',
  ].map(feld).join(';'))
  return [KUNDEN_CSV_KOPF.join(';'), ...zeilen].join('\r\n')
}
