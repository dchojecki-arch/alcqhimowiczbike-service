import { createFileRoute } from "@tanstack/react-router";
import { handleRequest } from "@/backend/base44/server";

// Publiczny adres dla klientów serwisu. Każde żądanie sprawdza logowanie numerem klienta i uprawnienia
// (src/backend/base44/handler.js), a dopiero potem serwer sięga do bazy.
const handle = ({ request, context }) => handleRequest(request, context.getBase44());

export const Route = createFileRoute("/api/public-routes/serwis/$")({
  server: { handlers: { GET: handle, POST: handle } },
});
