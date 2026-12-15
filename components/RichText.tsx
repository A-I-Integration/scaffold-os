import { FARBEN, parseRich } from '@/lib/rich-text'

/** Zeigt Text mit Markierungen ([b], [i], [u], Farben) formatiert an. Zeilenumbrüche bleiben erhalten. */
export default function RichText({ text }: { text: string }) {
  return (
    <>
      {parseRich(text).map((s, i) => (
        <span key={i} style={{ fontWeight: s.b ? 700 : undefined, fontStyle: s.i ? 'italic' : undefined, textDecoration: s.u ? 'underline' : undefined, color: s.farbe ? `rgb(${FARBEN[s.farbe].join(',')})` : undefined }}>{s.text}</span>
      ))}
    </>
  )
}
