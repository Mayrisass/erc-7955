# pow-playground

A small command-line bench for proof-of-work. It grinds nonces against an
adjustable target, verifies claimed solutions, and measures how many hashes
your machine can do — with **no dependencies at all**, not even `sha2`. The
SHA-256 implementation, the argument parser, and the thread pool are all in
`src/`, so `cargo build --release` needs a toolchain and nothing else: no
network, no vendored C, no lockfile surprises.

## Build and run

```sh
cargo build --release
./target/release/pow --help
```

Rust 1.66 or newer. `cargo test` runs the unit tests (known-answer SHA-256
vectors, target math, mining behaviour).

## Commands

### `pow repro` — the Bitcoin Wiki example, checked

The [Bitcoin Wiki's proof-of-work page](https://en.bitcoin.it/wiki/Proof_of_work)
claims that for the base string `"Hello, world!"`, a target of 2²⁴⁰ (16 leading
zero bits) and single SHA-256, the first satisfying nonce is 4250, found on the
4,251st attempt. This command re-derives all of it from scratch:

```
$ pow repro
reproducing the Bitcoin Wiki example
  message  "Hello, world!" + nonce
  hash     sha256
  target   2^240 (16 leading zero bits)

  ok    first satisfying nonce is 4250
  ok    it takes 4,251 tries
  ok    nonce 4250 hashes to the wiki's value
  ok    that hash is below 2^240

all 4 checks passed in 1.31 ms (4,251 attempts)
```

That is the whole idea of proof of work in miniature: a search that is trivial
to run and trivial to check.

### `pow mine` — search for a nonce

```sh
pow mine --bits 20                  # ~1M attempts on average
pow mine --bits 24 --threads 8      # ~16M attempts, all cores
pow mine --message "hello" --bits 16
pow mine --target 0x0000ffff0000... # any explicit 256-bit target
pow mine --hash double-sha256 --bits 24   # Bitcoin-style double SHA-256
pow mine --bits 24 --max-attempts 1000    # bounded search, exits 1 if unlucky
pow mine --bits 20 --json                 # machine-readable
```

The hashed message is the message bytes followed by the nonce in decimal, with
no separator — exactly the encoding the wiki example uses, which is why
`--bits 16 --threads 1` on the default message lands on nonce 4250 again (with
several threads the nonce is still 4250 but the attempt count can overshoot
slightly, since each worker claims nonces in blocks).

Output reports the target, the expected number of attempts, and how the run
compared to that expectation:

```
result
  nonce       4250
  hash        0000c3af...
  valid       yes (hash <= target)
  attempts    4,251
  elapsed     ...        # hardware-dependent
  hash rate   ...        # hardware-dependent
  luck        0.06x expected (65,536)
```

"Luck" is the sanity check worth watching: it is `attempts / expected`. Across
many runs it should scatter around 1.0 with a familiar exponential spread — you
are as likely to get lucky at 0.1x as to wait past 2.3x.

### `pow verify` — check someone else's claim

```sh
pow verify --message "Hello, world!" --nonce 4250 --bits 16
```

Prints the digest and whether it satisfies the target. Exit code 0 means valid,
1 means invalid, 2 means the arguments were wrong — handy in scripts.

### `pow bench` — raw hash rate

```sh
pow bench --seconds 5 --threads 8
pow bench --hash double-sha256 --json
```

Measures throughput on the same code path the miner uses, then extrapolates how
long a given number of leading zero bits would take at that rate. The
extrapolation is honest about being an average: at 2³² zero bits you would
expect billions of attempts, and "expect" is doing real work in that sentence.

### `pow selftest` — known-answer tests

```sh
pow selftest
```

Covers SHA-256 vectors including the 55/56/63/64-byte padding edges, the
million-`a` vector, double SHA-256, streaming-vs-one-shot input, target
construction (2²⁴⁰ ⇒ `0x0001` followed by 30 zero bytes), and the wiki hash.

## How a target works here

A target is a 256-bit big-endian number; a hash solves the puzzle when it is
numerically less than or equal to it. `--bits N` builds the target 2^(256−N),
so the expected number of attempts is exactly 2^N:

| `--bits` | target                        | expected attempts | at 10 MH/s |
| -------- | ----------------------------- | ----------------- | ---------- |
| 8        | `0x01` + 31 zero bytes        | 256               | instant    |
| 16       | `0x0001` + 30 zero bytes      | 65,536            | ~7 ms      |
| 20       | `0x00001` + 29 zero bytes     | 1,048,576         | ~0.1 s     |
| 24       | ...                           | 16,777,216        | ~1.7 s     |
| 32       | ...                           | 4.29 billion      | ~7 minutes |
| 40       | ...                           | 1.1 trillion      | ~30 hours  |

(The right-hand column is arithmetic, not a measurement — see `pow bench` for
your own number.) Bitcoin's difficulty adjustment does the same thing at a
much larger scale: it picks a target so the network as a whole finds a block
about every ten minutes, regardless of how much hash rate joins or leaves.

## Design notes

- **No dependencies.** `sha256.rs` is a straightforward FIPS 180-4
  implementation with a streaming buffer and a tested padding path. That keeps
  the project buildable offline and auditable in one sitting; it is not
  constant-time and is not meant to protect secrets.
- **Chunked nonce handout.** Workers claim 4,096 nonces at a time from an
  `AtomicU64` cursor instead of one at a time or via a static split. One atomic
  operation per chunk keeps the inner loop tight, and work-stealing means a fast
  core does not sit idle while a slow one finishes its share.
- **Allocation-free hot loop.** The message is rendered into a stack buffer
  (`MAX_PREFIX + 20` bytes) with hand-rolled decimal formatting; the only
  allocation per run is the prefix `Vec` that gets cloned into workers.
- **Exact stop.** The first worker to hit the target flips an `AtomicBool`; the
  others finish their current chunk and bail. Findings are collected on join and
  the lowest nonce wins, so the reported answer does not depend on scheduling.
- **Bounded searches are first-class.** `--max-attempts` turns "search forever"
  into "report the work done and exit 1", which is what you want in a test.

## Limitations, or where this is deliberately naive

- One hash per attempt, no midstate caching: when the prefix is short enough to
  fit in a single SHA-256 block (≤ 55 bytes with the padding), the first
  compression could be computed once and reused for every nonce. Adding that
  would roughly double throughput; leaving it out keeps the hashing code
  readable.
- Nonces are `u64` decimal, so the search space is finite and the message grows
  by a digit at 10¹⁹. Real miners use a 32-bit nonce field plus an extranonce.
- No difficulty retargeting, no block headers, no mempool — this is a toy that
  measures the primitive, not a node.
- `--bits 32` and up will take a while, single-threaded, in debug mode. Use
  `--release`.

## License

MIT. See [LICENSE](LICENSE).
