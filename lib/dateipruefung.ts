/**
 * Dateiprüfung im Browser (Sicherheitskonzept B11):
 * - pruefeKennung(): echte Dateikennung vor dem Hochladen (schnelle Rückmeldung)
 * - lassePruefen(): stößt nach dem Hochladen die verbindliche Prüfung auf dem
 *   Server an (/api/dokumente/<id>/pruefen). Durchgefallene Dateien löscht der Server.
 */
import { pruefeDatei } from "./dokumente";

export type PruefStatus = "offen" | "geprueft";

async function kopf(f: File): Promise<Uint8Array> {
  return new Uint8Array(await f.slice(0, 1024).arrayBuffer());
}

/** Format, Größe und echte Dateikennung (PDF, JPG, PNG) prüfen. */
export async function pruefeDateiVollstaendig(f: File): Promise<string | null> {
  const p = pruefeDatei(f);
  if (p) return p;
  try {
    const b = await kopf(f);
    const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);
    const pdf = new TextDecoder("latin1").decode(b).includes("%PDF-");
    if (!jpg && !png && !pdf) return `„${f.name}“ ist kein echtes PDF, JPG oder PNG – möglicherweise wurde nur die Endung geändert.`;
  } catch {
    /* Lesen nicht möglich – der Server prüft ohnehin */
  }
  return null;
}

export type PruefAntwort = { ok: true; hinweis?: string | null; offen?: boolean } | { ok: false; grund: string };

/** Verbindliche Prüfung auf dem Server. Bei Netzproblemen bleibt die Datei „offen“ und wird später geprüft. */
export async function lassePruefen(art: "antrag" | "initiative", id: string): Promise<PruefAntwort> {
  try {
    const r = await fetch(`/api/dokumente/${id}/pruefen?art=${art}`, { method: "POST" });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; grund?: string; hinweis?: string | null };
    if (r.status === 422) return { ok: false, grund: j.grund ?? "Die Datei wurde bei der Sicherheitsprüfung abgelehnt." };
    if (!r.ok) return { ok: true, offen: true };
    return { ok: true, hinweis: j.hinweis ?? null };
  } catch {
    return { ok: true, offen: true };
  }
}
