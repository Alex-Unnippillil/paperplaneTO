#requires -Version 5.1
[CmdletBinding()]
param(
    [string] $EngineDirectory = $env:UE_ROOT,
    [ValidateSet("Development", "Shipping")] [string] $Configuration = "Development",
    [switch] $SmokeTest,
    [switch] $Headless,
    [switch] $SkipBlocks,
    [switch] $BakeOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $EngineDirectory) {
    $EngineDirectory = Join-Path $env:ProgramFiles 'Epic Games\UE_5.9'
    if (-not (Test-Path -LiteralPath $EngineDirectory)) {
        $EngineDirectory = (Get-ItemProperty 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.9' -Name InstalledDirectory -ErrorAction Stop).InstalledDirectory
    }
}
$Project = Join-Path $PSScriptRoot 'PaperplaneTO.uproject'
$Archive = Join-Path $PSScriptRoot 'Releases'
$BuildTool = Join-Path $EngineDirectory 'Engine\Build\BatchFiles\Build.bat'
$Editor = Join-Path $EngineDirectory 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe'
$Automation = Join-Path $EngineDirectory 'Engine\Build\BatchFiles\RunUAT.bat'
foreach ($Path in @($Project, $BuildTool, $Editor, $Automation)) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Missing $Path. Use -EngineDirectory with the installed UE 5.9 directory." }
}
foreach ($File in 'Toronto.0.bin','Toronto.1.bin','Toronto.2.bin','Terrain.bin','Route.json','Landmarks.bin','Toronto.jpg','City.jpg','Islands.jpg','Canopy.bin','Toronto.json') {
    $DataFile = Join-Path $PSScriptRoot ('Content\City\' + $File)
    if (-not (Test-Path -LiteralPath $DataFile -PathType Leaf)) { throw "Missing $DataFile. Use the complete repository checkout." }
    if ((Get-Item -LiteralPath $DataFile).Length -lt 150) { throw "Short or placeholder data file $DataFile." }
}
Push-Location $PSScriptRoot
try {
    & $BuildTool PaperplaneTOEditor Win64 Development "-Project=$Project" -WaitMutex -NoHotReloadFromIDE
    if ($LASTEXITCODE -ne 0) { throw "Editor C++ compilation failed ($LASTEXITCODE)." }
    $Dir = Join-Path $PSScriptRoot 'Content\TOBaked'
    if (Test-Path -LiteralPath $Dir) {
        # Preserve earlier bakes outside Content so stale Nanite blocks cannot enter a new cook.
        $Backup = Join-Path $PSScriptRoot ('Saved\Bakes\' + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Force -Path (Split-Path $Backup) | Out-Null
        Move-Item -LiteralPath $Dir -Destination $Backup
    }
    New-Item -ItemType Directory -Path $Dir | Out-Null
    $BakeArgs = @($Project,'-run=PaperBake','-unattended','-nop4','-NullRHI','-stdout','-FullStdOutLogOutput')
    if ($SkipBlocks) { $BakeArgs += '-SkipBlocks' }
    & $Editor @BakeArgs
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $Dir 'M_PaperToronto.uasset')) -or
        -not (Test-Path -LiteralPath (Join-Path $Dir 'M_PaperRain.uasset'))) {
        throw 'Map asset baking failed. Check Saved\Logs.'
    }
    if (!$SkipBlocks) {
        $Expected = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Content\City\Toronto.json') -Raw | ConvertFrom-Json).tiles
        $Baked = @(Get-ChildItem -LiteralPath $Dir -Filter 'City_*.uasset' -File).Count
        if ($Expected -lt 1 -or $Baked -ne $Expected) { throw "Incomplete city bake. Expected $Expected batches, found $Baked." }
        Write-Output "Verified $Baked baked city cells."
    }
    if ($BakeOnly) { return }
    & $Automation BuildCookRun "-project=$Project" -noP4 -platform=Win64 "-clientconfig=$Configuration" -build -cook -stage -pak -iostore -archive "-archivedirectory=$Archive" -prereqs -utf8output -unattended
    if ($LASTEXITCODE -ne 0) { throw "Packaging failed ($LASTEXITCODE)." }
    $Executable = Join-Path $Archive 'Windows\PaperplaneTO.exe'
    if (-not (Test-Path -LiteralPath $Executable)) { throw "Packaged launcher missing at $Executable." }
    if ($SmokeTest) {
        $RunId = [guid]::NewGuid().ToString("N")
        $RunArgs = @('-PaperSmoke',"-PaperSmokeId=$RunId",'-windowed','-ResX=1280','-ResY=720','-unattended','-nosound','-NoSplash')
        if (!$SkipBlocks) { $RunArgs += '-PaperRequireBake' }
        if ($Headless) { $RunArgs += '-NullRHI' }
        $Run = Start-Process -FilePath $Executable -ArgumentList $RunArgs -PassThru
        if (!$Run.WaitForExit(240000)) {
            & taskkill.exe /T /F /PID $Run.Id
            throw 'Packaged flight timed out before proof of movement.'
        }
        if ($Run.ExitCode -ne 0) { throw "Packaged flight exited with $($Run.ExitCode)." }
        $Locations = @((Join-Path $Archive 'Windows\PaperplaneTO\Saved\PaperSmoke.ok'),(Join-Path $env:LOCALAPPDATA 'PaperplaneTO\Saved\PaperSmoke.ok'))
        $Proof = Get-Item -LiteralPath $Locations -ErrorAction SilentlyContinue |
            Where-Object { (Get-Content -LiteralPath $_.FullName -Raw) -match "^PTO_SMOKE_OK $RunId " } |
            Select-Object -First 1
        if (!$Proof) { throw 'The game did not generate proof of an airborne simulation.' }
        Get-Content -LiteralPath $Proof.FullName
    }
    Write-Output "Package is in $Archive\Windows. Distribute the complete folder."
} finally {
    Pop-Location
}
