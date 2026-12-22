'use client'

// Anfrage öffnen: Kopf der Anfrage mit allen Dokumenten dieses Projekts (Verträge, Dokumente, Grundrisse), den vorhandenen Angeboten
// und den Wegen, ein Angebot zu schreiben (Freies Angebot, aus LV, mit Aufmaß, KI) – ohne Umweg über den Kunden. Die Dokumente kommen aus derselben Quelle wie die zentrale Dokumente-Übersicht, gefiltert auf dieses Projekt.
import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import type { DokumentZeile } from '@/lib/dokumente'
import FreieAngeboteBlock, { useFreieAngebote } from '@/components/FreieAngeboteBlock'
import { angebotWege } from '@/lib/angebot-wege'
import NeueMailDialog from '@/components/NeueMailDialog'
import MailAblegenDialog from '@/components/MailAblegenDialog'
import { RICHTUNG_LABEL } from '@/lib/mail-ablegen'
import GenehmigungAnfrageDialog from '@/components/GenehmigungAnfrageDialog'
import { absageVorlage } from '@/lib/absage-vorlage'
import { pruefeNichtBeauftragt, nichtBeauftragtAusData, NB_LABEL, type NbGrund } from '@/lib/nicht-beauftragt'
import Aenderungsverlauf from '@/components/Aenderungsverlauf'
import BesichtigungProtokoll from '@/components/BesichtigungProtokoll'
import VertragspruefungPanel from '@/components/VertragspruefungPanel'
import BedarfPanel from '@/components/BedarfPanel'
import { LEERER_BEDARF, bedarfAusData, type Bedarf } from '@/lib/bedarfsanalyse'
import { LEERE_PRUEFUNG, vertragsHinweis, vertragsStand, vertragspruefungAusData, type Vertragspruefung } from '@/lib/vertragspruefung'
import { besichtigungenAusData, type Besichtigung } from '@/lib/besichtigung'
import { ANFRAGE_STAENDE, ANFRAGE_STAND_LABEL, anfrageStandAusData, istAnfrageStand, type AnfrageStandEintrag } from '@/lib/anfrage-stand'

const ART_LABEL: Record<string, string> = { vertrag: 'Vertrag', dokument: 'Dokument', grundriss: 'Grundriss', sonstiges: 'Datei' }
const de = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('de-DE') : '')

