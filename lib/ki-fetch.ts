import { pseudonymisiereText } from './ki-dsgvo';
import { kiIstAktiv, KI_AUS_MELDUNG } from './ki-schalter';
import { istClaudeModell, zuClaudeBody, vonClaudeAntwort, zuClaudeOcrBody, vonClaudeOcrAntwort, claudeApiKey, CLAUDE_URL, CLAUDE_VERSION } from './ki-claude';

// ============================================================
// SCAFFOLD OS – KI-Aufruf mit automatischer Wiederholung bei
// Ratenbegrenzung (429)
//
// Mehrere Funktionen (Grundriss-Analyse, CAD-Datei-Upload,
// Foto-Analyse, DIN-Check, Routen-KI, Prognose) rufen dieselbe
// externe KI-API auf. Bei kurzzeitiger Überlastung antwortet die
// API mit Status 429 ("rate_limit_exceeded") – das ist eine externe
// Begrenzung des KI-Anbieters, die wir nicht abschalten können, aber
// in den allermeisten Fällen reicht ein kurzer, automatischer erneuter
// Versuch, statt den Nutzer sofort mit einem rohen Fehler zu
// konfrontieren.
//
// Strategie: bis zu 3 Versuche, mit wachsender Wartezeit
// (1s → 2s → 4s). Ein vom Anbieter mitgeschickter "Retry-After"-Header
// hat Vorrang vor der eigenen Schätzung.
// ============================================================

export async function kiFetchMitRetry(url: string, init: RequestInit, maxVersuche = 3): Promise<Response> {
  // KI-Schalter (Einstellungen → KI-Funktionen): aus = keine Anfrage an einen KI-Dienst, egal von welcher Stelle sie kommt.
  if (!(await kiIstAktiv())) {
    return new Response(JSON.stringify({ error: { message: KI_AUS_MELDUNG } }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  }
  init = dsgvoBodyVorbereiten(init); // Phase 64: einmalig, vor dem 1. Versuch
  // Modellname "claude-…": Aufruf geht an Anthropic (Messages-API), Antwort wird ins bekannte Format übersetzt.
  const claude = claudeVorbereiten(url, init);
  if (claude) { url = claude.url; init = claude.init; }
  let letzteResponse: Response | null = null;
  for (let versuch = 1; versuch <= maxVersuche; versuch++) {
    const res = await fetch(url, init);
    if (res.status !== 429 && res.status !== 529) return claude ? await claudeAntwort(res, claude.jsonErwartet, claude.ocr) : res;

    letzteResponse = res;
    if (versuch === maxVersuche) break; // letzter Versuch fehlgeschlagen, nicht mehr warten

    const retryAfterHeader = res.headers.get('retry-after');
    const wartenMs = retryAfterHeader
      ? Math.min(Number(retryAfterHeader) * 1000 || 1000, 10000)
      : Math.pow(2, versuch - 1) * 1000; // 1s, 2s, 4s
    await new Promise((resolve) => setTimeout(resolve, wartenMs));
  }
  return claude ? await claudeAntwort(letzteResponse!, claude.jsonErwartet, claude.ocr) : letzteResponse!;
}

/** Freundliche deutsche Fehlermeldung für eine (nach allen Versuchen weiterhin) 429-Antwort. */
export const KI_UEBERLASTET_MELDUNG =
  'Die KI ist gerade stark ausgelastet (zu viele Anfragen in kurzer Zeit). Automatisch dreimal erneut versucht – bitte in ein bis zwei Minuten noch einmal probieren.';

// ============================================================
// Phase 64 (DSGVO-Härtung): Pseudonymisierung VOR dem Versand
// ------------------------------------------------------------
// Wenn der Body ein JSON-String mit einem messages-Array ist
// (OpenAI-/Mistral-Chat-Format), wird jeder String-Content
// durch pseudonymisiereText() geschleust, BEVOR die erste
// Anfrage abgesetzt wird. FormData-Bodies (z. B. Sprachnotiz-
// Audio) werden NICHT angetastet – dafür gilt AVV + EU-Endpoint
// (siehe README-Phase64). Fail-open: Body lässt sich nicht
// parsen → unverändert senden (Verfügbarkeit vor Härtung,
// der AVV fängt den Restfall ab).
// ============================================================
function dsgvoBodyVorbereiten(init: RequestInit): RequestInit {
  try {
    if (typeof init.body !== 'string') return init; // z. B. FormData (Audio)
    const ct = new Headers(init.headers).get('content-type') || '';
    if (!ct.includes('application/json')) return init;
    const parsed = JSON.parse(init.body);
    if (!parsed || !Array.isArray(parsed.messages)) return init;
    for (const m of parsed.messages) {
      if (m && typeof m.content === 'string') {
        m.content = pseudonymisiereText(m.content);
      }
    }
    return { ...init, body: JSON.stringify(parsed) };
  } catch (err) {
    console.error('[KI-DSGVO] Body-Vorbereitung fehlgeschlagen, Original wird gesendet:', err);
    return init;
  }
}


// ------------------------------------------------------------
// Claude (Anthropic) – siehe lib/ki-claude.ts
// ------------------------------------------------------------
function claudeVorbereiten(url: string, init: RequestInit): { url: string; init: RequestInit; jsonErwartet: boolean; ocr: boolean } | null {
  try {
    const ocr = url.endsWith('/ocr');
    if (typeof init.body !== 'string' || !(ocr || url.endsWith('/chat/completions'))) return null;
    const parsed = JSON.parse(init.body);
    if (!istClaudeModell(parsed?.model)) return null;
    const key = claudeApiKey();
    if (!key) throw new Error('ANTHROPIC_API_KEY ist nicht hinterlegt (Vercel → Settings → Environment Variables).');
    return {
      url: CLAUDE_URL,
      jsonErwartet: !ocr && parsed?.response_format?.type === 'json_object',
      ocr,
      init: {
        ...init,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': CLAUDE_VERSION },
        body: ocr ? zuClaudeOcrBody(init.body) : zuClaudeBody(init.body),
      },
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('ANTHROPIC_API_KEY')) throw err;
    return null;
  }
}

async function claudeAntwort(res: Response, jsonErwartet: boolean, ocr = false): Promise<Response> {
  if (!res.ok) return res; // Fehlertext wird von den Aufrufern unverändert angezeigt
  const json = await res.json();
  return new Response(JSON.stringify(ocr ? vonClaudeOcrAntwort(json) : vonClaudeAntwort(json, jsonErwartet)), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
