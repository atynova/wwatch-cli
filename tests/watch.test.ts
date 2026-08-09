import assert from "node:assert/strict";
import test from "node:test";

import { formatWei, getBalance, parseHexQuantity, rpcCall, signedFormat } from "../src/rpc.ts";
import { BalanceWatcher, CSV_HEADER, computeDelta, escapeCsvField, toCsv } from "../src/watch.ts";
import { parseArgs } from "../src/cli.ts";

const ADDRESS = "0x1111111111111111111111111111111111111111";

function rpcResponse(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("parseHexQuantity converts quantities", () => {
  assert.equal(parseHexQuantity("0x10"), 16n);
  assert.equal(parseHexQuantity("0x0"), 0n);
  assert.throws(() => parseHexQuantity("16"));
});

test("formatWei trims trailing zeros", () => {
  assert.equal(formatWei(1_500_000_000_000_000_000n), "1.5");
  assert.equal(formatWei(0n), "0");
  assert.equal(signedFormat(-2_000_000_000_000_000_000n), "-2");
});

test("getBalance rejects malformed addresses", async () => {
  await assert.rejects(() => getBalance({ url: "http://localhost:8545" }, "0xabc"), /invalid address/);
});

test("rpcCall retries a failed request", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response("nope", { status: 500 });
    }
    return rpcResponse("0x2a");
  }) as typeof fetch;
  const result = await rpcCall<string>(
    { url: "http://localhost:8545", fetchImpl, retries: 1 },
    "eth_blockNumber",
    [],
  );
  assert.equal(result, "0x2a");
  assert.equal(calls, 2);
});

test("watcher records a delta between polls", async () => {
  const balances = ["0x64", "0x2bc"];
  const fetchImpl = (async () => rpcResponse(balances.shift() ?? "0x0")) as typeof fetch;
  const watcher = new BalanceWatcher({ address: ADDRESS, url: "http://localhost:8545", fetchImpl });
  assert.equal(await watcher.pollOnce(1000), null);
  const row = await watcher.pollOnce(2000);
  assert.ok(row);
  assert.equal(row?.previousWei, 100n);
  assert.equal(row?.currentWei, 700n);
  assert.equal(row?.deltaWei, 600n);
  assert.equal(watcher.deltas.length, 1);
});

test("csv output keeps header and escapes fields", () => {
  assert.equal(escapeCsvField("a,b"), '"a,b"');
  const csv = toCsv([
    { at: 0, address: ADDRESS, previousWei: 1n, currentWei: 3n, deltaWei: computeDelta(1n, 3n) },
  ]);
  const lines = csv.trimEnd().split("\n");
  assert.equal(lines[0], CSV_HEADER);
  assert.equal(lines[1], `1970-01-01T00:00:00.000Z,${ADDRESS},1,3,2`);
});

test("cli parses defaults and flags", () => {
  const options = parseArgs([ADDRESS, "--count", "3", "--csv", "out.csv"]);
  assert.equal(options.rpc, "http://localhost:8545");
  assert.equal(options.count, 3);
  assert.equal(options.csvPath, "out.csv");
  assert.throws(() => parseArgs([ADDRESS, "--count", "0"]), /positive integer/);
});
