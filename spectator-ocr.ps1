param(
  [string]$TestImage = "",
  [int]$IntervalMs = 200
)

$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Drawing, System.Windows.Forms, System.Runtime.WindowsRuntime

Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class Win32Spectator {
    public const uint PW_CLIENTONLY = 0x00000001;
    public const uint PW_RENDERFULLCONTENT = 0x00000002;

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();
}
"@

[Win32Spectator]::SetProcessDPIAware() | Out-Null

[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.RandomAccessStream, Windows.Foundation, ContentType=WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and
  $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

$ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $ocrEngine) {
  Write-Output '{"error":"ocr_unavailable"}'
  exit 1
}

function Parse-GoldToken([string]$text) {
  # Matches e.g. 83.3k, 87,7K, 2.5k, 102.4k
  $clean = $text.Trim()
  if ($clean -match '^(\d{1,3}(?:[.,]\d{1,2})?)[kK]$') {
    $numStr = $Matches[1].Replace(',', '.')
    $val = 0.0
    if ([double]::TryParse($numStr, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$val)) {
      return [int][Math]::Round($val * 1000)
    }
  }
  return $null
}

function Test-HasVisiblePixels([System.Drawing.Bitmap]$bmp) {
  $stepX = [Math]::Max(1, [int]($bmp.Width / 24))
  $stepY = [Math]::Max(1, [int]($bmp.Height / 10))
  for ($x = 0; $x -lt $bmp.Width; $x += $stepX) {
    for ($y = 0; $y -lt $bmp.Height; $y += $stepY) {
      $px = $bmp.GetPixel($x, $y)
      if ($px.R -gt 12 -or $px.G -gt 12 -or $px.B -gt 12) {
        return $true
      }
    }
  }
  return $false
}

$script:cachedFullBmp = $null
$script:cachedFullW = 0
$script:cachedFullH = 0

function Capture-HudTopStrip([IntPtr]$hwnd) {
  $clientRect = New-Object Win32Spectator+RECT
  if (-not [Win32Spectator]::GetClientRect($hwnd, [ref]$clientRect)) { return $null }

  $winW = $clientRect.Right - $clientRect.Left
  $winH = $clientRect.Bottom - $clientRect.Top
  if ($winW -lt 640 -or $winH -lt 360) { return $null }

  $cropX = [int][Math]::Round($winW * 0.25)
  $cropY = 0
  $cropW = [int][Math]::Round($winW * 0.50)
  $cropH = [int][Math]::Round($winH * 0.08)
  $cropRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $cropW, $cropH)

  # Reuse full-window bitmap across ticks to avoid multi-MB allocation churn
  if (-not $script:cachedFullBmp -or $script:cachedFullW -ne $winW -or $script:cachedFullH -ne $winH) {
    if ($script:cachedFullBmp) { $script:cachedFullBmp.Dispose() }
    $script:cachedFullBmp = New-Object System.Drawing.Bitmap($winW, $winH)
    $script:cachedFullW = $winW
    $script:cachedFullH = $winH
  }

  # 1. Background-safe capture via DWM PrintWindow (works even when covered by other windows)
  $gFull = [System.Drawing.Graphics]::FromImage($script:cachedFullBmp)
  $hdc = $gFull.GetHdc()
  $flags = [Win32Spectator]::PW_CLIENTONLY -bor [Win32Spectator]::PW_RENDERFULLCONTENT
  $printed = [Win32Spectator]::PrintWindow($hwnd, $hdc, $flags)
  $gFull.ReleaseHdc($hdc)
  $gFull.Dispose()

  if ($printed) {
    $strip = $script:cachedFullBmp.Clone($cropRect, $script:cachedFullBmp.PixelFormat)
    if (Test-HasVisiblePixels $strip) {
      return $strip
    }
    $strip.Dispose()
  }

  # 2. Fallback: only capture screen if League is currently in the foreground
  if ([Win32Spectator]::GetForegroundWindow() -eq $hwnd) {
    $pt = New-Object Win32Spectator+POINT
    $pt.X = 0
    $pt.Y = 0
    [Win32Spectator]::ClientToScreen($hwnd, [ref]$pt) | Out-Null

    $strip = New-Object System.Drawing.Bitmap($cropW, $cropH)
    $g = [System.Drawing.Graphics]::FromImage($strip)
    $g.CopyFromScreen(($pt.X + $cropX), $pt.Y, 0, 0, (New-Object System.Drawing.Size($cropW, $cropH)))
    $g.Dispose()
    return $strip
  }

  return $null
}

