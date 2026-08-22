# wwatch-cli

`wwatch` polls a JSON-RPC endpoint, reads the balance of a single address, and prints a line whenever the balance changes. It is a learning-sized project: no wallet, no signing, no npm packages, just `fetch`, `node:test`, and the TypeScript stripper that ships with Node 22.

## Quick start

Node 22 or newer is required.

```sh
git clone https://github.com/atynova/wwatch-cli
cd wwatch-cli
node --experimental-strip-types src/cli.ts 0x1111111111111111111111111111111111111111 \
  --rpc http://localhost:8545 --interval 2000 --count 3
```

Against a node that answers `eth_getBalance`, the output looks like this:

```text
balance 1.5 (1500000000000000000 wei)
balance 1.5 (1500000000000000000 wei)
delta +0.25 at 2024-05-02T10:00:06.000Z
balance 1.75 (1750000000000000000 wei)
```

The first poll only records a baseline, so it never prints a delta.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--rpc <url>` | `http://localhost:8545` | endpoint used for `eth_getBalance` |
| `--interval <ms>` | `2000` | pause between polls |
| `--count <n>` | `5` | polls before the process exits |
| `--decimals <n>` | `18` | digits printed after the decimal point |
| `--csv <path>` | off | write the delta log to a file |

Exit codes: `0` when the run finishes, `1` when the RPC call keeps failing, `2` for bad arguments.

## CSV export

`--csv deltas.csv` writes one row per observed change, ready for a spreadsheet:

```csv
timestamp,address,previous_wei,current_wei,delta_wei
2024-05-02T10:00:06.000Z,0x1111111111111111111111111111111111111111,1500000000000000000,1750000000000000000,250000000000000000
```

## How it works

- `src/rpc.ts` wraps `fetch` with a timeout, a small retry budget, and hex quantity parsing into `bigint`.
- `src/watch.ts` keeps the previous sample, subtracts it from the new one, and appends a delta row.
- `src/cli.ts` parses flags, prints human-readable values, and writes the CSV at the end.

Balances stay in `bigint` the whole way, so nothing is lost to floating point; the decimal split only happens when a value is printed.

## Tests

```sh
node --experimental-strip-types --test tests/watch.test.ts
```

The tests feed canned JSON-RPC responses through a fake `fetch`, so no node has to be running.

## Notes

- This is a watcher, not a wallet: it never signs or sends transactions.
- Polling is simple but noisy; a websocket subscription is the natural next step.
- The retry loop gives up after three attempts and exits with code 1.
