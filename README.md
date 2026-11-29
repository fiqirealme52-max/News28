# Saturday 28 November 2026 — The World in One Day

[![Saturday 28 November 2026](https://make.fun/badge/news-image-20261128.svg)](https://make.fun/bounty/news-image-20261128?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)
[![Rank](https://make.fun/badge/news-image-20261128/fiqirealme52-max/News28/rank.svg)](https://make.fun/bounty/news-image-20261128?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)
[![Reward](https://make.fun/badge/news-image-20261128/fiqirealme52-max/News28/reward.svg)](https://make.fun/bounty/news-image-20261128?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)

**40 stories · 12 regions · 13 drawn scenes — all happened or first reported on Saturday 28 November 2026.**

A one-image broadsheet: Taiwan and Victoria vote, an Afghan school blast kills 10, Russia claims 1,246 drones downed, Macy's 100th parade marches a day late, and 36 more stories from every region — with a world map, a UTC timeline, and a DATE CHECK naming the big stories from other days that were left out on purpose (Spain votes Sun 29, United Fidelity Bank fails Fri 27, Uganda Ebola trial Fri 27, Kenya cult verdict Fri 27, Nizhyn strike Fri 27, Magway school strike Thu 26, Black Friday shopping Fri 27).

## How it is built

`main.ts` (Node 22, stdlib only, no network) draws the whole page pixel by pixel and writes a deterministic 1024×1024 PNG to `/output/entry.png` (or to the path passed as the first argument). It runs twice byte-identical.

- A hand-authored 8×12 bitmap font for body text, rendered at 2× supersampling and box-downsampled so small print stays crisp.
- A hand-authored vector stroke font for the giant masthead, so the date reads clean at full size and at 300 px.
- 13 flat-illustration scenes, a simplified world map with 13 numbered pins, a UTC timeline, seat bars for the Taiwan vote, and a red-bordered DATE CHECK.

Every number in the image was verified against a primary source or trusted outlet on 28–29 Nov 2026 (Focus Taiwan/CNA, AP, Reuters, ABC, USGS, FIFA, ITLOS, CMSA/Xinhua, and more). Status stamps mark each story OFFICIAL / CONFIRMED / REPORTED / CLAIM. See `SPEC.md` for the full story list, sources, and region arithmetic (3+2+2+10+3+3+7+2+1+5+1+1 = 40).

## Run

```sh
node main.ts            # writes /output/entry.png
node main.ts entry.png  # writes ./entry.png
```

## License

MIT — see `LICENSE`.
