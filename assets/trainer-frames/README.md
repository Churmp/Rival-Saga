# Trainer frame artwork

Current runtime: see [Shared enamel trainer frames](ENAMEL-THEMES.md). Soft Enamel is the accepted Tidal default, with Solar Dawn, Celestial Moonlit and Art Nouveau PNG variants sharing its enlarged layout. Original Gloss remains selectable. The sections below describe earlier iterations.

The four PNGs are unchanged supplied originals, imported in numbered order: Sapphire Royal, Crimson Imperial, Celestial Gilded, and Sapphire Art Nouveau.

Rendering lives in ui/trainer-card.js and ui/trainer-card.css. Inline SVG masks remove the painted panel interiors at display time; CSS supplies translucent theme-tinted glass and backdrop blur. All names, statistics, portrait controls, perks, and effects remain HTML. The SVGs are decorative, hidden from accessibility APIs, and never intercept clicks.

Frame style is saved in player.trainerCardAppearance.frame independently of the existing trim color, font, and scenery fields. Existing ornate/minimal selections remain supported. New profiles default to sapphire. On narrower screens, the original artwork is displayed in separate panel viewports around the responsive HTML layout.

## SVG theme kit

The Tidal Elegance, Solar Dawn, Celestial Moonlit, and Art Nouveau SVG files are imported unchanged from the supplied saga-trainer-theme-kit. These options use transparent vector linework and CSS glass with live HTML, rather than the older PNG aperture masks. Their layout follows the kit: Balance/Momentum/Badges left, Series Record/Overall Record/Saga Points right, six compact perk slots and focusable effect icons below. The large overlay is hidden on narrow screens while HTML reflows. Existing saved frame choices remain supported; Tidal Elegance is the default for profiles without a valid frame selection.

## Approved Tidal raster preview

The supplied 2172x724 Tidal Elegance PNG is retained as tidal-elegance-source.png. The runtime overlay is tidal-elegance-approved.png, an alpha-cleanup edit made with the built-in image editing tool, preserving the supplied detailed ornament. This replaces the earlier Tidal SVG at the same saved preference ID. The other three new raster styles have not yet been integrated: this is the requested Tidal-first review checkpoint.

Runtime: proportional 3:1 PNG with object-fit contain, separate CSS glass, live HTML, equal statistics, and keyboard/hover details. Narrow layouts retain responsive HTML rather than distorting the ornament. Browser verification samples zero alpha in the exterior, portrait opening, both stat panels and lower panel; checks display ratio, stat dimensions/order, preference persistence, and focus/Escape tooltip behavior.

### Alpha-cleanup prompt

Precise background extraction of the supplied approved Tidal Elegance game UI frame. Edit this exact image, do not redesign or reinterpret it. Preserve every detailed turquoise wave, pearl, droplet, seashell, gold/silver edge and all ornament placement and shapes, the complete frame silhouette and its 3:1 proportions. Remove ALL filled blue interior panel paint from the two large left/right stat panels, the two bottom panels, the top small name plaque and central circular portrait opening, replacing those filled areas with true alpha transparency. Keep the fine horizontal row separator ornament lines. Remove surrounding background, speckled white/cyan/black residue and ragged halos around outer silhouette and inside portrait aperture to true transparent alpha. Retain original complete ornament extent, no cropping, no stretching, no new ornament, no text or data, no scenery, no portrait. This is production PNG overlay alpha cleanup only, not new artwork. Output same wide 3:1 composition with all ornaments within canvas.

## Raised nameplate revision

The current Tidal runtime asset is tidal-elegance-raised.png, edited from tidal-elegance-approved.png with the built-in image editing tool. It raises the actual center ornament to provide a two-line opening. The output is 1977x795 and renders at that natural aspect ratio. Live HTML name and title sit inside the opening; the detached footer is no longer shown. Existing source and prior overlay remain available.

Edit prompt: Enlarge the TOP CENTER NAMEPLATE upward into a roomy, wide two-line name/title cartouche. Raise the seashell crest and curved top-center boundary; sweep existing wave/silver/gold ornament into it. Keep a single uninterrupted transparent text opening above the portrait. Preserve the portrait aperture, six stat rows, lower panels, pearls, waves, droplets, detailed rendering style, and alpha transparency. No text, data, portrait, stretching, or cropping.

The preview uses a sample title in isolated test state only. Browser checks confirm the title stays below the name and above the portrait at desktop and mobile widths.

## Optional soft enamel finish

`tidal-elegance-soft.png` is a separate material-retouch experiment made with the built-in image editing tool from `tidal-elegance-raised.png`. Select **Tidal Elegance — Soft Enamel** in the Frame style preference to try it. Select **Tidal Elegance — Original Gloss** to revert immediately. The original asset and default preference remain unchanged. A pre-edit source/artwork checkpoint is retained in `artifacts/trainer-card-checkpoints/pre-soft-finish/`; no runtime saves were copied or modified.

The generated overlay is 1976x796 with alpha transparency, displayed proportionally using the existing content mapping. Desktop and mobile browser checks pass. Sampled exterior, portrait, right and lower panel pixels have zero alpha; the sampled left panel pixel has alpha 1/255.

Edit prompt: Material-only retouch of this exact transparent ornamental UI frame. Lock original canvas 1977x795, silhouette, all coordinates, nameplate, portrait aperture, row dividers, droplets, pearls, shell and waves. No shape/layout changes, additions, cropping or stretching. Preserve true alpha transparent interiors and exterior. Keep its elaborate watery blue identity but replace liquid-chrome/plastic finish with softly painted enamel, pearlescent shells and brushed silver. Moderately reduce electric cyan saturation; retain rich deep blues and selective turquoise. Soften harsh white specular streaks into broader gentle painterly highlights, preserve detailed ornament. Reduce heavy black internal outlines; retain a crisp outer silhouette, delicate gold accents and lighter internal dividers. Refined luminous finish, not dull, gray or flat. Match a softly painted fantasy city setting. No text/data/portrait/background, no filled panels. Exact same geometry; output PNG alpha overlay.
