$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$bundles = @(Get-ChildItem 'src-tauri/target/release/bundle/msi' -File -Filter '*.msi')
if ($bundles.Count -ne 1) { throw 'Expected exactly one testnet MSI' }

# Read the actual Windows Installer database, not the filename or overlay.
$installer = New-Object -ComObject WindowsInstaller.Installer
$database = $installer.GetType().InvokeMember(
  'OpenDatabase', 'InvokeMethod', $null, $installer, @($bundles[0].FullName, 0)
)
function Read-MsiProperty([string] $name) {
  # Quote SQL identifiers using literal strings.
  $query = 'SELECT `Value` FROM `Property` WHERE `Property` = ' + "'" + $name + "'"
  $view = $database.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $database, @($query))
  try {
    $null = $view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null)
    $record = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)
    if ($null -eq $record) { throw "Missing MSI property: $name" }
    return [string] $record.GetType().InvokeMember('StringData', 'GetProperty', $null, $record, @(1))
  } finally {
    $null = $view.GetType().InvokeMember('Close', 'InvokeMethod', $null, $view, $null)
  }
}

$productName = Read-MsiProperty 'ProductName'
$productVersion = Read-MsiProperty 'ProductVersion'
$upgradeCode = Read-MsiProperty 'UpgradeCode'

if ($productName -cne 'PulseDAG Desktop Testnet') { throw "Unexpected MSI product name: $productName" }
if ($productVersion -cne '0.1.1') { throw "Unexpected MSI numeric version: $productVersion" }
if ([guid]$upgradeCode -ne [guid]'79dc2ace-2674-4e8d-a3e9-76093508a24c') {
  throw "Unexpected MSI upgrade identity: $upgradeCode"
}
Write-Host "MSI metadata PASS: $productName $productVersion $upgradeCode (INTERNAL PREVIEW ONLY)"
