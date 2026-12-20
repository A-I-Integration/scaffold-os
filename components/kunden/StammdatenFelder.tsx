'use client'
// ============================================================
// SCAFFOLD OS – Kundenstammdaten: Adresse und Kontakt (gemeinsam für Neuanlage und Kundenakte)
//
// • Straße und Hausnummer getrennt; gespeichert wird `street` = „Straße Hausnummer“ plus `hausnummer`.
// • PLZ: beim Verlassen des Feldes werden Ort und Bundesland ermittelt, wenn sie noch leer sind (eine Anfrage je PLZ).
// • Telefon/Mobil: beim Verlassen des Feldes einheitlich mit Ländervorwahl; Hinweis bei unplausibler Nummer.
// • E-Mail und Rechnungs-E-Mail: Hinweis schon während der Eingabe.
// • Kundenkategorie und Branche: frei eintragbar, Vorschläge aus Vorgabe + Kundenstamm (die Liste lernt mit).
// ============================================================
import { useState } from 'react'
import LandAuswahl from '@/components/LandAuswahl'
import { BUNDESLAENDER, emailGueltig, formatiereTelefon, plzBeispiel, plzGueltig, telefonGueltig, trenneStrasse, verbindeStrasse } from '@/lib/kunden-stammdaten'

export interface StammdatenWerte {
  street?: string | null
  hausnummer?: string | null
  adresszusatz?: string | null
  zip?: string | null
  city?: string | null
  bundesland?: string | null
  land?: string | null
  phone?: string | null
  mobil?: string | null
  email?: string | null
  rechnungs_email?: string | null
  kundenkategorie?: string | null
  branche?: string | null
}

interface Props {
  wert: StammdatenWerte
  onChange: (patch: Partial<StammdatenWerte>) => void
  inputCls: string
  /** Vorschläge für Kundenkategorie und Branche (Vorgabe + Werte aus dem Kundenstamm) */
  kategorien: string[]
  branchen: string[]
  /** Beschriftung über den Feldern (Neuanlage) oder als Platzhalter (Kundenakte) */
  beschriftung?: 'label' | 'platzhalter'
}

const s = (v: unknown) => (v == null ? '' : String(v))

