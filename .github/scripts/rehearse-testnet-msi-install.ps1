param(
  [Parameter(Mandatory = $true)][string]$StableMsi,
  [Parameter(Mandatory = $true)][string]$TestnetMsi
)

# Disposable CI runner only. Never launch either app or any node/miner.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$installer = New-Object -ComObject WindowsInstaller.Installer

function Invoke-Com($object, [string]$member, [string]$kind, [object[]]$arguments) {
  $object.GetType().InvokeMember($member, $kind, $null, $object, $arguments)
}

function Read-Rows($database, [string]$query, [int]$columns) {
  $view = Invoke-Com $database 'OpenView' 'InvokeMethod' @($query)
  try {
    $null = Invoke-Com $view 'Execute' 'InvokeMethod' $null
    while ($null -ne ($record = Invoke-Com $view 'Fetch' 'InvokeMethod' $null)) {
      $row = for ($i = 1; $i -le $columns; $i++) {
        [string](Invoke-Com $record 'StringData' 'GetProperty' @($i))
      }
      ,$row
    }
  } finally {
    $null = Invoke-Com $view 'Close' 'InvokeMethod' $null
  }
}

function Get-MsiIdentity([string]$path, [string]$expectedExe) {
  $path = (Resolve-Path -LiteralPath $path).Path
  $database = Invoke-Com $installer 'OpenDatabase' 'InvokeMethod' @($path, 0)
  $properties = @{}
  foreach ($row in (Read-Rows $database 'SELECT `Property`, `Value` FROM `Property`' 2)) {
    $properties[$row[0]] = $row[1]
  }
  $files = @(Read-Rows $database 'SELECT `File`, `Component_`, `FileName` FROM `File`' 3)
  $file = @($files | Where-Object { ($_[2] -split '\|')[-1] -ceq $expectedExe })
  if ($file.Count -ne 1) { throw "Missing or ambiguous MSI executable: $expectedExe" }
  $components = @(Read-Rows $database 'SELECT `Component`, `ComponentId`, `KeyPath` FROM `Component`' 3)
  $component = @($components | Where-Object { $_[0] -ceq $file[0][1] })
  if ($component.Count -ne 1 -or $component[0][2] -cne $file[0][0]) {
    throw "Executable must be the MSI component key path: $expectedExe"
  }
  [pscustomobject]@{
    Path = $path
    Product = [guid]$properties['ProductCode']
    Upgrade = [guid]$properties['UpgradeCode']
    Component = [guid]$component[0][1]
    Name = $properties['ProductName']
    Version = $properties['ProductVersion']
    Exe = $expectedExe
  }
}

function Format-Code([guid]$code) { $code.ToString('B').ToUpperInvariant() }
function Get-ProductState($identity) {
  [int](Invoke-Com $installer 'ProductState' 'GetProperty' @((Format-Code $identity.Product)))
}
function Get-InstalledBinary($identity) {
  $file = [string](Invoke-Com $installer 'ComponentPath' 'GetProperty' @(
    (Format-Code $identity.Product), (Format-Code $identity.Component)
  ))
  if ((Split-Path -Leaf $file) -cne $identity.Exe -or !(Test-Path -LiteralPath $file -PathType Leaf)) {
    throw "Installed component path missing or incorrect: $file"
  }
  (Resolve-Path -LiteralPath $file).Path
}
function Run-Msi([string[]]$operation, [string]$label) {
  $log = Join-Path $env:RUNNER_TEMP ("pulsedag-" + $label + ".log")
  $args = $operation + @('/qn', '/norestart', 'REBOOT=ReallySuppress', '/l*v', ('"' + $log + '"'))
  $process = Start-Process msiexec.exe -ArgumentList $args -Wait -PassThru
  if ($process.ExitCode -ne 0) {
    if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 60 | Write-Host }
    throw "MSI $label failed with exit code $($process.ExitCode)"
  }
}
function Assert-Installed($identity) {
  if ((Get-ProductState $identity) -ne 5) { throw "Not installed: $($identity.Name)" }
}

$stable = Get-MsiIdentity $StableMsi 'pulsedag-desktop.exe'
$testnet = Get-MsiIdentity $TestnetMsi 'pulsedag-desktop-testnet.exe'
if ($stable.Name -cne 'PulseDAG Desktop' -or $stable.Version -cne '0.1.0' -or
    $testnet.Name -cne 'PulseDAG Desktop Testnet' -or $testnet.Version -cne '0.1.1' -or
    $stable.Product -eq $testnet.Product -or $stable.Upgrade -eq $testnet.Upgrade -or
    $stable.Component -eq $testnet.Component -or
    $testnet.Upgrade -ne [guid]'79dc2ace-2674-4e8d-a3e9-76093508a24c') {
  throw 'MSI channel identities collide or are unexpected'
}
if ((Get-ProductState $stable) -eq 5 -or (Get-ProductState $testnet) -eq 5) {
  throw 'Expected a clean runner with neither MSI installed'
}

Run-Msi @('/i', ('"' + $stable.Path + '"')) 'stable-install'
Assert-Installed $stable
$stablePath = Get-InstalledBinary $stable
$stableHash = (Get-FileHash -LiteralPath $stablePath -Algorithm SHA256).Hash

Run-Msi @('/i', ('"' + $testnet.Path + '"')) 'testnet-install'
Assert-Installed $stable
Assert-Installed $testnet
$testnetPath = Get-InstalledBinary $testnet
if ($stablePath -eq $testnetPath -or
    (Get-InstalledBinary $stable) -ne $stablePath -or
    (Get-FileHash -LiteralPath $stablePath -Algorithm SHA256).Hash -ne $stableHash) {
  throw 'Testnet installer affected the stable executable'
}

Run-Msi @('/fa', (Format-Code $testnet.Product)) 'testnet-repair'
Assert-Installed $testnet
Assert-Installed $stable
if ((Get-InstalledBinary $testnet) -ne $testnetPath -or
    (Get-FileHash -LiteralPath $stablePath -Algorithm SHA256).Hash -ne $stableHash) {
  throw 'Testnet repair affected the stable executable'
}

Run-Msi @('/x', (Format-Code $testnet.Product)) 'testnet-uninstall'
if ((Get-ProductState $testnet) -eq 5 -or (Test-Path -LiteralPath $testnetPath)) {
  throw 'Testnet remains installed after removal'
}
Assert-Installed $stable
if ((Get-FileHash -LiteralPath $stablePath -Algorithm SHA256).Hash -ne $stableHash) {
  throw 'Stable executable changed during testnet removal'
}
Run-Msi @('/x', (Format-Code $stable.Product)) 'stable-uninstall'
if ((Get-ProductState $stable) -eq 5 -or (Test-Path -LiteralPath $stablePath)) {
  throw 'Stable remains installed after removal'
}
Write-Host 'PASS: MSI side-by-side install, repair, testnet removal and stable preservation; no runtime launched.'
