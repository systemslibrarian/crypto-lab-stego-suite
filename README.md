# crypto-lab-stego-suite

## What It Is

Stego Suite demonstrates three steganographic techniques — LSB (Least Significant Bit) substitution, F5-inspired DCT-domain embedding, and WOW-inspired adaptive steganography — alongside corresponding steganalysis ideas. Steganography hides the existence of a message rather than its content, making it fundamentally different from encryption. The demo covers the complete hiding-and-detection cycle: embed a payload, attempt detection with a chi-squared test, compare sequential vs adaptive embedding strategies, and examine real-world deployments from printer tracking dots to malware covert channels. Its Challenge lets students write a Python program that tells a fresh cover from a full LSB fill, run it on many fresh games, and measure how often it is right instead of trusting one score.

## When to Use It

- ✅ Digital watermarking for copyright protection (robust embedding)
- ✅ Covert communication where the existence of a message must be hidden
- ✅ Combined with encryption: encrypt first, then hide (strongest model)
- ✅ Network covert channels (timing-based or header-based)
- ❌ LSB steganography for any adversarial context — a whole-image pair-count test can miss changes or flag clean images
- ❌ Steganography alone without encryption — if detected, content is exposed
- ❌ JPEG LSB embedding — JPEG compression destroys LSB modifications (use DCT-domain tools for JPEG)
- ❌ Smooth image regions — always embed in textured areas
- ❌ As a production steganography or anti-forensics tool — this is a teaching demo of hiding-and-detection techniques, not a hardened covert-channel implementation

## Live Demo

**[systemslibrarian.github.io/crypto-lab-stego-suite](https://systemslibrarian.github.io/crypto-lab-stego-suite/)**

Six exhibits cover steganography-vs-cryptography orientation, LSB substitution with pixel-level visualization and optional AES encryption, a real chi-squared steganalysis test detecting LSB embedding, F5-inspired DCT-domain embedding with 8×8 block transform visualization, WOW-inspired adaptive embedding using texture cost maps, and real-world cases from printer tracking dots to malware C2 channels. The exhibits are numbered as a suggested path, and dependent controls show inline hints when a prerequisite step is still pending. **Bring your own image:** upload any photo as the cover, embed a message, download the exact stego PNG, then re-upload to extract — a full round-trip on real imagery, with PSNR/fidelity metrics, a peak per-channel change readout, and a live capacity meter.

For optional encryption, new PNGs use a random salt, PBKDF2-HMAC-SHA-256 at 600,000 iterations, and AES-256-GCM. The existing packet's mode byte identifies the KDF: mode 2 is used for new encrypted PNGs; mode 1 remains readable at its original 120,000 iterations and shows a legacy warning when recovered. Plaintext mode 0 is unchanged. The salt/IV/tag payload length and the image capacity calculation stay the same. [OWASP's Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) recommends at least 600,000 PBKDF2-HMAC-SHA-256 iterations for stored password verifiers; here we apply the same work-factor lesson to password-derived encryption against offline guessing, not as a compliance claim. Choose a strong passphrase: the work factor cannot rescue a weak one. This browser exercise is not a production encryption or secret-storage tool.

Interactive teaching aids build the intuition before the machinery:

1. **Steganography vs cryptography** — a one-line plain-language contrast, a five-term vocabulary table, and an expandable "History / going deeper" panel holding the Westfeld–Pfitzmann / Fridrich / SRNet arms-race citations.
2. **LSB substitution** — a step-forward/step-back walkthrough that hides the *first payload bits one at a time*, showing the target channel's byte in binary and animating its least-significant bit flip to match each message bit, before the bulk embed.
3. **Chi-squared steganalysis** — a manipulable 8-pair toy histogram whose paired bars equalize toward their shared mean as you drag a "fraction embedded" slider (with a live residual χ²), grounding the pair-equalization insight before the real full-histogram test on the image (whose degrees of freedom are counted from the value-pairs the carrier actually populates — 127 for a full 8-bit histogram, fewer for a limited palette).
4. **DCT-domain embedding** — a primer defining a DCT coefficient as "how much of a given wave pattern this 8×8 block contains," plus a live basis-pattern thumbnail that previews the wave a coefficient controls when you hover a heatmap cell.
5. **Adaptive embedding** — a side-by-side **noise-residual view** (what a modern high-pass detector sees) contrasting sequential vs adaptive, so adaptive's changes visibly hide in texture while sequential's stand out on the smooth sky; the texture cost-map legend states the takeaway directly (green = textured = cheap to hide in; red = smooth = risky) and rings where adaptive placed its first bits.
6. **Steganography in the real world** — printer metadata, watermarking, network channels, malware channels, operational steganalysis, and the legal and ethical boundary.
7. **Challenge** — write `def adversary(oracle) -> int:` in Python, tell a fresh cover from a fresh full LSB fill, and compare the worked pair-count program with two controls that stay near 50%.

