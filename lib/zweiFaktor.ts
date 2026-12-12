/**
 * Zwei-Faktor-Anmeldung (TOTP) für Stiftungsvorstand und Admin.
 * Ein Faktor je Konto. Verliert jemand das Gerät, löscht der Admin den
 * Faktor in Supabase (Authentication → Users); beim nächsten Login wird
 * er neu eingerichtet (siehe README, „Zwei-Faktor: Notfall“).
 */
import type { AuthError } from "@supabase/supabase-js";
import { supabase } from "./supabase/client";

export type ZweiFaktorStatus =
  | { art: "fertig" } // Sitzung hat bereits den zweiten Faktor
  | { art: "code"; faktorId: string } // Faktor eingerichtet, Code nötig
  | { art: "einrichten" }; // noch kein Faktor

export interface Einrichtung {
  faktorId: string;
  qrCode: string; // SVG als data:-URL
  geheimnis: string; // für manuelle Eingabe in der App
}

function fehlerText(e: AuthError | Error | null | undefined): string {
  const code = (e as AuthError | undefined)?.code ?? "";
  const msg = e?.message ?? "";
  if (code === "mfa_verification_failed" || /invalid totp|verification failed|invalid code/i.test(msg))
    return "Der Code ist nicht korrekt oder abgelaufen. Bitte geben Sie den aktuellen Code aus Ihrer App ein.";
  if (code === "mfa_challenge_expired" || /expired/i.test(msg))
    return "Die Anfrage ist abgelaufen. Bitte geben Sie den aktuellen Code erneut ein.";
  if (/rate limit|too many/i.test(msg)) return "Zu viele Versuche. Bitte warten Sie einen Moment.";
  if (/fetch|network/i.test(msg)) return "Keine Verbindung zum Server. Bitte prüfen Sie Ihre Internetverbindung.";
  return "Das hat leider nicht geklappt. Bitte versuchen Sie es erneut.";
}

export async function zweiFaktorStatus(): Promise<ZweiFaktorStatus> {
  const sb = supabase();
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") return { art: "fertig" };
  const { data } = await sb.auth.mfa.listFactors();
  const totp = data?.totp?.find((f) => f.status === "verified");
  return totp ? { art: "code", faktorId: totp.id } : { art: "einrichten" };
}

/** Startet die Einrichtung; räumt vorher nicht abgeschlossene Versuche auf. */
export async function starteEinrichtung(): Promise<{ ok: true; e: Einrichtung } | { ok: false; fehler: string }> {
  try {
    const sb = supabase();
    const { data: liste } = await sb.auth.mfa.listFactors();
    for (const f of liste?.all ?? []) {
      if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await sb.auth.mfa.enroll({
      factorType: "totp",
      issuer: "Bernhard Riepl Stiftung",
      friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}`,
    });
    if (error || !data) return { ok: false, fehler: fehlerText(error) };
    return { ok: true, e: { faktorId: data.id, qrCode: data.totp.qr_code, geheimnis: data.totp.secret } };
  } catch (e) {
    return { ok: false, fehler: fehlerText(e as Error) };
  }
}

/** Prüft einen 6-stelligen Code (beim Einrichten und bei jeder Anmeldung). */
export async function pruefeCode(faktorId: string, code: string): Promise<{ ok: true } | { ok: false; fehler: string }> {
  try {
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId: faktorId, code: code.replace(/\s/g, "") });
    if (error) return { ok: false, fehler: fehlerText(error) };
    return { ok: true };
  } catch (e) {
    return { ok: false, fehler: fehlerText(e as Error) };
  }
}
