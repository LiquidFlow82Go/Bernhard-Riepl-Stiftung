import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthRahmen } from "@/components/auth/AuthFormulare";
import { ZweiFaktorFormular } from "@/components/auth/ZweiFaktor";

export const metadata: Metadata = { title: "Zwei-Faktor-Anmeldung", robots: { index: false } };

export default function Seite() {
  return (
    <AuthRahmen
      titel="Zwei-Faktor-Anmeldung"
      einleitung="Der Bereich des Stiftungsvorstands ist zusätzlich mit einem Code aus einer Authenticator-App geschützt."
    >
      <Suspense>
        <ZweiFaktorFormular />
      </Suspense>
    </AuthRahmen>
  );
}
