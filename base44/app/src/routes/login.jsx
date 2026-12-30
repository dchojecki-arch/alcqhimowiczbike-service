import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/components/auth/LoginPage";

// Konto Base44 ma tylko właściciel. Klienci i serwisanci logują się na stronie głównej.
export const Route = createFileRoute("/login")({ ssr: false, head: () => ({ meta: [{ title: "Wejście właściciela | Alchimowicz BIKE" }] }), component: LoginPage });
