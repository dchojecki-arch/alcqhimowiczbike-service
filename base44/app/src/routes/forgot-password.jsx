import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/components/auth/ForgotPasswordPage";

// Konto Base44 ma tylko właściciel. Klienci i serwisanci logują się na stronie głównej.
export const Route = createFileRoute("/forgot-password")({ ssr: false, head: () => ({ meta: [{ title: "Nowe hasło | Alchimowicz BIKE" }] }), component: ForgotPasswordPage });