export default function StammdatenFelder({ wert, onChange, inputCls, kategorien, branchen, beschriftung = 'label' }: Props) {
  const land = s(wert.land) || 'Deutschland'
  // Straße/Nr. getrennt anzeigen. Alte Datensätze (hausnummer noch nie gesetzt = null/undefined) werden aufgeteilt;
  // sobald eines der Felder bearbeitet wurde, ist hausnummer ein Text (auch leer) und es wird nichts mehr automatisch verschoben.
  const st = s(wert.street)
  const hn = wert.hausnummer == null ? null : s(wert.hausnummer)
  const geteilt = hn == null ? trenneStrasse(st) : { strasse: hn && st.endsWith(hn) ? st.slice(0, st.length - hn.length).trim() : st, hausnummer: hn }
  const strasse = geteilt.strasse
  const nr = geteilt.hausnummer
  const setzeStrasse = (a: string, b: string) => onChange({ street: verbindeStrasse(a, b), hausnummer: b.trim() })

  const [plzHinweis, setPlzHinweis] = useState<string | null>(null)
  const [plzLaeuft, setPlzLaeuft] = useState(false)
  async function ortErmitteln(erzwingen = false) {
    const plz = s(wert.zip).trim()
    if (!plz || !plzGueltig(plz, land)) return
    if (!erzwingen && s(wert.city).trim() && (land !== 'Deutschland' || s(wert.bundesland))) return
    setPlzLaeuft(true); setPlzHinweis(null)
    try {
      const r = await fetch(`/api/kunden/plz?plz=${encodeURIComponent(plz)}&land=${encodeURIComponent(land)}`)
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) { setPlzHinweis(j?.error || 'Ort konnte nicht ermittelt werden.'); return }
      if (!j.treffer) { setPlzHinweis('Zu dieser PLZ wurde kein Ort gefunden.'); return }
      const patch: Partial<StammdatenWerte> = {}
      if (erzwingen || !s(wert.city).trim()) patch.city = j.treffer.ort
      if (land === 'Deutschland' && j.treffer.bundesland && (erzwingen || !s(wert.bundesland)) && (BUNDESLAENDER as readonly string[]).includes(j.treffer.bundesland)) patch.bundesland = j.treffer.bundesland
      if (Object.keys(patch).length) onChange(patch)
      setPlzHinweis(`Aus PLZ: ${j.treffer.ort}${j.treffer.bundesland ? `, ${j.treffer.bundesland}` : ''} (OpenStreetMap)`)
    } catch {
      setPlzHinweis('Ort konnte nicht ermittelt werden.')
    } finally {
      setPlzLaeuft(false)
    }
  }

  const L = beschriftung === 'label'
  const feld = (label: string, input: React.ReactNode, hinweis?: string | null, testId?: string) => (
    <div data-testid={testId}>
      {L && <label className="block text-[12px] mb-0.5">{label}</label>}
      {input}
      {hinweis && <div className="text-[11px] text-amber-700 mt-0.5">{hinweis}</div>}
    </div>
  )
  const ph = (label: string, beispiel?: string) => (L ? beispiel ?? '' : beispiel ? `${label} (${beispiel})` : label)

  const telHinweis = (v: unknown) => (!telefonGueltig(v) ? 'Nummer unplausibel: 6 bis 15 Ziffern erwartet.' : null)
  const mailHinweis = (v: unknown) => (!emailGueltig(v) ? 'Keine gültige E-Mail-Adresse.' : null)
  const plzWarnung = !plzGueltig(wert.zip, land) ? `PLZ passt nicht zum Land (erwartet z. B. ${plzBeispiel(land)}).` : null

  return (
    <>
      {feld('Telefon', <input value={s(wert.phone)} onChange={(e) => onChange({ phone: e.target.value })} onBlur={(e) => { const f = formatiereTelefon(e.target.value, land); if (f !== e.target.value) onChange({ phone: f }) }} className={inputCls} placeholder={ph('Telefon', '+49 2564 12345')} data-testid="kunde-telefon" />, telHinweis(wert.phone))}
      {feld('Mobil', <input value={s(wert.mobil)} onChange={(e) => onChange({ mobil: e.target.value })} onBlur={(e) => { const f = formatiereTelefon(e.target.value, land); if (f !== e.target.value) onChange({ mobil: f }) }} className={inputCls} placeholder={ph('Mobil', '+49 170 1234567')} data-testid="kunde-mobil" />, telHinweis(wert.mobil))}
      {feld('E-Mail (allgemein)', <input value={s(wert.email)} onChange={(e) => onChange({ email: e.target.value })} className={inputCls} placeholder={ph('E-Mail', 'info@kunde.de')} data-testid="kunde-email" />, mailHinweis(wert.email))}
      {feld('Rechnungs-E-Mail (leer = allgemeine E-Mail)', <input value={s(wert.rechnungs_email)} onChange={(e) => onChange({ rechnungs_email: e.target.value })} className={inputCls} placeholder={ph('Rechnungs-E-Mail', 'buchhaltung@kunde.de')} data-testid="kunde-rechnungs-email" />, mailHinweis(wert.rechnungs_email))}
      {feld('Kundenkategorie', <><input list="kunden-kategorien" value={s(wert.kundenkategorie)} onChange={(e) => onChange({ kundenkategorie: e.target.value })} className={inputCls} placeholder={ph('Kundenkategorie', 'Interessent, Kunde, Partner …')} data-testid="kunde-kategorie" /><datalist id="kunden-kategorien">{kategorien.map((k) => <option key={k} value={k} />)}</datalist></>)}
      {feld('Branche', <><input list="kunden-branchen" value={s(wert.branche)} onChange={(e) => onChange({ branche: e.target.value })} className={inputCls} placeholder={ph('Branche', 'Bauunternehmen, Wohnungswirtschaft …')} data-testid="kunde-branche" /><datalist id="kunden-branchen">{branchen.map((k) => <option key={k} value={k} />)}</datalist></>)}
      <div className="grid grid-cols-[1fr_80px] gap-2">
        {feld('Straße', <input value={strasse} onChange={(e) => setzeStrasse(e.target.value, nr)} className={inputCls} placeholder={ph('Straße', 'Musterstraße')} data-testid="kunde-strasse" />)}
        {feld('Nr.', <input value={nr} onChange={(e) => setzeStrasse(strasse, e.target.value)} className={inputCls} placeholder={ph('Nr.', '12a')} data-testid="kunde-hausnummer" />)}
      </div>
      {feld('Adresszusatz', <input value={s(wert.adresszusatz)} onChange={(e) => onChange({ adresszusatz: e.target.value })} className={inputCls} placeholder={ph('Adresszusatz', 'Gebäude B, 2. OG, Postfach …')} data-testid="kunde-adresszusatz" />)}
      {feld('PLZ', (
        <div className="flex gap-1">
          <input value={s(wert.zip)} onChange={(e) => onChange({ zip: e.target.value })} onBlur={() => void ortErmitteln(false)} className={inputCls} placeholder={ph('PLZ', plzBeispiel(land))} data-testid="kunde-plz" />
          <button type="button" onClick={() => void ortErmitteln(true)} disabled={plzLaeuft || !s(wert.zip).trim()} className="shrink-0 text-[11px] underline text-[#1d1d1f] disabled:text-[#86868b]" title="Ort und Bundesland zur PLZ ermitteln" data-testid="kunde-plz-suchen">{plzLaeuft ? '…' : 'Ort suchen'}</button>
        </div>
      ), plzWarnung ?? plzHinweis, 'kunde-plz-feld')}
      {feld('Ort', <input value={s(wert.city)} onChange={(e) => onChange({ city: e.target.value })} className={inputCls} placeholder={ph('Ort', 'Musterstadt')} data-testid="kunde-ort" />)}
      {feld('Bundesland', (
        <select value={s(wert.bundesland)} onChange={(e) => onChange({ bundesland: e.target.value || null })} className={inputCls} data-testid="kunde-bundesland">
          <option value="">{L ? '– bitte wählen –' : 'Bundesland'}</option>
          {BUNDESLAENDER.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      ))}
      <LandAuswahl label="Land" value={wert.land ?? undefined} onChange={(l) => onChange({ land: l })} className={inputCls} testId="kunde-land" />
    </>
  )
}
