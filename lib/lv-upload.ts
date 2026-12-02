import { sichererName } from '@/lib/rechnung-anhang'

// Große LV-Dateien (über 4 MB) lädt der Browser direkt in den privaten Speicher, weil der Hoster pro Anfrage nur ca. 4,5 MB annimmt.
// Der Server liest die Datei von dort, wertet sie aus und löscht sie wieder. Pfad: lv-temp/<Benutzer-ID>/<Zufall>-<Name>.
export const LV_TEMP_PREFIX = 'lv-temp/'
export const LV_DIREKT_AB_BYTES = 4 * 1024 * 1024
export const LV_MAX_BYTES = 15 * 1024 * 1024

export function lvTempPfad(userId: string, dateiname: string, zufall: string): string {
  return `${LV_TEMP_PREFIX}${userId}/${zufall}-${sichererName(dateiname)}`
}

/** Gehört der Pfad zu diesem Benutzer und enthält er keine Tricks wie „..“? */
export function lvPfadGehoertZu(userId: string, pfad: string): boolean {
  return pfad.startsWith(`${LV_TEMP_PREFIX}${userId}/`) && !pfad.includes('..') && !pfad.includes('//') && pfad.split('/').length === 3
}
