import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeCoreReleaseIdentityRegistry as decode, isFinalV24NodeProvenance, isFinalV24MinerProvenance } from '../../src/lib/coreRelease.ts'

// Synthetic fixtures only. No digest below is an approved Core release or GO.
const pendingGate = stage => ({
  stage, goState: 'not_authorized', chainId: null, genesisHash: null,
  signingDomain: null, configDigest: null, sourceCommit: null, goEvidenceDigest: null,
})
const registry = () => ({
  v24: { releaseTag: 'v2.4.0', sourceCommit: 'a'.repeat(40), sourceTree: 'b'.repeat(40), freezeState: 'frozen' },
  v30: { releaseTag: 'v3.0.0', sourceCommit: null, sourceTree: null, freezeState: 'pending' },
  publicTestnet: pendingGate('public_testnet'),
  mainnet: pendingGate('mainnet'),
})
const recorded = (stage, char) => ({
  stage, goState: 'authorized', chainId: 'fixture-' + stage,
  genesisHash: char.repeat(64), signingDomain: 'fixture-signing-' + stage,
  configDigest: (char === 'c' ? 'd' : 'e').repeat(64),
  sourceCommit: (char === 'c' ? '1' : '2').repeat(40),
  goEvidenceDigest: (char === 'c' ? '3' : '4').repeat(64),
})
test('current frozen historical release and pending public networks decode', () => {
  const raw = registry()
  assert.deepEqual(decode(raw), raw)
  assert.equal(isFinalV24NodeProvenance(null, decode(raw)), false)
  assert.equal(isFinalV24MinerProvenance(null, decode(raw)), false)
})
test('missing or malformed IPC payloads fail closed, never throw', () => {
  for (const raw of [null, undefined, [], {}, 1, 'registry', { v24: {} }]) assert.equal(decode(raw), null)
  for (const key of Object.keys(registry())) {
    const raw = registry()
    delete raw[key]
    assert.equal(decode(raw), null, key)
  }
  assert.equal(isFinalV24NodeProvenance(null, {}), false)
  assert.equal(isFinalV24MinerProvenance(null, {}), false)
})
test('reject inconsistent release tags, freeze state and malformed digests', () => {
  for (const patch of [
    {releaseTag:'v3.0.0'}, {freezeState:'pending'}, {sourceCommit:'0'.repeat(40)},
    {sourceCommit:'A'.repeat(40)}, {sourceTree:'a'.repeat(40)+'\n'}, {sourceTree:null},
  ]) {
    const raw = registry()
    Object.assign(raw.v24, patch)
    assert.equal(decode(raw), null, JSON.stringify(patch))
  }
  const raw = registry()
  raw.v30.sourceCommit = 'a'.repeat(40)
  assert.equal(decode(raw), null)
})
test('stage substitution, partial freeze, evidence-only GO and malformed identity fail closed', () => {
  for (const patch of [
    {stage:'mainnet'}, {chainId:'fixture'}, {goState:'authorized'},
    {goEvidenceDigest:'a'.repeat(64)}, {goState:'unknown'},
  ]) {
    const raw = registry()
    Object.assign(raw.publicTestnet, patch)
    assert.equal(decode(raw), null)
  }
  for (const patch of [
    {chainId:' '}, {signingDomain:'fixture\n'}, {genesisHash:'0'.repeat(64)},
    {configDigest:'x'.repeat(64)}, {goEvidenceDigest:null}, {sourceCommit:'a'.repeat(39)},
  ]) {
    const raw = registry()
    raw.publicTestnet = {...recorded('public_testnet','c'), ...patch}
    assert.equal(decode(raw), null)
  }
})
test('complete pre-GO identity stays not authorized; testnet GO never grants mainnet', () => {
  const raw = registry()
  raw.publicTestnet = {...recorded('public_testnet','c'), goState:'not_authorized', goEvidenceDigest:null}
  assert.equal(decode(raw).publicTestnet.goState, 'not_authorized')
  raw.publicTestnet = recorded('public_testnet','c')
  assert.equal(decode(raw).mainnet.goState, 'not_authorized')
})
test('mainnet GO requires independent identity, testnet GO and frozen matching release', () => {
  const raw = registry()
  raw.mainnet = recorded('mainnet','f')
  assert.equal(decode(raw), null)
  raw.publicTestnet = recorded('public_testnet','c')
  assert.equal(decode(raw), null)
  raw.v30 = { releaseTag:'v3.0.0', freezeState:'frozen', sourceCommit:'a'.repeat(40), sourceTree:'b'.repeat(40) }
  assert.equal(decode(raw), null)
  raw.v30.sourceCommit = raw.mainnet.sourceCommit
  assert.deepEqual(decode(raw), raw)
  for (const key of ['chainId','genesisHash','signingDomain','configDigest','goEvidenceDigest']) {
    const original = raw.mainnet[key]
    raw.mainnet[key] = raw.publicTestnet[key]
    assert.equal(decode(raw), null, key)
    raw.mainnet[key] = original
  }
})
