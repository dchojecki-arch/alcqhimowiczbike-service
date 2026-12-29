import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { handleCall } from "@/backend/base44/server";

const call = z.object({
  method: z.enum(["GET", "POST"]),
  path: z.string().startsWith("/").max(500),
  body: z.string().max(18 * 1024 * 1024).optional(),
  session: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  handOver: z.boolean().optional(),
});

// Jedyne wejście aplikacji na serwer. Działa bez konta Base44, bo klienci logują się numerem klienta.
// Każde wywołanie sprawdza logowanie i uprawnienia (src/backend/base44/handler.js), zanim sięgnie do bazy.
export const serwis = createServerFn({ method: "POST" })
  .validator(call)
  .handler(async ({ data, context }) => {
    const { cookie, ...result } = await handleCall(getRequest(), data, context.getBase44());
    if (cookie) setResponseHeader("set-cookie", cookie);
    return result;
  });
