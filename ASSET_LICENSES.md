# Asset licenses

## Standard Hwatu deck

- Source: [Hwatu overview.svg](https://commons.wikimedia.org/wiki/File:Hwatu_overview.svg)
- Artwork: Marcus Richert, based on Louie Mantia, Jr.'s Hanafuda illustrations.
  The Commons file history also credits Spenĉjo with SVG optimization.
- License: [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/).
- Local source: the supplied Figma export `assets/cards/source/Hwatu_overview.svg`.
- Changes in this project: extracted the standard cards into individual SVG
  files, preserved white backgrounds and vector artwork, normalized the viewport
  and display dimensions, and assigned engine filenames in Korean month order.
  The source and these distributed artwork adaptations are CC BY-SA 4.0.
- Generated files: `apps/web/public/assets/cards/hwatu-*.svg`.

This artwork license does not change the license of independently developed
game code. The website includes this attribution and license link on its artwork credits page. Bonus faces, shared back and site branding are not part
of the extracted deck.

## Table effects and branding

- The original red crane emblem in `apps/web/public/assets/crane.webp` was generated for this project with OpenAI image generation and exported for web use.
- The red lattice back in `apps/web/public/assets/cards/card-back.svg` and the plum blossom back in `apps/web/public/assets/mochi/plum-back.svg` are original SVG patterns. Each table uses the same design for the stock and every concealed card.
- The local `apps/web/public/assets/audio/hwatu.wav` strip contains four card impacts and one sliding sound. Original generated foley from OpenAI Sound was trimmed, high-pass filtered, faded and normalized for the game. It contains no music or speech.

## Lobby characters and fonts

The crane, warbler and fawn in `apps/web/public/assets/characters` are original SVG illustrations inspired by January, February and October. The files contain no copied paths from the deck.

Figtree, Shrikhand, Bagel Fat One and Bungee are served locally through Fontsource under the SIL Open Font License 1.1. See the [font credits and license](apps/web/public/assets/font-licenses.txt).

## Seasonal artwork

The project owner supplied the original three-panel illustration in `apps/web/public/assets/environments/seasons.png` and the spring game night character reference. The eight portraits, their expression sheets and the seven backgrounds in `apps/web/public/assets/mochi` were generated for this project with OpenAI image generation using the owner's art direction. The Hwatu deck license above applies only to the deck.

## Google sign-in

`apps/web/public/assets/google-sign-in.png` is the unmodified light pill Android + Web button at 3× resolution from [Google's pre-approved sign-in assets](https://developers.google.com/static/identity/images/signin-assets.zip). Google and the Google logo are trademarks of Google LLC. Use this file only for [Sign in with Google](https://developers.google.com/identity/branding-guidelines).
