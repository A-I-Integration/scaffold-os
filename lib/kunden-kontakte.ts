// Ansprechpartner eines Kunden: Entwürfe beim Anlegen bereinigen.
export interface KontaktEntwurf { name: string; bezeichnung: string; email: string; phone: string; mobil: string }

export const LEERER_KONTAKT = (): KontaktEntwurf => ({ name: '', bezeichnung: '', email: '', phone: '', mobil: '' });

/** Entfernt komplett leere Zeilen; Zeilen mit Angaben, aber ohne Namen, werden als Fehler gemeldet. */
export function bereinigeKontakte(liste: KontaktEntwurf[]): { kontakte: KontaktEntwurf[]; fehler: string | null } {
  const kontakte: KontaktEntwurf[] = [];
  for (const k of liste) {
    const t = { name: k.name.trim(), bezeichnung: k.bezeichnung.trim(), email: k.email.trim(), phone: k.phone.trim(), mobil: k.mobil.trim() };
    const hatAngaben = Object.values(t).some(Boolean);
    if (!hatAngaben) continue;
    if (!t.name) return { kontakte: [], fehler: 'Bei einem weiteren Ansprechpartner fehlt der Name.' };
    if (t.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.email)) return { kontakte: [], fehler: `Die E-Mail-Adresse von ${t.name} ist ungültig.` };
    kontakte.push(t);
  }
  return { kontakte, fehler: null };
}
