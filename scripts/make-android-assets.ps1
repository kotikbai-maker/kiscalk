Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$res  = Join-Path $root 'android\app\src\main\res'

function New-Color([string]$hex) {
    return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

function Add-RoundRect($path, [single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc(($x + $w - $d), $y, $d, $d, 270, 90)
    $path.AddArc(($x + $w - $d), ($y + $h - $d), $d, $d, 0, 90)
    $path.AddArc($x, ($y + $h - $d), $d, $d, 90, 90)
    $path.CloseFigure()
}

function Draw-Tile($g, [single]$x, [single]$y, [single]$size, [string]$shape) {
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    if ($shape -eq 'circle') {
        $path.AddEllipse($x, $y, $size, $size)
    } else {
        Add-RoundRect $path $x $y $size $size ([single]($size * 0.24))
    }
    $rect = [System.Drawing.RectangleF]::new($x, $y, $size, $size)
    $brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, (New-Color '#9b5cff'), (New-Color '#22d3ee'), 45.0)
    $g.FillPath($brush, $path)
    $brush.Dispose()

    $half = [single]($size * 0.5)
    $sheenRect = [System.Drawing.RectangleF]::new($x, $y, $size, $half)
    $c1 = [System.Drawing.Color]::FromArgb(70, 255, 255, 255)
    $c2 = [System.Drawing.Color]::FromArgb(0, 255, 255, 255)
    $sheen = [System.Drawing.Drawing2D.LinearGradientBrush]::new($sheenRect, $c1, $c2, 90.0)
    $oldClip = $g.Clip
    $g.SetClip($path)
    $g.FillRectangle($sheen, $x, $y, $size, $half)
    $g.Clip = $oldClip
    $sheen.Dispose()

    $font = [System.Drawing.Font]::new('Segoe UI', [single]($size * 0.58), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $sf = [System.Drawing.StringFormat]::new()
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $shadowBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(70, 0, 0, 0))
    $textBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $ptShadow = [System.Drawing.PointF]::new([single]($x + $size * 0.5), [single]($y + $size * 0.52 + $size * 0.03))
    $ptMain   = [System.Drawing.PointF]::new([single]($x + $size * 0.5), [single]($y + $size * 0.52))
    $g.DrawString('K', $font, $shadowBrush, $ptShadow, $sf)
    $g.DrawString('K', $font, $textBrush, $ptMain, $sf)
    $textBrush.Dispose(); $shadowBrush.Dispose(); $sf.Dispose(); $font.Dispose()
    $path.Dispose()
}

function Draw-SnowDots($g, [single]$w, [single]$h, [int]$count, [int]$seed) {
    $rnd = [System.Random]::new($seed)
    for ($i = 0; $i -lt $count; $i++) {
        $px = [single]($rnd.NextDouble() * $w)
        $py = [single]($rnd.NextDouble() * $h)
        $rad = [single](0.8 + $rnd.NextDouble() * 2.4)
        $a = 70 + $rnd.Next(0, 130)
        $b = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($a, 255, 255, 255))
        $g.FillEllipse($b, [single]($px - $rad), [single]($py - $rad), [single]($rad * 2), [single]($rad * 2))
        $b.Dispose()
    }
}