## What Can Go Wrong

- **The detector can be wrong** — an untouched image can be flagged, and a modified image can fall below the threshold.
- **JPEG compression destroys LSB** — re-encoding a JPEG wipes LSB modifications, so spatial LSB is useless for JPEG carriers (use DCT-domain methods instead).
- **Embedding in smooth regions** — flat areas make statistical anomalies obvious; adaptive schemes concentrate changes in textured regions for exactly this reason.
- **Stego without encryption** — steganography hides existence, not content; once a payload is detected, an unencrypted message is fully exposed.
- **Weak passphrase or old encrypted PNG** — a discovered encrypted payload can be guessed offline. Mode 1 images used 120,000 PBKDF2 iterations; the app still opens them but warns you to recover and re-embed using the newer mode and a strong passphrase. Do not assume hiding a payload prevents offline guessing if it is found.
- **Capacity vs detectability** — under this lab’s fixed carrier and pair-count model, higher payload rates can increase the fraction of runs that cross the classroom threshold; no rate guarantees a flag.

## Real-World Usage

- **Printer tracking dots** — many color laser printers embed near-invisible yellow microdot patterns encoding serial number and timestamp.
- **Digital watermarking** — robust embedding marks images, audio, and video for copyright and provenance tracking.
- **Malware covert channels** — real-world malware has hidden command-and-control data and payloads inside images and other media.
- **Network covert channels** — timing- and header-based steganography smuggles data through traffic that looks ordinary.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-stego-suite
cd crypto-lab-stego-suite
npm install
npm run dev
```

The Challenge uses shared panel/runner release `2026.12.10.1` from immutable commit `b70969fc88ded0ca8c983a9d1874f720072fbbd8` and self-hosted Pyodide `314.0.8`, loaded only on the first Run. The dependency-free `python/` kit contains the oracle, native runner, starter, worked detector, shared helpers, cross-runtime fixtures, and tests.

## Challenge: tell a cover from a full LSB fill

Each game flips a fair coin. On 0 the program gets a cover: a new picture from the lab's sample-picture generator with a random seed and size (64 to 127 pixels each way), cut to a random 64 × 64 window. On 1 it gets a new cover after a full LSB fill: every red, green and blue value gets a random last bit. Because the cover is new in every game, a program cannot win by remembering an earlier picture.

- **The program gets** `oracle.image()`, once per game: `width` and `height` (64), `rgb` (12,288 bytes, red, green and blue of each pixel, row by row), `payload_rate` (always 1) and `threshold` (0.5, the score limit of Exhibit 3).
- **It returns** exactly `0` (cover) or `1` (full LSB fill). It wins a game when it returns the hidden bit. An argument, a second call, an answer that is not `0` or `1`, an error or the 4-second time limit stops the run without a result. A wrong guess only loses that game.
- **Predicted results.** The worked program uses the pair-count test of Exhibit 3 and is right in nearly every game, because a full fill makes the counts in every pair (2k, 2k + 1) almost equal and these computer-made covers have very unequal pairs. The same program with the pairs shifted by one value, and a constant answer, both stay near 50%. Other signs of LSB replacement, such as noise in smooth areas (Exhibit 5), can also do better than 50%.
- **The Python kit** (`python/`, also offered as a download on the page) plays the same game on your own computer: `python3 run_game.py solutions/pair_detector.py`. It runs the program in a separate Python process that gets only `image()`.

## Steganalysis, stated correctly

The exhibit reports the upper-tail p-value `Q(dof/2, χ²/2)` for the observed pair-count statistic. Large values occur when the two members of each pair have similar counts. The classroom rule flags values above 50%. A plain grayscale ramp with equally frequent values scores 100% even though it contains no embedded message. A p-value does not give the probability that a message is present. The test uses a chi-squared approximation and sparse counts limit its interpretation. See [Westfeld and Pfitzmann, §4.2](https://www2.htw-dresden.de/~westfeld/publikationen/ihw99.pdf) and [the American Statistical Association, principle 2](https://www.amstat.org/asa/files/pdfs/P-ValueStatement.pdf).

## Does the message survive?

Exhibit 2 now ends with a transformation comparison. After a message is embedded, each transformation runs on a copy of the stego image, and the stego image itself is kept for comparison. The transformations are:
- an exact PNG reload;
- JPEG re-encoding at qualities 0.95, 0.75 and 0.50, using the browser's own encoder;
- a 90% bilinear resize;
- a 4-pixel crop;
- ±1 noise on 1% of colour channels;
- two targeted single-bit flips, one in the packet header and one in the message body.

Each row reports three things separately: how much the picture changed (PSNR, or the new size), how many embedded bits now read back wrongly, and what extraction produced. Extraction can produce one of four results:
- **recovered**;
- **carrier failure:** the header or packet did not survive, so there was nothing to decrypt;
- **authentication failure:** an encrypted packet survived far enough for AES-GCM to reject it;
- **message altered:** a plaintext packet decoded to different text.

These are measurements on one image in one run, not guarantees. Lossy processing usually destroys the small changes LSB embedding relies on, and detecting a hidden message is a different outcome from recovering or destroying it (Peter Wayner, *Disappearing Cryptography*, 3rd ed., Morgan Kaufmann, 2009). The chi-squared score in Exhibit 3 is not an extraction probability. Exhibit 4's extraction from in-memory DCT coefficients is not a saved-JPEG round trip, and this comparison does not test it.

The pure logic is in `src/lib/survival.ts`, covered by unit tests. `e2e/survival.spec.ts` drives the panel in a real browser, and `scripts/mutate.mjs` holds one mutation case per rendered verdict (SV1–SV8).

## Engineering

The steganographic, cryptographic, DCT, and steganalysis core lives in dependency-free, fully unit-tested modules under [`src/lib`](src/lib); `src/main.ts` is the DOM/canvas layer. The suite now contains **75 Vitest tests, 18 native Python-kit tests, and 56 production Playwright browser/accessibility tests**. It also runs **24 Tier A Challenge source mutations** and preserves all **13 existing rendered-verdict mutations**. The Challenge mutations build every mutant, require the `index-<hash>.js` production bundle to change, fail the named owning test, and verify exact source and bundle restoration.

The initial HTML, entry CSS, and entry JavaScript total 62,855 gzip bytes (measured with gzip -9), an increase of 32,518 gzip bytes over the 30,337-byte pre-Challenge build. The lazy runner chunk is 9,353 gzip bytes. Pyodide’s self-hosted assets total 13,411,533 raw bytes and are absent from the request graph until the first Run.

Additional npm scripts:

```bash
npm test           # unit, Python-kit, and Tier A Challenge mutation gates
npm run check      # typecheck + test + production build (what CI runs)
npm run test:a11y  # production browser, claims, and accessibility suite
npm run test:mutations # existing rendered-verdict mutation suite
```

## Primary Sources

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Exhibit 2 — LSB Substitution, Exhibit 3 — Chi-Squared Steganalysis, Challenge.** Andreas Westfeld and Andreas Pfitzmann, “Attacks on Steganographic Systems,” Lecture Notes in Computer Science, 2000, pp. 61–76. [doi:10.1007/10719724_5](https://doi.org/10.1007/10719724_5). Exhibit 2 — LSB Substitution: Sections four point one and four point two explain how replacement changes adjacent value-pair counts and motivates the LSB walkthrough. Exhibit 3 — Chi-Squared Steganalysis: Section four point two gives the pair-count chi-square attack that this exhibit implements as a deliberately narrow classroom detector. Challenge: The pair-count attack gives the statistic that the worked program uses to tell a cover from a full LSB fill.
- **Exhibit 2 — LSB Substitution, Exhibit 3 — Chi-Squared Steganalysis, Challenge.** Jessica Fridrich and Miroslav Goljan, “Practical Steganalysis of Digital Images: State of the Art,” Security and Watermarking of Multimedia Contents IV, Proceedings of SPIE, vol. 4675, 2002, pp. 1–13. [doi:10.1117/12.465263](https://doi.org/10.1117/12.465263). Exhibit 2 — LSB Substitution: The review concludes from recent detectors that bit replacement, the method this exhibit uses, is inherently insecure, with safe capacities far smaller than previously thought. Exhibit 3 — Chi-Squared Steganalysis: It classifies practical detectors, among them histogram analysis, the family of this exhibit’s pair-count test, and RS steganalysis, which uses spatial correlations in the image and is one of the stronger detectors the exhibit’s callout names. Challenge: Besides histogram analysis it reviews detectors that use spatial correlations in the image, another kind of evidence a Challenge program can look for.
- **Exhibit 4 — DCT-Domain Embedding.** Andreas Westfeld, “F5—A Steganographic Algorithm,” Lecture Notes in Computer Science, 2001, pp. 289–302. [doi:10.1007/3-540-45496-9_21](https://doi.org/10.1007/3-540-45496-9_21). Exhibit 4 — DCT-Domain Embedding: The F5 construction introduces coefficient-domain embedding, matrix encoding and shrinkage handling behind this inspired teaching model.
- **Exhibit 1 — Steganography vs Cryptography, Exhibit 6 — Steganography in the Real World.** Gustavus J. Simmons, “The Prisoners’ Problem and the Subliminal Channel,” Advances in Cryptology, 1984, pp. 51–67. [doi:10.1007/978-1-4684-4730-9_5](https://doi.org/10.1007/978-1-4684-4730-9_5). Exhibit 1 — Steganography vs Cryptography: The prisoners-and-warden model separates covert communication from ordinary secrecy and supplies the threat vocabulary used here. Exhibit 6 — Steganography in the Real World: The active warden and authentication discussion frames the real-world distinction between hiding, detecting and disrupting a channel.
- **Exhibit 1 — Steganography vs Cryptography, Exhibit 6 — Steganography in the Real World.** Fabien A. P. Petitcolas, Ross J. Anderson and Markus G. Kuhn, “Information Hiding—A Survey,” Proceedings of the IEEE, vol. 87, no. 7, 1999, pp. 1062–1078. [doi:10.1109/5.771065](https://doi.org/10.1109/5.771065). Exhibit 1 — Steganography vs Cryptography: The survey sets encryption, which conceals the content of a message, beside techniques that conceal its sender, its receiver or its very existence. Exhibit 6 — Steganography in the Real World: It covers imperceptible marks that carry a copyright notice or serial number in audio, video and pictures, and warns that many hiding techniques are surprisingly easy to circumvent.
- **Exhibit 5 — Adaptive Embedding.** Jessica Fridrich and Jan Kodovsky, “Rich Models for Steganalysis of Digital Images,” IEEE Transactions on Information Forensics and Security, vol. 7, no. 3, 2012, pp. 868–882. [doi:10.1109/TIFS.2012.2190402](https://doi.org/10.1109/TIFS.2012.2190402). Exhibit 5 — Adaptive Embedding: The residual filters, quantization and ensemble model show how modern steganalysis uses many local residual features rather than one global statistic.
- **Exhibit 5 — Adaptive Embedding.** Vojtěch Holub, Jessica Fridrich and Tomáš Denemark, “Universal Distortion Function for Steganography in an Arbitrary Domain,” EURASIP Journal on Information Security, vol. 2014, 2014, article 1. [doi:10.1186/1687-417x-2014-1](https://doi.org/10.1186/1687-417x-2014-1). Exhibit 5 — Adaptive Embedding: UNIWARD computes the embedding distortion as a sum of relative changes in a directional filter bank decomposition, which pushes changes into textures and noisy regions and away from smooth regions and clean edges; its spatial-domain form, S-UNIWARD, is the richer distortion model that this exhibit’s Sobel texture map simplifies.
- **Exhibit 3 — Chi-Squared Steganalysis, Exhibit 5 — Adaptive Embedding, Challenge.** Benedikt Boehm, “StegExpose - A Tool for Detecting LSB Steganography,” arXiv, 2014. [doi:10.48550/arXiv.1410.6656](https://doi.org/10.48550/arXiv.1410.6656). Exhibit 3 — Chi-Squared Steganalysis: The detector construction, threshold sweep and ROC evaluation show why a score must be interpreted against a stated operating point. Exhibit 5 — Adaptive Embedding: The combined-detector evaluation supplies a practical contrast to the single pair-count score shown on this page. Challenge: It measures LSB detectors at many thresholds on many images, which is why the Challenge measures a success rate instead of trusting one score.

<!-- END GENERATED FURTHER READING -->

These five sources were read in the Crypto Papers library and their metadata was verified on 12 December 2026. The arXiv DOI is registered with DataCite; its expected Crossref 404 was not treated as a missing identifier. The source cap leaves the page’s exact “WOW-inspired” and “SRNet-class” lineage claims unresolved, so the Accuracy pass remains blocked rather than substituting a sixth paper. The list lives in `src/reading.json` and is written here and into the page by `npm run reading:write`; `docs/doi-verification.json` holds one bibliographic record per DOI.

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [J-UNIWARD](https://systemslibrarian.github.io/crypto-lab-j-uniward/)
- [Shadow Vault](https://systemslibrarian.github.io/crypto-lab-shadow-vault/)
- [AES Modes](https://systemslibrarian.github.io/crypto-lab-aes-modes/)
- [ORAM Vault](https://systemslibrarian.github.io/crypto-lab-oram-vault/)
- [Iron Letter](https://systemslibrarian.github.io/crypto-lab-iron-letter/)

<!-- END GENERATED RELATED DEMOS -->

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
