"use client";

/**
 * Cloudflare Turnstile als Schutz vor automatisierten Registrierungen,
 * Anmeldeversuchen und Passwort-Mails (Sicherheitskonzept, Befund B8).
 *
 * - Meist unsichtbar („interaction-only“); nur bei Verdacht erscheint ein
 *   Kästchen zum Anklicken.
 * - Das Ergebnis (Token) prüft Supabase Auth serverseitig, sobald dort
 *   CAPTCHA eingeschaltet ist. Jeder Token gilt nur einmal → nach jedem
 *   Absenden zurücksetzen.
 * - Ohne NEXT_PUBLIC_TURNSTILE_SITE_KEY (z. B. lokal) wird nichts geladen;
 *   dann darf CAPTCHA in Supabase nicht eingeschaltet sein.
 */
import { useCallback, useEffect, useRef, useState } from "react";

const SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
const SKRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const captchaAktiv = SITE_KEY !== "";

type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let laden: Promise<void> | null = null;
function ladeSkript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!laden) {
    laden = new Promise((ok, fehler) => {
      const s = document.createElement("script");
      s.src = SKRIPT;
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => {
        laden = null;
        fehler(new Error("Turnstile konnte nicht geladen werden"));
      };
      document.head.appendChild(s);
    });
  }
  return laden;
}

export type CaptchaZustand = { token: string; bereit: boolean; fehler: string | null };

/** Liefert das Widget und den aktuellen Token; zuruecksetzen() nach jedem Absenden. */
export function useCaptcha() {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [z, setZ] = useState<CaptchaZustand>({ token: "", bereit: !captchaAktiv, fehler: null });

  useEffect(() => {
    if (!captchaAktiv) return;
    let aus = false;
    ladeSkript()
      .then(() => {
        if (aus || !box.current || !window.turnstile) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: SITE_KEY,
          language: "de",
          appearance: "interaction-only",
          callback: (t: string) => setZ({ token: t, bereit: true, fehler: null }),
          "expired-callback": () => setZ({ token: "", bereit: false, fehler: null }),
          "error-callback": () => {
            setZ({ token: "", bereit: false, fehler: "Die Sicherheitsprüfung ist fehlgeschlagen. Bitte laden Sie die Seite neu." });
            return true;
          },
        });
      })
      .catch(() => {
        if (!aus) setZ({ token: "", bereit: false, fehler: "Die Sicherheitsprüfung konnte nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung oder deaktivieren Sie Werbeblocker für diese Seite." });
      });
    return () => {
      aus = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, []);

  const zuruecksetzen = useCallback(() => {
    if (!captchaAktiv) return;
    setZ({ token: "", bereit: false, fehler: null });
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, []);

  const element = captchaAktiv ? <div ref={box} className="min-h-0 empty:hidden" aria-label="Sicherheitsprüfung" /> : null;
  return { element, ...z, zuruecksetzen };
}

export const CAPTCHA_WARTEN = "Einen Moment bitte – die Sicherheitsprüfung läuft noch. Versuchen Sie es gleich noch einmal.";
