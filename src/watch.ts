import { setTimeout as delay } from "node:timers/promises";

import { getBalance, type RpcOptions } from "./rpc.ts";

export interface Sample {
  at: number;
  wei: bigint;
}

export interface DeltaRow {
  at: number;
  address: string;
  previousWei: bigint;
  currentWei: bigint;
  deltaWei: bigint;
}

export const CSV_HEADER = "timestamp,address,previous_wei,current_wei,delta_wei";

export function computeDelta(previous: bigint, current: bigint): bigint {
  return current - previous;
}

export function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function toCsvRow(row: DeltaRow): string {
  const fields = [
    new Date(row.at).toISOString(),
    row.address,
    row.previousWei.toString(),
    row.currentWei.toString(),
    row.deltaWei.toString(),
  ];
  return fields.map(escapeCsvField).join(",");
}

export function toCsv(rows: DeltaRow[]): string {
  const lines = [CSV_HEADER, ...rows.map(toCsvRow)];
  return `${lines.join("\n")}\n`;
}

export interface WatcherOptions extends RpcOptions {
  address: string;
  intervalMs?: number;
  onSample?: (sample: Sample) => void;
  onDelta?: (row: DeltaRow) => void;
}

export class BalanceWatcher {
  options: WatcherOptions;
  previous: Sample | null = null;
  rows: DeltaRow[] = [];

  constructor(options: WatcherOptions) {
    this.options = options;
  }

  get deltas(): DeltaRow[] {
    return [...this.rows];
  }

  async pollOnce(at = Date.now()): Promise<DeltaRow | null> {
    const wei = await getBalance(this.options, this.options.address);
    const sample: Sample = { at, wei };
    const before = this.previous;
    this.previous = sample;
    this.options.onSample?.(sample);
    if (before === null) {
      return null;
    }
    const row: DeltaRow = {
      at,
      address: this.options.address,
      previousWei: before.wei,
      currentWei: wei,
      deltaWei: computeDelta(before.wei, wei),
    };
    this.rows.push(row);
    this.options.onDelta?.(row);
    return row;
  }

  async run(count: number, intervalMs = this.options.intervalMs ?? 1000): Promise<DeltaRow[]> {
    const total = Math.max(1, count);
    for (let index = 0; index < total; index += 1) {
      await this.pollOnce();
      if (index < total - 1) {
        await delay(intervalMs);
      }
    }
    return this.deltas;
  }
}
