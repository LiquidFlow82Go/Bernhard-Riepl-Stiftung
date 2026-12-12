"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { abmelden } from "@/lib/auth";
import { pruefeCode, starteEinrichtung, zweiFaktorStatus, type Einrichtung } from "@/lib/zweiFaktor";
import { sicheresZiel } from "@/lib/weiterleitung";
import { Button } from "../ui/Button";
import { Textfeld } from "../ui/Feld";
import { Hinweisbox } from "../ui/Diverses";

/** Nur bekannte interne Ziele nach der Code-Eingabe. */
function ziel(weiter: string | null): string {
  const z = sicheresZiel(weiter, "/stiftungsvorstand");
  return z.startsWith("/stiftungsvorstand") || z === "/passwort-neu" ? z : "/stiftungsvorstand";
}

type Phase = { art: "laedt" } | { art: "code"; faktorId: string } | { art: "einrichten"; e: Einrichtung | null } | { art: "fehler"; text: string };

export function ZweiFaktorFormular() {
  const router = useRouter();
  const weiter = ziel(useSearchParams().get("weiter"));
  const [phase, setPhase] = useState<Phase>({ art: "laedt" });
  const [code, setCode] = useState("");
  const [feldFehler, setFeldFehler] = useState<string | undefined>();
  const [allg, setAllg] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const allgRef = useRef<HTMLDivElement>(null);
  const gestartet = useRef(false);

  useEffect(() => {
    if (gestartet.current) return;
    gestartet.current = true;
    (async () => {
      const s = await zweiFaktorStatus().catch(() => null);
      if (!s) return setPhase({ art: "fehler", text: "Ihr Anmeldestatus konnte nicht geprüft werden. Bitte melden Sie sich erneut an." });
      if (s.art === "fertig") {
        router.replace(weiter);
        return;
      }
      if (s.art === "code") return setPhase({ art: "code", faktorId: s.faktorId });
      setPhase({ art: "einrichten", e: null });
      const r = await starteEinrichtung();
      setPhase(r.ok ? { art: "einrichten", e: r.e } : { art: "fehler", text: r.fehler });
    })();
  }, [router, weiter]);

  async function senden(ev: FormEvent) {
    ev.preventDefault();
    setAllg(null);
    const c = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(c)) {
      setFeldFehler("Bitte geben Sie den 6-stelligen Code aus Ihrer App ein.");
      document.getElementById("zf-code")?.focus();
      return;
    }
    const faktorId = phase.art === "code" ? phase.faktorId : phase.art === "einrichten" ? phase.e?.faktorId : undefined;
    if (!faktorId) return;
    setFeldFehler(undefined);
    setLaeuft(true);
    const r = await pruefeCode(faktorId, c);
    setLaeuft(false);
    if (!r.ok) {
      setAllg(r.fehler);
      setCode("");
      requestAnimationFrame(() => allgRef.current?.focus());
      return;
    }
    router.replace(weiter);
    router.refresh();
  }

  async function andersAnmelden() {
    await abmelden();
    router.replace("/login");
    router.refresh();
  }

  if (phase.art === "laedt") return <p role="status">Anmeldestatus wird geprüft …</p>;
  if (phase.art === "fehler")
    return (
      <div className="grid gap-6">
        <Hinweisbox art="fehler" rolle="alert">{phase.text}</Hinweisbox>
        <div><Button variante="sekundaer" onClick={andersAnmelden}>Zur Anmeldung</Button></div>
      </div>
    );

  const einrichten = phase.art === "einrichten";
  return (
    <form noValidate onSubmit={senden} className="grid gap-6">
      {einrichten && (
        <div className="grid gap-5">
          <ol className="list-decimal pl-5 grid gap-2 text-base leading-[1.6]">
            <li>Installieren Sie auf Ihrem Smartphone eine Authenticator-App, zum Beispiel Google Authenticator, Microsoft Authenticator oder die Passwörter-App auf dem iPhone.</li>
            <li>Scannen Sie in der App den folgenden QR-Code.</li>
            <li>Geben Sie den 6-stelligen Code ein, den die App anzeigt.</li>
          </ol>
          {phase.e ? (
            <div className="flex flex-col sm:flex-row gap-6 items-start">
              {/* eslint-disable-next-line @next/next/no-img-element -- QR-Code als data:-URL von Supabase */}
              <img src={phase.e.qrCode} alt="QR-Code zum Einrichten der Authenticator-App" width={176} height={176} className="bg-white p-2 border border-neutral-400 rounded-lg" />
              <div className="text-sm leading-5 text-neutral-700 min-w-0">
                <p>Scannen nicht möglich? Geben Sie in der App diesen Schlüssel von Hand ein:</p>
                <p className="mt-2 font-mono text-base text-neutral-900 break-all select-all">{phase.e.geheimnis}</p>
              </div>
            </div>
          ) : (
            <p role="status">QR-Code wird erstellt …</p>
          )}
        </div>
      )}
      {!einrichten && <p className="text-base leading-[1.6]">Öffnen Sie Ihre Authenticator-App und geben Sie den aktuellen 6-stelligen Code für die Bernhard Riepl Stiftung ein.</p>}

      <div ref={allgRef} tabIndex={-1} className="focus:outline-none">
        {allg && <Hinweisbox art="fehler" rolle="alert">{allg}</Hinweisbox>}
      </div>
      <Textfeld
        id="zf-code"
        label="Code aus der App"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        fehler={feldFehler}
        pflicht
        className="max-w-[260px]"
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Button type="submit" gross disabled={laeuft || (einrichten && !phase.e)}>
          {laeuft ? "Wird geprüft …" : einrichten ? "Einrichtung abschließen" : "Bestätigen"}
        </Button>
        <button type="button" onClick={andersAnmelden} className="underline underline-offset-4 text-neutral-800">
          Abmelden
        </button>
      </div>
      {!einrichten && (
        <p className="text-sm leading-5 text-neutral-700">
          Kein Zugriff mehr auf Ihr Smartphone? Wenden Sie sich an den Administrator der Webseite. Er setzt die Zwei-Faktor-Anmeldung zurück, danach richten Sie sie neu ein.
        </p>
      )}
    </form>
  );
}
