import { createFileRoute } from "@tanstack/react-router";
import { MfaPage } from "@/components/auth/MfaPage";

// Konto Base44 ma tylko właściciel. Klienci i serwisanci logują się na stronie głównej.
export const Route = createFileRoute("/mfa")({ ssr: false, head: () => ({ meta: [{ title: "Weryfikacja dwuetapowa | Alchimowicz BIKE" }] }), component: MfaPage });
