# Card registry

Status: standard 48-card registry implemented; bonus cards deferred.

Define the 48 standard Korean Hwatu cards (four per month), with stable IDs, month, scoring category, special tags, plain-card value, and artwork filename. Explicitly document optional bonus cards and the flexible September cup.

Korean month order: November = paulownia, December = rain.

All artwork will be original. Keep editable source artwork in `assets/` and optimized web exports in `apps/web/public/assets/`.

## Foundation registry (implemented)

The canonical standard deck has 5 gwang, 9 yeol, 10 tti and 24 pi cards. Each month has four unique IDs of the form `hwatu-MM-N`; these IDs are stable and are independent of display names and artwork. The only artwork references are proposed SVG filenames; no art has been created.

The November and December double pi each have `piValue: 2`. The September cup has `alternatePiValue: 2` in addition to its default animal classification, not both at once. Tags identify the three ribbon sets, Godori and rain. Actual interpretation is deferred until scoring.

References: [Pagat deck and scoring](https://www.pagat.com/fishing/gostop.html), [Fuda Wiki Hwatu](https://fudawiki.org/en/hanafuda/hwatu).
