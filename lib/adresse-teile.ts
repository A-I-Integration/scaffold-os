// Adresse einer Baustelle: in der Eingabe getrennte Felder (PLZ, Ort, Straße), gespeichert wie bisher als EIN Text
// im Format „PLZ Ort, Straße Nr.“ (z. B. „56841 Traben-Trabach, Brückenstr. 20“).

export interface AdresseTeile { plz: string; ort: string; strasse: string }

export function adresseZerlegen(text: string): AdresseTeile {
  const t = (text || '').trim()
  const m = /^(\d{4,5})\s+([^,]+?)\s*(?:,\s*(.*))?$/.exec(t)
  if (m) return { plz: m[1], ort: m[2], strasse: (m[3] || '').trim() }
  return { plz: '', ort: '', strasse: t }
}

export function adresseBauen(a: AdresseTeile): string {
  const ortTeil = [a.plz.trim(), a.ort.trim()].filter(Boolean).join(' ')
  return [ortTeil, a.strasse.trim()].filter(Boolean).join(', ')
}
