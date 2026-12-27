import { createServer } from "node:http";
import { attachTransport } from "./transport.ts";
import type { TransportOptions } from "./transport.ts";

export function createGameServer(options: TransportOptions = {}) {
  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ status: "ok" }));
      return;
    }

    response.writeHead(404);
    response.end();
  });
  const transport = attachTransport(server, options);
  let shutdown: Promise<void> | undefined;
  return Object.assign(server, {
    diagnostics: transport.diagnostics,
    shutdown(): Promise<void> {
      if (!shutdown) {
        transport.close();
        shutdown = new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }
      return shutdown;
    },
  });
}
