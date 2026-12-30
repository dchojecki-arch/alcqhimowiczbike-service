import { createFileRoute } from "@tanstack/react-router";
import { RegisterPage } from "@/components/auth/RegisterPage";

// Konto Base44 ma tylko właściciel. Klienci i serwisanci logują się na stronie głównej.
export const Route = createFileRoute("/register")({ ssr: false, head: () => ({ meta: [{ title: "Nowe konto | Alchimowicz BIKE" }] }), component: RegisterPage });
