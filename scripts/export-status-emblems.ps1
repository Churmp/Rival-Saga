#requires -Version 7.0
param(
  [string]$SourceDir = (Join-Path $PSScriptRoot '..\design\emblem-sources'),
  [string]$OutputDir = (Join-Path $PSScriptRoot '..\assets\status-emblems'),
  [switch]$CheckOnly,
  [switch]$Replace
)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -Raw (Join-Path $PSScriptRoot '..\design\status-emblem-sources.json') | ConvertFrom-Json
function NameKey($name) {
  return ([IO.Path]::GetFileNameWithoutExtension($name).Normalize([Text.NormalizationForm]::FormKD).ToLowerInvariant() -replace '[^a-z0-9]', '')
}
if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) {
  throw "Source folder not found: $SourceDir. Download the original 14 approved sheets and 3 revision sheets from Library into that folder."
}
$files = @(Get-ChildItem -LiteralPath $SourceDir -File -Filter '*.png')
$resolved = @{}
$missing = @()
foreach ($source in $manifest.sources) {
  $key = NameKey $source.file
  $matches = @($files | Where-Object { (NameKey $_.Name) -eq $key })
  if ($matches.Count -ne 1) { $missing += $source.file; continue }
  $resolved[$source.file] = $matches[0].FullName
}
if ($missing.Count) { throw "Expected exactly one copy of each source. Missing or ambiguous: $($missing -join '; ')" }
$ids = @($manifest.sources | ForEach-Object { $_.cells } | Where-Object { $_ })
if ($ids.Count -ne 106 -or ($ids | Sort-Object -Unique).Count -ne 106) { throw 'Invalid source manifest: expected 106 unique emblem IDs.' }
if ($CheckOnly) { Write-Output "All $($resolved.Count) source sheets found; $($ids.Count) unique exports planned."; return }

Add-Type -AssemblyName System.Drawing
$references = @((Get-ChildItem (Join-Path $PSHOME 'ref') -Filter '*.dll').FullName) +
  @((Get-ChildItem $PSHOME -Filter 'System.Private.Windows*.dll').FullName) +
  @([System.Drawing.Bitmap].Assembly.Location)
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public static class SagaEmblemRaster {
  // Extract an approved image, not a newly painted or generated replacement.
  public static void Export(string source, string destination, double left, double top, double right, double bottom, int size) {
    using (var sheet = new Bitmap(source)) {
      var r = Rectangle.FromLTRB((int)(left*sheet.Width),(int)(top*sheet.Height),(int)(right*sheet.Width),(int)(bottom*sheet.Height));
      using (var crop = new Bitmap(r.Width,r.Height,PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(crop)) { g.DrawImage(sheet,new Rectangle(0,0,r.Width,r.Height),r,GraphicsUnit.Pixel); }
        var matte = crop.GetPixel(0,0);
        var data = crop.LockBits(new Rectangle(0,0,crop.Width,crop.Height),ImageLockMode.ReadWrite,PixelFormat.Format32bppArgb);
        int stride = Math.Abs(data.Stride);
        byte[] bytes = new byte[stride*crop.Height];
        Marshal.Copy(data.Scan0,bytes,0,bytes.Length);
        int minX=crop.Width,minY=crop.Height,maxX=-1,maxY=-1;
        for(int y=0;y<crop.Height;y++) for(int x=0;x<crop.Width;x++) {
          int p=y*stride+x*4;
          int distance=Math.Max(Math.Abs(bytes[p]-matte.B),Math.Max(Math.Abs(bytes[p+1]-matte.G),Math.Abs(bytes[p+2]-matte.R)));
          double alpha=Math.Max(0,Math.Min(1,(distance-8)/27.0));
          if(alpha<1 && alpha>0) {
            bytes[p]=Unmatte(bytes[p],matte.B,alpha);
            bytes[p+1]=Unmatte(bytes[p+1],matte.G,alpha);
            bytes[p+2]=Unmatte(bytes[p+2],matte.R,alpha);
          }
          bytes[p+3]=(byte)Math.Round(alpha*255);
          if(bytes[p+3]>80) { minX=Math.Min(minX,x);minY=Math.Min(minY,y);maxX=Math.Max(maxX,x);maxY=Math.Max(maxY,y); }
        }
        Marshal.Copy(bytes,0,data.Scan0,bytes.Length); crop.UnlockBits(data);
        if(maxX<minX || maxY<minY) throw new Exception("No foreground found: "+destination);
        if(minX<2 || minY<2 || maxX>=crop.Width-2 || maxY>=crop.Height-2) throw new Exception("Crop touches cell boundary; adjust manifest before exporting: "+destination);
        var bounds=Rectangle.FromLTRB(Math.Max(0,minX-2),Math.Max(0,minY-2),Math.Min(crop.Width,maxX+3),Math.Min(crop.Height,maxY+3));
        using(var output=new Bitmap(size,size,PixelFormat.Format32bppArgb)) {
          using(var g=Graphics.FromImage(output)) {
            g.Clear(Color.Transparent);g.InterpolationMode=InterpolationMode.HighQualityBicubic;g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            double scale=(size-24.0)/Math.Max(bounds.Width,bounds.Height);
            int w=(int)Math.Round(bounds.Width*scale),h=(int)Math.Round(bounds.Height*scale);
            g.DrawImage(crop,new Rectangle((size-w)/2,(size-h)/2,w,h),bounds,GraphicsUnit.Pixel);
          }
          output.Save(destination,ImageFormat.Png);
        }
      }
    }
  }
  private static byte Unmatte(int value,int matte,double alpha) {
    return (byte)Math.Max(0,Math.Min(255,Math.Round((value-matte*(1-alpha))/alpha)));
  }
}
'@

# Stage every crop before replacing any delivered file. Failed exports remain inspectable.
$stage = Join-Path ([IO.Path]::GetTempPath()) ('rival-saga-status-emblems-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
foreach ($source in $manifest.sources) {
  $columns = [int]$source.grid[0]
  for ($i=0; $i -lt $source.cells.Count; $i++) {
    $id = $source.cells[$i]
    if (-not $id) { continue }
    $row = [Math]::Floor($i / $columns)
    $col = $i % $columns
    [SagaEmblemRaster]::Export($resolved[$source.file], (Join-Path $stage "$id.png"),
      $col / $columns, [double]$source.rows[$row][0], ($col+1) / $columns, [double]$source.rows[$row][1], [int]$manifest.assetSize)
  }
}
if (@(Get-ChildItem -LiteralPath $stage -Filter '*.png').Count -ne $ids.Count) { throw 'Incomplete staging export.' }
if (Test-Path -LiteralPath $OutputDir) {
  $existing = @($ids | Where-Object { Test-Path -LiteralPath (Join-Path $OutputDir "$_.png") })
  if ($existing.Count -and -not $Replace) { throw "Existing emblems preserved. Inspect staged exports at $stage and pass -Replace only after approval." }
}
# The matte/crop and 24px readability must be manually reviewed before this copy is used in UI.
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
foreach ($id in $ids) { Copy-Item -LiteralPath (Join-Path $stage "$id.png") -Destination (Join-Path $OutputDir "$id.png") -Force }
Write-Output "Exported $($ids.Count) individual transparent PNGs. Stage: $stage. Review every crop before enabling the shared registry."
