# Arma el icono del .exe: la foto entera en los tamanos grandes, y un recorte de la cara en los chicos, donde la escena no se distingue.
# Uso: powershell -File tools/icono.ps1 -foto <imagen> -salida apps/escritorio/recursos/icono.ico
param([Parameter(Mandatory)]$foto, [Parameter(Mandatory)]$salida)
Add-Type -AssemblyName PresentationCore, WindowsBase
$ErrorActionPreference = 'Stop'
$img = [Windows.Media.Imaging.BitmapDecoder]::Create([Uri](Resolve-Path $foto).Path, 'None', 'OnLoad').Frames[0]
$k = $img.PixelWidth / 1254.0
$cara = New-Object Windows.Media.Imaging.CroppedBitmap $img, (New-Object Windows.Int32Rect ([int](120*$k)), ([int](205*$k)), ([int](490*$k)), ([int](490*$k)))
$pngs = @()
$tamanos = 256, 128, 64, 48, 32, 24, 16
foreach ($t in $tamanos) {
  $de = if ($t -ge 64) { $img } else { $cara }
  $v = New-Object Windows.Media.DrawingVisual
  [Windows.Media.RenderOptions]::SetBitmapScalingMode($v, 'Fant')
  $c = $v.RenderOpen(); $c.DrawImage($de, (New-Object Windows.Rect 0, 0, $t, $t)); $c.Close()
  $r = New-Object Windows.Media.Imaging.RenderTargetBitmap $t, $t, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
  $r.Render($v)
  $e = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $e.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($r))
  $m = New-Object IO.MemoryStream; $e.Save($m); $pngs += ,$m.ToArray()
}
$w = New-Object IO.BinaryWriter ([IO.File]::Create([IO.Path]::GetFullPath((Join-Path (Get-Location) $salida))))
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$tamanos.Count)
$lugar = 6 + 16 * $tamanos.Count
for ($i = 0; $i -lt $tamanos.Count; $i++) {
  $b = [byte]($tamanos[$i] % 256)
  $w.Write($b); $w.Write($b); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$pngs[$i].Length); $w.Write([uint32]$lugar)
  $lugar += $pngs[$i].Length
}
foreach ($p in $pngs) { $w.Write([byte[]]$p) }
$w.Close()
