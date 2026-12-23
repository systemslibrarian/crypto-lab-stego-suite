# Stego Suite Challenge contract

Research was completed in the hub’s `distinguish-2` batch before this implementation. The source cap was five primary sources: CL18608, CL18616, CL29764, CL27600, and ARX-1410.6656v1. Their DOI metadata was verified through Crossref, with DataCite fallback for the arXiv DOI.

## Game

- Objective: distinguish a fresh cover (a 64 by 64 window of the lab’s sample picture with a fresh seed and size) from a fresh cover after full-capacity spatial LSB replacement.
- Entry point: `def adversary(oracle) -> int:`.
- Return schema: Python integer `0` for cover or `1` for full LSB fill. As in every distinguishing game of the shared runner, `True` and `False` are read as 1 and 0; every other value fails closed.
- Success event: the returned class equals the fresh fair hidden bit.
- Oracle: `image()` takes no argument, may be called once, and returns copied `width`, `height`, `rgb`, `payload_rate`, and `threshold` fields. The RGB value is a byte string of exactly `width * height * 3` bytes in pixel-major red, green, blue order.
- Invalid calls: arguments, a second call, malformed construction output, calls after completion, and calls after an earlier failure are rejected. Failures are sticky.

## Sampling and measurement

Every trial samples a fresh fair class and a fresh cover. Twelve random bytes (crypto.getRandomValues on the page, `secrets` in the kit) give the cover’s seed (32 bits), the generator’s width and height (64 to 127) and the 64 by 64 window inside that picture; `createSampleImageData` draws the picture. The marked class additionally samples a fresh independent bit for every RGB channel and passes those bits through the lab’s existing `embedBitsSpatial` implementation.

The first version used one fixed cover (seed 37, 64 by 64). A program could then win every game without any steganalysis: compare the picture with the published hash of that cover, or remember a row seen in an earlier game of the same batch (the Python worker is kept between games). With a fresh seed alone the top 26 rows (the smooth sky, which does not depend on the seed) would still repeat, so the size and window are fresh as well. Browser, unit and kit tests check that such programs stay near one half.

The kit runs the student program in a separate Python process that only receives `image()`; the game object, the hidden bit, the cover and the payload stay in the parent process.

The chance success baseline is one half. The panel reports success, signed distinguishing advantage `2 * success - 1`, and the shared runner’s Wilson success interval with its transformed advantage interval. Two controls stay at one half: the constant answer (exactly one half over a paired fair prior) and the worked program with its pairs shifted by one value, (1, 2), (3, 4), …, which LSB replacement does not equalize.

The known program reproduces the lab’s existing adjacent-pair chi-square calculation and returns one when its upper-tail score exceeds the public classroom threshold. In 400 sampled games the largest cover score was about 1.3e-7 and the smallest full-fill score about 0.99 (kit sampler, measured once), so the program is right in nearly every game. The browser acceptance range is at least 38 correct out of 40 for the known program, 30–70 correct out of 100 for a constant answer, and 10–30 out of 40 for the remembering program and the shifted-pair control.

## Source boundary and blocked accuracy decision

Westfeld and Pfitzmann section 4.2 motivates the adjacent-pair attack; StegExpose motivates reporting a thresholded detector as an operating point rather than proof. The lab’s existing implementation sums one member’s contribution per pair while using `usedPairs - 1` degrees of freedom. On this fixed carrier and full-fill preset, that implemented normalization puts marked trials far above the classroom threshold and produced near-certain success, not the approximately three-quarter success predicted during the first research derivation.

Changing that normalization would alter tested cryptographic logic and headline verdicts, so this rollout does not silently change it. The Challenge scopes its prediction to the implemented toy statistic. The hub Accuracy pass records the decision as blocked pending an owner choice about whether to preserve the teaching normalization or revise the detector and its pinned claims.

The five-source cap also leaves the page’s exact “WOW-inspired” and “SRNet-class” lineage claims unresolved. No sixth source was read; those claims remain a separate explicit blocker.
