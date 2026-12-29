import { createFileRoute } from "@tanstack/react-router";
import { handleRequest } from "@/backend/base44/server";

// Adres zdjęć, które przeglądarka wczytuje sama (<img src>). Uprawnienia sprawdza src/backend/base44/handler.js.
// Reszta aplikacji korzysta z funkcji serwerowej w src/lib/server-fns.js.
export const Route = createFileRoute("/api/public-routes/serwis/$")({
  server: { handlers: { GET: ({ request, context }) => handleRequest(request, context.getBase44()) } },
});
