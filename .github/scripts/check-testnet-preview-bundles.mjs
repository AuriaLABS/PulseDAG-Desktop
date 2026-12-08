import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

const root = 'src-tauri/target/release/bundle'
const expectedVersion = '0.1.0-testnet.1'
const formats = process.platform === 'linux'
  ? [['deb', '.deb'], ['appimage', '.appimage']]
  : process.platform === 'win32'
    ? [['nsis', '.exe'], ['msi', '.msi']]
    : null

if (!formats) throw new Error('Unsupported testnet preview packaging platform')

const config = JSON.parse(fs.readFileSync('src-tauri/tauri.testnet.conf.json', 'utf8'))
if (config.version !== expectedVersion ||
    config.identifier !== 'io.aurialabs.pulsedag.desktop.testnet' ||
    config.productName !== 'PulseDAG Desktop Testnet') {
  throw new Error('Testnet preview overlay identity mismatch')
}

async function sha256(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

for (const [directory, suffix] of formats) {
  const bundleDir = path.join(root, directory)
  const matches = fs.readdirSync(bundleDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith(suffix))
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${suffix} bundle in ${bundleDir}; found ${matches.length}`)
  }
  const file = matches[0].name
  const lower = file.toLowerCase()
  const normalized = lower.replace(/[^a-z0-9]/g, '')
  if (!normalized.includes('pulsedagdesktoptestnet') ||
      !(lower.includes(expectedVersion) ||
        lower.includes(expectedVersion.replace('-', '~')) ||
        (directory === 'msi' && /(?:^|[_ -])0\.1\.1(?:[_ -]|\.msi$)/.test(lower)))) {
    throw new Error(`Unexpected preview bundle name/version: ${file}`)
  }
  const fullPath = path.join(bundleDir, file)
  const bytes = fs.statSync(fullPath).size
  if (bytes <= 0) throw new Error(`Empty preview bundle: ${file}`)
  console.log(`INTERNAL PREVIEW ONLY — NOT FOR RELEASE: ${file}; bytes=${bytes}; sha256=${await sha256(fullPath)}`)
}
console.log('Testnet preview bundle filenames and local checksums PASS; no upload or release authorization')
