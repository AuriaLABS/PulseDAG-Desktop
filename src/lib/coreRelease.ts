import type { BinaryProvenance, ReleaseVerification } from '../types'

export type CoreReleaseFreezeState = 'frozen' | 'pending'

export type CoreReleaseIdentity = {
  releaseTag: string
  sourceCommit: string | null
  sourceTree: string | null
  freezeState: CoreReleaseFreezeState
}

export type CoreV3NetworkStage = 'public_testnet' | 'mainnet'
export type CoreV3NetworkGoState = 'not_authorized' | 'authorized'

/** Read-only native build metadata, not a live GO query or a launch command. */
export type CoreV3NetworkReleaseGate = {
  stage: CoreV3NetworkStage
  goState: CoreV3NetworkGoState
  chainId: string | null
  genesisHash: string | null
  signingDomain: string | null
  configDigest: string | null
  sourceCommit: string | null
  goEvidenceDigest: string | null
}

export type CoreReleaseIdentityRegistry = {
  v24: CoreReleaseIdentity
  v30: CoreReleaseIdentity
  publicTestnet: CoreV3NetworkReleaseGate
  mainnet: CoreV3NetworkReleaseGate
}

function isCanonicalDigest(value: unknown, length: number): value is string {
  return typeof value === 'string'
    && value.length === length
    && /^[0-9a-f]+$/.test(value)
    && !/^0+$/.test(value)
}

