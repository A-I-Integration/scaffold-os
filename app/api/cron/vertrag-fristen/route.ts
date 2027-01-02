import { NextRequest, NextResponse } from 'next/server'
import { pruefeCronAufruf } from '@/lib/cron-auth'
import { aufgabeTitel, DRINGEND_TAGE, fristStand, kuendigungBis, tageBis, vertragNummer } from '@/lib/vertraege'

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an Vertragsfristen (täglich, vercel.json)
// Legt für Administrator und Disposition EINE Aufgabe je Vertrag und Kündigungstermin an, sobald die Kündigung
// in 30 Tagen oder weniger fällig ist. Keine Mails, nichts an Kunden. Mitarbeiterverträge nur für Administratoren.
// Wiederholte Läufe legen nichts doppelt an (Titel enthält das Kündigungsdatum).
// ============================================================

export const maxDuration = 60
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req)
  if (cronFehler) return cronFehler
  try {
    const tag = heute()
    const vr = await fetch(`${url}/rest/v1/vertraege?status=eq.aktiv&ende=not.is.null&select=id,vertrag_nr,art,titel,ende,kuendigungsfrist_tage,verlaengerung_monate,status&limit=5000`, { headers })
    if (!vr.ok) return NextResponse.json({ ok: true, aufgaben: 0, hinweis: 'Tabelle fehlt oder leer' })
    const vertraege = (await vr.json()) as { id: string; vertrag_nr: number; art: string; titel: string; ende: string; kuendigungsfrist_tage: number | null; verlaengerung_monate: number | null; status: string }[]
    const faellig = vertraege.flatMap((v) => {
      if (fristStand(v, tag) === 'inaktiv') return []
      const kb = kuendigungBis(v, tag)
      if (!kb) return []
      const t = tageBis(kb, tag)
      return t >= 0 && t <= DRINGEND_TAGE ? [{ ...v, kb }] : []
    })
    if (faellig.length === 0) return NextResponse.json({ ok: true, aufgaben: 0 })
    const pr = await fetch(`${url}/rest/v1/profiles?role=in.(admin,disponent)&select=id,role`, { headers })
    if (!pr.ok) return NextResponse.json({ ok: true, aufgaben: 0 })
    const personen = (await pr.json()) as { id: string; role: string }[]
    const vorhandenRes = await fetch(`${url}/rest/v1/aufgaben?bezug_id=in.(${faellig.map((f) => f.id).join(',')})&select=bezug_id,zugewiesen_an,titel&limit=5000`, { headers })
    if (!vorhandenRes.ok) return NextResponse.json({ ok: true, aufgaben: 0 })
    const vorhanden = new Set(((await vorhandenRes.json()) as { bezug_id: string; zugewiesen_an: string; titel: string }[]).map((a) => `${a.bezug_id}|${a.zugewiesen_an}|${a.titel}`))
    const neu: Record<string, unknown>[] = []
    for (const f of faellig) {
      const titel = aufgabeTitel(f.titel, f.kb)
      for (const p of personen) {
        if (f.art === 'mitarbeiter' && p.role !== 'admin') continue
        if (vorhanden.has(`${f.id}|${p.id}|${titel}`)) continue
        neu.push({
          titel, zugewiesen_an: p.id, faellig: f.kb, bezug_art: 'allgemein', bezug_id: f.id, bezug_label: `Vertrag ${vertragNummer(f.vertrag_nr)}`,
          beschreibung: 'Bitte prüfen, ob der Vertrag verlängert werden soll, und ihn sonst rechtzeitig kündigen. Den Vertrag findest du unter „Verträge“.',
        })
      }
    }
    if (neu.length > 0) {
      const r = await fetch(`${url}/rest/v1/aufgaben`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(neu) })
      if (!r.ok) throw new Error(await r.text())
    }
    return NextResponse.json({ ok: true, aufgaben: neu.length })
  } catch (e) {
    console.error('vertrag-fristen Cron:', e)
    return NextResponse.json({ ok: false, error: 'Fehler beim Anlegen der Aufgaben' }, { status: 500 })
  }
}
