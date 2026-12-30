// ============================================================
// SCAFFOLD OS – Telefon: einen Anruf verarbeiten (nur Server)
// Anruf speichern → Nummer zuordnen → ggf. Interessent → Anfrage → Rückrufaufgabe → Notiz in der Kundenakte.
// ============================================================
import { findeBaustelle, ordneNummerZu, ANLIEGEN_LABEL, type Anruf } from '@/lib/telefon-anruf'
import { aehnlicheKunden } from '@/lib/kunden-dubletten'
import { naechsteNummer } from '@/lib/kundennummer'
import { naechsteAnfrageNummer } from '@/lib/anfragen'
import { benachrichtige, schreibeProtokoll, sbHeaders, sbUrl } from '@/lib/anfragen-server'

export const TELEFON_MIGRATION = 'Die Datenbank-Erweiterung für das Telefon fehlt noch (SQL phase-232-telefon.sql im Supabase SQL-Editor ausführen).'
export const telefonTabelleFehlt = (t: string) => /telefon_(anrufe|einstellungen)/i.test(t) && /(does not exist|schema cache|PGRST2|42P01)/i.test(t)

const rest = (pfad: string) => `${sbUrl()}/rest/v1/${pfad}`
async function lies<T>(pfad: string): Promise<T[]> {
  const r = await fetch(rest(pfad), { headers: sbHeaders(), cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
async function neu<T>(tabelle: string, zeile: Record<string, unknown>): Promise<T> {
  const r = await fetch(rest(tabelle), { method: 'POST', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(zeile) })
  if (!r.ok) throw new Error(await r.text())
  return (await r.json())[0] as T
}
async function aendere(pfad: string, werte: Record<string, unknown>) {
  const r = await fetch(rest(pfad), { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify(werte) })
  if (!r.ok) throw new Error(await r.text())
}

/** Firmenname für Begrüßung und Anweisung; leer, wenn keiner hinterlegt ist. */
export async function firmenName(): Promise<string> {
  try { return (await lies<{ company_name: string | null }>('company_settings?select=company_name&limit=1'))[0]?.company_name?.trim() ?? '' } catch { return '' }
}

export async function ladeRegelZeile(): Promise<unknown> {
  return (await lies<{ regeln?: unknown }>('telefon_einstellungen?select=*'))[0]?.regeln
}

type Zeile = { id: string; name?: string | null; phone?: string | null; mobil?: string | null; customer_id?: string }
// „mobil“ gibt es erst nach einer späteren Erweiterung: fehlt die Spalte, wird ohne sie gelesen.
async function mitMobil(tabelle: string, spalten: string): Promise<Zeile[]> {
  try { return await lies<Zeile>(`${tabelle}?select=${spalten},mobil&limit=100000`) } catch { return lies<Zeile>(`${tabelle}?select=${spalten}&limit=100000`) }
}

async function neuerInteressent(a: Anruf): Promise<string> {
  const name = a.firma || a.anrufer_name!
  const zeile: Record<string, unknown> = { name, phone: a.nummer, contact_person: a.firma ? a.anrufer_name : null, kundenkategorie: 'Interessent' }
  try {
    const vorhanden = await lies<{ kundennummer: string }>('customers?select=kundennummer&kundennummer=not.is.null&limit=100000')
    const nr = naechsteNummer(vorhanden.map((x) => x.kundennummer))
    if (nr) zeile.kundennummer = nr
  } catch { /* Datenbank ohne Kundennummer */ }
  for (let i = 0; ; i++) {
    try { return (await neu<{ id: string }>('customers', zeile)).id } catch (e) {
      const t = String((e as Error).message)
      if (i < 2 && /kundenkategorie/.test(t)) delete zeile.kundenkategorie
      else if (i < 2 && /kundennummer/.test(t)) delete zeile.kundennummer
      else throw e
    }
  }
}

async function neueAnfrage(a: Anruf, customerId: string | null): Promise<{ id: string; nummer: string }> {
  const jahr = new Date().getFullYear()
  for (let versuch = 0; ; versuch++) {
    const vorhanden = await lies<{ nummer: string }>(`externe_anfragen?nummer=like.AF-${jahr}-*&select=nummer&limit=5000`)
    const nummer = naechsteAnfrageNummer(vorhanden.map((x) => x.nummer), jahr)
    try {
      const z = await neu<{ id: string }>('externe_anfragen', {
        nummer, status: 'neu', eingereicht_am: a.begonnen_am, customer_id: customerId,
        absender_name: a.anrufer_name || a.firma || 'Anrufer ohne Namen', absender_firma: a.firma, absender_telefon: a.nummer,
        baustelle_adresse: a.baustelle_adresse, wunschtermin: a.wunschtermin, beschreibung: a.zusammenfassung,
      })
      return { id: z.id, nummer }
    } catch (e) {
      if (versuch >= 3 || !/duplicate|unique|23505/i.test(String((e as Error).message))) throw e
    }
  }
}

export async function verarbeiteAnruf(a: Anruf): Promise<{ id: string; doppelt: boolean }> {
  const filter = `telefon_anrufe?extern_id=eq.${encodeURIComponent(a.extern_id)}&select=id`
  const alt = (await lies<{ id: string }>(filter))[0]
  if (alt) return { id: alt.id, doppelt: true }
  // Zuerst speichern (Status „zu prüfen“): Geht danach etwas schief, ist der Anruf trotzdem sichtbar.
  let anruf: { id: string }
  try { anruf = await neu<{ id: string }>('telefon_anrufe', { ...a }) } catch (e) {
    const da = (await lies<{ id: string }>(filter))[0]
    if (da) return { id: da.id, doppelt: true }
    throw e
  }

  const kunden = await mitMobil('customers', 'id,name,phone')
  const treffer = ordneNummerZu(a.nummer, kunden, await mitMobil('customer_contacts', 'id,customer_id,phone'))
  let zuordnung: string = treffer.art
  let customerId = treffer.art === 'kunde' ? treffer.customer_id : null
  const kontaktId = treffer.art === 'kunde' ? treffer.kontakt_id : null

  // Neuer Interessent nur bei einer Anfrage mit Namen und nur, wenn kein ähnlicher Kunde existiert.
  if (treffer.art === 'unbekannt' && a.anliegen === 'anfrage' && (a.firma || a.anrufer_name)) {
    const aehnlich = aehnlicheKunden({ name: a.firma || a.anrufer_name }, kunden.map((k) => ({ id: k.id, name: k.name ?? null })) as Parameters<typeof aehnlicheKunden>[1])
    if (aehnlich.length) zuordnung = 'aehnlich'
    else { customerId = await neuerInteressent(a); zuordnung = 'neu' }
  }
  const sicher = zuordnung === 'kunde' || zuordnung === 'neu'
  const teile: Record<string, unknown> = { zuordnung, customer_id: customerId, kontakt_id: kontaktId, status: sicher ? 'offen' : 'zu_pruefen', updated_at: new Date().toISOString() }

  if (customerId) {
    const projekte = await lies<{ id: string; adresse: string | null }>(`projects?customer_id=eq.${customerId}&select=id,adresse&limit=1000`)
    teile.project_id = findeBaustelle(a.baustelle_adresse, projekte)
  }
  await aendere(`telefon_anrufe?id=eq.${anruf.id}`, teile)

  const wer = a.firma || a.anrufer_name || a.nummer || 'unbekannte Nummer'
  let anfrage: { id: string; nummer: string } | null = null
  if (a.anliegen === 'anfrage') {
    anfrage = await neueAnfrage(a, customerId)
    await aendere(`telefon_anrufe?id=eq.${anruf.id}`, { anfrage_id: anfrage.id })
    await schreibeProtokoll(anfrage.id, { aktion: 'eingereicht', nach: 'neu', text: `Anfrage ${anfrage.nummer} telefonisch eingegangen.` })
    await benachrichtige(anfrage.id) // Fehler werden an der Anfrage vermerkt
  }

  const einstellung = (await lies<{ rueckruf_an: string | null }>('telefon_einstellungen?select=rueckruf_an'))[0]
  const aufgabe = await neu<{ id: string }>('aufgaben', {
    titel: `${a.dringlichkeit === 'notfall' ? 'NOTFALL – ' : a.dringlichkeit === 'dringend' ? 'DRINGEND – ' : ''}Rückruf: ${wer}`.slice(0, 200),
    beschreibung: [ANLIEGEN_LABEL[a.anliegen], a.nummer && `Telefon: ${a.nummer}`, a.zusammenfassung].filter(Boolean).join('\n').slice(0, 2000),
    zugewiesen_an: einstellung?.rueckruf_an ?? null,
    faellig: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()),
    bezug_art: anfrage ? 'anfrage' : customerId ? 'kunde' : 'allgemein',
    bezug_id: anfrage?.id ?? customerId,
    bezug_label: wer.slice(0, 200),
  })
  await aendere(`telefon_anrufe?id=eq.${anruf.id}`, { aufgabe_id: aufgabe.id })

  if (customerId) {
    const notiz = await neu<{ id: string }>('kunden_notizen', {
      customer_id: customerId, project_id: teile.project_id ?? null, kontakt_id: kontaktId, art: 'telefon', datum: a.begonnen_am,
      text: `${ANLIEGEN_LABEL[a.anliegen]}: ${a.zusammenfassung || 'ohne Angaben'}`, verfasser_name: 'Telefon',
    })
    await aendere(`telefon_anrufe?id=eq.${anruf.id}`, { notiz_id: notiz.id })
  }
  return { id: anruf.id, doppelt: false }
}