function New-Bitmap([int]$w, [int]$h) {
    $bmp = [System.Drawing.Bitmap]::new($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    return @($bmp, $g)
}

$ErrorActionPreference = 'Stop'

# ---------- legacy launcher icons ----------
$legacy = @{ 'mdpi' = 48; 'hdpi' = 72; 'xhdpi' = 96; 'xxhdpi' = 144; 'xxxhdpi' = 192 }
foreach ($k in $legacy.Keys) {
    $s = $legacy[$k]
    foreach ($kind in @('square', 'round')) {
        $pair = New-Bitmap $s $s
        $bmp = $pair[0]; $g = $pair[1]
        $g.Clear([System.Drawing.Color]::Transparent)
        if ($kind -eq 'round') { Draw-Tile $g 0 0 $s 'circle' } else { Draw-Tile $g 0 0 $s 'square' }
        $name = if ($kind -eq 'round') { 'ic_launcher_round.png' } else { 'ic_launcher.png' }
        $dir = Join-Path $res ("mipmap-$k")
        $bmp.Save((Join-Path $dir $name), [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose(); $bmp.Dispose()
    }
}

# ---------- adaptive foreground icons ----------
$fg = @{ 'mdpi' = 108; 'hdpi' = 162; 'xhdpi' = 216; 'xxhdpi' = 324; 'xxxhdpi' = 432 }
foreach ($k in $fg.Keys) {
    $s = $fg[$k]
    $pair = New-Bitmap $s $s
    $bmp = $pair[0]; $g = $pair[1]
    $g.Clear([System.Drawing.Color]::Transparent)
    $tile = [single]($s * 0.62)
    $off = [single](($s - $tile) / 2)
    Draw-Tile $g $off $off $tile 'square'
    $dir = Join-Path $res ("mipmap-$k")
    $bmp.Save((Join-Path $dir 'ic_launcher_foreground.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}

# ---------- splash screens ----------
$splashes = @(
    @('drawable', 480, 320), @('drawable-land-hdpi', 800, 480), @('drawable-land-mdpi', 480, 320),
    @('drawable-land-xhdpi', 1280, 720), @('drawable-land-xxhdpi', 1600, 960), @('drawable-land-xxxhdpi', 1920, 1280),
    @('drawable-port-hdpi', 480, 800), @('drawable-port-mdpi', 320, 480), @('drawable-port-xhdpi', 720, 1280),
    @('drawable-port-xxhdpi', 960, 1600), @('drawable-port-xxxhdpi', 1280, 1920)
)
foreach ($sp in $splashes) {
    $dirName = $sp[0]; $w = [int]$sp[1]; $h = [int]$sp[2]
    $pair = New-Bitmap $w $h
    $bmp = $pair[0]; $g = $pair[1]
    $rect = [System.Drawing.RectangleF]::new(0, 0, $w, $h)
    $bg = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, (New-Color '#1b1436'), (New-Color '#070510'), 90.0)
    $g.FillRectangle($bg, 0, 0, $w, $h)
    $bg.Dispose()

    $min = [single][Math]::Min($w, $h)

    $gp1 = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $gp1.AddEllipse([single]($w * 0.08 - $min * 0.3), [single](-$min * 0.25), [single]($min * 0.9), [single]($min * 0.9))
    $pgb = [System.Drawing.Drawing2D.PathGradientBrush]::new($gp1)
    $pgb.CenterColor = [System.Drawing.Color]::FromArgb(90, 155, 92, 255)
    $pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 155, 92, 255))
    $g.FillPath($pgb, $gp1)
    $pgb.Dispose(); $gp1.Dispose()

    $gp2 = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $gp2.AddEllipse([single]($w * 0.72), [single]($h - $min * 0.55), [single]($min * 0.9), [single]($min * 0.9))
    $pgb2 = [System.Drawing.Drawing2D.PathGradientBrush]::new($gp2)
    $pgb2.CenterColor = [System.Drawing.Color]::FromArgb(70, 34, 211, 238)
    $pgb2.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 34, 211, 238))
    $g.FillPath($pgb2, $gp2)
    $pgb2.Dispose(); $gp2.Dispose()

    Draw-SnowDots $g ([single]$w) ([single]$h) ([int]($w * $h / 9000)) 7

    $tile = [single]($min * 0.36)
    $cx = [single]($w / 2); $cy = [single]($h * 0.44)
    Draw-Tile $g ([single]($cx - $tile / 2)) ([single]($cy - $tile / 2)) $tile 'square'

    $sf = [System.Drawing.StringFormat]::new()
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

    $font = [System.Drawing.Font]::new('Segoe UI', [single]($min * 0.095), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $tb = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(245, 246, 240, 255))
    $pt1 = [System.Drawing.PointF]::new($cx, [single]($cy + $tile * 0.5 + $min * 0.09))
    $g.DrawString('KisCalc', $font, $tb, $pt1, $sf)
    $tb.Dispose(); $font.Dispose()

    $sub = [System.Drawing.Font]::new('Segoe UI', [single]($min * 0.034), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $sb = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(150, 190, 200, 230))
    $pt2 = [System.Drawing.PointF]::new($cx, [single]($cy + $tile * 0.5 + $min * 0.165))
    $g.DrawString('Calculator - frost edition', $sub, $sb, $pt2, $sf)
    $sb.Dispose(); $sub.Dispose(); $sf.Dispose()

    $bmp.Save((Join-Path (Join-Path $res $dirName) 'splash.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}

Write-Output 'android assets written'
