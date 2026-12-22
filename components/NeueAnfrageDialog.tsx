'use client'

import { useEffect, useState } from 'react'
import AufgabenEntwurf from '@/components/AufgabenEntwurf'
import { entwurfZuAufgabe, gefuellteEntwuerfe, projektBezugLabel, type AufgabeEntwurf } from '@/lib/aufgaben-projekt'
import { useRouter } from 'next/navigation'
import AnfrageBaustelleFelder from '@/components/AnfrageBaustelleFelder'
import { ANFRAGE_DATEI_ENDUNGEN, LEERE_BAUSTELLE, haengeAnfrageDateienAn, legeAnfrageBaustelleAn } from '@/lib/anfrage-neu'
import { dateienAnhaengen, dateienAusDrop } from '@/lib/datei-ablage'
import { LEERER_KONTAKT, type KontaktEntwurf } from '@/lib/kunden-kontakte'
import { neuerKundeDaten } from '@/lib/anfrage-kunde'
import { ansprechpartnerFuer, type KontaktKurz } from '@/lib/kunden-zustaendigkeit'
import VermittlerWahlFelder from '@/components/VermittlerWahlFelder'
import { LEERE_VERMITTLER_WAHL, pruefeVermittlerWahl, speichereVermittlerFuerProjekt } from '@/lib/vermittler-client'

interface KundeKurz { id: string; name: string }
const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'

