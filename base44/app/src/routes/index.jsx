import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import fonts from "@/assets/fonts/standard.css?url";
import styles from "@/ui/styles.css?url";

// Aplikacja z modelem 3D działa tylko w przeglądarce, więc serwer jej nie wczytuje.
const HostedApp = import.meta.env.SSR ? () => null : lazy(() => import("@/app/HostedApp"));

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Alchimowicz BIKE: historia serwisowa roweru w 3D" },
      { name: "description", content: "Historia serwisowa, kosztorysy i paszport Twojego roweru w jednym miejscu." },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0c0d0f" },
    ],
    links: [
      { rel: "stylesheet", href: fonts },
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  }),
  pendingComponent: () => null,
  component: () => (
    <Suspense fallback={null}>
      <HostedApp />
    </Suspense>
  ),
});
