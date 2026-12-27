import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("network benchmark completes concurrent matches, verifies proofs and releases resources", async () => {
  const script = fileURLToPath(new URL("../../../scripts/benchmark-network.ts", import.meta.url));
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [script, "--rooms", "2", "--rounds", "2", "--warmup", "1", "--bonuses"],
    { timeout: 40_000, maxBuffer: 1024 * 1024 },
  );
  const report = JSON.parse(stdout);
  expect(report.configuration).toMatchObject({ rooms: 2, clients: 5, rounds: 2, bonuses: true });
  expect(report.gameplay).toMatchObject({ completedMatches: 2, completedRounds: 4 });
  expect(report.gameplay.actions).toBeGreaterThan(0);
  expect(report.gameplay.actionsPerSecond).toBeGreaterThan(0);
  expect(report.gameplay.allViewsMs.p95).toBeGreaterThanOrEqual(
    report.gameplay.acknowledgementMs.p95,
  );
  expect(report.server.resources).toMatchObject({ rooms: 2, sockets: 5, activeRooms: 0 });
  expect(report.verification).toMatchObject({
    verifiedProofs: 2,
    cleanup: { rooms: 0, sockets: 0, sessions: 0, leases: 0, retainedReceipts: 0 },
  });
}, 45_000);
