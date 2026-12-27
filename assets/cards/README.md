# Hwatu artwork

Keep editable originals in this directory and export web-ready images to `apps/web/public/assets/cards/`.

## Generate the licensed reference deck

Copy the exact reviewed Figma export `Hwatu_overview 1.svg` to
`assets/cards/source/Hwatu_overview.svg`. The generator is pinned to that
file's SHA-256 and deliberately rejects other exports. It partitions flattened
absolute SVG subpaths by position, retains white backgrounds and compound
paths, and maps the source grid to engine IDs (including Korean November and
December). No dependencies or Figma editing are required.

```sh
pnpm assets:generate
pnpm assets:check
```

Generation replaces only the 48 standard SVG faces. Keep custom art in a
separate editable source; do not hand-edit generated files you intend to
regenerate. The two bonus faces and the shared back are not generated.
Commit the source and generated faces with their license information.

## Recommended export specification

- Canvas: **360 × 600 px**, portrait **3:5** ratio (SVG `viewBox="0 0 360 600"` or an equivalent ratio).
- Use a consistent full-bleed safe area, silhouette and alignment. Leave some internal margin around important artwork; the browser adds its own selection outline.
- Preferred format: self-contained SVG; WebP or PNG accepted. Avoid external image/font dependencies, scripts and embedded active content. Export a single format for each basename. For raster art, 360 × 600 is a starting point; 720 × 1200 at 2× is also acceptable if optimized.
- Use original or appropriately licensed artwork; see the root `ASSET_LICENSES.md`. The UI handles month, category, plain values and scoring. Do not bake changing game state into artwork.
- Use one shared back for all cards; don't encode the identity of any face in the back.
- Keep November (paulownia) and December (rain) in Korean order. The September cup is one graphic; the engine chooses its scoring allocation.

## Face checklist

The filenames below are generated from the engine registry. If using WebP or PNG, replace only the extension (not the basename). The reviewed master SVG can generate the 48 standard faces. Bonus cards and the shared back remain custom assets.

| Done | Filename         | Design                    | Category     |
| ---- | ---------------- | ------------------------- | ------------ |
| [ ]  | `hwatu-01-1.svg` | Pine and crane            | gwang        |
| [ ]  | `hwatu-01-2.svg` | Pine poetry ribbon        | tti          |
| [ ]  | `hwatu-01-3.svg` | Pine plain 1              | pi           |
| [ ]  | `hwatu-01-4.svg` | Pine plain 2              | pi           |
| [ ]  | `hwatu-02-1.svg` | Plum and bird             | yeol         |
| [ ]  | `hwatu-02-2.svg` | Plum poetry ribbon        | tti          |
| [ ]  | `hwatu-02-3.svg` | Plum plain 1              | pi           |
| [ ]  | `hwatu-02-4.svg` | Plum plain 2              | pi           |
| [ ]  | `hwatu-03-1.svg` | Cherry and curtain        | gwang        |
| [ ]  | `hwatu-03-2.svg` | Cherry poetry ribbon      | tti          |
| [ ]  | `hwatu-03-3.svg` | Cherry plain 1            | pi           |
| [ ]  | `hwatu-03-4.svg` | Cherry plain 2            | pi           |
| [ ]  | `hwatu-04-1.svg` | Wisteria and bird         | yeol         |
| [ ]  | `hwatu-04-2.svg` | Wisteria red ribbon       | tti          |
| [ ]  | `hwatu-04-3.svg` | Wisteria plain 1          | pi           |
| [ ]  | `hwatu-04-4.svg` | Wisteria plain 2          | pi           |
| [ ]  | `hwatu-05-1.svg` | Iris and bridge           | yeol         |
| [ ]  | `hwatu-05-2.svg` | Iris red ribbon           | tti          |
| [ ]  | `hwatu-05-3.svg` | Iris plain 1              | pi           |
| [ ]  | `hwatu-05-4.svg` | Iris plain 2              | pi           |
| [ ]  | `hwatu-06-1.svg` | Peony and butterflies     | yeol         |
| [ ]  | `hwatu-06-2.svg` | Peony blue ribbon         | tti          |
| [ ]  | `hwatu-06-3.svg` | Peony plain 1             | pi           |
| [ ]  | `hwatu-06-4.svg` | Peony plain 2             | pi           |
| [ ]  | `hwatu-07-1.svg` | Bush clover and boar      | yeol         |
| [ ]  | `hwatu-07-2.svg` | Bush clover red ribbon    | tti          |
| [ ]  | `hwatu-07-3.svg` | Bush clover plain 1       | pi           |
| [ ]  | `hwatu-07-4.svg` | Bush clover plain 2       | pi           |
| [ ]  | `hwatu-08-1.svg` | Grass and moon            | gwang        |
| [ ]  | `hwatu-08-2.svg` | Grass and geese           | yeol         |
| [ ]  | `hwatu-08-3.svg` | Grass plain 1             | pi           |
| [ ]  | `hwatu-08-4.svg` | Grass plain 2             | pi           |
| [ ]  | `hwatu-09-1.svg` | Chrysanthemum and cup     | yeol         |
| [ ]  | `hwatu-09-2.svg` | Chrysanthemum blue ribbon | tti          |
| [ ]  | `hwatu-09-3.svg` | Chrysanthemum plain 1     | pi           |
| [ ]  | `hwatu-09-4.svg` | Chrysanthemum plain 2     | pi           |
| [ ]  | `hwatu-10-1.svg` | Maple and deer            | yeol         |
| [ ]  | `hwatu-10-2.svg` | Maple blue ribbon         | tti          |
| [ ]  | `hwatu-10-3.svg` | Maple plain 1             | pi           |
| [ ]  | `hwatu-10-4.svg` | Maple plain 2             | pi           |
| [ ]  | `hwatu-11-1.svg` | Paulownia and phoenix     | gwang        |
| [ ]  | `hwatu-11-2.svg` | Paulownia plain 1         | pi           |
| [ ]  | `hwatu-11-3.svg` | Paulownia plain 2         | pi           |
| [ ]  | `hwatu-11-4.svg` | Paulownia double plain    | pi (2 units) |
| [ ]  | `hwatu-12-1.svg` | Rain and umbrella         | gwang        |
| [ ]  | `hwatu-12-2.svg` | Rain and swallow          | yeol         |
| [ ]  | `hwatu-12-3.svg` | Rain red ribbon           | tti          |
| [ ]  | `hwatu-12-4.svg` | Rain double plain         | pi (2 units) |
| [ ]  | `bonus-pi-2.svg` | 2-pi bonus                | pi (2 units) |
| [ ]  | `bonus-pi-3.svg` | 3-pi bonus                | pi (3 units) |
| [ ]  | `card-back.svg`  | Shared card back          | Back         |

Run `pnpm assets:check` from the repository root to track progress. Run `pnpm assets:check --strict` to require all 51 exports. Refresh/restart the development server after adding exports and rebuild before deploying.
