import "server-only";
import { inflateSync } from "node:zlib";
import sharp from "sharp";

/**
 * Inhaltliche Prüfung hochgeladener Dateien (Sicherheitskonzept, Befund B11).
 * Läuft ausschließlich auf dem eigenen Server – es werden keine Dateien an
 * Dritte geschickt.
 *
 * 1. Echter Dateityp anhand der Dateikennung (nicht der Angabe des Browsers)
 * 2. PDF: Ablehnung bei aktiven Inhalten (JavaScript, Programmstart,
 *    Formular-Versand, eingebettete Dateien, Multimedia) – auch in
 *    komprimierten Bereichen und bei verschleierten Namen (#xx)
 * 3. Bilder (JPG/PNG): neu erzeugt – entfernt versteckte Daten sowie
 *    Metadaten wie GPS-Standort; Drehung aus den Kameradaten wird übernommen
 *
 * Kein Virenscanner: Ein präpariertes PDF ohne aktive Inhalte kann diese
 * Prüfung bestehen. Dokumente deshalb im Browser ansehen (siehe README).
 */

export const MAX_BYTES = 10 * 1024 * 1024;

export type Dateityp = "application/pdf" | "image/jpeg" | "image/png";

export type PruefErgebnis =
  | { ok: true; typ: Dateityp; neu?: Buffer; hinweis?: string }
  | { ok: false; grund: string };

export function erkenneTyp(b: Buffer): Dateityp | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  // PDF: Kennung „%PDF-“ in den ersten 1024 Bytes (so verlangt es auch Acrobat)
  const kopf = b.subarray(0, 1024).toString("latin1");
  if (kopf.includes("%PDF-")) return "application/pdf";
  return null;
}

/* ---------- PDF ---------- */

/** Namen wie /J#61vaScript entschlüsseln, damit Verschleierung nicht hilft. */
function namenNormalisieren(s: string): string {
  return s.replace(/\/[^\s/[\]<>(){}%]*/g, (n) => (n.includes("#") ? n.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : n));
}

const GEFAEHRLICH: { muster: RegExp; grund: "aktiv" | "eingebettet" }[] = [
  { muster: /\/(JavaScript|JS)(?![A-Za-z0-9])/, grund: "aktiv" },
  { muster: /\/Launch(?![A-Za-z0-9])/, grund: "aktiv" },
  { muster: /\/(SubmitForm|ImportData|GoToE)(?![A-Za-z0-9])/, grund: "aktiv" },
  { muster: /\/RichMedia/, grund: "aktiv" },
  { muster: /\/EmbeddedFiles?(?![A-Za-z0-9])/, grund: "eingebettet" },
];

const MAX_ENTPACKT_GESAMT = 80 * 1024 * 1024;
const MAX_ENTPACKT_STREAM = 20 * 1024 * 1024;
const MAX_STREAMS = 2000;

/** Komprimierte Bereiche (FlateDecode) entpacken – dort verstecken sich Objekte gern. */
function entpackteStreams(roh: string): string[] {
  const teile: string[] = [];
  let summe = 0;
  let anzahl = 0;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(roh)) && anzahl < MAX_STREAMS) {
    const start = m.index + m[0].length;
    const ende = roh.indexOf("endstream", start);
    if (ende < 0) break;
    const dict = roh.slice(Math.max(0, m.index - 600), m.index);
    re.lastIndex = ende + 9;
    anzahl++;
    const letztesDict = dict.slice(dict.lastIndexOf("<<"));
    if (!/\/(FlateDecode|Fl)\b/.test(letztesDict)) continue;
    if (/\/Subtype\s*\/Image/.test(letztesDict)) continue; // Bilddaten: keine Objekte darin
    try {
      const daten = inflateSync(Buffer.from(roh.slice(start, ende), "latin1"), { maxOutputLength: MAX_ENTPACKT_STREAM });
      summe += daten.length;
      if (summe > MAX_ENTPACKT_GESAMT) break;
      teile.push(daten.toString("latin1"));
    } catch {
      /* beschädigter oder verschlüsselter Bereich – Rohdaten werden trotzdem geprüft */
    }
  }
  return teile;
}

const NEU_SPEICHERN = "Bitte speichern Sie das Dokument neu als PDF – zum Beispiel über „Drucken“ → „Als PDF speichern“ – oder scannen Sie es ein und laden Sie es dann erneut hoch.";

function pruefePdf(b: Buffer): PruefErgebnis {
  const roh = b.toString("latin1");
  const verschluesselt = /\/Encrypt(?![A-Za-z0-9])/.test(roh);
  const texte = [roh, ...(verschluesselt ? [] : entpackteStreams(roh))];
  for (const t of texte) {
    const n = namenNormalisieren(t);
    for (const g of GEFAEHRLICH) {
      if (g.muster.test(n)) {
        return {
          ok: false,
          grund:
            g.grund === "eingebettet"
              ? `Die PDF enthält eingebettete Dateien. ${NEU_SPEICHERN}`
              : `Die PDF enthält aktive Inhalte (z. B. Skripte), die wir aus Sicherheitsgründen nicht annehmen. ${NEU_SPEICHERN}`,
        };
      }
    }
  }
  return {
    ok: true,
    typ: "application/pdf",
    hinweis: verschluesselt ? "Verschlüsselte PDF – Inhalt nur eingeschränkt prüfbar" : undefined,
  };
}

/* ---------- Bilder ---------- */

async function bildNeuSpeichern(b: Buffer, typ: "image/jpeg" | "image/png"): Promise<PruefErgebnis> {
  try {
    const bild = sharp(b, { failOn: "error", limitInputPixels: 80_000_000 }).rotate(); // Drehung übernehmen, Metadaten fallen weg
    const meta = await sharp(b, { failOn: "error", limitInputPixels: 80_000_000 }).metadata();
    if ((typ === "image/jpeg" && meta.format !== "jpeg") || (typ === "image/png" && meta.format !== "png"))
      return { ok: false, grund: "Die Bilddatei ist beschädigt oder kein echtes JPG bzw. PNG." };
    const gross = Math.max(meta.width ?? 0, meta.height ?? 0) > 5000;
    const kette = gross ? bild.resize({ width: 5000, height: 5000, fit: "inside", withoutEnlargement: true }) : bild;
    const neu = typ === "image/jpeg" ? await kette.jpeg({ quality: 88 }).toBuffer() : await kette.png({ compressionLevel: 9 }).toBuffer();
    return { ok: true, typ, neu };
  } catch {
    return { ok: false, grund: "Die Bilddatei ist beschädigt und kann nicht geöffnet werden. Bitte fotografieren oder scannen Sie das Dokument erneut." };
  }
}

/* ---------- Einstieg ---------- */

export async function pruefeInhalt(b: Buffer): Promise<PruefErgebnis> {
  if (b.length === 0) return { ok: false, grund: "Die Datei ist leer." };
  if (b.length > MAX_BYTES) return { ok: false, grund: "Die Datei ist größer als 10 MB." };
  const typ = erkenneTyp(b);
  if (!typ) return { ok: false, grund: "Die Datei ist kein echtes PDF, JPG oder PNG – möglicherweise wurde nur die Endung geändert." };
  if (typ === "application/pdf") return pruefePdf(b);
  return bildNeuSpeichern(b, typ);
}