/** Neue Anfrage anlegen: bestehenden Kunden wählen ODER neuen Kunden anlegen, plus Baustelle, alles in einem Schritt. */
export default function NeueAnfrageDialog({ onZu }: { onZu: () => void }) {
  const router = useRouter()
  const [art, setArt] = useState<'neu' | 'bestehend'>('neu')
  const [kunden, setKunden] = useState<KundeKurz[]>([])
  const [kundeId, setKundeId] = useState('')
  // Ansprechpartner des gewählten Kunden, der ausdrücklich für „Anfrage“ zuständig ist (nur Hinweis, wird nichts gespeichert)
  const [zustaendig, setZustaendig] = useState<KontaktKurz | null>(null)
  const kundeWaehlen = (id: string) => {
    setKundeId(id); setZustaendig(null)
    if (!id) return
    fetch(`/api/kunden-kontakte?customer_id=${encodeURIComponent(id)}`).then(r => r.json())
      .then(j => { if (j?.success && Array.isArray(j.contacts)) { const v = ansprechpartnerFuer(j.contacts as KontaktKurz[], 'anfrage'); setZustaendig(v && v.grund === 'zustaendig' ? v.kontakt : null) } })
      .catch(() => undefined)
  }
  const [k, setK] = useState({ name: '', email: '', phone: '', street: '', zip: '', city: '', privat: false })
  const [ap, setAp] = useState<KontaktEntwurf>(LEERER_KONTAKT())
  const [b, setB] = useState(LEERE_BAUSTELLE())
  const [vm, setVm] = useState(LEERE_VERMITTLER_WAHL())
  const [dateien, setDateien] = useState<File[]>([])
  const [aufgaben, setAufgaben] = useState<AufgabeEntwurf[]>([])
  const [personen, setPersonen] = useState<{ id: string; name: string }[]>([])
  const [weiter, setWeiter] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => { fetch('/api/aufgaben?personen=1').then(r => r.json()).then(j => setPersonen(j?.personen || [])).catch(() => {}) }, [])
  useEffect(() => { fetch('/api/kunden').then(r => r.json()).then(j => setKunden((j.kunden || j.customers || []).filter((x: { is_active?: boolean }) => x.is_active !== false).map((x: KundeKurz) => ({ id: x.id, name: x.name })))).catch(() => {}) }, [])

  async function anlegen() {
    setFehler(null)
    if (art === 'bestehend' && !kundeId) { setFehler('Bitte einen Kunden auswählen.'); return }
    const neuerKunde = art === 'neu' ? neuerKundeDaten(k, ap) : null
    if (neuerKunde && 'fehler' in neuerKunde) { setFehler(neuerKunde.fehler); return }
    if (!b.name.trim() && !b.adresse.trim()) { setFehler('Bitte Bezeichnung oder Adresse der Baustelle eintragen.'); return }
    const vmFehler = pruefeVermittlerWahl(vm)
    if (vmFehler) { setFehler(vmFehler); return }
    setBusy(true)
    try {
      let kunde = { id: kundeId, name: kunden.find(x => x.id === kundeId)?.name || '' }
      const probleme: string[] = []
      if (art === 'neu' && neuerKunde && 'kunde' in neuerKunde) {
        const r = await fetch('/api/kunden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(neuerKunde.kunde) })
        const j = await r.json().catch(() => null)
        if (!j?.success || !j.kunde?.id) throw new Error(j?.error || 'Der Kunde konnte nicht angelegt werden.')
        kunde = { id: j.kunde.id, name: j.kunde.name || k.name.trim() }
        // Ansprechpartner als Hauptkontakt beim Kunden anlegen; ein Fehler hier macht die Anfrage nicht rückgängig
        if (neuerKunde.kontakt) {
          const kr = await fetch('/api/kunden-kontakte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: kunde.id, ...neuerKunde.kontakt, is_primary: true }) }).then(x => x.json()).catch(() => null)
          if (!kr?.success) probleme.push(`Der Ansprechpartner ${neuerKunde.kontakt.name} wurde nicht angelegt (${kr?.error || 'Fehler'}). Bitte im Kunden unter „Ansprechpartner“ nachtragen.`)
        }
      }
      const projektId = await legeAnfrageBaustelleAn(b, kunde)
      const vmHinweis = await speichereVermittlerFuerProjekt(projektId, vm)
      if (vmHinweis) probleme.push(vmHinweis)
      const ziel = `/kunden/${kunde.id}?baustelle=${projektId}${dateien.length ? '&tab=dokumente' : ''}`
      if (dateien.length) {
        const r = await haengeAnfrageDateienAn(projektId, dateien)
        if (r.fehlgeschlagen.length) probleme.push(`Nicht hochgeladen: ${r.fehlgeschlagen.map(x => `${x.name} (${x.grund})`).join('; ')}. Bitte in der Baustelle im Reiter „Dokumente“ nachladen.`)
      }
      // Aufgaben hängen am neuen Projekt; ein Fehler hier macht die angelegte Anfrage nicht rückgängig
      const bezug = projektBezugLabel({ name: b.name, adresse: b.adresse })
      const nichtAngelegt: string[] = []
      for (const e of gefuellteEntwuerfe(aufgaben)) {
        const a = entwurfZuAufgabe(e, projektId, bezug)
        const j = 'wert' in a ? await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a.wert) }).then(r => r.json()).catch(() => null) : { success: false, error: a.fehler }
        if (!j?.success) nichtAngelegt.push(`${e.titel.trim()} (${j?.error || 'Fehler'})`)
      }
      if (nichtAngelegt.length) probleme.push(`Aufgaben nicht angelegt: ${nichtAngelegt.join('; ')}. Bitte im Projekt unter „Aufgaben zum Projekt“ nachtragen.`)
      if (probleme.length) { setFehler(`Die Anfrage ist angelegt. ${probleme.join(' ')}`); setWeiter(ziel); setBusy(false); return }
      router.push(ziel)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler beim Anlegen.'); setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-label="Neue Anfrage" data-testid="neue-anfrage-dialog">
      {/* Dateien dürfen überall im Dialog abgelegt werden, nicht nur auf der Ablagefläche */}
      <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const neu = dateienAusDrop(e.dataTransfer); if (neu.length) setDateien(dateienAnhaengen(dateien, neu, ANFRAGE_DATEI_ENDUNGEN).dateien) }} data-testid="neue-anfrage-ablage">
        <h2 className="text-lg font-semibold text-[#1d1d1f]">Neue Anfrage</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => setArt('neu')} className={`rounded-lg border px-3 py-1.5 text-sm ${art === 'neu' ? 'border-[#e8590c] font-semibold' : 'border-black/10'}`} data-testid="anfrage-art-neu">Neuer Kunde</button>
          <button type="button" onClick={() => setArt('bestehend')} className={`rounded-lg border px-3 py-1.5 text-sm ${art === 'bestehend' ? 'border-[#e8590c] font-semibold' : 'border-black/10'}`} data-testid="anfrage-art-bestehend">Bestehender Kunde</button>
        </div>
        {art === 'neu' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <h3 className="md:col-span-2 text-sm font-semibold text-[#424245]">Kunde / Firma</h3>
            <input value={k.name} onChange={e => setK({ ...k, name: e.target.value })} placeholder="Name / Firma *" className={inputCls + ' md:col-span-2'} data-testid="anfrage-kunde-name" />
            <label className="md:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={k.privat} onChange={e => setK({ ...k, privat: e.target.checked })} data-testid="anfrage-kunde-privat" /> Privatkunde <span className="text-[#86868b]">(ohne Häkchen: gewerblicher Kunde)</span></label>
            <input value={k.phone} onChange={e => setK({ ...k, phone: e.target.value })} placeholder="Telefon der Firma" className={inputCls} />
            <input value={k.email} onChange={e => setK({ ...k, email: e.target.value })} placeholder="E-Mail der Firma" className={inputCls} />
            <input value={k.street} onChange={e => setK({ ...k, street: e.target.value })} placeholder="Straße und Hausnummer der Firma" className={inputCls + ' md:col-span-2'} data-testid="anfrage-kunde-strasse" />
            <div className="md:col-span-2 grid grid-cols-3 gap-2">
              <input value={k.zip} onChange={e => setK({ ...k, zip: e.target.value })} placeholder="PLZ" className={inputCls} data-testid="anfrage-kunde-plz" />
              <input value={k.city} onChange={e => setK({ ...k, city: e.target.value })} placeholder="Ort" className={inputCls + ' col-span-2'} data-testid="anfrage-kunde-ort" />
            </div>
            <h3 className="md:col-span-2 mt-2 text-sm font-semibold text-[#424245]">Ansprechpartner <span className="font-normal text-[#86868b]">(wird beim Kunden als Hauptkontakt angelegt)</span></h3>
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-2 rounded-xl bg-[#f5f5f7] p-3" data-testid="anfrage-ansprechpartner">
              <div className="grid grid-cols-[7rem_1fr] gap-2">
                <select value={ap.anrede} onChange={e => setAp({ ...ap, anrede: e.target.value })} className={inputCls} aria-label="Anrede"><option value="">Anrede</option><option value="Herr">Herr</option><option value="Frau">Frau</option></select>
                <input value={ap.name} onChange={e => setAp({ ...ap, name: e.target.value })} placeholder="Name" className={inputCls} data-testid="anfrage-ap-name" />
              </div>
              <input value={ap.bezeichnung} onChange={e => setAp({ ...ap, bezeichnung: e.target.value })} placeholder="Funktion, z. B. Bauleiter" className={inputCls} />
              <input value={ap.email} onChange={e => setAp({ ...ap, email: e.target.value })} placeholder="E-Mail" className={inputCls} data-testid="anfrage-ap-email" />
              <input value={ap.phone} onChange={e => setAp({ ...ap, phone: e.target.value })} placeholder="Telefon" className={inputCls} />
              <input value={ap.mobil} onChange={e => setAp({ ...ap, mobil: e.target.value })} placeholder="Mobil" className={inputCls + ' md:col-span-2'} />
            </div>
            <p className="md:col-span-2 text-xs text-[#86868b]">Weitere Ansprechpartner und alle übrigen Kundendaten lassen sich danach im Kunden ergänzen.</p>
          </div>
        ) : (
          <select value={kundeId} onChange={e => kundeWaehlen(e.target.value)} className={inputCls} data-testid="anfrage-kunde-wahl"><option value="">Kunde wählen …</option>{kunden.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        )}
        {art === 'bestehend' && zustaendig && <p className="text-xs text-[#424245]" data-testid="anfrage-zustaendig">Zuständig für Anfragen: <strong>{zustaendig.name}</strong>{zustaendig.email ? ` · ${zustaendig.email}` : ''}</p>}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#424245]">Wer fragt an?</h3>
          <VermittlerWahlFelder wert={vm} onChange={setVm} />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#424245]">Baustelle / Anfrage</h3>
          <AnfrageBaustelleFelder wert={b} onChange={setB} dateien={dateien} onDateien={setDateien} />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#424245]">Aufgaben (optional)</h3>
          <p className="text-xs text-[#86868b]">Zum Beispiel eine Genehmigung einholen. Die zuständige Person bekommt eine E-Mail; die Aufgaben stehen danach im Projekt.</p>
          <AufgabenEntwurf liste={aufgaben} onChange={setAufgaben} personen={personen} deaktiviert={busy} />
        </div>
        {fehler && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800">{fehler}</p>}
        <div className="flex justify-end gap-2">
          {weiter ? <button type="button" onClick={() => router.push(weiter)} className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white" data-testid="anfrage-weiter">Zur Baustelle</button> : <>
          <button type="button" onClick={onZu} className="rounded-lg border border-black/10 px-4 py-2 text-sm" disabled={busy}>Abbrechen</button>
          <button type="button" onClick={anlegen} disabled={busy} className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="anfrage-anlegen">{busy ? 'Legt an …' : 'Anfrage anlegen'}</button></>}
        </div>
      </div>
    </div>
  )
}
