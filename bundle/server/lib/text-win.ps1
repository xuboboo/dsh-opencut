param([string]$TextFile, [string]$OutFile, [int]$Width = 1280, [int]$Height = 160, [int]$FontSize = 52)
Add-Type -AssemblyName System.Drawing
$text = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
$bmp = New-Object System.Drawing.Bitmap($Width, $Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::Transparent)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$fontPath = 'C:\Windows\Fonts\msyh.ttc'
if (-not (Test-Path -LiteralPath $fontPath)) { $fontPath = 'C:\Windows\Fonts\arial.ttf' }
$font = New-Object System.Drawing.Font($fontPath, $FontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center
$rect = New-Object System.Drawing.RectangleF(0, 0, $Width, $Height)
$g.DrawString($text, $font, [System.Drawing.Brushes]::White, $rect, $sf)
$g.Dispose(); $font.Dispose(); $sf.Dispose()
$bmp.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output $OutFile
