param([string[]]$Only = @())

$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$assetRoot = [System.IO.Path]::GetFullPath((Join-Path $projectRoot 'assets/extensions'))
if (-not $assetRoot.StartsWith($projectRoot + [System.IO.Path]::DirectorySeparatorChar)) { throw 'Unexpected asset path' }
New-Item -ItemType Directory -Force -Path $assetRoot | Out-Null
foreach ($package in @(
  @{ Folder = 'clipper-ext'; Prefix = 'clipper'; Name = 'n360-clipper'; Files = @('manifest.json','README.md','background.js','options.html','options.js','panel.html','panel.js','shared','features','styles') },
  @{ Folder = 'tma-ext'; Prefix = 'news-extension'; Name = 'n360-news-clipper'; Files = @('manifest.json','README.md','contentScript.js','locationMatching.js','shared.js','options.html','options.js','popup.html','popup.js','sidepanel.html','sidepanel.js','styles') },
  @{ Folder = 'research-ext'; Prefix = 'research-extension'; Name = 'n360-industry-research-clipper'; Files = @('manifest.json','README.md','contentScript.js','journals.json','shared.js','options.html','options.js','popup.html','popup.js','style.css') },
  @{ Folder = 'leg-ext'; Prefix = 'bill'; Name = 'n360-bill-clipper'; Files = @('manifest.json','README.md','background.js','backend.js','demoBackend.js','shared.js','options.html','options.js','panel.html','panel.js','styles','lib','statenet') }
)) {
  if ($Only.Count -gt 0 -and $package.Folder -notin $Only) { continue }
  $extensionRoot = [System.IO.Path]::GetFullPath((Join-Path $projectRoot $package.Folder))
  if (-not $extensionRoot.StartsWith($projectRoot + [System.IO.Path]::DirectorySeparatorChar)) { throw 'Unexpected extension path' }
  $stagingRoot = Join-Path $projectRoot ('.test-artifacts/package-' + [guid]::NewGuid())
  New-Item -ItemType Directory -Force -Path (Join-Path $stagingRoot 'images') | Out-Null
  foreach ($file in $package.Files) { Copy-Item -LiteralPath (Join-Path $extensionRoot $file) -Destination $stagingRoot -Recurse }
  foreach ($size in @(16,32,48,128)) { Copy-Item -LiteralPath (Join-Path $extensionRoot ('images/' + $package.Prefix + '-' + $size + '.png')) -Destination (Join-Path $stagingRoot 'images') }
  Compress-Archive -LiteralPath @(Get-ChildItem -LiteralPath $stagingRoot | ForEach-Object { $_.FullName }) -DestinationPath (Join-Path $assetRoot ($package.Name + '.zip')) -Force
  Write-Output ($package.Name + ' packaged; staging folder: ' + $stagingRoot)
}
