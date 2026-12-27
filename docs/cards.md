# Card registry

Status: 48-card standard registry, two optional bonus cards, and original-artwork integration scaffold implemented.

Define the 48 standard Korean Hwatu cards (four per month), with stable IDs, month, scoring category, special tags, plain-card value, and artwork filename. Explicitly document optional bonus cards and the flexible September cup.

Korean month order: November = paulownia, December = rain.

All artwork will be original. Keep editable source artwork in `assets/` and optimized web exports in `apps/web/public/assets/`.

## Foundation registry (implemented)

The canonical standard deck has 5 gwang, 9 yeol, 10 tti and 24 pi cards. Each month has four unique IDs of the form `hwatu-MM-N`; these IDs are stable and are independent of display names and artwork. The artwork filenames are the canonical export basenames. No art has been created.

The November and December double pi each have `piValue: 2`. The September cup has `alternatePiValue: 2` in addition to its default animal classification, not both at once. Tags identify the three ribbon sets, Godori and rain. Scoring and optional bonus-card interpretation are implemented in the engine.

## Original artwork workflow

Use the [artwork checklist](../assets/cards/README.md) for all 50 faces and the shared back. Keep your source designs in `assets/cards/`; export one SVG (preferred), WebP or PNG per basename to `apps/web/public/assets/cards/`. A 3:5 portrait canvas (360 × 600 at 1×) is the recommended web design ratio; other resolutions with that ratio are fine.

The web layout inventories known regular, nonempty files and passes only recognized filenames to the frontend; missing and ambiguous assets use text fallbacks. Images render through local image elements with a fixed aspect frame, contain fit, lazy loading and error fallback. The stock uses a shared card back, never the identity of the next card. Game rules and card IDs are unchanged.

```sh
pnpm assets:check           # progress; missing files allowed during design
pnpm assets:check --strict  # require all 51 exports; unexpected/duplicate/empty files fail either check
```

The inventory checks filenames and file presence, not image decoding, content safety or dimensions. Use only self-contained, trusted exports and visually inspect your cards. Restart `pnpm dev` after adding or replacing exports; rebuild the web app for deployment.

References: [Pagat deck and scoring](https://www.pagat.com/fishing/gostop.html), [Fuda Wiki Hwatu](https://fudawiki.org/en/hanafuda/hwatu).