function Read-GoldFromBitmap([System.Drawing.Bitmap]$bmp) {
  $scale = if ($bmp.Height -lt 75) { 3 } else { 2 }
  $scaledW = $bmp.Width * $scale
  $scaledH = $bmp.Height * $scale
  $midX = $scaledW / 2.0

  $scaled = New-Object System.Drawing.Bitmap($scaledW, $scaledH)
  $g = [System.Drawing.Graphics]::FromImage($scaled)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($bmp, 0, 0, $scaledW, $scaledH)
  $g.Dispose()

  $ms = New-Object System.IO.MemoryStream
  # Uncompressed BMP avoids PNG zlib encoding latency (~2.2x faster end-to-end OCR)
  $scaled.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $scaled.Dispose()
  $ms.Position = 0

  $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
  $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sbmp = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await-WinRT ($ocrEngine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])

  if ($sbmp) { $sbmp.Dispose() }
  if ($ras) { $ras.Dispose() }
  $ms.Dispose()

  $blueCandidates = @()
  $redCandidates = @()

  foreach ($line in $res.Lines) {
    foreach ($word in $line.Words) {
      $gold = Parse-GoldToken $word.Text
      if ($null -ne $gold -and $gold -ge 1000 -and $gold -le 300000) {
        $centerX = $word.BoundingRect.X + ($word.BoundingRect.Width / 2.0)
        $entry = [PSCustomObject]@{ Gold = $gold; Raw = $word.Text; X = $centerX }
        if ($centerX -lt $midX) {
          $blueCandidates += $entry
        } else {
          $redCandidates += $entry
        }
      }
    }
  }

  # Pick the gold token closest to the center divider on each side
  $blue = $blueCandidates | Sort-Object { $midX - $_.X } | Select-Object -First 1
  $red = $redCandidates | Sort-Object { $_.X - $midX } | Select-Object -First 1

  if ($blue -and $red) {
    return @{
      blueGold = $blue.Gold
      redGold  = $red.Gold
      blueRaw  = $blue.Raw
      redRaw   = $red.Raw
    }
  }
  return $null
}

if ($TestImage -ne "") {
  if (-not (Test-Path $TestImage)) {
    Write-Output '{"error":"test_image_not_found"}'
    exit 1
  }
  $img = [System.Drawing.Bitmap]::FromFile($TestImage)
  try {
    $result = Read-GoldFromBitmap $img
    if ($result) {
      Write-Output ($result | ConvertTo-Json -Compress)
    } else {
      Write-Output '{"error":"no_gold_detected"}'
    }
  } finally {
    $img.Dispose()
  }
  exit 0
}

# Continuous low-latency polling loop on the League of Legends game window (even when covered in background)
$cachedHwnd = [IntPtr]::Zero
$loopSw = New-Object System.Diagnostics.Stopwatch

while ($true) {
  $loopSw.Restart()
  try {
    if ($cachedHwnd -eq [IntPtr]::Zero -or -not [Win32Spectator]::IsWindow($cachedHwnd)) {
      $proc = Get-Process -Name 'League of Legends' -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } |
        Select-Object -First 1
      $cachedHwnd = if ($proc) { $proc.MainWindowHandle } else { [IntPtr]::Zero }
    }

    if ($cachedHwnd -ne [IntPtr]::Zero -and -not [Win32Spectator]::IsIconic($cachedHwnd)) {
      $bmp = Capture-HudTopStrip $cachedHwnd
      if ($bmp) {
        $result = Read-GoldFromBitmap $bmp
        $bmp.Dispose()

        if ($result) {
          [Console]::WriteLine(($result | ConvertTo-Json -Compress))
          [Console]::Out.Flush()
        }
      }
    }
  } catch {
    $cachedHwnd = [IntPtr]::Zero
  }

  $loopSw.Stop()
  $sleepMs = [Math]::Max(20, $IntervalMs - [int]$loopSw.ElapsedMilliseconds)
  Start-Sleep -Milliseconds $sleepMs
}
