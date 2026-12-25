# Third-party notices — 2DIN Pioneer theme

This module reimplements visual ideas and ports a small decoder from two MIT-licensed
open-source projects. Only the code required for 7MI was adapted; no analytics/ad scripts
were copied, and the original Spotify-oriented CSS/JS was not imported.

## adainstarks/PioneerVFD

- Repository: https://github.com/adainstarks/PioneerVFD
- Usage: visual reference for the chrome faceplate, `--pvfd-*` tokens, VFD/LCD palette,
  tint variants (15 tints), `FULL`/`ECO` modes, `PULSE`, `DIM`, `ATT`, `LST`, and OEL display.
- Reimplemented in React/Tailwind (`tokens.css`, `theme.ts`, `PioneerFaceplate.tsx`, `OelDisplay.tsx`).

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

The theme uses the fonts already bundled with 7MI through `@fontsource`:

- **Inter** — Copyright (c) The Inter Project Authors, SIL Open Font License 1.1.
- **JetBrains Mono** — Copyright (c) The JetBrains Mono Project Authors, SIL Open Font License 1.1.

The PioneerVFD reference mentions Musieer/Neuropol and Google Fonts imported in its CSS.
Those font files are **not** copied or bundled here (their own redistribution terms apply);
the VFD/LCD look is approximated with the OFL-licensed JetBrains Mono.

## Trademarks

Not affiliated with, endorsed by, or associated with Pioneer Corporation or Spotify AB.
"Pioneer" and the Pioneer logo are trademarks of Pioneer Corporation.
