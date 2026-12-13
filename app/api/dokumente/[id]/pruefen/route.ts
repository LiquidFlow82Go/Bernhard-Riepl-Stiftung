import { supabaseAdmin } from "@/lib/supabase/admin";
import { DOKUMENTE_BUCKET } from "@/lib/supabase/env";
import { pruefeInhalt } from "@/lib/server/dateipruefung";
import { antwort, istRatRolle, sitzung } from "@/lib/server/zugriff";

export const runtime = "nodejs";
export const maxDuration = 60;
// Datenschutz: In Logs nur Dokument-IDs, nie Dateinamen oder Inhalte.

const ARTEN = {
  antrag: { tabelle: "dokumente", bucket: DOKUMENTE_BUCKET },
  initiative: { tabelle: "initiativ_dokumente", bucket: "initiativen" },
} as const;

/**
 * Prüft eine gerade hochgeladene Datei (Sicherheitskonzept B11).
 * POST /api/dokumente/<id>/pruefen?art=antrag|initiative
 * - bestanden: Status „geprueft“, Bilder werden ohne Metadaten neu gespeichert
 * - durchgefallen: Datei und Eintrag werden gelöscht, Antwort 422 mit Grund
 * Antragsteller dürfen nur Dokumente eigener Anträge prüfen lassen,
 * Initiativ-Dokumente nur Stiftungsvorstand und Admin.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const artName = new URL(request.url).searchParams.get("art");
  if (!/^[0-9a-f-]{36}$/i.test(id) || (artName !== "antrag" && artName !== "initiative")) return antwort(400, { fehler: "Ungültige Anfrage." });
  const art = ARTEN[artName];

  const s = await sitzung();
  if (!s) return antwort(401, { fehler: "Bitte melden Sie sich an." });
  const rat = istRatRolle(s.rolle);

  const admin = supabaseAdmin();
  const spalten = artName === "antrag" ? "id, speicherpfad, pruefung, antrag_id" : "id, speicherpfad, pruefung";
  const { data: dok } = await admin.from(art.tabelle).select(spalten).eq("id", id).maybeSingle();
  const d = dok as { id: string; speicherpfad: string; pruefung: string; antrag_id?: string } | null;
  if (!d) return antwort(404, { fehler: "Dokument nicht gefunden." });

  // Berechtigung
  if (artName === "initiative" && !rat) return antwort(403, { fehler: "Keine Berechtigung." });
  if (artName === "antrag" && !rat) {
    const { data: a } = await admin.from("antraege").select("benutzer_id").eq("id", d.antrag_id!).maybeSingle();
    if (!a || (a as { benutzer_id: string }).benutzer_id !== s.id) return antwort(403, { fehler: "Keine Berechtigung." });
  }

  if (d.pruefung === "geprueft") return antwort(200, { ok: true, bereits: true });

  const { data: datei, error: ladeFehler } = await admin.storage.from(art.bucket).download(d.speicherpfad);
  if (ladeFehler || !datei) {
    console.error("Dateiprüfung: Datei nicht ladbar", id);
    return antwort(502, { fehler: "Die Datei konnte gerade nicht geprüft werden." });
  }

  const ergebnis = await pruefeInhalt(Buffer.from(await datei.arrayBuffer()));

  if (!ergebnis.ok) {
    await admin.storage.from(art.bucket).remove([d.speicherpfad]);
    await admin.from(art.tabelle).delete().eq("id", id);
    console.warn("Dateiprüfung: abgelehnt und gelöscht", id);
    return antwort(422, { ok: false, grund: ergebnis.grund });
  }

  let groesse: number | undefined;
  if (ergebnis.neu) {
    const { error } = await admin.storage
      .from(art.bucket)
      .upload(d.speicherpfad, ergebnis.neu, { contentType: ergebnis.typ, upsert: true });
    if (error) {
      console.error("Dateiprüfung: Bild nicht ersetzbar", id);
      return antwort(502, { fehler: "Die Datei konnte gerade nicht geprüft werden." });
    }
    groesse = ergebnis.neu.length;
  }

  await admin
    .from(art.tabelle)
    .update({
      pruefung: "geprueft",
      pruef_hinweis: ergebnis.hinweis ?? null,
      geprueft_am: new Date().toISOString(),
      mime_type: ergebnis.typ,
      ...(groesse !== undefined ? { groesse } : {}),
    })
    .eq("id", id);

  return antwort(200, { ok: true, hinweis: ergebnis.hinweis ?? null });
}
