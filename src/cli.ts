import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import { formatWei, isAddress, signedFormat } from "./rpc.ts";
import { BalanceWatcher, toCsv } from "./watch.ts";

export interface CliOptions {
  address: string;
  rpc: string;
  intervalMs: number;
  count: number;
  decimals: number;
  csvPath: string | null;
  quiet: boolean;
  help: boolean;
}

export const USAGE = [
  "usage: wwatch <address> [options]",
  "",
  "  --rpc <url>        JSON-RPC endpoint (default http://localhost:8545)",
  "  --interval <ms>    delay between polls (default 2000)",
  "  --count <n>        number of polls before exit (default 5)",
  "  --decimals <n>     display precision for ether values (default 18)",
  "  --csv <path>       write the delta log to a CSV file",
  "  --quiet            only print rows where the balance changed",
  "  --help             show this message",
].join("\n");

function requireValue(argv: string[], index: number, flag: string): string {
  const value = argv[index];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseInteger(raw: string, flag: string): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${flag} expects a positive integer`);
  }
  return value;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    address: "",
    rpc: "http://localhost:8545",
    intervalMs: 2000,
    count: 5,
    decimals: 18,
    csvPath: null,
    quiet: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--quiet") {
      options.quiet = true;
      continue;
    }
    if (arg === "--rpc") {
      options.rpc = requireValue(argv, ++index, arg);
      continue;
    }
    if (arg === "--interval") {
      options.intervalMs = parseInteger(requireValue(argv, ++index, arg), arg);
      continue;
    }
    if (arg === "--count") {
      options.count = parseInteger(requireValue(argv, ++index, arg), arg);
      continue;
    }
    if (arg === "--decimals") {
      options.decimals = parseInteger(requireValue(argv, ++index, arg), arg);
      continue;
    }
    if (arg === "--csv") {
      options.csvPath = requireValue(argv, ++index, arg);
      continue;
    }
    if (arg.startsWith("-")) {
      throw new Error(`unknown flag: ${arg}`);
    }
    if (options.address) {
      throw new Error("only one address can be watched");
    }
    options.address = arg;
  }

  if (!options.help && !isAddress(options.address)) {
    throw new Error(`invalid address: ${options.address || "(missing)"}`);
  }
  return options;
}

export async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    return 2;
  }

  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  const watcher = new BalanceWatcher({
    address: options.address,
    url: options.rpc,
    intervalMs: options.intervalMs,
    onSample: (sample) => {
      if (options.quiet) {
        return;
      }
      console.log(`balance ${formatWei(sample.wei, options.decimals)} (${sample.wei} wei)`);
    },
    onDelta: (row) => {
      console.log(`delta ${signedFormat(row.deltaWei, options.decimals)} at ${new Date(row.at).toISOString()}`);
    },
  });

  try {
    const rows = await watcher.run(options.count, options.intervalMs);
    if (options.csvPath) {
      await writeFile(options.csvPath, toCsv(rows), "utf8");
      console.log(`wrote ${rows.length} rows to ${options.csvPath}`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
