# Run after package changes on Windows machines without Developer Mode.
$ErrorActionPreference = 'Stop'
$folder = Join-Path $PSScriptRoot 'windows\flutter\ephemeral\.plugin_symlinks'
New-Item -ItemType Directory -Force $folder | Out-Null
$manifest = Get-Content -Raw (Join-Path $PSScriptRoot '.flutter-plugins-dependencies') | ConvertFrom-Json
foreach ($plugin in $manifest.plugins.windows) {
    if ($plugin.name -notmatch '^[a-zA-Z0-9_]+$') { throw 'Invalid plugin name' }
    $link = Join-Path $folder $plugin.name
    if (!(Test-Path -LiteralPath $link)) {
        New-Item -ItemType Junction -Path $link -Target $plugin.path | Out-Null
    }
}
