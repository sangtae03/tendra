param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true)][string]$Prefix,
  [Parameter(Mandatory = $true)][int]$StartIndex,
  [int]$Count = 4,
  [int]$H = 340
)
# 2x2 격자 한 장을 칸별로 잘라 프레임 파일로 저장한다.
# 칸 중심(px): 왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래. 크기 620x340.
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
$centers = @(@(330, 455), @(950, 455), @(330, 809), @(950, 809))
$w = 620; $h = $H
$img = [System.Drawing.Image]::FromFile($Source)
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)
try {
  for ($c = 0; $c -lt $Count; $c++) {
    $x = $centers[$c][0] - [int]($w / 2); $y = $centers[$c][1] - [int]($h / 2)
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $w, $h)), (New-Object System.Drawing.Rectangle($x, $y, $w, $h)), [System.Drawing.GraphicsUnit]::Pixel)
    $name = "{0}-{1:D2}.jpg" -f $Prefix, ($StartIndex + $c)
    $bmp.Save((Join-Path $OutDir $name), $enc, $ep)
    $g.Dispose(); $bmp.Dispose()
    "saved $name"
  }
} finally { $img.Dispose() }

