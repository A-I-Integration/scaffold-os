// ============================================================
// SCAFFOLD OS – Disposition: aus den Einsätzen eines Fahrzeugs eine Tour der bestehenden Touren-Verwaltung bauen (rein)
// Ergebnis ist der Body für POST /api/tours: Baustellen-Anfahrten in Startzeit-Reihenfolge, Fahrer zuerst im Team.
// Materialtransporte (transport_orders) werden hier bewusst NICHT erzeugt.
// ============================================================

export interface TourEinsatz {
  id: string; start_zeit: string | null; project_id: string;
  fahrer_ids: string[]; mitarbeiter_ids: string[]; tour_id?: string | null;
}
export interface TourBody {
  name: string; vehicle_id: string; planned_date: string; planned_start_time: string | null;
  project_ids: string[]; team_employee_ids: string[];
}

const sortiere = (a: TourEinsatz, b: TourEinsatz) => (a.start_zeit ?? '99:99').localeCompare(b.start_zeit ?? '99:99');

export function baueTourBody(einsaetze: TourEinsatz[], datum: string, fahrzeugId: string, fahrzeugName: string): { body?: TourBody; fehler?: string } {
  const liste = [...einsaetze].sort(sortiere);
  if (liste.length === 0) return { fehler: 'Für dieses Fahrzeug gibt es an dem Tag keinen Einsatz.' };
  if (liste.some((e) => e.tour_id)) return { fehler: 'Für diese Einsätze gibt es schon eine Tour.' };
  const fahrer = [...new Set(liste.flatMap((e) => e.fahrer_ids))];
  if (fahrer.length === 0) return { fehler: 'Bitte zuerst in einem Einsatz einen Fahrer einteilen.' };
  const alle = [...new Set([...fahrer, ...liste.flatMap((e) => e.mitarbeiter_ids)])]; // Fahrer zuerst: die erste Person ist die verantwortliche
  const start = liste.find((e) => e.start_zeit)?.start_zeit ?? null;
  return {
    body: {
      name: `Disposition ${datum} · ${fahrzeugName}`, vehicle_id: fahrzeugId, planned_date: datum,
      planned_start_time: start ? start.slice(0, 5) : null,
      project_ids: [...new Set(liste.map((e) => e.project_id))], team_employee_ids: alle,
    },
  };
}
