import { createFileRoute } from "@tanstack/react-router";
import { ResetPasswordPage } from "@/components/auth/ResetPasswordPage";

// Konto Base44 ma tylko właściciel. Klienci i serwisanci logują się na stronie głównej.
export const Route = createFileRoute("/reset-password")({ ssr: false, head: () => ({ meta: [{ title: "Nowe hasło | Alchimowicz BIKE" }] }), component: ResetPasswordPage });
