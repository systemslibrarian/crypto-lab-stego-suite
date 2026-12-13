# Stego Suite Challenge contract

Research was completed in the hub’s `distinguish-2` batch before this implementation. The source cap was five primary sources: CL18608, CL18616, CL29764, CL27600, and ARX-1410.6656v1. Their DOI metadata was verified through Crossref, with DataCite fallback for the arXiv DOI.

## Game

- Objective: distinguish the lab’s deterministic sample cover from that cover after full-capacity spatial LSB replacement.
- Entry point: `def adversary(oracle) -> int:`.
- Return schema: exact Python integer `0` for cover or `1` for full LSB fill. Booleans and every other value fail closed.
- Success event: the returned class equals the fresh fair hidden bit.
- Oracle: `image()` takes no argument, may be called once, and returns copied `width`, `height`, `rgb`, `payload_rate`, and `threshold` fields. The RGB value is a byte string of exactly `width * height * 3` bytes in pixel-major red, green, blue order.
- Invalid calls: arguments, a second call, malformed construction output, calls after completion, and calls after an earlier failure are rejected. Failures are sticky.

## Sampling and measurement

Every trial samples a fresh fair class. The cover class uses the declared 64 by 64 sample generated with seed 37. The marked class additionally samples a fresh independent bit for every RGB channel and passes those bits through the lab’s existing `embedBitsSpatial` implementation. Every deliberate run receives a new run identifier and fresh trials.

The chance success baseline is one half. The panel reports success, signed distinguishing advantage `2 * success - 1`, and the shared runner’s Wilson success interval with its transformed advantage interval. The constant-zero control is exactly one half over a paired fair prior.

The known program reproduces the lab’s existing adjacent-pair chi-square calculation and returns one when its upper-tail score exceeds the public classroom threshold. Four hundred deterministic contract trials produced 400 correct classifications, so the browser acceptance range is at least 38 correct out of 40 for the known program and 30–70 correct out of 100 for the random fair-prior behavior of a constant answer.

## Source boundary and blocked accuracy decision

Westfeld and Pfitzmann section 4.2 motivates the adjacent-pair attack; StegExpose motivates reporting a thresholded detector as an operating point rather than proof. The lab’s existing implementation sums one member’s contribution per pair while using `usedPairs - 1` degrees of freedom. On this fixed carrier and full-fill preset, that implemented normalization puts marked trials far above the classroom threshold and produced near-certain success, not the approximately three-quarter success predicted during the first research derivation.

Changing that normalization would alter tested cryptographic logic and headline verdicts, so this rollout does not silently change it. The Challenge scopes its prediction to the implemented toy statistic. The hub Accuracy pass records the decision as blocked pending an owner choice about whether to preserve the teaching normalization or revise the detector and its pinned claims.

The five-source cap also leaves the page’s exact “WOW-inspired” and “SRNet-class” lineage claims unresolved. No sixth source was read; those claims remain a separate explicit blocker.
