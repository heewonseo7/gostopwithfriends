import { createGameServer } from "../../apps/server/src/server.ts";
import { accountServicesFromEnv } from "../../apps/server/src/accounts.ts";

// Rooms and the quick-play queue live in one process. Scaling out would split them.
export const config = { path: ["/ws", "/health"], scale: { max: 1 } };

const origin = process.env.WS_ALLOWED_ORIGINS;
if (!origin || new URL(origin).origin !== origin || !origin.startsWith("https://")) {
  throw new Error("Set WS_ALLOWED_ORIGINS to the HTTPS origin of the game.");
}
const accounts = accountServicesFromEnv(process.env);
const server = createGameServer({
  allowedOrigins: [origin],
  ...(accounts ? { accounts } : {}),
});

// Netlify owns the listener, including WebSocket upgrade requests.
process.once("SIGTERM", () => {
  void server.shutdown().then(() => accounts?.flush());
});
export default server;
