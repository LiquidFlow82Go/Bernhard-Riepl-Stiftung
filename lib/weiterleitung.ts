/**
 * Prüft Weiterleitungsziele aus der Adresszeile (Parameter „weiter“).
 * Erlaubt sind nur Pfade in den eigenen Bereichen der Webseite.
 * Verhindert offene Weiterleitungen auf fremde Seiten, z. B. „//boese.de“
 * oder „/\boese.de“ (Browser lesen den Backslash wie einen Schrägstrich).
 * (Sicherheitskonzept, Befund B4)
 */
const BEREICHE = ["/konto", "/antrag", "/stiftungsvorstand", "/passwort-neu", "/zwei-faktor"];

export function sicheresZiel(weiter: string | null | undefined, ersatz: string): string {
  if (!weiter) return ersatz;
  // Nur druckbare ASCII-Zeichen ohne Backslash; Pfad, optional mit Query
  if (!/^\/[A-Za-z0-9\-._~/?=&%]*$/.test(weiter)) return ersatz;
  if (weiter.startsWith("//") || weiter.includes("/../") || weiter.endsWith("/..")) return ersatz;
  const pfad = weiter.split("?")[0];
  if (!BEREICHE.some((b) => pfad === b || pfad.startsWith(b + "/"))) return ersatz;
  return weiter;
}
