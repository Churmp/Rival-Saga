#requires -Version 7.0
param(
  [string]$SourceDir = (Join-Path $PSScriptRoot '..\design\modifier-emblem-sources'),
  [string]$OutputDir = (Join-Path $PSScriptRoot '..\assets\modifier-emblems'),
  [switch]$Replace
)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -Raw (Join-Path $PSScriptRoot '..\design\modifier-emblem-sources.json') | ConvertFrom-Json
$catalog = Get-Content -Raw (Join-Path $PSScriptRoot '..\modifier-catalog.json') | ConvertFrom-Json
$ids = @($manifest.sources | ForEach-Object { $_.cells } | Where-Object { $_ })
if ($ids.Count -ne $catalog.entries.Count -or ($ids | Sort-Object -Unique).Count -ne $ids.Count -or @(Compare-Object ($ids | Sort-Object) ($catalog.entries.id | Sort-Object)).Count) { throw 'Modifier source IDs do not match the catalog.' }
if ((Test-Path -LiteralPath $OutputDir) -and -not $Replace -and @(Get-ChildItem -LiteralPath $OutputDir -Filter '*.png').Count) { throw 'Existing exports preserved; use -Replace after review.' }
Add-Type -AssemblyName System.Drawing
$references = @((Get-ChildItem (Join-Path $PSHOME 'ref') -Filter '*.dll').FullName) + @((Get-ChildItem $PSHOME -Filter 'System.Private.Windows*.dll').FullName) + @([System.Drawing.Bitmap].Assembly.Location)
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Linq;
public static class ModifierMedallionRaster {
  sealed class Component {
    public int X0=int.MaxValue,Y0=int.MaxValue,X1=-1,Y1=-1;
    public List<int> Points=new List<int>();
    public void Add(int p,int width) { int x=p%width,y=p/width; X0=Math.Min(X0,x);Y0=Math.Min(Y0,y);X1=Math.Max(X1,x);Y1=Math.Max(Y1,y);Points.Add(p); }
    public int W=>X1-X0+1; public int H=>Y1-Y0+1;
    public double Cx=>(X0+X1)/2.0; public double Cy=>(Y0+Y1)/2.0;
  }
  public static void Export(string source,string output,string[] cells,int cols,int rows,int size) {
    using(var sheet=new Bitmap(source)) using(var bitmap=new Bitmap(sheet.Width,sheet.Height,PixelFormat.Format32bppArgb)) {
      using(var g=Graphics.FromImage(bitmap)) g.DrawImageUnscaled(sheet,0,0);
      int w=bitmap.Width,h=bitmap.Height;
      var data=bitmap.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
      int stride=Math.Abs(data.Stride); byte[] bytes=new byte[stride*h]; Marshal.Copy(data.Scan0,bytes,0,bytes.Length); bitmap.UnlockBits(data);
      bool[] gold=new bool[w*h];
      for(int y=0;y<h;y++) for(int x=0;x<w;x++){int p=y*stride+4*x;int b=bytes[p],gr=bytes[p+1],r=bytes[p+2];gold[y*w+x]=r>105&&gr>65&&r>b+25&&gr>b+13;}
      var rings=new List<Component>();
      for(int i=0;i<gold.Length;i++) {
        if(!gold[i]) continue; var c=new Component(); gold[i]=false;c.Add(i,w);
        for(int j=0;j<c.Points.Count;j++) {int p=c.Points[j],x=p%w,y=p/w;for(int yy=Math.Max(0,y-1);yy<=Math.Min(h-1,y+1);yy++)for(int xx=Math.Max(0,x-1);xx<=Math.Min(w-1,x+1);xx++){int n=yy*w+xx;if(gold[n]){gold[n]=false;c.Add(n,w);}}}
        if(c.W>w/cols*0.55 && c.H>h/rows*0.53 && c.W/(double)c.H>0.79 && c.W/(double)c.H<1.22) rings.Add(c);
      }
      // A large gold interior drawing may qualify too. Select the largest enclosing ring in each grid cell.
      var sorted=new Component[cols*rows];
      foreach(var ring in rings){int col=Math.Min(cols-1,(int)(ring.Cx*cols/w)),row=Math.Min(rows-1,(int)(ring.Cy*rows/h));int k=row*cols+col;if(sorted[k]==null||ring.W*ring.H>sorted[k].W*sorted[k].H)sorted[k]=ring;}
      if(sorted.Any(c=>c==null)) throw new Exception(Path.GetFileName(source)+": expected one complete ring per grid cell, found "+sorted.Count(c=>c!=null));
      for(int i=0;i<cells.Length;i++) {
        if(string.IsNullOrEmpty(cells[i])) continue; var c=sorted[i];
        if(c.X0<1||c.Y0<1||c.X1>=w-1||c.Y1>=h-1)throw new Exception("Ring touches sheet edge: "+cells[i]);
        // Fill the complete interior of each detected outer ring, retaining dark enamel.
        // The row silhouette follows the original rim rather than assuming a perfect circle.
        int[] left=Enumerable.Repeat(int.MaxValue,c.H).ToArray(),right=Enumerable.Repeat(-1,c.H).ToArray();
        foreach(int p in c.Points){int x=p%w,y=p/w-c.Y0;left[y]=Math.Min(left[y],x);right[y]=Math.Max(right[y],x);}
        using(var cut=new Bitmap(c.W+4,c.H+4,PixelFormat.Format32bppArgb)){
          var cd=cut.LockBits(new Rectangle(0,0,cut.Width,cut.Height),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
          int cs=Math.Abs(cd.Stride);byte[] cb=new byte[cs*cut.Height];
          for(int y=0;y<c.H;y++){if(right[y]<left[y])continue;for(int x=left[y];x<=right[y];x++){int src=(c.Y0+y)*stride+x*4,dst=(y+2)*cs+(x-c.X0+2)*4;cb[dst]=bytes[src];cb[dst+1]=bytes[src+1];cb[dst+2]=bytes[src+2];cb[dst+3]=255;}}
          Marshal.Copy(cb,0,cd.Scan0,cb.Length);cut.UnlockBits(cd);
          using(var dest=new Bitmap(size,size,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(dest)){g.Clear(Color.Transparent);g.InterpolationMode=InterpolationMode.HighQualityBicubic;g.PixelOffsetMode=PixelOffsetMode.HighQuality;double scale=(size-20.0)/Math.Max(cut.Width,cut.Height);int dw=(int)Math.Round(cut.Width*scale),dh=(int)Math.Round(cut.Height*scale);g.DrawImage(cut,new Rectangle((size-dw)/2,(size-dh)/2,dw,dh));}
            dest.Save(Path.Combine(output,cells[i]+".png"),ImageFormat.Png);
          }
        }
      }
    }
  }
}
'@
$stage = Join-Path ([IO.Path]::GetTempPath()) ('rival-modifier-emblems-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
foreach ($source in $manifest.sources) {
  $path = Join-Path $SourceDir $source.file
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing approved source: $($source.file)" }
  [ModifierMedallionRaster]::Export($path,$stage,[string[]]$source.cells,[int]$source.grid[0],[int]$source.grid[1],[int]$manifest.assetSize)
}
if (@(Get-ChildItem -LiteralPath $stage -Filter '*.png').Count -ne $ids.Count) { throw 'Incomplete staged modifier export.' }
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
foreach ($id in $ids) { Copy-Item -LiteralPath (Join-Path $stage "$id.png") -Destination $OutputDir -Force }
Write-Output "Exported $($ids.Count) unique modifier emblems; stage: $stage. Inspect all images before enabling them."
