import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { createGameServer } from "../src/server.ts";

test("health endpoint responds and unknown routes return 404", async () => {
  const server = createGameServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    const missing = await fetch(`http://127.0.0.1:${port}/missing`);
    expect(missing.status).toBe(404);
    const diagnostics = await fetch(`http://127.0.0.1:${port}/diagnostics`);
    expect(diagnostics.status).toBe(404);
    expect(server.diagnostics()).toMatchObject({ rooms: 0, sessions: 0, sockets: 0 });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
