# Trainer backgrounds

Approved artwork lives in this folder. The first approved entry is `lumiose-prism-sunset.png`, copied unchanged from the supplied Lumiose artwork.

Additional supplied PNGs: `ecruteak-city.png`, `sootopolis.png`, `coronet-peak.png`, `sky-pillar.png`, and `whirl-islands.png`. All five are copied unchanged from the supplied extensionless PNG files, at 1672 × 941, and registered as selectable backgrounds. Browser checks cover successful loading and proportional display for each.

Add an image here and one entry to `ui/trainer-backgrounds.js`. The registry generates the background selector and preview automatically. Each entry supplies `id`, `label`, `region`, and an application-local `image` URL.

A trainer's single saved selection is `player.trainerCardAppearance.scene`, using the established profile save/permission path. Existing four scene IDs remain supported. New/unrecognized selections default to Lumiose; a failed image load displays Moonlit Mountains without overwriting the saved preference. Reload retries failed assets.

Scenery is a decorative page-level image inside the Trainer page, with width 100% and automatic intrinsic height. All backgrounds scroll with the page, remain uncropped, and fade over their final 25% into dark navy. The card layout does not determine the fade. Roster and inventory retain their own readable surfaces. Other pages and the document body do not receive scenery. Customization previews also preserve the complete aspect ratio.
