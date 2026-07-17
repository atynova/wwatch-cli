import { setTimeout as delay } from "node:timers/promises";

export interface RpcOptions {
  url: string;
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
}

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HEX_QUANTITY = /^0x[0-9a-fA-F]+$/;

export function isAddress(value: string): boolean {
  return ADDRESS_PATTERN.test(value);
}

export function parseHexQuantity(raw: unknown): bigint {
  if (typeof raw !== "string" || !HEX_QUANTITY.test(raw)) {
    throw new Error(`expected a hex quantity, received ${JSON.stringify(raw)}`);
  }
  return BigInt(raw);
}

export function formatWei(wei: bigint, decimals = 18): string {
  const negative = wei < 0n;
  const absolute = negative ? -wei : wei;
  const base = 10n ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = (absolute % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${body}` : body;
}

export function signedFormat(wei: bigint, decimals = 18): string {
  const body = formatWei(wei < 0n ? -wei : wei, decimals);
  if (wei > 0n) {
    return `+${body}`;
  }
  if (wei < 0n) {
    return `-${body}`;
  }
  return body;
}

let requestId = 0;

export async function rpcCall<T>(options: RpcOptions, method: string, params: unknown[]): Promise<T> {
  const retries = options.retries ?? 2;
  const timeoutMs = options.timeoutMs ?? 4000;
  const doFetch = options.fetchImpl ?? fetch;
  let lastError = new Error("rpc call failed");

  for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
    requestId += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await doFetch(options.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`http ${response.status} from rpc endpoint`);
      }
      const payload = (await response.json()) as { result?: unknown; error?: { message?: string } };
      if (payload.error) {
        throw new Error(payload.error.message ?? "rpc returned an error");
      }
      return payload.result as T;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt <= retries) {
        await delay(50 * attempt);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export async function getBalance(options: RpcOptions, address: string): Promise<bigint> {
  if (!isAddress(address)) {
    throw new Error(`invalid address: ${address}`);
  }
  const raw = await rpcCall<string>(options, "eth_getBalance", [address, "latest"]);
  return parseHexQuantity(raw);
}
