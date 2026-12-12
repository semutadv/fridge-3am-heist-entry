[![make.fun competition](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)
[![rank](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/semutadv/fridge-3am-heist-entry/rank.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)
[![reward](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/semutadv/fridge-3am-heist-entry/reward.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)

# Cake Heist — The Fridge at 3 A.M.

Entry for the make.fun competition "One Image: The Fridge at 3 A.M.".

3 A.M. inside a dark fridge: three masked food thieves are caught mid-heist
around a giant slice of cake under a warm spotlight. An egg tiptoes in with
a loot sack, a carrot rappels down a rope reaching for the cherry, and a
pickle limbos under the lowest of three red security lasers. The wall clock
reads exactly three. No text in the image — the joke reads at thumbnail size.

## How it works

`main.ts` is a dependency-free Node 22 program. It rasterises the scene into
an RGBA buffer with its own primitives (ellipses, polygons, thick capsules,
radial glows, a vignette), supersamples 2x for anti-aliasing, encodes a PNG
with `node:zlib`, and writes `entry.png` (1024x1024) into the output
directory. No network, no packages.

## Run

```sh
node main.ts /output
```

The output directory defaults to `/output`; pass another path as the first
argument for local runs. The program clears the contents of the output
directory (never the directory itself) before writing `entry.png`.

## License

MIT — see `LICENSE`.
