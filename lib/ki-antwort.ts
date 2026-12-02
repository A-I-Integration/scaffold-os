// ============================================================
// SCAFFOLD OS – Text aus einer KI-Antwort holen
//
// Bei OpenAI-kompatiblen Schnittstellen (auch Mistral) ist `message.content` meist ein Text, bei manchen Modellen aber eine Liste von
// Teilen, z. B. [{ type: 'text', text: '…' }]. Wer dann `.trim()` aufruft, bekommt „trim is not a function".
// Diese Funktion liefert in beiden Fällen den zusammengesetzten Text; alles andere ergibt einen leeren Text.
// ============================================================
export function kiText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((teil) => {
        if (typeof teil === 'string') return teil
        if (teil && typeof teil === 'object') {
          const t = (teil as { text?: unknown }).text
          if (typeof t === 'string') return t
        }
        return ''
      })
      .join('')
  }
  return ''
}
