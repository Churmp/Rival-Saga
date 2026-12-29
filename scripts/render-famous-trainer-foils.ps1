param(
  [string]$AssetRoot = (Join-Path $PSScriptRoot '../assets/trainer-identities'),
  [switch]$FromPortraitLayers
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$drawingAssemblies = @([Drawing.Bitmap].Assembly.Location, [Drawing.Rectangle].Assembly.Location)
Add-Type -ReferencedAssemblies $drawingAssemblies -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class TrainerFoil
{
    // Composite the same registered foreground over either scenery or black enamel.
    public static byte[] Strike(byte[] subject, byte[] scene, int size)
    {
        var silver = new byte[subject.Length];
        double center = (size - 1) / 2.0;
        for (int y = 0; y < size; y++)
        for (int x = 0; x < size; x++)
        {
            int i = (y * size + x) * 4;
            double a = subject[i+3] / 255.0;
            for (int ch = 0; ch < 3; ch++)
                scene[i+ch] = (byte)Math.Round(subject[i+ch]*a + scene[i+ch]*(1-a));

            double dx = x-center, dy = y-center;
            double r = Math.Sqrt(dx*dx + dy*dy);
            double lum = (subject[i]*0.10 + subject[i+1]*0.56 + subject[i+2]*0.34)/255;
            double metal = Math.Pow(Math.Max(0, (lum-0.065)/0.935), 0.71);
            double reflection = Math.Cos((x*0.81 + y*0.59)*0.031);
            double grain = Math.Sin(x*1.7 - y*1.45);
            double tone = 255*metal + metal*(1-metal)*(158*reflection + 22*grain);
            // Raised edges on the light-facing side of ink strokes.
            if (x>2 && y>2 && a>0)
            {
                int j=i-8*(size+1);
                double prev=(subject[j]*0.10 + subject[j+1]*0.56 + subject[j+2]*0.34)/255;
                tone += 120*(lum-prev);
            }
            double v = a*Math.Clamp(tone,0,255);
            double inset = size/2.0-r;
            if (inset < 18)
            {
                double light = Math.Cos(6*Math.Atan2(dy,dx)+0.8);
                double bevel = 183 + 57*light + 28*Math.Cos(inset*0.51);
                v = inset<2 || inset>14 ? 0 : inset<4 || inset>12 ? 245 : bevel;
            }
            silver[i]=silver[i+1]=silver[i+2]=(byte)Math.Round(Math.Clamp(v,0,255));
            scene[i+3]=silver[i+3]=255;
        }
        ClipCircle(scene,size);
        ClipCircle(silver,size);
        return silver;
    }

    public static byte[] Read(Bitmap bitmap)
    {
        var bounds = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(bounds, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try
        {
            var pixels = new byte[bitmap.Width * bitmap.Height * 4];
            Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);
            return pixels;
        }
        finally { bitmap.UnlockBits(data); }
    }

    public static Bitmap Tint(byte[] silver, int size, int[][] palette)
    {
        var pixels = (byte[])silver.Clone();
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                int offset = (y * size + x) * 4;
                if (pixels[offset + 3] == 0) continue;
                double value = (0.0722 * silver[offset] + 0.7152 * silver[offset + 1]
                    + 0.2126 * silver[offset + 2]) / 255;
                double position = (0.48 * x + 0.52 * y) / (size - 1) * (palette.Length - 1);
                int first = Math.Min((int)position, palette.Length - 2);
                double blend = position - first;
                for (int channel = 0; channel < 3; channel++)
                {
                    double tint = palette[first][channel] * (1 - blend) + palette[first + 1][channel] * blend;
                    double sheen = Math.Max(0, (value - 0.82) / 0.18);
                    double color = tint * value + (255 - tint) * sheen * 0.77;
                    pixels[offset + 2 - channel] = (byte)Math.Round(color);
                }
            }
        }
        return Write(pixels, size);
    }

    public static void ClipCircle(byte[] pixels, int size)
    {
        double center = (size - 1) / 2.0;
        double radius = size / 2.0;
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                double dx = x - center;
                double dy = y - center;
                double distance = Math.Sqrt(dx * dx + dy * dy);
                double coverage = Math.Max(0, Math.Min(1, radius + 0.5 - distance));
                int alpha = (y * size + x) * 4 + 3;
                if (distance < radius - 9 && pixels[alpha] < 255)
                {
                    double opacity = pixels[alpha] / 255.0;
                    for (int channel = 1; channel <= 3; channel++)
                        pixels[alpha - channel] = (byte)Math.Round(pixels[alpha - channel] * opacity);
                    pixels[alpha] = 255;
                }
                pixels[alpha] = Math.Min(pixels[alpha], (byte)Math.Round(255 * coverage));
            }
        }
    }

    public static Bitmap Write(byte[] pixels, int size)
    {
        var bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        var data = bitmap.LockBits(new Rectangle(0, 0, size, size),
            ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try { Marshal.Copy(pixels, 0, data.Scan0, pixels.Length); }
        finally { bitmap.UnlockBits(data); }
        return bitmap;
    }
}
'@