function isCanonicalSha(value: unknown): value is string {
  return isCanonicalDigest(value, 40)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function isIdentityLabel(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 512
    && value.trim() === value
    && !/[\x00-\x1f\x7f]/.test(value)
}

function decodeRelease(value: unknown, releaseTag: string, mustBeFrozen: boolean): CoreReleaseIdentity | null {
  const record = asRecord(value)
  if (!record || record.releaseTag !== releaseTag) return null
  const { freezeState, sourceCommit, sourceTree } = record
  if (freezeState === 'frozen' && isCanonicalSha(sourceCommit) && isCanonicalSha(sourceTree)) {
    return { releaseTag, freezeState, sourceCommit, sourceTree }
  }
  if (!mustBeFrozen && freezeState === 'pending' && sourceCommit === null && sourceTree === null) {
    return { releaseTag, freezeState, sourceCommit, sourceTree }
  }
  return null
}

function decodeNetworkGate(value: unknown, stage: CoreV3NetworkStage): CoreV3NetworkReleaseGate | null {
  const record = asRecord(value)
  if (!record || record.stage !== stage) return null
  const { goState, chainId, genesisHash, signingDomain, configDigest, sourceCommit, goEvidenceDigest } = record
  if (goState === 'not_authorized'
      && chainId === null && genesisHash === null && signingDomain === null
      && configDigest === null && sourceCommit === null && goEvidenceDigest === null) {
    return { stage, goState, chainId, genesisHash, signingDomain, configDigest, sourceCommit, goEvidenceDigest }
  }

  // Accept complete identity metadata before GO, but never a partial identity
  // or an evidence digest presented as a substitute for authorization.
  if (!isIdentityLabel(chainId) || !isCanonicalDigest(genesisHash, 64)
      || !isIdentityLabel(signingDomain) || !isCanonicalDigest(configDigest, 64)
      || !isCanonicalSha(sourceCommit)) return null

  if (goState === 'not_authorized' && goEvidenceDigest === null) {
    return { stage, goState, chainId, genesisHash, signingDomain, configDigest, sourceCommit, goEvidenceDigest }
  }
  if (goState === 'authorized' && isCanonicalDigest(goEvidenceDigest, 64)) {
    return { stage, goState, chainId, genesisHash, signingDomain, configDigest, sourceCommit, goEvidenceDigest }
  }
  return null
}

function hasDistinctNetworkIdentity(testnet: CoreV3NetworkReleaseGate, mainnet: CoreV3NetworkReleaseGate): boolean {
  return testnet.chainId !== mainnet.chainId
    && testnet.genesisHash !== mainnet.genesisHash
    && testnet.signingDomain !== mainnet.signingDomain
    && testnet.configDigest !== mainnet.configDigest
    && (testnet.goEvidenceDigest === null || mainnet.goEvidenceDigest === null
      || testnet.goEvidenceDigest !== mainnet.goEvidenceDigest)
}

/**
 * Decode the native IPC payload before any UI uses it. A malformed or
 * inconsistent registry is unavailable, not a reason to grant trust.
 * Shape checks are NOT signature verification, artifact provenance, or GO.
 * Actual launch decisions remain in native/Core authority, never this decoder.
 */
export function decodeCoreReleaseIdentityRegistry(value: unknown): CoreReleaseIdentityRegistry | null {
  const record = asRecord(value)
  if (!record) return null
  const v24 = decodeRelease(record.v24, 'v2.4.0', true)
  const v30 = decodeRelease(record.v30, 'v3.0.0', false)
  const publicTestnet = decodeNetworkGate(record.publicTestnet, 'public_testnet')
  const mainnet = decodeNetworkGate(record.mainnet, 'mainnet')
  if (!v24 || !v30 || !publicTestnet || !mainnet) return null

  if (publicTestnet.chainId !== null && mainnet.chainId !== null
      && !hasDistinctNetworkIdentity(publicTestnet, mainnet)) return null
  if (mainnet.goState === 'authorized'
      && (publicTestnet.goState !== 'authorized'
        || v30.freezeState !== 'frozen'
        || v30.sourceCommit !== mainnet.sourceCommit)) return null

  return { v24, v30, publicTestnet, mainnet }
}

export function isFrozenCoreReleaseIdentity(identity: CoreReleaseIdentity | null | undefined): boolean {
  return identity?.freezeState === 'frozen'
    && isCanonicalSha(identity.sourceCommit)
    && isCanonicalSha(identity.sourceTree)
}

export function matchesCoreReleaseArchive(
  verification: ReleaseVerification | null,
  identity: CoreReleaseIdentity | null | undefined,
  binary: 'pulsedagd' | 'pulsedag-miner',
): boolean {
  if (!verification?.approved || !identity || !isFrozenCoreReleaseIdentity(identity)) return false
  return verification.releaseTag === identity.releaseTag
    && verification.sourceCommit === identity.sourceCommit
    && verification.archiveName.startsWith(`${binary}-${identity.releaseTag}-`)
}

export function matchesCoreNodeProvenance(
  proof: BinaryProvenance | null,
  identity: CoreReleaseIdentity | null | undefined,
): boolean {
  if (!proof?.approved || !identity || !isFrozenCoreReleaseIdentity(identity)) return false
  return proof.releaseTag === identity.releaseTag
    && proof.sourceCommit === identity.sourceCommit
    && proof.archiveName.startsWith(`pulsedagd-${identity.releaseTag}-`)
}

export function isFinalV24NodeProvenance(
  proof: BinaryProvenance | null,
  registry: CoreReleaseIdentityRegistry | null,
): boolean {
  return registry?.v24?.releaseTag === 'v2.4.0'
    && matchesCoreNodeProvenance(proof, registry.v24)
}

export function matchesCoreMinerProvenance(
  proof: BinaryProvenance | null,
  identity: CoreReleaseIdentity | null | undefined,
): boolean {
  if (!proof?.approved || !identity || !isFrozenCoreReleaseIdentity(identity)) return false
  return proof.releaseTag === identity.releaseTag
    && proof.sourceCommit === identity.sourceCommit
    && proof.archiveName.startsWith(`pulsedag-miner-${identity.releaseTag}-`)
}

export function isFinalV24MinerProvenance(
  proof: BinaryProvenance | null,
  registry: CoreReleaseIdentityRegistry | null,
): boolean {
  return registry?.v24?.releaseTag === 'v2.4.0'
    && matchesCoreMinerProvenance(proof, registry.v24)
}
