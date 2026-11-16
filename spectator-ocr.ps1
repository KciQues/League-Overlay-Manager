param(
  [string]$TestImage = "",
  [int]$IntervalMs = 250,
  [switch]$DebugLayout
)

$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Drawing, System.Windows.Forms, System.Runtime.WindowsRuntime

Add-Type -ReferencedAssemblies System.Drawing @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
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

public static class SpectatorPreproc {
    private static bool IsGoldBorder(byte r, byte g, byte b) {
        return r >= 75 && g >= 62 && b <= 105 && (r - b) >= 16 && (g - b) >= 10 && Math.Abs(r - g) <= 45;
    }

    // Detects the center Gold/KDA/CS+Portrait panel rectangle either from a full bottom-band crop
    // or from an already tightly-cropped panel test image.
    public static Rectangle FindScoreboardPanel(Bitmap bmp, bool isBottomBand) {
        int w = bmp.Width;
        int h = bmp.Height;
        Rectangle fullRect = new Rectangle(0, 0, w, h);
        if (w < 120 || h < 60) return fullRect;

        BitmapData bd = bmp.LockBits(fullRect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try {
            int stride = bd.Stride;
            byte[] px = new byte[stride * h];
            Marshal.Copy(bd.Scan0, px, 0, px.Length);

            int midX = w / 2;
            int topY = 0;
            int bottomY = h;

            if (!isBottomBand) {
                // Pre-cropped scoreboard snippet: snap top horizontal gold line if present in top 15%
                int bestTop = -1;
                int bestCount = 0;
                int xStart = (int)(w * 0.12);
                int xEnd = (int)(w * 0.88);
                int yLimit = Math.Max(4, (int)(h * 0.15));
                for (int y = 0; y < yLimit; y++) {
                    int rowOff = y * stride;
                    int cnt = 0;
                    for (int x = xStart; x < xEnd; x++) {
                        int i = rowOff + x * 4;
                        if (IsGoldBorder(px[i + 2], px[i + 1], px[i])) cnt++;
                    }
                    if (cnt >= bestCount) {
                        bestCount = cnt;
                        bestTop = y;
                    }
                }
                if (bestTop >= 0 && bestCount >= Math.Max(20, (xEnd - xStart) * 0.25)) {
                    topY = bestTop;
                }

                // Snap left/right vertical divider borders in outer 8% edges if present
                int leftX = 0;
                int rightX = w - 1;
                int yProbeStart = topY + Math.Max(4, (int)((bottomY - topY) * 0.10));
                int yProbeEnd = bottomY - Math.Max(4, (int)((bottomY - topY) * 0.10));
                int probeSamples = Math.Max(1, (yProbeEnd - yProbeStart) / 2);

                int bestLeft = -1;
                int bestLeftCnt = 0;
                int leftLimit = Math.Max(4, (int)(w * 0.08));
                for (int x = 0; x < leftLimit; x++) {
                    int cnt = 0;
                    for (int y = yProbeStart; y < yProbeEnd; y += 2) {
                        int i = y * stride + x * 4;
                        byte r = px[i + 2], g = px[i + 1], b = px[i];
                        if (r >= 60 && g >= 55 && b <= 95 && r >= b + 8) cnt++;
                    }
                    if (cnt > bestLeftCnt) { bestLeftCnt = cnt; bestLeft = x; }
                }
                if (bestLeft >= 0 && bestLeftCnt >= probeSamples * 0.35) leftX = bestLeft;

                int bestRight = -1;
                int bestRightCnt = 0;
                int rightStart = Math.Min(w - 2, (int)(w * 0.92));
                for (int x = w - 1; x >= rightStart; x--) {
                    int cnt = 0;
                    for (int y = yProbeStart; y < yProbeEnd; y += 2) {
                        int i = y * stride + x * 4;
                        byte r = px[i + 2], g = px[i + 1], b = px[i];
                        if (r >= 60 && g >= 55 && b <= 95 && r >= b + 8) cnt++;
                    }
                    if (cnt > bestRightCnt) { bestRightCnt = cnt; bestRight = x; }
                }
                if (bestRight > leftX + 100 && bestRightCnt >= probeSamples * 0.35) rightX = bestRight;

                return new Rectangle(leftX, topY, rightX - leftX + 1, bottomY - topY);
            }

            // Full bottom-center band: locate scoreboard top golden border + symmetric half-width.
            // Bottom edge sits near bottom of band; allow small bottom bezel up to 4% of band height.
            int scanX0 = Math.Max(0, midX - (int)(w * 0.22));
            int scanX1 = Math.Min(w, midX + (int)(w * 0.22));
            int scanSpan = Math.Max(1, scanX1 - scanX0);

            int candTop = -1;
            double bestScore = -1.0;

            int minTop = Math.Max(2, (int)(h * 0.10));
            int maxTop = Math.Min(h - 70, (int)(h * 0.72));

            for (int y = minTop; y <= maxTop; y++) {
                int rowOff = y * stride;
                int goldCnt = 0;
                for (int x = scanX0; x < scanX1; x++) {
                    int i = rowOff + x * 4;
                    if (IsGoldBorder(px[i + 2], px[i + 1], px[i])) goldCnt++;
                }
                if (goldCnt < scanSpan * 0.22) continue;

                // Score darkness immediately below this line (scoreboard interior is dark navy/black)
                // and verify 5 horizontal bright text rows appear below.
                int panelH = h - y;
                if (panelH < 75) continue;

                int darkHits = 0;
                int gapSamples = 0;
                double[] gapFracs = new double[] { 0.205, 0.388, 0.572, 0.756 };
                foreach (double gf in gapFracs) {
                    int gy = Math.Min(h - 1, y + (int)(panelH * gf));
                    int gOff = gy * stride;
                    for (int x = midX - (int)(panelH * 1.15); x <= midX + (int)(panelH * 1.15); x += 4) {
                        if (x < 0 || x >= w) continue;
                        int idx = gOff + x * 4;
                        int lum = (px[idx + 2] + px[idx + 1] + px[idx]) / 3;
                        gapSamples++;
                        if (lum < 38) darkHits++;
                    }
                }
                if (gapSamples == 0) continue;
                double darkRatio = (double)darkHits / gapSamples;
                if (darkRatio < 0.65) continue;

                int textHits = 0;
                int textSamples = 0;
                double[] rowFracs = new double[] { 0.114, 0.298, 0.482, 0.666, 0.850 };
                foreach (double rf in rowFracs) {
                    int ry = Math.Min(h - 1, y + (int)(panelH * rf));
                    int rOff = ry * stride;
                    for (int x = midX - (int)(panelH * 1.30); x <= midX + (int)(panelH * 1.30); x += 2) {
                        if (x < 0 || x >= w) continue;
                        int idx = rOff + x * 4;
                        int lum = (px[idx + 2] + px[idx + 1] + px[idx]) / 3;
                        textSamples++;
                        if (lum > 110) textHits++;
                    }
                }
                double textRatio = textSamples > 0 ? (double)textHits / textSamples : 0.0;
                double score = goldCnt * darkRatio * (0.5 + textRatio * 3.0);
                if (score >= bestScore * 0.92 && score > 0) {
                    if (score > bestScore || y <= candTop + 3) {
                        if (score > bestScore) bestScore = score;
                        candTop = y;
                    }
                }
            }

            if (candTop < 0) {
                return Rectangle.Empty;
            }

            // Refine bottom edge (check if bottom gold border exists just above h)
            int estH = h - candTop;
            int foundBottom = h;
            for (int y = h - 1; y >= Math.Max(candTop + 70, h - (int)(estH * 0.12)); y--) {
                int rOff = y * stride;
                int darkBelow = 0, sampleB = 0;
                for (int x = midX - (int)(estH * 1.0); x <= midX + (int)(estH * 1.0); x += 6) {
                    if (x < 0 || x >= w) continue;
                    int idx = rOff + x * 4;
                    int lum = (px[idx + 2] + px[idx + 1] + px[idx]) / 3;
                    sampleB++;
                    if (lum < 45) darkBelow++;
                }
                if (sampleB > 0 && (double)darkBelow / sampleB >= 0.55) {
                    foundBottom = y + 1;
                    break;
                }
            }

            int panelHeight = foundBottom - candTop;
            int minHalfW = Math.Max(100, (int)Math.Round(panelHeight * 1.38));
            int maxHalfW = Math.Min(midX - 1, (int)Math.Round(panelHeight * 1.68));
            int defaultHalfW = (int)Math.Round(panelHeight * 1.535);

            // Detect left/right vertical divider borders equidistant from midX
            int yS = candTop + Math.Max(4, (int)(panelHeight * 0.10));
            int yE = foundBottom - Math.Max(4, (int)(panelHeight * 0.10));
            int nY = Math.Max(1, (yE - yS) / 2);
            int bestHalf = defaultHalfW;
            int bestBorderSym = 0;

            for (int hw = minHalfW; hw <= maxHalfW; hw++) {
                int lx = midX - hw;
                int rx = midX + hw;
                if (lx < 0 || rx >= w) continue;
                int lc = 0, rc = 0;
                for (int y = yS; y < yE; y += 2) {
                    int li = y * stride + lx * 4;
                    if (px[li + 2] >= 60 && px[li + 1] >= 55 && px[li] <= 95 && px[li + 2] >= px[li] + 8) lc++;
                    int ri = y * stride + rx * 4;
                    if (px[ri + 2] >= 60 && px[ri + 1] >= 55 && px[ri] <= 95 && px[ri + 2] >= px[ri] + 8) rc++;
                }
                int sym = Math.Min(lc, rc) * 2 + Math.Max(lc, rc);
                if (sym > bestBorderSym && Math.Min(lc, rc) >= nY * 0.30) {
                    bestBorderSym = sym;
                    bestHalf = hw;
                }
            }

            int rxFinal = Math.Min(w - 1, midX + bestHalf);
            int lxFinal = Math.Max(0, midX - bestHalf);
            return new Rectangle(lxFinal, candTop, rxFinal - lxFinal + 1, panelHeight);
        } finally {
            bmp.UnlockBits(bd);
        }
    }

    // Packs multiple normalized crops side-by-side onto a white background with inverted high-contrast
    // text (black text on white), returning slot X ranges via out arrays.
    public static Bitmap BuildPackedGoldStrip(
        Bitmap src,
        Rectangle panel,
        int scaleX,
        int scaleY,
        int padX,
        int padY,
        int gapX,
        int minLum,
        int maxLum,
        out int[] slotX0,
        out int[] slotX1
    ) {
        double[] rowCenters = new double[] { 0.114, 0.298, 0.482, 0.666, 0.850 };
        double rowHalfH = 0.075;

        Rectangle[] crops = new Rectangle[10];
        for (int i = 0; i < 5; i++) {
            int y0 = Math.Max(0, panel.Y + (int)Math.Round(panel.Height * (rowCenters[i] - rowHalfH)));
            int y1 = Math.Min(src.Height, panel.Y + (int)Math.Round(panel.Height * (rowCenters[i] + rowHalfH)));
            int ch = Math.Max(6, y1 - y0);

            int bx0 = Math.Max(0, panel.X + (int)Math.Round(panel.Width * 0.055));
            int bx1 = Math.Min(src.Width, panel.X + (int)Math.Round(panel.Width * 0.275));
            crops[i] = new Rectangle(bx0, y0, Math.Max(10, bx1 - bx0), ch);

            int rx0 = Math.Max(0, panel.X + (int)Math.Round(panel.Width * 0.725));
            int rx1 = Math.Min(src.Width, panel.X + (int)Math.Round(panel.Width * 0.945));
            crops[5 + i] = new Rectangle(rx0, y0, Math.Max(10, rx1 - rx0), ch);
        }

        return PackHorizontalThreshold(src, crops, scaleX, scaleY, padX, padY, gapX, minLum, maxLum, false, out slotX0, out slotX1);
    }

    // Builds 10 half-row bitmaps (Gold+KDA+CS) thresholded with yellow hue boost so small CS digits stay crisp.
    public static Bitmap[] BuildHalfRowBitmaps(
        Bitmap src,
        Rectangle panel,
        int scaleX,
        int scaleY,
        int padX,
        int padY,
        int minLum,
        int maxLum
    ) {
        double[] rowCenters = new double[] { 0.114, 0.298, 0.482, 0.666, 0.850 };
        double rowHalfH = 0.075;
        Bitmap[] results = new Bitmap[10];

        for (int i = 0; i < 5; i++) {
            int y0 = Math.Max(0, panel.Y + (int)Math.Round(panel.Height * (rowCenters[i] - rowHalfH)));
            int y1 = Math.Min(src.Height, panel.Y + (int)Math.Round(panel.Height * (rowCenters[i] + rowHalfH)));
            int ch = Math.Max(6, y1 - y0);

            int bx0 = Math.Max(0, panel.X + (int)Math.Round(panel.Width * 0.055));
            int bx1 = Math.Min(src.Width, panel.X + (int)Math.Round(panel.Width * 0.422));
            Rectangle bRect = new Rectangle(bx0, y0, Math.Max(10, bx1 - bx0), ch);

            int rx0 = Math.Max(0, panel.X + (int)Math.Round(panel.Width * 0.578));
            int rx1 = Math.Min(src.Width, panel.X + (int)Math.Round(panel.Width * 0.945));
            Rectangle rRect = new Rectangle(rx0, y0, Math.Max(10, rx1 - rx0), ch);

            int[] dummy0, dummy1;
            results[i] = PackHorizontalThreshold(src, new Rectangle[] { bRect }, scaleX, scaleY, padX, padY, 0, minLum, maxLum, true, out dummy0, out dummy1);
            results[5 + i] = PackHorizontalThreshold(src, new Rectangle[] { rRect }, scaleX, scaleY, padX, padY, 0, minLum, maxLum, true, out dummy0, out dummy1);
        }
        return results;
    }

    private static Bitmap PackHorizontalThreshold(
        Bitmap src,
        Rectangle[] crops,
        int scaleX,
        int scaleY,
        int padX,
        int padY,
        int gapX,
        int minLum,
        int maxLum,
        bool boostYellow,
        out int[] slotX0,
        out int[] slotX1
    ) {
        int n = crops.Length;
        slotX0 = new int[n];
        slotX1 = new int[n];

        int maxH = 0;
        int totalW = padX * 2;
        for (int i = 0; i < n; i++) {
            int sw = crops[i].Width * scaleX;
            int sh = crops[i].Height * scaleY;
            if (sh > maxH) maxH = sh;
            slotX0[i] = totalW;
            totalW += sw;
            slotX1[i] = totalW;
            if (i < n - 1) totalW += gapX;
        }
        int totalH = maxH + padY * 2;

        Bitmap canvas = new Bitmap(totalW, totalH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(canvas)) {
            g.Clear(Color.White);
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
            for (int i = 0; i < n; i++) {
                int sh = crops[i].Height * scaleY;
                int dstY = padY + (maxH - sh) / 2;
                int dstW = crops[i].Width * scaleX;
                g.DrawImage(src, new Rectangle(slotX0[i], dstY, dstW, sh), crops[i], GraphicsUnit.Pixel);
            }
        }

        // Convert white-on-dark game text to black-on-white via fast LockBits
        BitmapData bd = canvas.LockBits(new Rectangle(0, 0, totalW, totalH), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try {
            int bytes = bd.Stride * totalH;
            byte[] buf = new byte[bytes];
            Marshal.Copy(bd.Scan0, buf, 0, bytes);

            double denom = Math.Max(1.0, (double)(maxLum - minLum));
            for (int y = 0; y < totalH; y++) {
                int rowBase = y * bd.Stride;
                for (int x = 0; x < totalW; x++) {
                    int idx = rowBase + x * 4;
                    int b = buf[idx];
                    int gr = buf[idx + 1];
                    int r = buf[idx + 2];

                    bool inSlot = false;
                    for (int k = 0; k < n; k++) {
                        if (x >= slotX0[k] && x < slotX1[k]) { inSlot = true; break; }
                    }
                    if (!inSlot || y < padY || y >= totalH - padY) {
                        buf[idx] = 255; buf[idx + 1] = 255; buf[idx + 2] = 255; buf[idx + 3] = 255;
                        continue;
                    }

                    double lum = 0.299 * r + 0.587 * gr + 0.114 * b;
                    if (boostYellow && r > 90 && gr > 80 && b < 95) {
                        double yLum = (r + gr) * 0.55;
                        if (yLum > lum) lum = yLum;
                    }
                    double t = (lum - minLum) / denom;
                    if (t < 0.0) t = 0.0;
                    if (t > 1.0) t = 1.0;
                    byte v = (byte)(255 - (int)Math.Round(t * 255.0));
                    buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v; buf[idx + 3] = 255;
                }
            }
            Marshal.Copy(buf, 0, bd.Scan0, bytes);
        } finally {
            canvas.UnlockBits(bd);
        }
        return canvas;
    }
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

function Invoke-WinRtOcr([System.Drawing.Bitmap]$bmp) {
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $ms.Position = 0
  $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
  $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sbmp = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await-WinRT ($ocrEngine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])
  if ($sbmp) { $sbmp.Dispose() }
  if ($ras) { $ras.Dispose() }
  $ms.Dispose()
  return $res
}

function Normalize-Digits([string]$s) {
  if ([string]::IsNullOrEmpty($s)) { return "" }
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $s.ToCharArray()) {
    switch ($ch) {
      { $_ -ge '0' -and $_ -le '9' } { [void]$sb.Append($_); break }
      { $_ -eq 'S' -or $_ -eq 's' } { [void]$sb.Append('5'); break }
      { $_ -eq 't' -or $_ -eq 'T' -or $_ -eq 'I' -or $_ -eq 'l' -or $_ -eq 'i' -or $_ -eq '|' -or $_ -eq '!' } { [void]$sb.Append('1'); break }
      { $_ -eq 'O' -or $_ -eq 'o' -or $_ -eq 'D' -or $_ -eq 'Q' } { [void]$sb.Append('0'); break }
      { $_ -eq 'B' } { [void]$sb.Append('8'); break }
      { $_ -eq 'Z' -or $_ -eq 'z' } { [void]$sb.Append('2'); break }
      { $_ -eq 'G' } { [void]$sb.Append('6'); break }
    }
  }
  return $sb.ToString()
}

# Parses parenthesized total gold from Spectator Gold column token e.g. "97(597)", "97<597)", "13t(63t)", "Ilt(6tt)".
function Parse-ParenthesizedGold([string]$raw) {
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  $s = ($raw -replace '\s+', '')

  # Replace noisy bracket openers/closers produced by WinRT OCR on stylized Beaufort font
  $s = $s -replace '[<\[{C]', '('
  $s = $s -replace '[>\]}J]', ')'

  # 1. Clean (digits) match — use rightmost pair if multiple
  if ($s -match '\(([0-9StTIl|!OoDQBZG]{2,6})\)') {
    $d = Normalize-Digits $Matches[1]
    if ($d -match '^\d{2,6}$') {
      $v = [int]$d
      if ($v -ge 50 -and $v -le 150000) { return $v }
    }
  }

  # 2. Missing closing paren: digits + '(' + totalDigits
  if ($s -match '^[0-9StTIl|!OoDQBZG]{1,5}\(([0-9StTIl|!OoDQBZG]{2,6})\)?$') {
    $d = Normalize-Digits $Matches[1]
    if ($d -match '^\d{2,6}$') {
      $v = [int]$d
      if ($v -ge 50 -and $v -le 150000) { return $v }
    }
  }

  return $null
}

function Parse-CsToken([string]$raw) {
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  $s = $raw.Trim()
  if ($s -match '[/()]') { return $null }
  # Strip stray punctuation around single/double/triple digit CS
  $s = $s -replace '^[^0-9A-Za-z|!]+|[^0-9A-Za-z|!]+$', ''
  if ($s.Length -eq 0 -or $s.Length -gt 4) { return $null }
  $d = Normalize-Digits $s
  if ($d.Length -ne $s.Length) { return $null }
  if ($d -match '^\d{1,4}$') {
    $v = [int]$d
    if ($v -ge 0 -and $v -le 2000) { return $v }
  }
  return $null
}

function Extract-WordTokens($ocrRes) {
  $list = @()
  foreach ($line in $ocrRes.Lines) {
    foreach ($word in $line.Words) {
      $cx = $word.BoundingRect.X + ($word.BoundingRect.Width / 2.0)
      $list += [PSCustomObject]@{
        Text = $word.Text
        X    = $word.BoundingRect.X
        EndX = $word.BoundingRect.X + $word.BoundingRect.Width
        CX   = $cx
      }
    }
  }
  return ($list | Sort-Object CX)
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

function Capture-HudBottomBand([IntPtr]$hwnd) {
  $clientRect = New-Object Win32Spectator+RECT
  if (-not [Win32Spectator]::GetClientRect($hwnd, [ref]$clientRect)) { return $null }

  $winW = $clientRect.Right - $clientRect.Left
  $winH = $clientRect.Bottom - $clientRect.Top
  if ($winW -lt 640 -or $winH -lt 360) { return $null }

  $cropX = [int][Math]::Round($winW * 0.25)
  $cropY = [int][Math]::Round($winH * 0.72)
  $cropW = [int][Math]::Round($winW * 0.50)
  $cropH = $winH - $cropY
  $cropRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $cropW, $cropH)

  if (-not $script:cachedFullBmp -or $script:cachedFullW -ne $winW -or $script:cachedFullH -ne $winH) {
    if ($script:cachedFullBmp) { $script:cachedFullBmp.Dispose() }
    $script:cachedFullBmp = New-Object System.Drawing.Bitmap($winW, $winH)
    $script:cachedFullW = $winW
    $script:cachedFullH = $winH
  }

  $gFull = [System.Drawing.Graphics]::FromImage($script:cachedFullBmp)
  $hdc = $gFull.GetHdc()
  $flags = [Win32Spectator]::PW_CLIENTONLY -bor [Win32Spectator]::PW_RENDERFULLCONTENT
  $printed = [Win32Spectator]::PrintWindow($hwnd, $hdc, $flags)
  $gFull.ReleaseHdc($hdc)
  $gFull.Dispose()

  if ($printed) {
    $band = $script:cachedFullBmp.Clone($cropRect, $script:cachedFullBmp.PixelFormat)
    if (Test-HasVisiblePixels $band) {
      return $band
    }
    $band.Dispose()
  }

  if ([Win32Spectator]::GetForegroundWindow() -eq $hwnd) {
    $pt = New-Object Win32Spectator+POINT
    $pt.X = 0
    $pt.Y = 0
    [Win32Spectator]::ClientToScreen($hwnd, [ref]$pt) | Out-Null

    $band = New-Object System.Drawing.Bitmap($cropW, $cropH)
    $g = [System.Drawing.Graphics]::FromImage($band)
    $g.CopyFromScreen(($pt.X + $cropX), ($pt.Y + $cropY), 0, 0, (New-Object System.Drawing.Size($cropW, $cropH)))
    $g.Dispose()
    return $band
  }

  return $null
}

function Read-ScoreboardFromBitmap([System.Drawing.Bitmap]$bmp, [bool]$isBottomBand) {
  $workBmp = $bmp
  $ownsWork = $false

  # If given a full-screen screenshot in -TestImage mode, crop bottom-center band first
  if (-not $isBottomBand -and $bmp.Width -ge 800 -and $bmp.Height -ge 450) {
    $cropX = [int][Math]::Round($bmp.Width * 0.25)
    $cropY = [int][Math]::Round($bmp.Height * 0.72)
    $cropW = [int][Math]::Round($bmp.Width * 0.50)
    $cropH = $bmp.Height - $cropY
    $workBmp = $bmp.Clone((New-Object System.Drawing.Rectangle($cropX, $cropY, $cropW, $cropH)), $bmp.PixelFormat)
    $ownsWork = $true
    $isBottomBand = $true
  }

  try {
    $panel = [SpectatorPreproc]::FindScoreboardPanel($workBmp, $isBottomBand)
    if ($panel.IsEmpty -or $panel.Width -lt 120 -or $panel.Height -lt 60) {
      return $null
    }

    if ($DebugLayout) {
      [Console]::Error.WriteLine("Panel rect: $($panel.X),$($panel.Y) $($panel.Width)x$($panel.Height) from $($workBmp.Width)x$($workBmp.Height) band=$isBottomBand")
    }

    # Normalize effective scale so huge 1440p/4K windows don't over-scale unnecessarily
    $goldScaleX = if ($panel.Height -lt 180) { 6 } else { 4 }
    $goldScaleY = if ($panel.Height -lt 180) { 5 } else { 3 }
    $rowScale = if ($panel.Height -lt 180) { 4 } else { 3 }

    # 1. Fast packed horizontal strip for all 10 parenthesized Gold values (0..4 Blue, 5..9 Red)
    [int[]]$sx0 = $null
    [int[]]$sx1 = $null
    $goldStrip = [SpectatorPreproc]::BuildPackedGoldStrip($workBmp, $panel, $goldScaleX, $goldScaleY, 24, 20, 48, 50, 180, [ref]$sx0, [ref]$sx1)
    try {
      $goldOcr = Invoke-WinRtOcr $goldStrip
    } finally {
      $goldStrip.Dispose()
    }

    $goldValues = New-Object 'object[]' 10
    $goldRaw = New-Object 'string[]' 10
    $goldTokens = Extract-WordTokens $goldOcr

    foreach ($tok in $goldTokens) {
      $slot = -1
      for ($k = 0; $k -lt 10; $k++) {
        if ($tok.CX -ge ($sx0[$k] - 12) -and $tok.CX -le ($sx1[$k] + 12)) {
          $slot = $k
          break
        }
      }
      if ($slot -lt 0) { continue }
      $parsedGold = Parse-ParenthesizedGold $tok.Text
      if ($null -ne $parsedGold) {
        $goldValues[$slot] = $parsedGold
        $goldRaw[$slot] = $tok.Text
      }
    }

    # 2. Half-row bitmaps (Gold + KDA + CS) for exact 10/10 CS + fallback Gold cross-check
    $rowBmps = [SpectatorPreproc]::BuildHalfRowBitmaps($workBmp, $panel, $rowScale, $rowScale, 24, 24, 40, 175)
    $csValues = New-Object 'object[]' 10
    $csRaw = New-Object 'string[]' 10

    try {
      for ($slot = 0; $slot -lt 10; $slot++) {
        $rb = $rowBmps[$slot]
        if (-not $rb) { continue }
        $isBlue = ($slot -lt 5)
        $res = Invoke-WinRtOcr $rb
        $words = Extract-WordTokens $res
        if (-not $words -or $words.Count -eq 0) { continue }

        # Fallback gold from row strip if primary gold strip missed this slot
        if ($null -eq $goldValues[$slot]) {
          foreach ($w in $words) {
            $gCand = Parse-ParenthesizedGold $w.Text
            if ($null -ne $gCand) {
              $goldValues[$slot] = $gCand
              $goldRaw[$slot] = $w.Text
              break
            }
          }
        }

        # Find KDA anchor containing '/'
        $kdaWord = $words | Where-Object { $_.Text -match '/' } | Select-Object -First 1
        $bestCs = $null
        $bestCsRaw = $null

        if ($kdaWord) {
          if ($isBlue) {
            $cands = $words | Where-Object { $_.CX -gt $kdaWord.CX } | Sort-Object CX
          } else {
            $cands = $words | Where-Object { $_.CX -lt $kdaWord.CX } | Sort-Object CX -Descending
          }
          foreach ($c in $cands) {
            $csVal = Parse-CsToken $c.Text
            if ($null -ne $csVal) {
              $bestCs = $csVal
              $bestCsRaw = $c.Text
              break
            }
          }
        }

        # Positional fallback: look in portrait-facing side of half-row strip
        if ($null -eq $bestCs) {
          $wMin = if ($isBlue) { $rb.Width * 0.68 } else { 0 }
          $wMax = if ($isBlue) { $rb.Width } else { $rb.Width * 0.32 }
          $cands = $words | Where-Object { $_.CX -ge $wMin -and $_.CX -le $wMax }
          if ($isBlue) { $cands = $cands | Sort-Object CX -Descending } else { $cands = $cands | Sort-Object CX }
          foreach ($c in $cands) {
            $csVal = Parse-CsToken $c.Text
            if ($null -ne $csVal) {
              $bestCs = $csVal
              $bestCsRaw = $c.Text
              break
            }
          }
        }

        $csValues[$slot] = $bestCs
        $csRaw[$slot] = $bestCsRaw
      }
    } finally {
      foreach ($rb in $rowBmps) {
        if ($rb) { $rb.Dispose() }
      }
    }

    # Require sufficient parenthesized gold tokens (confirms Spectator Gold view is open)
    $validGoldCount = 0
    for ($k = 0; $k -lt 10; $k++) {
      if ($null -ne $goldValues[$k]) { $validGoldCount++ }
    }
    if ($validGoldCount -lt 4) {
      return $null
    }

    $blueRows = @()
    $redRows = @()
    $laneDiffs = @()
    $blueTotal = 0
    $redTotal = 0
    $hasAllGold = $true

    for ($lane = 0; $lane -lt 5; $lane++) {
      $bg = $goldValues[$lane]
      $rg = $goldValues[5 + $lane]
      $bcs = $csValues[$lane]
      $rcs = $csValues[5 + $lane]

      if ($null -ne $bg) { $blueTotal += [int]$bg } else { $hasAllGold = $false }
      if ($null -ne $rg) { $redTotal += [int]$rg } else { $hasAllGold = $false }

      $blueRows += @{
        lane    = $lane
        gold    = $bg
        cs      = $bcs
        rawGold = $goldRaw[$lane]
        rawCs   = $csRaw[$lane]
      }
      $redRows += @{
        lane    = $lane
        gold    = $rg
        cs      = $rcs
        rawGold = $goldRaw[5 + $lane]
        rawCs   = $csRaw[5 + $lane]
      }

      if ($null -ne $bg -and $null -ne $rg) {
        $hi = [Math]::Max([int]$bg, [int]$rg)
        $lo = [Math]::Min([int]$bg, [int]$rg)
        $diff = $hi - $lo
        $leader = if ($diff -eq 0) { 'even' } elseif ([int]$bg -gt [int]$rg) { 'blue' } else { 'red' }
        $laneDiffs += @{
          lane     = $lane
          blueGold = [int]$bg
          redGold  = [int]$rg
          diff     = $diff
          leader   = $leader
        }
      } else {
        $laneDiffs += $null
      }
    }

    return @{
      blue          = $blueRows
      red           = $redRows
      laneDiffs     = $laneDiffs
      blueTotalGold = if ($hasAllGold) { $blueTotal } else { $null }
      redTotalGold  = if ($hasAllGold) { $redTotal } else { $null }
    }
  } finally {
    if ($ownsWork -and $workBmp) { $workBmp.Dispose() }
  }
}

if ($TestImage -ne "") {
  if (-not (Test-Path $TestImage)) {
    Write-Output '{"error":"test_image_not_found"}'
    exit 1
  }
  $img = [System.Drawing.Bitmap]::FromFile($TestImage)
  try {
    $result = Read-ScoreboardFromBitmap $img $false
    if ($result) {
      Write-Output ($result | ConvertTo-Json -Compress -Depth 5)
    } else {
      Write-Output '{"error":"no_scoreboard_detected"}'
    }
  } finally {
    $img.Dispose()
  }
  exit 0
}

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
      $bmp = Capture-HudBottomBand $cachedHwnd
      if ($bmp) {
        $result = Read-ScoreboardFromBitmap $bmp $true
        $bmp.Dispose()

        if ($result) {
          [Console]::WriteLine(($result | ConvertTo-Json -Compress -Depth 5))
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
