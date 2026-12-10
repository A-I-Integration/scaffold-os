// ============================================================
// SCAFFOLD OS – Drag and Drop von Dateien: erlaubte Dateien herausfiltern
// `accept` wie beim HTML-Dateifeld: Endungen (.pdf), MIME-Typen (application/pdf) oder Gruppen (image/*).
// ============================================================


const passt = (datei: { name: string; type: string }, regel: string): boolean => {
  const r = regel.trim().toLowerCase();
  if (!r) return false;
  const name = datei.name.toLowerCase(), typ = (datei.type || '').toLowerCase();
  if (r.startsWith('.')) return name.endsWith(r);
  if (r.endsWith('/*')) return typ.startsWith(r.slice(0, -1));
  return typ === r;
};

/** Teilt abgelegte Dateien in erlaubte und abgelehnte (Name). Ohne `accept` ist alles erlaubt. Ohne `mehrere` zählt nur die erste erlaubte Datei. */
export function filtereDateien(dateien: { name: string; type: string }[], accept?: string, mehrere = true): { angenommen: number[]; abgelehnt: string[] } {
  const regeln = (accept || '').split(',').map(x => x.trim()).filter(Boolean);
  const angenommen: number[] = []; const abgelehnt: string[] = [];
  dateien.forEach((d, i) => {
    if (regeln.length === 0 || regeln.some(r => passt(d, r))) angenommen.push(i); else abgelehnt.push(d.name);
  });
  return mehrere ? { angenommen, abgelehnt } : { angenommen: angenommen.slice(0, 1), abgelehnt: [...abgelehnt, ...angenommen.slice(1).map(i => dateien[i].name)] };
}
