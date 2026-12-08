<#
.SYNOPSIS
  PRIME X CYBERCORE™ External Real-Chrome Multi-Profile Grid Launcher for Windows.
  Launches N isolated Chrome profile windows (Slot_1 .. Slot_N) and tiles them
  into exact Cols x Rows grid coordinates across the primary monitor work area.

.DESCRIPTION
  Use this fallback mode when a site or Chrome Web Store extension requires
  native Google Chrome APIs (e.g., chrome.tabs, chrome.identity, full Google Sign-In).
  Each slot uses its own --profile-directory="Slot_N" under an isolated --user-data-dir
  so cookies, logins, history, and extension states remain 100% separate per pane.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\chrome-grid-launcher.ps1 -Cols 15 -Rows 2 -Url "https://qxbroker.com"
#>

param(
    [ValidateRange(1, 20)]
    [int]$Cols = 4,

    [ValidateRange(1, 10)]
    [int]$Rows = 2,

    [string]$Url = "https://www.google.com",

    [string]$SlotUrlsJson = "",

    [string]$ProfileRoot = "$env:LOCALAPPDATA\PrimeXCybercore-ChromeProfiles",

    [string]$ChromePath = "",

    [ValidateRange(1, 10)]
    [int]$BatchSize = 5,

    [int]$BatchDelayMs = 650,

    [switch]$AllowEdgeFallback
)

$ErrorActionPreference = "Stop"

function Resolve-BrowserExecutable {
    param([string]$ExplicitPath, [bool]$FallbackEdge)

    if ($ExplicitPath -and (Test-Path $ExplicitPath)) {
        return $ExplicitPath
    }

    $chromeCandidates = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )

    foreach ($candidate in $chromeCandidates) {
        if ($candidate -and (Test-Path $candidate)) {
            return $candidate
        }
    }

    if ($FallbackEdge) {
        $edgeCandidates = @(
            "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
            "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
        )
        foreach ($candidate in $edgeCandidates) {
            if ($candidate -and (Test-Path $candidate)) {
                return $candidate
            }
        }
    }

    throw "Google Chrome executable (chrome.exe) not found. Install Google Chrome or pass -ChromePath `"C:\path\to\chrome.exe`"."
}

Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class WinGridNative {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    public const int SW_RESTORE = 9;
    public const uint SWP_NOZORDER = 0x0004;
    public const uint SWP_NOACTIVATE = 0x0010;

    public static List<IntPtr> GetVisibleBrowserWindows() {
        var result = new List<IntPtr>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            var cls = new StringBuilder(128);
            GetClassName(hWnd, cls, cls.Capacity);
            if (cls.ToString().StartsWith("Chrome_WidgetWin", StringComparison.Ordinal)) {
                result.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return result;
    }
}
"@

$browserExe = Resolve-BrowserExecutable -ExplicitPath $ChromePath -FallbackEdge:$AllowEdgeFallback.IsPresent
if (-not (Test-Path $ProfileRoot)) {
    New-Item -ItemType Directory -Path $ProfileRoot -Force | Out-Null
}

# Load optional per-slot URL map
$slotUrlsMap = @{}
if ($SlotUrlsJson -and (Test-Path $SlotUrlsJson)) {
    $parsed = Get-Content -Raw -Path $SlotUrlsJson | ConvertFrom-Json
    foreach ($prop in $parsed.PSObject.Properties) {
        $slotUrlsMap[$prop.Name] = [string]$prop.Value
    }
}

$workArea = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$totalSlots = $Cols * $Rows
$cellW = [Math]::Floor($workArea.Width / $Cols)
$cellH = [Math]::Floor($workArea.Height / $Rows)

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " PRIME X CYBERCORE™ Chrome Multi-Profile Launcher" -ForegroundColor Cyan
Write-Host " Browser : $browserExe"
Write-Host " Profiles: $ProfileRoot"
Write-Host " Grid    : ${Cols}x${Rows} ($totalSlots isolated windows)"
Write-Host " Area    : $($workArea.Width)x$($workArea.Height) @ ($($workArea.X), $($workArea.Y))"
Write-Host "============================================================" -ForegroundColor Cyan

$knownWindows = [System.Collections.Generic.HashSet[Int64]]::new()
foreach ($h in [WinGridNative]::GetVisibleBrowserWindows()) {
    [void]$knownWindows.Add($h.ToInt64())
}

for ($slot = 1; $slot -le $totalSlots; $slot++) {
    $idx = $slot - 1
    $col = $idx % $Cols
    $row = [Math]::Floor($idx / $Cols)

    $x = [int]($workArea.X + ($col * $cellW))
    $y = [int]($workArea.Y + ($row * $cellH))
    # Give last column/row remaining pixels so grid fills work area cleanly
    $w = if ($col -eq ($Cols - 1)) { [int]($workArea.Right - $x) } else { [int]$cellW }
    $h = if ($row -eq ($Rows - 1)) { [int]($workArea.Bottom - $y) } else { [int]$cellH }

    $targetUrl = $Url
    if ($slotUrlsMap.ContainsKey("$slot") -and $slotUrlsMap["$slot"]) {
        $targetUrl = $slotUrlsMap["$slot"]
    }

    # Isolated user-data-dir per slot guarantees 100% independent profile processes & extension storage
    $slotDataDir = Join-Path $ProfileRoot "Slot_$slot"
    if (-not (Test-Path $slotDataDir)) {
        New-Item -ItemType Directory -Path $slotDataDir -Force | Out-Null
    }

    $args = @(
        "--user-data-dir=`"$slotDataDir`"",
        "--profile-directory=`"Slot_$slot`"",
        "--no-first-run",
        "--no-default-browser-check",
        "--new-window",
        "--window-position=$x,$y",
        "--window-size=$w,$h",
        "--app=`"$targetUrl`""
    )

    Write-Host ("[Slot #{0:D2}] Launching ({1}x{2} @ {3},{4}) -> {5}" -f $slot, $w, $h, $x, $y, $targetUrl)
    Start-Process -FilePath $browserExe -ArgumentList $args | Out-Null

    # Wait briefly for the new window handle to appear and force exact Win32 grid placement
    $placed = $false
    for ($attempt = 0; $attempt -lt 25; $attempt++) {
        Start-Sleep -Milliseconds 120
        $currentWindows = [WinGridNative]::GetVisibleBrowserWindows()
        foreach ($hwnd in $currentWindows) {
            $key = $hwnd.ToInt64()
            if (-not $knownWindows.Contains($key)) {
                [void]$knownWindows.Add($key)
                [void][WinGridNative]::ShowWindow($hwnd, [WinGridNative]::SW_RESTORE)
                [void][WinGridNative]::SetWindowPos(
                    $hwnd,
                    [IntPtr]::Zero,
                    $x, $y, $w, $h,
                    ([WinGridNative]::SWP_NOZORDER -bor [WinGridNative]::SWP_NOACTIVATE)
                )
                $placed = $true
                break
            }
        }
        if ($placed) { break }
    }

    if (($slot % $BatchSize) -eq 0 -and $slot -lt $totalSlots) {
        Start-Sleep -Milliseconds $BatchDelayMs
    }
}

Write-Host "All $totalSlots isolated Chrome windows launched and tiled." -ForegroundColor Green
