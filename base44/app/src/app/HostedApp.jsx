import { getAccessToken } from "@base44/sdk";
import { App } from "@/app/App";
import { base44Backend } from "@/app/base44Backend";
import { serwis } from "@/lib/server-fns";

const backend = base44Backend("/api/public-routes/serwis", (data) => serwis({ data }), Boolean(getAccessToken()));

export default function HostedApp() {
  return <App real={backend} />;
}
