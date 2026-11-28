// Link-Token für das Steuerberater-Paket (nur Server). Gespeichert wird nur der Hash; das Token steht allein im Link.
import { createHash, randomBytes } from 'node:crypto'

export const GUELTIG_TAGE = 7
export const neuesToken = (): string => randomBytes(32).toString('base64url')
export const hashToken = (t: string): string => createHash('sha256').update(t).digest('hex')
/** Form eines gültigen Tokens (43 Zeichen base64url); alles andere wird gar nicht erst nachgeschlagen */
export const tokenFormOk = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t)
