import AufmassErfassung from '@/components/fachtabelle/AufmassErfassung'

// Aufmaß eines Auftrags: Bereiche, Aufbau/Abbau, LV-Positionen, Maßzeilen und Zusammenstellung (PDF).
export default async function AufmassAuftragSeite({ params }: { params: Promise<{ projektId: string }> }) {
  const { projektId } = await params
  return <AufmassErfassung projectId={projektId} />
}
