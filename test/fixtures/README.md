# Visio regression fixtures

These are small, check-in-friendly `.vsdx` files made with real Microsoft Visio
and published by the [dave-howard/vsdx](https://github.com/dave-howard/vsdx)
project, pinned at commit `6703e6c2c906bea4051f43525ec9af9dcf735c13`.

- `test11_rotate.vsdx` — rotated shapes (Angle cells), three pages.
- `test12_colors.vsdx` — direct and indexed fill colours, two pages.
- `test4_connectors.vsdx` — connectors glued to shapes.

They are redistributed under the project's BSD 3-Clause licence; the original
licence text is in `LICENSE` beside this file. Only these fixtures are covered
by that licence — the rest of WBcraft keeps its own terms.

`node test/real-visio.mjs` parses these bytes and checks the importer against
them, and the `.github/workflows/test.yml` workflow runs that check on every
push and pull request.
