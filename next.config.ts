import type { NextConfig } from "next";

/**
 * Sicherheits-Header (Sicherheitskonzept, Befund B2).
 *
 * Content-Security-Policy: Die Seite lädt Skripte, Styles, Schriften und Bilder
 * nur von sich selbst und spricht nur mit dem eigenen Supabase-Projekt.
 * 'unsafe-inline' bei Skripten braucht Next.js für seine eingebetteten
 * Startdaten (ohne Nonce bleiben die Seiten statisch und schnell); bei Styles
 * brauchen es React-Inline-Styles und framer-motion.
 * blob: erlaubt die lokal erzeugten PDFs und das Öffnen hochgeladener Dokumente.
 */
const SUPABASE = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const SUPABASE_WS = SUPABASE.replace(/^http/, "ws");
// Vercel blendet auf Vorschau-Deployments eine Kommentar-Leiste ein (vercel.live).
const VORSCHAU = process.env.VERCEL_ENV === "preview";
const VERCEL_LIVE = VORSCHAU ? " https://vercel.live https://*.vercel.live" : "";
// Cloudflare Turnstile (CAPTCHA bei Anmeldung, Registrierung, Passwort vergessen – Befund B8)
const TURNSTILE = " https://challenges.cloudflare.com";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${TURNSTILE}${VERCEL_LIVE}`,
  `style-src 'self' 'unsafe-inline'${VERCEL_LIVE}`,
  `img-src 'self' data: blob:${SUPABASE ? " " + SUPABASE : ""}${VERCEL_LIVE}`,
  `font-src 'self' data:${VERCEL_LIVE}`,
  `connect-src 'self'${SUPABASE ? ` ${SUPABASE} ${SUPABASE_WS}` : ""}${TURNSTILE}${VERCEL_LIVE}${VORSCHAU ? " wss://*.pusher.com" : ""}`,
  "media-src 'self' blob:",
  "object-src 'self' blob:",
  `frame-src 'self' blob:${TURNSTILE}${VERCEL_LIVE}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Nicht bei lokaler Entwicklung mit Supabase über http
  ...(SUPABASE.startsWith("http://") ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const sicherheitsHeader = [
  { key: "Content-Security-Policy", value: csp },
  // Nicht in fremde Seiten einbetten (Clickjacking) – für ältere Browser zusätzlich zu frame-ancestors
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:pfad*", headers: sicherheitsHeader }];
  },
  // Früherer Name des Bereichs: alte Links (z. B. aus E-Mails) weiterleiten
  async redirects() {
    return [
      { source: "/stiftungsrat", destination: "/stiftungsvorstand", permanent: true },
      { source: "/stiftungsrat/:pfad*", destination: "/stiftungsvorstand/:pfad*", permanent: true },
    ];
  },
};

export default nextConfig;
