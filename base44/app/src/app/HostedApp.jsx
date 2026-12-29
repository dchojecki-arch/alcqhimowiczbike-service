import { getAccessToken } from "@base44/sdk";
import { base44 } from "@/api/base44Client";
import { App } from "@/app/App";
import { base44Backend } from "@/app/base44Backend";
import { serwis } from "@/lib/server-fns";

const backend = base44Backend(
  "/api/public-routes/serwis",
  { token: () => getAccessToken(), redirect: (returnTo) => base44.auth.redirectToLogin(returnTo) },
  (data) => serwis({ data }),
);

export default function HostedApp() {
  return <App real={backend} />;
}