export default function AnfrageDetailSeite({ params }: { params: Promise<{ projektId: string }> }) {
  const { projektId } = use(params)
  const [name, setName] = useState('')
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [kunde, setKunde] = useState<{ name: string; email: string | null } | null>(null)
  const [adresse, setAdresse] = useState('')
  const [genehmigungOffen, setGenehmigungOffen] = useState(false)
  const [mailTick, setMailTick] = useState(0)
  const [schriftverkehr, setSchriftverkehr] = useState<{ id: string; subject: string; to_email: string; sent_at: string; attachment_name?: string | null; type?: string | null; richtung?: string | null; gegenseite?: string | null }[]>([])
  const [mailAblegen, setMailAblegen] = useState(false)
  const [abgelegt, setAbgelegt] = useState(false)
  const [stand, setStand] = useState<AnfrageStandEintrag | null>(null)
  const [beauftragt, setBeauftragt] = useState(false)
  const [bearbeiter, setBearbeiter] = useState<{ von: string; am: string } | null>(null)
  const [standSpeichert, setStandSpeichert] = useState(false)
  const [standFehler, setStandFehler] = useState('')
  const [absageOffen, setAbsageOffen] = useState(false)
  const [absageGesendet, setAbsageGesendet] = useState(false)
  const [ablegen, setAblegen] = useState(false)
  const [ablegeFehler, setAblegeFehler] = useState('')
  const freieAngebote = useFreieAngebote(undefined, projektId)
  const [besichtigungen, setBesichtigungen] = useState<Besichtigung[]>([])
  const [vertrag, setVertrag] = useState<Vertragspruefung>(LEERE_PRUEFUNG())
  const [bedarf, setBedarf] = useState<Bedarf>(LEERER_BEDARF())
  const [dokumente, setDokumente] = useState<DokumentZeile[]>([])
  const [abgeschnitten, setAbgeschnitten] = useState(false)
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    let aktiv = true
    ;(async () => {
      try {
        const [p, d] = await Promise.all([
          fetch(`/api/projects?id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()),
          fetch('/api/dokumente', { cache: 'no-store' }).then((r) => r.json()),
        ])
        if (!aktiv) return
        if (!p.success) throw new Error(p.error || 'Die Anfrage konnte nicht geladen werden.')
        setName(p.project?.name || p.project?.data?.step1?.name || 'Anfrage')
        setKundeId(p.project?.customer_id ? String(p.project.customer_id) : null)
        setAbgelegt(!!nichtBeauftragtAusData(p.project?.data))
        setStand(anfrageStandAusData(p.project?.data))
        setBesichtigungen(besichtigungenAusData(p.project?.data))
        setVertrag(vertragspruefungAusData(p.project?.data))
        setBedarf(bedarfAusData(p.project?.data))
        setBearbeiter(typeof p.project?.zuletzt_bearbeitet_von === 'string' && p.project.zuletzt_bearbeitet_von ? { von: p.project.zuletzt_bearbeitet_von, am: String(p.project.zuletzt_bearbeitet_am || '') } : null)
        setBeauftragt(typeof p.project?.dispo_phase === 'string' && !['anfrage', 'angebot'].includes(p.project.dispo_phase))
        setAdresse(typeof p.project?.adresse === 'string' ? p.project.adresse : '')
        if (p.project?.customer_id) {
          const k = await fetch(`/api/kunden?id=${encodeURIComponent(String(p.project.customer_id))}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
          if (aktiv && k?.success && Array.isArray(k.kunden) && k.kunden[0]) setKunde({ name: k.kunden[0].name || 'Kunde', email: k.kunden[0].email ?? null })
        }
        if (d.success) {
          setDokumente((d.dokumente || []).filter((x: DokumentZeile) => x.projektId === projektId))
          setAbgeschnitten(!!d.abgeschnitten)
        }
        setFehler('')
      } catch (e) { if (aktiv) setFehler(e instanceof Error ? e.message : 'Die Anfrage konnte nicht geladen werden.') }
      if (aktiv) setLaedt(false)
    })()
    return () => { aktiv = false }
  }, [projektId])

  useEffect(() => {
    let aktiv = true
    fetch(`/api/email-log?project_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktiv && j?.success && Array.isArray(j.emails)) setSchriftverkehr(j.emails) })
      .catch(() => { /* Verlauf optional */ })
    return () => { aktiv = false }
  }, [projektId, mailTick])

  // Beim Öffnen: Antworten der Firmen aus dem Postfach bei dieser Anfrage ablegen, dann den Hinweis auf dem Dashboard zurücksetzen
  const [neueAntworten, setNeueAntworten] = useState(0)
  useEffect(() => {
    let aktiv = true
    fetch(`/api/anfragen/antworten?projekt=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => {
        const n = Number(j?.liste?.find((x: { projektId: string }) => x.projektId === projektId)?.neu ?? 0)
        if (aktiv && n > 0) { setNeueAntworten(n); setMailTick((t) => t + 1) }
        return fetch('/api/anfragen/antworten', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projekt: projektId }) })
      })
      .catch(() => { /* optional */ })
    return () => { aktiv = false }
  }, [projektId])

  async function standWaehlen(wert: string) {
    if (wert === 'absage_kunde' || wert === 'kein_angebot') {
      if (!window.confirm(`Anfrage als „${NB_LABEL[wert as NbGrund]}“ ablegen? Sie wird archiviert und lässt sich in Anfragen & Angebote wieder öffnen.`)) return
      await alsKeinAngebotAblegen(wert as NbGrund)
      return
    }
    if (wert === 'in_auftrag') {
      const vHinweis = vertragsHinweis(vertragsStand(vertrag))
      if (!window.confirm(`${vHinweis ? vHinweis + ' Trotzdem fortfahren?\n\n' : ''}„${name}“ in einen Auftrag umwandeln? Der Kunde hat den Auftrag bestätigt. Die Anfrage erscheint danach als beauftragtes Projekt.`)) return
      setStandSpeichert(true); setStandFehler('')
      try {
        // dieselbe Umwandlung wie „Auftrag erteilt“ in der Liste: Phase „beauftragt“ wie in der Disposition
        const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, dispo_phase: 'beauftragt' }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        setBeauftragt(true)
      } catch (e) { setStandFehler(e instanceof Error ? e.message : 'Umwandeln fehlgeschlagen.') }
      setStandSpeichert(false)
      return
    }
    if (!istAnfrageStand(wert)) return
    setStandSpeichert(true); setStandFehler('')
    try {
      const r = await fetch(`/api/anfragen/${projektId}/stand`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stand: wert }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setStand(j.stand as AnfrageStandEintrag)
    } catch (e) { setStandFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setStandSpeichert(false)
  }

  async function alsKeinAngebotAblegen(grund: NbGrund = 'kein_angebot') {
    const p = pruefeNichtBeauftragt(grund, '', new Date().toISOString().slice(0, 10))
    if (!p.ok) { setAblegeFehler(p.fehler); return }
    setAblegen(true); setAblegeFehler('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { nichtBeauftragt: p.wert }, archiviert: true }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setAbgelegt(true)
    } catch (e) { setAblegeFehler(e instanceof Error ? e.message : 'Ablegen fehlgeschlagen.') }
    setAblegen(false)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4" data-testid="anfrage-detail">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/anfragen-angebote" className="text-sm text-[#86868b] hover:underline">← Anfragen & Angebote</Link>
      </div>
      <h1 className="text-xl font-semibold" data-testid="anfrage-name">{name || (laedt ? 'Lädt …' : 'Anfrage')}</h1>
      {fehler && <p className="text-sm text-red-600">{fehler}</p>}
      <div className="flex flex-wrap items-center gap-3" data-testid="anfrage-stand">
        <label className="text-sm text-[#86868b]" htmlFor="anfrage-stand-wahl">Stand</label>
        <select id="anfrage-stand-wahl" value={abgelegt ? 'abgelegt' : beauftragt ? 'in_auftrag' : stand?.stand ?? ''} disabled={abgelegt || beauftragt || standSpeichert || laedt} onChange={(e) => void standWaehlen(e.target.value)} className="rounded-lg border border-black/10 bg-white px-3 py-1.5 text-sm" data-testid="anfrage-stand-wahl">
          {abgelegt && <option value="abgelegt">Nicht beauftragt (abgelegt)</option>}
          {beauftragt && <option value="in_auftrag">Beauftragt (in Auftrag umgewandelt)</option>}
          {!abgelegt && !beauftragt && !stand && <option value="">Kein Stand gesetzt</option>}
          {ANFRAGE_STAENDE.map((s) => <option key={s} value={s}>{ANFRAGE_STAND_LABEL[s]}</option>)}
          {!abgelegt && <option value="absage_kunde">Angebot vom Kunden abgelehnt / Anfrage zurückgezogen</option>}
          {!abgelegt && <option value="kein_angebot">Kein Angebot abgegeben (Anfrage abgelehnt)</option>}
          {!abgelegt && !beauftragt && <option value="in_auftrag">In Auftrag umwandeln …</option>}
        </select>
        {beauftragt && !abgelegt && <Link href="/auftragsliste" className="text-sm text-[#1d4e89] hover:underline" data-testid="anfrage-zur-auftragsliste">Zur Auftragsliste</Link>}
        {stand && !abgelegt && !beauftragt && <span className="text-sm text-[#86868b]" data-testid="anfrage-stand-von">Zuletzt gesetzt von {stand.von || 'unbekannt'}{stand.am ? `, ${new Date(stand.am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</span>}
        {bearbeiter && <span className="text-sm text-[#86868b]" data-testid="anfrage-bearbeiter">Zuletzt bearbeitet von {bearbeiter.von}{bearbeiter.am && !Number.isNaN(new Date(bearbeiter.am).getTime()) ? `, ${new Date(bearbeiter.am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</span>}
        {standFehler && <span className="text-sm text-red-600">{standFehler}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/aufmass/cockpit/${projektId}`} className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white" data-testid="anfrage-zum-aufmass">Zum Aufmaß</Link>
      </div>
      <BesichtigungProtokoll projektId={projektId} liste={besichtigungen} onListe={setBesichtigungen} kunde={kunde?.name || 'Kunde'} adresse={adresse || undefined} projektName={name || undefined} />
      {!laedt && <BedarfPanel key={projektId} projektId={projektId} wert={bedarf} onWert={setBedarf} />}
      <VertragspruefungPanel projektId={projektId} wert={vertrag} onWert={setVertrag} />

      <section className="rounded-xl border border-black/10 bg-white p-4 space-y-2" data-testid="anfrage-dokumente">
        <h2 className="font-semibold">Dokumente dieser Anfrage</h2>
        {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : dokumente.length === 0 ? (
          <p className="text-sm text-[#86868b]">Zu dieser Anfrage liegen noch keine Dokumente. Hochladen und zuordnen: Dokumente (Verwaltung).</p>
        ) : (
          <ul className="divide-y divide-black/5">
            {dokumente.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <FileText className="h-4 w-4 text-[#86868b]" aria-hidden />
                <a href={d.url} target="_blank" rel="noopener noreferrer" className="font-medium text-[#e8590c] hover:underline" data-testid="anfrage-dokument">{d.bezeichnung || d.name}</a>
                <span className="text-[#86868b]">{ART_LABEL[d.art] || d.art}{d.datum ? ` · ${de(d.datum)}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        {abgeschnitten && <p className="text-xs text-amber-700">Es werden nur die neuesten 2000 Dateien durchsucht. Ältere Dokumente stehen in der Dokumente-Übersicht.</p>}
      </section>
      <section className="rounded-xl border border-black/10 bg-white p-4 space-y-3" data-testid="anfrage-angebote">
        <h2 className="font-semibold">Angebot</h2>
        <FreieAngeboteBlock projectId={projektId} liste={freieAngebote} />
        <p className="text-sm text-[#86868b]">Angebot schreiben:</p>
        <div className="flex flex-wrap gap-2">
          {angebotWege({ id: projektId, kundeId, freiesAngebot: freieAngebote[0] ? { id: freieAngebote[0].id } : null }).map((w) => (
            <Link key={w.art} href={w.href} className="flex w-60 flex-col gap-0.5 rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-2 hover:bg-black/5" data-testid={`anfrage-angebot-${w.art}`}>
              <span className="text-sm font-semibold">{w.titel}</span>
              <span className="text-xs text-[#86868b]">{w.text}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="rounded-xl border border-black/10 bg-white p-4 space-y-3" data-testid="anfrage-genehmigung">
        <h2 className="font-semibold">Genehmigung anfragen</h2>
        <p className="text-sm text-[#86868b]">Schreibt eine Firma an (z. B. Verkehrstechnik), die die Genehmigung beschafft und dafür ein Angebot macht. Dokumente dieser Anfrage lassen sich anhängen. Die Mail wird bei der Anfrage gespeichert.</p>
        <button type="button" onClick={() => setGenehmigungOffen(true)} className="rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-2 text-sm font-semibold hover:bg-black/5" data-testid="anfrage-genehmigung-oeffnen">Genehmigung anfragen …</button>
      </section>
      <section className="rounded-xl border border-black/10 bg-white p-4 space-y-2" data-testid="anfrage-schriftverkehr">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Schriftverkehr dieser Anfrage</h2>
          <button type="button" onClick={() => setMailAblegen(true)} data-testid="anfrage-mail-ablegen" className="rounded-lg border border-black/10 px-2.5 py-1 text-xs font-semibold text-[#1d1d1f] hover:bg-black/5">+ Mail ablegen</button>
        </div>
        <p className="text-xs text-[#86868b]">Auch Mails, die du erhalten hast, lassen sich hier ablegen (aus Outlook oder als Datei).</p>
        {neueAntworten > 0 && <p className="rounded-lg bg-[#eef4fb] px-3 py-2 text-sm font-semibold text-[#1d4e89]" data-testid="anfrage-neue-antworten">{neueAntworten === 1 ? 'Neue Antwort eingegangen und hier abgelegt.' : `${neueAntworten} neue Antworten eingegangen und hier abgelegt.`}</p>}
        {schriftverkehr.length === 0 ? (
          <p className="text-sm text-[#86868b]">Noch keine Mails zu dieser Anfrage gesendet oder abgelegt.</p>
        ) : (
          <ul className="divide-y divide-black/5">
            {schriftverkehr.map((m) => (
              <li key={m.id} className="py-2 text-sm" data-testid="anfrage-mail">
                <span className="font-medium">{m.subject}</span>
                <span className="text-[#86868b]"> · {m.type === 'abgelegt' ? `${RICHTUNG_LABEL[m.richtung || ''] || 'Abgelegt'} · ${m.gegenseite || m.to_email}` : `an ${m.to_email}`} · {de(m.sent_at)}{m.attachment_name ? ` · mit Anhang` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {mailAblegen && <MailAblegenDialog projectId={projektId} customerId={kundeId} kontext={{ kundeEmail: kunde?.email ?? null, kundeName: kunde?.name, projektName: name || undefined, adresse: adresse || undefined }} onClose={() => setMailAblegen(false)} onGespeichert={() => setMailTick((t) => t + 1)} />}
      <section className="rounded-xl border border-black/10 bg-white p-4 space-y-3" data-testid="anfrage-absage">
        <h2 className="font-semibold">Kein Angebot abgeben</h2>
        {abgelegt ? (
          <p className="text-sm text-[#86868b]" data-testid="anfrage-abgelegt">Diese Anfrage ist als nicht beauftragt abgelegt. Wieder öffnen: Anfragen & Angebote, Zeile wählen, „Wieder öffnen“.</p>
        ) : (
          <>
            <p className="text-sm text-[#86868b]">Schickt dem Anfrager ein Absageschreiben. Betreff und Text sind vorbelegt und vor dem Senden änderbar.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAbsageOffen(true)} disabled={!kunde} className="rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-2 text-sm font-semibold hover:bg-black/5 disabled:opacity-50" data-testid="anfrage-absage-senden">Absageschreiben senden …</button>
              {absageGesendet && (
                <button type="button" onClick={() => void alsKeinAngebotAblegen()} disabled={ablegen} className="rounded-lg bg-[#e8590c] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="anfrage-absage-ablegen">{ablegen ? 'Legt ab …' : 'Anfrage als „Kein Angebot abgegeben“ ablegen'}</button>
              )}
            </div>
            {!kunde && !laedt && <p className="text-sm text-amber-700">Dieser Anfrage ist noch kein Kunde mit E-Mail-Adresse zugeordnet. Zuerst den Kunden anlegen oder zuordnen.</p>}
            {absageGesendet && <p className="text-sm text-green-700">Die Absage ist gesendet. Die Anfrage bleibt offen, bis Du sie ablegst.</p>}
            {ablegeFehler && <p className="text-sm text-red-600">{ablegeFehler}</p>}
          </>
        )}
      </section>
      {genehmigungOffen && (
        <GenehmigungAnfrageDialog projektId={projektId} projektName={name} adresse={adresse} dokumente={dokumente}
          onClose={() => setGenehmigungOffen(false)} onSent={() => setMailTick((t) => t + 1)} />
      )}
      <Aenderungsverlauf tabelle="projects" id={projektId} titel="Änderungsverlauf Anfrage" />

      {absageOffen && kunde && (
        <NeueMailDialog
          kunde={{ id: kundeId as string, name: kunde.name, email: kunde.email }}
          rechnungen={[]}
          bisherigeAdressen={[]}
          vorbelegung={absageVorlage(name)}
          onClose={() => setAbsageOffen(false)}
          onSent={() => setAbsageGesendet(true)}
        />
      )}
    </div>
  )
}
