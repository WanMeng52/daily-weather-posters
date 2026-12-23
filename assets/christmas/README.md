# Christmas v9009 — local art & license fallback

## Shipped art

No third-party model, texture, audio or font binary is bundled for this release.
The snowman, peace apple, forest keep (hinged door, shutters, porch, icicles,
eave lights, firewood and flower box), window pictures and smoke puff texture are
generated at runtime from Three.js geometry and local `CanvasTexture` painting.
There are no runtime external asset requests for these features.

## CC0 sourcing attempt (1 source, stopped after failure)

- Source checked: **Kenney — Holiday Kit**, <https://kenney.nl/assets/holiday-kit>.
  The public page lists the kit as CC0 1.0 (public domain dedication) and mentions
  about 100 assets. It did not expose a direct archive URL in the fetched HTML;
  a single guessed archive request failed, so no unverified file was downloaded.
- Result: **0 downloaded files**. Per the brief's "fail once, fall back immediately"
  rule no further mirrors or scraping loops were attempted. The release uses the
  procedural geometry / CanvasTexture fallback above instead.

If a future release adds a Kenney (or other CC0) binary, keep the original license
text beside it in this directory and update this note and the release checksum.
