# Third-party notices — 2DIN Pioneer theme

This module bundles the PioneerVFD theme and ports a small decoder, both from MIT-licensed
open-source projects. No Spotify code or asset is included.

## adainstarks/PioneerVFD

- Repository: https://github.com/adainstarks/PioneerVFD
- Version: 5.4.0, commit `5f738353d8a54716cdc87d70e423ffa8e1bedbbd`.
- Usage: the engine and stylesheet are bundled in `vendor/` (`pioneerVFD.js`, `user.css`,
  with the upstream `LICENSE`). `apps/web/scripts/sync-pioneervfd.mjs` regenerates them from an
  upstream checkout and lists every patch applied. `engine/` and `shell/` are 7MI code that
  gives the theme the player API and page structure it expects.
- The car mode (`tokens.css`, `PioneerFaceplate.tsx`, `OelDisplay.tsx`) is a separate React
  reimplementation of the same look.
- The WebM OEL clips are not bundled. The browser downloads them from the upstream GitHub Pages
  site and keeps them in IndexedDB. The BAND radio streams from archive.org once started.

```text
MIT License

Copyright (c) 2026 William Starks

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## youxufkhan/carozerra

- Repository: https://github.com/youxufkhan/carozerra
- Usage: `.lkd` decoder port (`lkd.ts`, adapted from `decodeLKD` / `bmpToCanvas` in
  `web/player.js`) and five lightweight sample `.lkd` clips copied unmodified into
  `apps/web/public/oel/clips/` (`still_bgp01.lkd`, `still_bgp02.lkd`, `still_bgp03.lkd`,
  `still_bgp04.lkd`, `alt_bgv1.lkd`).
- Clip format: `zLKD` header → gzip → tar → 24bpp BMP 256×(N×64).

```text
MIT License

Copyright (c) 2026 Yousuf Khan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fonts

Bundled through `@fontsource`, all under the SIL Open Font License 1.1: Inter, JetBrains Mono,
VT323, Share Tech Mono, Iceland, Silkscreen and Barlow Condensed.

The PioneerVFD stylesheet also embeds Musieer, Neuropol, Sega Arcade, DSEG14 and AlphaQ. They
are kept because the design depends on them. The upstream MIT license does not cover them:
each has its own terms, to be checked before redistributing 7MI publicly.

## Trademarks

Not affiliated with, endorsed by, or associated with Pioneer Corporation or Spotify AB.
"Pioneer" and the Pioneer logo are trademarks of Pioneer Corporation.