$finishes = [ordered]@{
  sapphire = [int[][]]@(@(115,157,255), @(115,157,255))
  jade = [int[][]]@(@(65,228,163), @(65,228,163))
  amethyst = [int[][]]@(@(205,139,252), @(205,139,252))
  ember = [int[][]]@(@(255,109,81), @(255,109,81))
  gold = [int[][]]@(@(255,194,46), @(255,194,46))
  rainbow = [int[][]]@(@(255,170,78), @(247,219,103), @(104,228,143), @(82,210,228), @(101,167,255), @(176,137,255), @(248,125,195))
}

$size = 768
function Save-TrainerFinishes($folder, $pixels) {
  $silverPath = Join-Path $folder.FullName 'foil-white.png'
  $white = [TrainerFoil]::Write($pixels, $size)
  try { $white.Save($silverPath, [Drawing.Imaging.ImageFormat]::Png) }
  finally { $white.Dispose() }
  foreach ($finish in $finishes.GetEnumerator()) {
    $path = Join-Path $folder.FullName ("foil-{0}.png" -f $finish.Key)
    $bitmap = [TrainerFoil]::Tint($pixels, $size, $finish.Value)
    try { $bitmap.Save($path, [Drawing.Imaging.ImageFormat]::Png) }
    finally { $bitmap.Dispose() }
  }
  Write-Output $folder.Name
}

if ($FromPortraitLayers) {
  $root = Join-Path $PSScriptRoot '../design/coin-layers'
  $atlas = [Drawing.Bitmap]::new((Resolve-Path "$root/atlas.png").Path)
  $index = 0
  foreach ($id in @('mechanic-female','mechanic-male','winstrate-family-male','youngster-female','plasma-grunt-male','professor-male','rich-kid-female','famous-silver')) {
    $folder = Get-Item -LiteralPath (Join-Path $AssetRoot $id)
    $layer = [Drawing.Bitmap]::new("$root/$id.png")
    $canvas = [Drawing.Bitmap]::new($size, $size)
    $g = [Drawing.Graphics]::FromImage($canvas)
    $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
    $tile = $atlas.Width / 3
    $rect = [Drawing.Rectangle]::new(0,0,$size,$size)
    $g.DrawImage($atlas,$rect,($index%3)*$tile+4,[Math]::Floor($index/3)*$tile+4,$tile-8,$tile-8,[Drawing.GraphicsUnit]::Pixel)
    $scene = [TrainerFoil]::Read($canvas)
    $g.Clear([Drawing.Color]::Transparent)
    $g.DrawImage($layer,0,0,$size,$size)
    $g.Dispose()
    $layer.Dispose()
    $silver = [TrainerFoil]::Strike([TrainerFoil]::Read($canvas),$scene,$size)
    $canvas.Dispose()
    $portrait = [TrainerFoil]::Write($scene,$size)
    try { $portrait.Save((Join-Path $folder.FullName 'portrait.png'), [Drawing.Imaging.ImageFormat]::Png) }
    finally { $portrait.Dispose() }
    Save-TrainerFinishes $folder $silver
    $index++
  }
  $atlas.Dispose()
  return
}

foreach ($folder in Get-ChildItem -LiteralPath $AssetRoot -Directory -Filter 'famous-*') {
  $silverPath = Join-Path $folder.FullName 'foil-white.png'
  if (!(Test-Path -LiteralPath $silverPath)) { continue }
  $source = [Drawing.Image]::FromFile($silverPath)
  $silver = [Drawing.Bitmap]::new($size, $size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [Drawing.Graphics]::FromImage($silver)
  $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
  $graphics.DrawImage($source, 0, 0, $size, $size)
  $graphics.Dispose()
  $source.Dispose()
  $pixels = [TrainerFoil]::Read($silver)
  $silver.Dispose()
  [TrainerFoil]::ClipCircle($pixels, $size)
  Save-TrainerFinishes $folder $pixels
}
