# PulseDAG Desktop testnet prerelease channel

Status: **PREVIEW ONLY — NOT PUBLIC TESTNET READY** (Core #781/#1418 NO-GO).

## Version separation

| Channel | Version | Tauri identifier | Use |
| --- | --- | --- | --- |
| Final/mainnet Desktop | `0.1.0` | `io.aurialabs.pulsedag.desktop` | Reserved for final independently approved Core v3.0.0 mainnet |
| Testnet Desktop | `0.1.0-testnet.1` | `io.aurialabs.pulsedag.desktop.testnet` | Separate, clearly labelled prerelease build for later public testnet validation |

This version does **not** imply that a valid Core v3 node, miner, wallet,
testnet genesis or network launch exists. It does **not** publish a GitHub
Release. Until the exact Core candidate, network identity and
`GO_PUBLIC_TESTNET` are verified under Core #781, there is no public testnet
Desktop release. The prerelease version can increment to `testnet.2`,
`testnet.3`, etc., when required by actual build and protocol changes.

### Windows MSI version mapping

The app, Cargo, npm and prerelease channel remain `0.1.0-testnet.1`.
Windows Installer requires a numeric ProductVersion, so only the Testnet
WiX/MSI database uses `0.1.1` and an explicitly pinned Testnet-only
UpgradeCode `79dc2ace-2674-4e8d-a3e9-76093508a24c`. This is an installer
sequence, not a Core or Desktop release version. Future Testnet MSI builds
must advance the three-component numeric sequence without changing the
Testnet UpgradeCode. The stable channel is unchanged. CI inspects the actual
MSI ProductName, ProductVersion and UpgradeCode. Side-by-side MSI
installation and removal are exercised separately in disposable runners.

Test coins will have **no monetary value**, and testnet may reset under its
published reset policy. Mainnet requires its own distinct `GO_V3_MAINNET`
after meaningful public-testnet evidence, not just a successful testnet build.

## What is separated already

- OS bundle identifier, product name, window title and installer version through
  `src-tauri/tauri.testnet.conf.json`.
- Testnet main binary name `pulsedag-desktop-testnet` (Tauri
  `mainBinaryName`), independent of the stable `pulsedag-desktop` binary.
  This prevents the two package channels from sharing an executable path.
- Local node preferences and theme storage keys when
  `VITE_PULSEDAG_DESKTOP_CHANNEL=testnet`.
- Prominent persistent **INTERNAL PREVIEW ONLY / NO-GO** banner.
- The ordinary `package.json`, Cargo and Tauri config on `main` retain
  `0.1.0`; the testnet build rewrites only an ephemeral working copy of
  npm/Cargo versions, applying a Tauri config override.
- CI preview package rehearsals run on relevant pull requests (Linux DEB/AppImage and Windows NSIS/MSI) without artifact upload, release publication or monetary/contract network activation.

## Core integration checkpoint (2026-12-28)

Core #781 records owner-approved PulseHash matrix v1.1 with Q64 work and
D=8 retarget damping, and native GD-08 monetary authority (2026-12-19).
These are protocol decisions, not runtime activation or public GO.
Desktop must consume the exact approved miner, wallet, protocol and
authenticated network identity; no legacy PoW fallback, no inferred
algorithm identifier, and no competing cryptography. Core #1468 retains
the conditional 2027-03-31 target, with April contingency.

The frontend decodes the native release registry as untrusted IPC data:
missing or malformed fields, incomplete identity, stage substitution,
shared network identity and inconsistent mainnet GO records cause the
registry to be unavailable and fail closed. These structural checks are
not proof of signatures, source-to-binary attestation or launch authority.
The native NO-GO startup guard remains unchanged.

## Native launch admission while NO-GO

The internal `0.1.0-testnet.1` installer is **non-operational** until
the release owner separately approves a real, provenance-bound Core v3
testnet candidate. It intentionally refuses `start_node`, `start_miner`
and `start_verified_miner` in the **native Tauri backend** when either the
installed app identifier is the testnet identifier or its Cargo version
contains `-testnet.`. UI buttons are also disabled. This prevents a
manually packaged preview from launching the old v2.4 miner/node while
appearing to be the future public testnet.

The Tauri build script rejects mismatched native prerelease package
version and `VITE_PULSEDAG_DESKTOP_CHANNEL`, so a testnet installer cannot
accidentally include an unlabelled stable-channel frontend. CI checks
both stable compatibility and a **real ephemeral testnet Cargo build**
with the native NO-GO guard. This deliberate block must only be revised
in a separate reviewed, exactly evidenced testnet-specific integration
after Core #781 `GO_PUBLIC_TESTNET`. The change must never silently
open mainnet.

The existing v2.4 local/private development path is not a real v3 public
testnet, and passing its compatibility checks cannot satisfy the v3 GO gate.

## Internal build verification (not for distribution)

In a disposable Git checkout:

```sh
npm install
node .github/scripts/check-desktop-version.mjs
node .github/scripts/prepare-testnet-version.mjs check
node .github/scripts/prepare-testnet-version.mjs prepare
node .github/scripts/prepare-testnet-version.mjs verify-prepared
VITE_PULSEDAG_DESKTOP_CHANNEL=testnet npm run tauri build -- --config src-tauri/tauri.testnet.conf.json
```

This mutates the disposable checkout's `package.json` and
`src-tauri/Cargo.toml`; **never commit those changes onto `main`**. The
Tauri override supplies the prerelease version and separate product identity.
Builds may still fail pending native toolchain and installer requirements.

The `Desktop testnet preview metadata (NO-GO)` workflow checks stable and
testnet metadata, compiles the prerelease native crate, and rehearses
the actual Linux DEB/AppImage and Windows NSIS/MSI bundles on relevant
PRs. It requires exactly one nonempty bundle per expected format, checks
the testnet product/version in each filename, records local SHA256
digests, and verifies the Debian package name/version metadata.
Its manual dispatch still requires `INTERNAL_PREVIEW_ONLY`; all unsigned
bundles stay inside the ephemeral CI runner and **are not uploaded or released**.
The same matrix additionally builds a stable DEB or MSI locally before
preparing the temporary Testnet package version. On Linux, compare both
DEB payload paths, install both packages, verify stable executable SHA256
and ownership, reinstall Testnet, purge Testnet, verify the stable
executable is unchanged, then purge stable. On Windows, inspect both MSI
ProductCode, UpgradeCode and executable component key paths, install both,
repair Testnet, verify the stable executable SHA256, uninstall Testnet
and verify stable remains, then uninstall stable.

These rehearsals run only on disposable CI runners. A passing result is
evidence of DEB/MSI coexistence and same-version repair/reinstall, not
a newer-version upgrade, AppImage/NSIS install smoke, app-start or wallet
persistence isolation, signed distribution provenance, or live network
readiness. Neither Desktop app nor node/miner is started by these tests.

## Public prerelease gate — still pending

Only proceed after all of these are evidenced on the **exact** Core testnet
candidate:

1. Core #781 records `GO_PUBLIC_TESTNET`, with independent genesis, chain ID,
   signing domain, source/tree, signed/hashed node-miner-wallet artifacts,
   bounded RPC/P2P profile and operator/incident/STOP plan (Core #1049/#1418).
2. Desktop consumes the approved testnet protocol/identity instead of v2.4,
   keeps mainnet launch fail-closed and proves that testnet identity cannot be
   replayed or relabelled as mainnet.
3. Windows/Linux clean installation, side-by-side stable install, isolated
   persistence, native provenance, rollback and testnet-only smoke tests pass.
4. Public testnet messaging, no-value test coins, reset policy and contract
   **INACTIVE** state are visible; no custody or GPU production claim.
5. Release owner separately approves the exact prerelease package and its
   distribution evidence. Testnet GO is **not** mainnet GO.

Never automatically promote `0.1.0-testnet.1` to final `0.1.0`.
