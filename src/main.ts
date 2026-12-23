import "crypto-lab-hidden-bit/experiments/style.css";
import "../styles/main.css";
import {
  payloadDecoder,
  AES_OVERHEAD_BYTES,
  bitsToBytes,
  bytesToBits,
  bytesToU32,
  buildPacketBytes,
  decodeTextPacket,
  encodeTextPacket,
  lsbPacketBytes,
  LSB_MODE_AES_GCM_LEGACY,
  LSB_MODE_AES_GCM_PBKDF2_600K,
  LSB_MODE_PLAIN,
  makeLsbBody,
  parseLsbBody,
  parsePacketBytes
} from "./lib/bits";
import { decryptAesGcm, encryptAesGcm } from "./lib/crypto";
import {
  cloneImageData,
  computeHistogram,
  createSampleImageData,
  distortion
} from "./lib/image";
import {
  embedBitsSpatial,
  embedByOrder,
  extractBitsSpatial,
  lsbCapacityBits
} from "./lib/stego";
import {
  computeDctBlocks,
  embedBitsDct,
  extractBitsDct,
  renderDctToImage,
  type DctState
} from "./lib/dct";
import { chiSquaredSteganalysis, DETECT_THRESHOLD, meanGradientAt, smoothFractionAt, sobelGradient } from "./lib/chi";
import { mountFirstLook } from "./first-look";
import { compareTransforms, cropLeft, perturb, scaleBilinear, type SurvivalRow, type Transform } from "./lib/survival";
import { trackExhibitStrip } from "./exhibit-strip";
import { mountStegoChallenge } from "./student-challenge";

type LsbPacket = {
  mode: "plain" | "encrypted";
  message: string;
  passphraseUsed: boolean;
  legacyKdf: boolean;
};

const CANVAS_SIZE = 256;
const SAMPLE_SEED = 37;
// Residual amplification: ±1 blue-LSB edits are tiny, so amplify the high-pass residual
// enough that isolated changes on smooth regions are visible without saturating texture.
const RESIDUAL_GAIN = 24;

const app = document.getElementById("app");
if (!app) {
  throw new Error("App container not found.");
}

app.innerHTML = `
  <main class="shell" id="main-content">
    <header class="cl-hero">
      <div class="cl-hero-main">
        <h1 class="cl-hero-title">Stego Suite</h1>
        <p class="cl-hero-sub">LSB · DCT · Adaptive embedding · Chi-squared steganalysis</p>
        <p class="cl-hero-desc">
          Hide a message inside a picture, look at the result and see nothing, read the message back out — then hand the same picture to a narrow statistical detector and see what that run reports.
        </p>
      </div>
      <aside class="cl-hero-why" aria-label="Why it matters">
        <span class="cl-hero-why-label">WHY IT MATTERS</span>
        <p class="cl-hero-why-text">
          Sometimes the risk is not that someone can read your message. It is that anyone can see you sent one at all. Hiding a message inside something ordinary answers that — and the catch is that hidden is not the same as safe, because whether it stays hidden depends on how much you hide and who is looking.
        </p>
      </aside>
    </header>

    <aside class="challenge-callout">
      <a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a>
    </aside>

    <nav class="exhibit-strip" aria-label="Exhibits">
      <ol role="list">
        <li><a class="exhibit-strip-item" href="#exhibit-1"><span class="exhibit-strip-num" aria-hidden="true">01</span> Steganography vs Cryptography</a></li>
        <li><a class="exhibit-strip-item" href="#exhibit-2"><span class="exhibit-strip-num" aria-hidden="true">02</span> LSB Substitution</a></li>
        <li><a class="exhibit-strip-item" href="#exhibit-3"><span class="exhibit-strip-num" aria-hidden="true">03</span> Chi-Squared Steganalysis</a></li>
        <li><a class="exhibit-strip-item" href="#exhibit-4"><span class="exhibit-strip-num" aria-hidden="true">04</span> DCT-Domain Embedding</a></li>
        <li><a class="exhibit-strip-item" href="#exhibit-5"><span class="exhibit-strip-num" aria-hidden="true">05</span> Adaptive Embedding</a></li>
        <li><a class="exhibit-strip-item" href="#exhibit-6"><span class="exhibit-strip-num" aria-hidden="true">06</span> Steganography in the Real World</a></li>
        <li><a class="exhibit-strip-item" href="#challenge"><span class="exhibit-strip-num" aria-hidden="true">07</span> Challenge</a></li>
      </ol>
    </nav>

    <section class="first-look" id="first-look" aria-labelledby="first-look-heading">
      <h2 id="first-look-heading">Start here: hide a message in a picture</h2>
      <p class="lead-sentence">
        <strong>Encryption makes a message unreadable. Hiding one makes it look like nothing was sent at all.</strong>
      </p>
      <p>
        Four buttons, in order. Everything below runs the same code the exhibits further down use —
        the only thing left out here is the vocabulary.
      </p>

      <ol class="fl-steps">
        <li class="fl-step">
          <h3><span class="fl-num" aria-hidden="true">1</span>Hide it</h3>
          <p>A sample picture and a short sentence. One button puts the sentence inside the picture.</p>
          <button id="fl-hide" type="button">Hide a message in this picture</button>
          <p id="fl-hide-status" class="fl-status" role="status" aria-live="polite">Nothing hidden yet.</p>
        </li>

        <li class="fl-step">
          <h3><span class="fl-num" aria-hidden="true">2</span>Look at it</h3>
          <p>The original on the left, the one carrying the message on the right. Look as long as you like.</p>
          <div class="fl-pair">
            <figure><canvas id="fl-cover-canvas" width="256" height="256" role="img" aria-label="The original sample picture, before anything was hidden in it"></canvas><figcaption>Original</figcaption></figure>
            <figure><canvas id="fl-stego-canvas" width="256" height="256" role="img" aria-label="The same picture after a message was hidden inside it"></canvas><figcaption>With a message inside</figcaption></figure>
          </div>
          <p id="fl-look-status" class="fl-verdict fl-neutral" role="status" aria-live="polite">Press the button above to fill these in.</p>
        </li>

        <li class="fl-step">
          <h3><span class="fl-num" aria-hidden="true">3</span>Get it back</h3>
          <p>Something really is in there. Read it out of the picture — and read the untouched original the same way, which should give nothing.</p>
          <button id="fl-extract" type="button" disabled>Read the message back</button>
          <p id="fl-recovered" class="fl-verdict" role="status" aria-live="polite"></p>
          <p id="fl-control" class="fl-verdict" role="status" aria-live="polite"></p>
        </li>

        <li class="fl-step">
          <h3><span class="fl-num" aria-hidden="true">4</span>Try to find it</h3>
          <p>Now hand both pictures to a program that hunts for hidden messages, and see what it says about each.</p>
          <button id="fl-detect" type="button" disabled>Check both pictures for a hidden message</button>
          <p id="fl-detect-cover" class="fl-verdict" role="status" aria-live="polite"></p>
          <p id="fl-detect-stego" class="fl-verdict" role="status" aria-live="polite"></p>
          <details class="fl-working">
            <summary>The numbers behind that</summary>
            <p id="fl-working" class="fl-working-text"></p>
          </details>
        </li>

        <li class="fl-step">
          <h3><span class="fl-num" aria-hidden="true">5</span>Now fill the picture up</h3>
          <p>
            One sentence used almost none of the room the picture has. Hide enough to use all of it — the same method, the same
            picture, the same detector — and the answer changes.
          </p>
          <button id="fl-fill" type="button" disabled>Fill the picture and check again</button>
          <div class="fl-pair">
            <figure><canvas id="fl-filled-canvas" width="256" height="256" role="img" aria-label="The same picture after it was filled to capacity with hidden text"></canvas><figcaption>Filled to capacity</figcaption></figure>
          </div>
          <p id="fl-detect-filled" class="fl-verdict" role="status" aria-live="polite"></p>
          <details class="fl-working">
            <summary>The numbers behind that</summary>
            <p id="fl-working-filled" class="fl-working-text"></p>
          </details>
        </li>
      </ol>

      <p class="fl-closing">
        So the lesson is not "hidden things get found". It is that <strong>a clean result is not proof that nothing is
        hidden</strong> — the sentence was in there the whole time, and you had already read it back. Detectors answer
        a narrower question than people assume. And hiding is not encrypting: nothing about the message here is secret
        except the technique, so anyone who guesses the method reads it.
        <a href="#exhibit-1">Exhibit 1</a> sets out that difference properly;
        <a href="#exhibit-3">Exhibit 3</a> explains the detector and walks the payload rates in between; the DCT and
        adaptive exhibits compare changes to the image using different methods.
      </p>
    </section>

    <div class="source-bar" role="group" aria-label="Cover image source">
      <span class="source-label">Cover image (feeds every exhibit):</span>
      <label class="file-btn">
        <span>Upload your own…</span>
        <input id="cover-upload" class="file-input-accessible" type="file" accept="image/*" />
      </label>
      <button id="cover-sample" type="button" class="ghost">Use sample landscape</button>
      <span id="cover-source-name" class="source-name" aria-live="polite">Sample landscape · 256×256</span>
    </div>

    <section class="exhibit" id="exhibit-1" aria-labelledby="exhibit-1-heading">
      <h2 id="exhibit-1-heading"><span class="exhibit-step" aria-hidden="true">1</span>Exhibit 1 — Steganography vs Cryptography: Two Different Goals</h2>
      <p class="lead-sentence">
        <strong>Encryption scrambles a message so you can't read it; steganography hides a message so you don't even know it's there.</strong>
      </p>
      <p>
        Both protect a message, but against different threats. <strong>Cryptography</strong> turns content into unreadable
        ciphertext — anyone can see that <em>something</em> secret was sent, they just can't read it. <strong>Steganography</strong>
        tucks the payload inside a normal-looking image, so the very <em>existence</em> of a message is hidden. They combine
        naturally: <strong>encrypt first, then embed</strong> — if the hidden payload is ever found, it's still just ciphertext.
      </p>
      <p>Five terms you'll meet in every exhibit below:</p>
      <!-- tabindex + role: .table-wrap scrolls horizontally and a table holds
           nothing focusable, so without a tab stop the table is unreachable by
           keyboard at phone width (WCAG 2.1.1). role="region" is what makes the
           tab stop announce itself instead of arriving unnamed. -->
      <div class="table-wrap" tabindex="0" role="region" aria-label="Steganography vocabulary">
      <table>
        <thead>
          <tr><th scope="col">Vocabulary</th><th scope="col">Meaning</th></tr>
        </thead>
        <tbody>
          <tr><td>Cover medium</td><td>The original image/audio/video, before anything is hidden in it.</td></tr>
          <tr><td>Stego medium</td><td>The output after a payload has been embedded — should look identical to the cover.</td></tr>
          <tr><td>Payload</td><td>The secret bits you hide inside the cover.</td></tr>
          <tr><td>Embedding rate</td><td>How many payload bits you pack per pixel or coefficient — more is riskier.</td></tr>
          <tr><td>Detectability</td><td>How likely a steganalysis test is to notice the medium carries hidden data.</td></tr>
        </tbody>
      </table>
      </div>
      <div class="callout">
        <strong>Why this matters:</strong> steganography appears in digital watermarking, covert channels, printer tracking dots,
        and activist/journalist communications where message existence is itself sensitive.
      </div>
      <details class="deep-dive">
        <summary>History / going deeper: the steganography–steganalysis arms race</summary>
        <p>Every hiding scheme provokes a detector, which provokes a stealthier scheme. The exhibits below trace three rounds of that race:</p>
        <p><strong>LSB substitution</strong> (Exhibit 2) ↔ <strong>chi-squared steganalysis</strong> (Exhibit 3) — Westfeld &amp; Pfitzmann, Information Hiding 1999.</p>
        <p><strong>F5 JPEG steganography</strong> (Exhibit 4, inspired) ↔ <strong>calibration-family attacks</strong> — Fridrich et al.</p>
        <p><strong>Adaptive embedding</strong> (Exhibit 5, WOW-inspired) ↔ <strong>machine-learning steganalyzers</strong> — e.g. SRNet-class deep networks.</p>
        <p>You don't need any of these names to work through the demo; they're here so you can look up the real research once the intuition clicks.</p>
      </details>
    </section>

    <section class="exhibit" id="exhibit-2" aria-labelledby="exhibit-2-heading">
      <h2 id="exhibit-2-heading"><span class="exhibit-step" aria-hidden="true">2</span>Exhibit 2 — LSB Substitution: The Simplest Technique</h2>
      <p>
        RGB channels are 8-bit values. Flipping the least-significant bit (LSB) changes a channel by at most 1,
        usually visually imperceptible. This demo embeds 1 bit per channel (3 bits per pixel).
      </p>
      <div class="row">
        <div>
          <label for="lsb-message">Secret message (max 200 chars)</label>
          <textarea id="lsb-message" maxlength="200">Steganography hides the existence of communication.</textarea>
        </div>
        <div>
          <label for="lsb-passphrase">Passphrase for optional AES-256-GCM</label>
          <input id="lsb-passphrase" type="password" placeholder="Optional passphrase" autocomplete="off" />
          <label for="lsb-encrypt"><input id="lsb-encrypt" type="checkbox" /> Encrypt before embedding (AES-256-GCM)</label>
        </div>
      </div>
      <p class="lsb-kdf-note">New encrypted images derive their key with PBKDF2-HMAC-SHA-256 at 600,000 iterations; earlier images at 120,000 remain readable and are flagged after recovery. A strong passphrase still matters. <a href="https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html">OWASP password storage guidance</a> gives the 600,000-round reference for PBKDF2-HMAC-SHA-256. This is a browser teaching demo, not a production secret store.</p>
      <div class="capacity" role="group" aria-label="Payload capacity usage">
        <div class="capacity-track"><div id="lsb-capacity-fill" class="capacity-fill"></div></div>
        <small id="lsb-capacity-text">Capacity usage updates as you type.</small>
      </div>

      <!-- role="region": without a role this is a generic div, and BOTH aria-label
           and aria-labelledby are PROHIBITED on generic — the browser discards the
           name and axe files it under aria-prohibited-attr in "incomplete", never
           as a violation, so the heading below named this panel for nobody. Both
           this walkthrough and the chi-squared toy are self-contained titled
           sub-exhibits with their own controls, which is what a region is for. -->
      <div class="walkthrough" id="lsb-walk" role="region" aria-labelledby="lsb-walk-heading">
        <h3 id="lsb-walk-heading">Watch one bit hide at a time</h3>
        <p class="walk-intro">
          Before the bulk embed, step through the <em>first payload bits</em> one at a time. Each bit is written into
          the least-significant bit (LSB) of one color channel — the bit worth just 1 out of 0–255, so the channel
          changes by at most 1 and stays visually identical. The other 7 bits never move.
        </p>
        <div class="walk-stage">
          <div class="walk-pixel">
            <span class="walk-pixel-label">Target channel</span>
            <div class="walk-byte" id="lsb-walk-byte" aria-live="polite" role="status"></div>
            <div class="walk-legend" aria-hidden="true">
              <span>bit value:</span>
              <span>128</span><span>64</span><span>32</span><span>16</span><span>8</span><span>4</span><span>2</span><span class="walk-legend-lsb">1 ← LSB</span>
            </div>
          </div>
          <p class="walk-caption" id="lsb-walk-caption" aria-live="polite"></p>
        </div>
        <div class="controls walk-controls" role="toolbar" aria-label="LSB bit-by-bit walkthrough controls">
          <button id="lsb-walk-prev" type="button" class="ghost">◀ Previous bit</button>
          <button id="lsb-walk-next" type="button">Next bit ▶</button>
          <button id="lsb-walk-reset" type="button" class="ghost">Restart walkthrough</button>
        </div>
      </div>

      <div class="controls" role="toolbar" aria-label="LSB embedding controls">
        <button id="lsb-embed" type="button">Embed message</button>
        <button id="lsb-extract" type="button">Extract message</button>
        <button id="lsb-download" type="button">Download stego PNG</button>
        <label class="file-btn control-file">
          <span>Extract from PNG…</span>
          <input id="lsb-extract-file" class="file-input-accessible" type="file" accept="image/png" />
        </label>
        <button id="lsb-reset" type="button" class="ghost">Reset</button>
      </div>
      <div class="stats" id="lsb-stats" aria-live="polite" role="status"></div>
      <div class="walkthrough" id="lsb-survival" role="region" aria-labelledby="lsb-survival-heading">
        <h3 id="lsb-survival-heading">Does the message survive?</h3>
        <p>Embed a message, then run each transformation on a copy of the stego image. The stego image itself is kept unchanged for comparison. Each row reports what was measured on this image in this run: how much the picture changed, how many embedded bits now read back wrongly, and what extraction produced. None of it is a promise about other images or other settings.</p>
        <div class="controls"><button id="lsb-survival-run" type="button">Compare transformations</button></div>
        <div class="table-wrap" id="lsb-survival-wrap" tabindex="0" role="region" aria-label="Carrier survival results" hidden><table id="lsb-survival-table"><caption>Measured on this image, this run</caption><thead><tr><th scope="col">Transformation</th><th scope="col">Image change</th><th scope="col">Embedded bits read wrongly</th><th scope="col">Extraction result</th></tr></thead><tbody></tbody></table></div>
        <p id="lsb-survival-status" role="status" aria-live="polite"></p>
        <p class="residual-note" id="lsb-survival-note">Detecting a message and extracting it are different questions. The chi-squared score in Exhibit 3 measures agreement with a model of equal counts within pairs; it is not a probability that a message can be extracted, and a low score is not evidence that a carrier is safe. Exhibit 4 extracts from DCT coefficients held in memory, which is not a saved-JPEG round trip; this comparison does not test it. With encryption on, a damaged packet header is a carrier failure, while a packet that survives but fails AES-GCM is an authentication failure.</p>
      </div>
      <div class="canvas-grid">
        <div class="figure"><h4>Cover image</h4><canvas id="lsb-cover" width="256" height="256" role="img" aria-label="Cover image before steganographic embedding"></canvas></div>
        <div class="figure"><h4>Stego image</h4><canvas id="lsb-stego" width="256" height="256" role="img" aria-label="Stego image after LSB embedding"></canvas></div>
        <div class="figure"><h4>20× zoom (cover, 10×10 region)</h4><canvas id="lsb-zoom-cover" width="200" height="200" role="img" aria-label="Zoomed pixel view of cover image"></canvas></div>
        <div class="figure"><h4>20× zoom (stego, 10×10 region)</h4><canvas id="lsb-zoom-stego" width="200" height="200" role="img" aria-label="Zoomed pixel view of stego image"></canvas></div>
        <div class="figure"><h4>Histogram before</h4><canvas id="lsb-hist-cover" width="256" height="140" role="img" aria-label="Histogram of pixel values in cover image"></canvas></div>
        <div class="figure"><h4>Histogram after</h4><canvas id="lsb-hist-stego" width="256" height="140" role="img" aria-label="Histogram of pixel values in stego image"></canvas></div>
      </div>
      <div class="callout">
        <strong>Why this matters:</strong> LSB can fool human vision but introduces measurable statistical artifacts.
        Visual similarity is not statistical similarity — watch the PSNR stay high while chi-squared still flags it.
      </div>
    </section>

    <section class="exhibit" id="exhibit-3" aria-labelledby="exhibit-3-heading">
      <h2 id="exhibit-3-heading"><span class="exhibit-step" aria-hidden="true">3</span>Exhibit 3 — Chi-Squared Steganalysis: Detecting LSB</h2>
      <p>
        Westfeld &amp; Pfitzmann (IH 1999) pair-value test over (0,1), (2,3), ..., (254,255). LSB embedding tends to equalize each pair.
        This implementation computes a real chi-squared statistic and reports the
        <strong>upper-tail p-value</strong> = <em>Q</em>(dof/2, χ²/2). Under the reference model, this is the chance of a statistic at least as large as the observed one. Unequal pair counts lower the score. The classroom rule flags a score above 50%. A flag alone cannot tell you whether a message is present.
        The degrees of freedom are counted from the value-pairs this carrier actually populates, minus one — 127 for a
        full 8-bit histogram, fewer for a limited-palette image such as a screenshot or a logo. Empty pairs contribute no
        term to the sum. For example, a plain grayscale ramp can have exactly equal counts in every pair and score 100% with no hidden message. Sparse counts can make the chi-squared approximation unreliable. The single-pair fallback uses one degree of freedom only to keep the display finite.
      </p>
      <div class="toy" id="chi-toy" role="region" aria-labelledby="chi-toy-heading">
        <h3 id="chi-toy-heading">First, the whole idea in one picture</h3>
        <p class="toy-intro">
          Group pixel values into pairs: (0,1), (2,3), (4,5)… In a natural image the two columns of a pair are usually
          <em>unequal</em> — some values are just more common than their neighbour. But flipping the LSB only ever swaps a
          value with its pair-partner, so as more bits are embedded, LSB randomization <strong>shuffles counts within each
          pair toward their shared average</strong>, flattening every pair to equal height. Drag the slider and watch the
          paired bars level off — that equalization is exactly what the chi-squared test measures.
        </p>
        <div class="toy-slider-row">
          <label for="chi-toy-slider">Fraction embedded</label>
          <input id="chi-toy-slider" type="range" min="0" max="100" value="0" step="1" aria-describedby="chi-toy-caption" />
          <span class="toy-readout" id="chi-toy-readout">0%</span>
        </div>
        <div class="figure"><h4>8 value-pairs, LSB randomization equalizing each pair</h4><canvas id="chi-toy-canvas" width="480" height="180" role="img" aria-label="Toy histogram of eight value pairs whose paired bars equalize toward their shared mean as the embedded fraction rises"></canvas></div>
        <p class="toy-caption" id="chi-toy-caption">
          At 0% the pairs are lopsided (natural cover). Slide toward 100% and each (even, odd) pair converges to one flat
          level — the fingerprint the real test below detects across the 128 pairs of an 8-bit channel (127 degrees of
          freedom when the carrier populates them all).
        </p>
      </div>

      <div class="controls" role="toolbar" aria-label="Chi-squared test controls">
        <button id="chi-test-cover" type="button">Test cover image</button>
        <button id="chi-test-stego" type="button">Test stego image</button>
        <button id="chi-run-curve" type="button">Run payload detectability curve</button>
      </div>
      <small class="dep-hint" id="chi-dep-hint" aria-live="polite">Tip: do Exhibit 2 first — “Test stego image” needs a message embedded before it has anything to detect.</small>
      <div class="stats" id="chi-results" aria-live="polite" role="status"></div>
      <div class="figure"><h4 id="chi-plot-caption">Chi-squared distribution</h4><canvas id="chi-plot" width="640" height="220" role="img" aria-label="Chi-squared probability distribution with test statistic marker"></canvas></div>
      <div id="chi-curve" aria-live="polite"></div>
      <div class="callout">
        <strong>Why this matters:</strong> the test does not need the original cover image and runs quickly,
        which is why naive LSB has been considered weak for adversarial use since 1999. Note its blind spot:
        applied to the whole image it only fires reliably near full embedding — partial payloads stay near 0,
        which is exactly why partial and adaptive embedding (and stronger detectors like RS, SPA, and ML) exist.
      </div>
    </section>

    <section class="exhibit" id="exhibit-4" aria-labelledby="exhibit-4-heading">
      <h2 id="exhibit-4-heading"><span class="exhibit-step" aria-hidden="true">4</span>Exhibit 4 — DCT-Domain Steganography (F5-inspired)</h2>
      <p>
        JPEG steganography works in frequency coefficients. This browser demo performs an educational 8×8 DCT workflow on raw image data.
        <strong>Label:</strong> F5-inspired DCT embedding — not full F5 JPEG re-encoding.
      </p>
      <p class="dct-primer">
        <strong>What is a DCT coefficient?</strong> The DCT rewrites each 8×8 block of pixels as a sum of 64 fixed
        wave patterns (from flat, to slow ripples, to fine checkerboards). A coefficient is simply <em>how much of one
        wave pattern this block contains</em>. The top-left coefficient (DC) equals 8 × (mean luminance − 128) in this transform.
        A block at brightness 128 has DC 0, while a block at 129 has DC 8. The other 63 coefficients describe variations within the block.
        This exhibit reads from the coefficients in memory. Re-encoding a JPEG can change them.
        <span class="dct-primer-hint">Choose a frequency or hover a heatmap cell to preview its wave pattern.</span>
      </p>
      <div class="dct-basis" id="dct-basis" role="group" aria-label="DCT basis pattern preview">
        <canvas id="dct-basis-canvas" width="64" height="64" role="img" aria-label="Wave pattern for the selected DCT coefficient"></canvas>
        <label>Horizontal frequency (u)
          <select id="dct-basis-u">${Array.from({ length: 8 }, (_, i) => `<option>${i}</option>`).join("")}</select>
        </label>
        <label>Vertical frequency (v)
          <select id="dct-basis-v">${Array.from({ length: 8 }, (_, i) => `<option>${i}</option>`).join("")}</select>
        </label>
        <span class="dct-basis-text" id="dct-basis-text"></span>
      </div>
      <div class="row">
        <div>
          <label for="dct-message">Secret message for DCT embedding</label>
          <textarea id="dct-message" maxlength="160">Frequency-domain embedding changes AC coefficients by ±1.</textarea>
        </div>
        <div>
          <small>
            Full F5 (Westfeld, IH 2001) embeds in JPEG quantized DCT coefficients with matrix embedding.
            This demo uses non-zero AC coefficient parity in TypeScript for educational visualization.
          </small>
        </div>
      </div>
      <div class="controls" role="toolbar" aria-label="DCT embedding controls">
        <button id="dct-transform" type="button">DCT transform</button>
        <button id="dct-embed" type="button">Embed in DCT</button>
        <button id="dct-inverse" type="button">Inverse DCT</button>
        <button id="dct-extract" type="button">Extract message</button>
      </div>
      <div class="stats" id="dct-stats" aria-live="polite" role="status"></div>
      <div class="canvas-grid">
        <div class="figure"><h3>DCT heatmap before</h3><canvas id="dct-before" width="240" height="240" role="img" aria-label="DCT coefficient heatmap before embedding"></canvas></div>
        <div class="figure"><h3>DCT heatmap after (modified highlighted)</h3><canvas id="dct-after" width="240" height="240" role="img" aria-label="DCT coefficient heatmap after embedding with changes highlighted"></canvas></div>
        <div class="figure"><h3>Spatial image after inverse DCT</h3><canvas id="dct-image" width="256" height="256" role="img" aria-label="Image reconstructed from inverse DCT"></canvas></div>
      </div>
      <div class="callout">
        <strong>Why this matters:</strong> DCT-domain hiding is operationally important because JPEG dominates web imagery.
        Frequency-domain changes behave differently from simple pixel LSB edits.
      </div>
    </section>

    <section class="exhibit" id="exhibit-5" aria-labelledby="exhibit-5-heading">
      <h2 id="exhibit-5-heading"><span class="exhibit-step" aria-hidden="true">5</span>Exhibit 5 — Adaptive Steganography (WOW-inspired)</h2>
      <p>
        Educational simplification inspired by WOW (Holub &amp; Fridrich, WIFS 2012): compute a texture map using Sobel gradients,
        then embed first in low-cost (high-texture) locations and avoid smooth regions.
      </p>
      <div class="row">
        <div>
          <label for="adapt-message">Adaptive payload text</label>
          <textarea id="adapt-message" maxlength="180">Embed in texture, avoid smooth sky and flat regions.</textarea>
        </div>
        <div>
          <small>
            Label: WOW-inspired adaptive embedding — educational simplification. Real WOW/S-UNIWARD uses richer distortion modeling.
          </small>
        </div>
      </div>
      <div class="controls" role="toolbar" aria-label="Adaptive embedding controls">
        <button id="adapt-map" type="button">Compute texture map</button>
        <button id="adapt-embed" type="button">Adaptive embed</button>
        <button id="adapt-seq" type="button">Sequential LSB embed</button>
        <button id="adapt-compare" type="button">Compare chi-squared detectability</button>
      </div>
      <small class="dep-hint" id="adapt-dep-hint" aria-live="polite">Tip: run both “Adaptive embed” and “Sequential LSB embed” before “Compare” — the comparison needs both placements to contrast them.</small>
      <div class="stats" id="adapt-stats" aria-live="polite" role="status"></div>
      <div class="canvas-grid">
        <div class="figure"><h3>Texture cost map — green = textured/busy = cheap to hide in; red = smooth = risky</h3><canvas id="adapt-map-canvas" width="256" height="256" role="img" aria-label="Texture cost map: green marks textured busy regions that are cheap and safe to hide in, red marks smooth regions that are risky; small markers show where adaptive embedding placed its first bits"></canvas><small class="residual-note">Adaptive embeds where the image is busy (green), because a change buried in texture is hard to spot. After you run “Adaptive embed”, the small markers show where its first bits landed — all in the green, textured zones, never the red sky.</small></div>
        <div class="figure"><h3>Adaptive embedding locations</h3><canvas id="adapt-locations" width="256" height="256" role="img" aria-label="Image showing where adaptive embedding placed payload bits"></canvas></div>
        <div class="figure"><h3>Sequential embedding locations</h3><canvas id="seq-locations" width="256" height="256" role="img" aria-label="Image showing where sequential embedding placed payload bits"></canvas></div>
      </div>
      <h3>What a modern detector sees: the noise residual</h3>
      <p class="residual-note">
        Chi-squared reads a whole-image histogram and, at this payload, is blind to <em>where</em> bits landed — so it
        cannot tell these two apart. Modern detectors instead look at the <strong>noise residual</strong>: they high-pass
        filter the image to strip away smooth content and keep only pixel-to-pixel fluctuation, then hunt for embedding
        traces there. On that residual the difference is visual: sequential embedding drops isolated ±1 changes onto the
        smooth sky, where they stand out as bright specks against a flat field; adaptive embedding hides its changes in
        already-noisy texture, where they blend in. This is the intuition behind WOW/S-UNIWARD — no ML model required to
        see it. The grayscale backdrop is the real residual a detector works in; the <strong>amber rings mark the true
        embedding sites</strong>, so you can see sequential's fall on the flat sky (conspicuous) while adaptive's fall in
        the busy ground (camouflaged).
      </p>
      <div class="canvas-grid">
        <div class="figure"><h4>Residual — sequential (specks on smooth sky)</h4><canvas id="residual-seq" width="256" height="256" role="img" aria-label="High-pass noise residual of the sequential stego image, showing isolated embedding changes standing out against smooth regions"></canvas></div>
        <div class="figure"><h4>Residual — adaptive (buried in texture)</h4><canvas id="residual-adapt" width="256" height="256" role="img" aria-label="High-pass noise residual of the adaptive stego image, showing embedding changes blended into textured regions"></canvas></div>
      </div>
      <div class="callout">
        <strong>Why this matters:</strong> adaptive methods reduce detectability compared to naive sequential LSB,
        but modern ML steganalysis still detects many adaptive schemes at low payload rates.
      </div>
    </section>

    <section class="exhibit" id="exhibit-6" aria-labelledby="exhibit-6-heading">
      <h2 id="exhibit-6-heading"><span class="exhibit-step" aria-hidden="true">6</span>Exhibit 6 — Steganography in the Real World</h2>
      <div class="row">
        <div>
          <h3>Case A — Printer Tracking Dots</h3>
          <p>Invisible yellow dot patterns from major printers encode serial/time metadata; publicly documented by EFF (2005).</p>
          <p>Reality Winner (2017) was identified in part through printer dot metadata on leaked NSA material.</p>

          <h3>Case B — Digital Watermarking</h3>
          <p>Image/audio watermarking supports ownership and provenance workflows, including modern authenticity ecosystems such as C2PA.</p>

          <h3>Case C — Network Steganography</h3>
          <p>Covert channels can hide data in packet timing, sizes, or protocol fields (for example VoIP timing-channel techniques).</p>
        </div>
        <div>
          <h3>Case D — Malware C2</h3>
          <p>Some malware families have used media carriers for hidden command channels; defenders rely on behavioral and anomaly analysis.</p>

          <h3>Case E — Steganalysis Practice</h3>
          <p>Operational steganalysis uses statistical and ML pipelines; current research frontier remains adaptive embedding vs deep models.</p>

          <h3>Legal and Ethical Context</h3>
          <p>Steganography is dual-use: privacy-preserving for journalists/activists and potentially abused by adversaries.</p>
        </div>
      </div>
      <nav class="links" aria-label="Real-world follow-up links">
        <a href="https://systemslibrarian.github.io/snow2/" target="_blank" rel="noreferrer">Snow 2 demo <span aria-hidden="true">↗</span></a>
        <a href="https://systemslibrarian.github.io/crypto-lab-shadow-vault/" target="_blank" rel="noreferrer">Shadow Vault demo <span aria-hidden="true">↗</span></a>
        <a href="https://systemslibrarian.github.io/crypto-compare/" target="_blank" rel="noreferrer">Crypto Compare reference <span aria-hidden="true">↗</span></a>
      </nav>
    </section>

    <section class="challenge-host" id="challenge-host" aria-label="Challenge panel"></section>
  </main>
`;

const challengeHost = document.getElementById("challenge-host");
if (challengeHost) mountStegoChallenge(challengeHost);
trackExhibitStrip();

const challengeHashes = new Set(["#challenge", "#student-adversary", "#attack-challenge"]);
function activateChallengeHash(): void {
  const sharedProgram = location.hash.startsWith("#share=");
  if (!sharedProgram && !challengeHashes.has(location.hash)) return;
  if (!sharedProgram && location.hash !== "#challenge") history.replaceState(null, "", "#challenge");
  requestAnimationFrame(() => document.getElementById("challenge")?.scrollIntoView({ block: "start" }));
}
window.addEventListener("hashchange", activateChallengeHash);
activateChallengeHash();

// --- Canvas / drawing helpers (DOM-specific; pure logic lives in src/lib) ---

function getCtx(id: string): CanvasRenderingContext2D {
  const canvas = document.getElementById(id) as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error(`Canvas not found: ${id}`);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(`2D context unavailable: ${id}`);
  }
  return ctx;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "currentColor";
}

function drawImageData(ctx: CanvasRenderingContext2D, image: ImageData): void {
  ctx.putImageData(image, 0, 0);
}

function drawZoom(source: ImageData, targetCanvasId: string, startX: number, startY: number): void {
  const targetCtx = getCtx(targetCanvasId);
  const size = 10;
  const temp = document.createElement("canvas");
  temp.width = size;
  temp.height = size;
  const tempCtx = temp.getContext("2d");
  if (!tempCtx) {
    return;
  }

  const region = new ImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const srcX = Math.min(source.width - 1, startX + x);
      const srcY = Math.min(source.height - 1, startY + y);
      const srcI = (srcY * source.width + srcX) * 4;
      const dstI = (y * size + x) * 4;
      region.data[dstI] = source.data[srcI];
      region.data[dstI + 1] = source.data[srcI + 1];
      region.data[dstI + 2] = source.data[srcI + 2];
      region.data[dstI + 3] = 255;
    }
  }

  tempCtx.putImageData(region, 0, 0);
  targetCtx.clearRect(0, 0, 200, 200);
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(temp, 0, 0, 200, 200);
}

function drawHistogram(hist: number[], canvasId: string): void {
  const ctx = getCtx(canvasId);
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  const max = Math.max(...hist, 1);
  ctx.fillStyle = cssVar("--accent-2");
  for (let i = 0; i < 256; i += 1) {
    const x = (i / 256) * w;
    const barH = (hist[i] / max) * (h - 8);
    ctx.fillRect(x, h - barH, Math.max(1, w / 256), barH);
  }
}

function drawChiPlot(canvasId: string, chi2: number, dof: number): void {
  const ctx = getCtx(canvasId);
  // The curve is drawn for the dof actually used, so the caption has to say the same
  // number rather than a fixed 127 the statistic may not have been computed against.
  const caption = document.getElementById("chi-plot-caption");
  if (caption) {
    caption.textContent = `Chi-squared distribution (dof = ${dof})`;
  }
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const maxX = dof * 2.5;
  const step = maxX / w;
  const pdf = (x: number): number => {
    if (x <= 0) {
      return 0;
    }
    const k = dof / 2;
    const log = (k - 1) * Math.log(x) - x / 2 - k * Math.log(2) - gammlnLocal(k);
    return Math.exp(log);
  };

  let peak = 0;
  for (let x = 0.001; x <= maxX; x += step) {
    peak = Math.max(peak, pdf(x));
  }

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = cssVar("--accent-2");
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let px = 0; px < w; px += 1) {
    const x = px * step;
    const y = h - (pdf(x) / peak) * (h - 20) - 10;
    if (px === 0) {
      ctx.moveTo(px, y);
    } else {
      ctx.lineTo(px, y);
    }
  }
  ctx.stroke();

  const markerX = Math.max(0, Math.min(w - 1, (chi2 / maxX) * w));
  ctx.strokeStyle = cssVar("--danger");
  ctx.beginPath();
  ctx.moveTo(markerX, 8);
  ctx.lineTo(markerX, h - 8);
  ctx.stroke();
}

// Local copy of the log-gamma used only for plotting the chi-squared PDF curve.
function gammlnLocal(xx: number): number {
  const cof = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -0.000005395239384953
  ];
  let x = xx - 1;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < cof.length; j += 1) {
    x += 1;
    ser += cof[j] / x;
  }
  return -tmp + Math.log(2.5066282746310005 * ser);
}

function drawDctHeatmap(canvasId: string, coeff: number[][], modified: Set<string>, blockIndex: number): void {
  const ctx = getCtx(canvasId);
  const w = ctx.canvas.width;
  const cell = Math.floor(w / 8);
  let maxAbs = 1;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      maxAbs = Math.max(maxAbs, Math.abs(coeff[y][x]));
    }
  }

  ctx.clearRect(0, 0, w, w);
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const m = Math.abs(coeff[y][x]) / maxAbs;
      const light = Math.round(25 + m * 70);
      ctx.fillStyle = `hsl(200 70% ${light}%)`;
      ctx.fillRect(x * cell, y * cell, cell, cell);
      const key = `${blockIndex}:${x}:${y}`;
      ctx.strokeStyle = modified.has(key) ? cssVar("--danger") : cssVar("--border");
      ctx.strokeRect(x * cell, y * cell, cell, cell);
    }
  }
}

function drawCostMap(gradient: Float64Array, image: ImageData, canvasId: string): void {
  const ctx = getCtx(canvasId);
  const w = image.width;
  const h = image.height;
  const out = new ImageData(w, h);
  let max = 1;
  for (const g of gradient) {
    if (g > max) {
      max = g;
    }
  }

  for (let i = 0; i < gradient.length; i += 1) {
    const t = gradient[i] / max;
    const red = clamp255((1 - t) * 230);
    const green = clamp255(t * 220);
    const baseIdx = i * 4;
    out.data[baseIdx] = red;
    out.data[baseIdx + 1] = green;
    out.data[baseIdx + 2] = 70;
    out.data[baseIdx + 3] = 220;
  }

  ctx.putImageData(out, 0, 0);
}

/** Redraw the cost map and ring the first embedded bits so the learner sees they land in green. */
function markFirstBitsOnCostMap(changed: Uint32Array): void {
  drawCostMap(adaptiveGradient, coverImage, "adapt-map-canvas");
  const ctx = getCtx("adapt-map-canvas");
  const count = Math.min(24, changed.length);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < count; i += 1) {
    const p = changed[i];
    const x = p % coverImage.width;
    const y = Math.floor(p / coverImage.width);
    ctx.beginPath();
    ctx.arc(x + 0.5, y + 0.5, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawLocations(base: ImageData, changed: Uint32Array, canvasId: string): void {
  const ctx = getCtx(canvasId);
  ctx.putImageData(base, 0, 0);
  ctx.fillStyle = cssVar("--danger");
  for (let i = 0; i < changed.length; i += 1) {
    const p = changed[i];
    const x = p % base.width;
    const y = Math.floor(p / base.width);
    ctx.fillRect(x, y, 1, 1);
  }
}

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * High-pass noise residual: luma minus a 3×3 box-blur, amplified and shown as a
 * grayscale map (mid-gray = zero residual). This is the honest first move of a modern
 * steganalyzer — strip smooth content, keep fluctuation. On the residual, smooth regions
 * are flat (mid-gray) so isolated ±1 embedding changes there pop out; textured regions are
 * already busy so changes there blend in. Computed from the real stego pixels, not faked.
 *
 * We take the residual of the BLUE channel — the channel this exhibit actually embeds into
 * (see embedByOrder) — so the ±1 LSB edits are the signal, not washed out by luma weighting.
 *
 * `changed` (optional) are the true embedding sites; we ring them on the residual backdrop so
 * the learner sees WHERE the changes fell: on the flat sky (conspicuous) vs the busy ground
 * (camouflaged). The backdrop is the real detector view; the rings are the real change sites —
 * nothing is faked, we just make the honest contrast legible at a payload this small.
 */
function drawResidual(image: ImageData, canvasId: string, gain: number, changed?: Uint32Array): void {
  const ctx = getCtx(canvasId);
  const w = image.width;
  const h = image.height;
  const luma = new Float64Array(w * h);
  const d = image.data;
  for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
    luma[p] = d[i + 2]; // blue channel — where this exhibit embeds
  }
  const out = new ImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      let n = 0;
      for (let j = -1; j <= 1; j += 1) {
        for (let i = -1; i <= 1; i += 1) {
          const yy = y + j;
          const xx = x + i;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) {
            continue;
          }
          sum += luma[yy * w + xx];
          n += 1;
        }
      }
      const blur = sum / n;
      const residual = (luma[y * w + x] - blur) * gain;
      const v = clamp255(128 + residual);
      const idx = (y * w + x) * 4;
      out.data[idx] = v;
      out.data[idx + 1] = v;
      out.data[idx + 2] = v;
      out.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);

  if (changed && changed.length > 0) {
    // Ring the true change sites. Amber reads on both flat-gray and busy backdrops.
    ctx.strokeStyle = cssVar("--accent");
    ctx.lineWidth = 1;
    const count = Math.min(changed.length, 4000);
    for (let i = 0; i < count; i += 1) {
      const p = changed[i];
      const x = p % w;
      const y = Math.floor(p / w);
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.5, 2.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// --- Cover image state, shared by every exhibit ---

let coverImage = createSampleImageData(CANVAS_SIZE, CANVAS_SIZE, SAMPLE_SEED);
let lsbStegoImage = cloneImageData(coverImage);
let dctState: DctState = computeDctBlocks(coverImage);
let dctStegoImage = cloneImageData(coverImage);
let adaptiveGradient = sobelGradient(coverImage);
let adaptiveStego = cloneImageData(coverImage);
let sequentialStego = cloneImageData(coverImage);
let adaptiveChanged: Uint32Array = new Uint32Array(0);
let sequentialChanged: Uint32Array = new Uint32Array(0);

let lsbHasEmbedded = false;
/** What the LSB exhibit last embedded, kept so the survival comparison can measure against it. */
let lsbEmbedded: { bits: number[]; message: string; passphrase?: string } | null = null;
let dctHasEmbedded = false;
let adaptHasEmbedded = false;
let seqHasEmbedded = false;

const lsbCoverCtx = getCtx("lsb-cover");
const lsbStegoCtx = getCtx("lsb-stego");
const dctImageCtx = getCtx("dct-image");

const lsbStats = document.getElementById("lsb-stats") as HTMLDivElement;
const chiResults = document.getElementById("chi-results") as HTMLDivElement;
const chiCurve = document.getElementById("chi-curve") as HTMLDivElement;
const dctStats = document.getElementById("dct-stats") as HTMLDivElement;
const adaptStats = document.getElementById("adapt-stats") as HTMLDivElement;
const coverSourceName = document.getElementById("cover-source-name") as HTMLSpanElement;
const capacityFill = document.getElementById("lsb-capacity-fill") as HTMLDivElement;
const capacityText = document.getElementById("lsb-capacity-text") as HTMLElement;

const lsbMessageEl = document.getElementById("lsb-message") as HTMLTextAreaElement;
const lsbEncryptEl = document.getElementById("lsb-encrypt") as HTMLInputElement;
const lsbPassphraseEl = document.getElementById("lsb-passphrase") as HTMLInputElement;

const chiDepHint = document.getElementById("chi-dep-hint") as HTMLElement;
const adaptDepHint = document.getElementById("adapt-dep-hint") as HTMLElement;

/** Update the inline sequencing hints as data dependencies are satisfied. */
function refreshDepHints(): void {
  chiDepHint.hidden = lsbHasEmbedded;
  adaptDepHint.hidden = adaptHasEmbedded && seqHasEmbedded;
}

function redrawAll(): void {
  drawImageData(lsbCoverCtx, coverImage);
  drawImageData(lsbStegoCtx, lsbStegoImage);
  drawZoom(coverImage, "lsb-zoom-cover", 80, 80);
  drawZoom(lsbStegoImage, "lsb-zoom-stego", 80, 80);
  drawHistogram(computeHistogram(coverImage), "lsb-hist-cover");
  drawHistogram(computeHistogram(lsbStegoImage), "lsb-hist-stego");
  drawImageData(dctImageCtx, dctStegoImage);
  drawCostMap(adaptiveGradient, coverImage, "adapt-map-canvas");
  drawLocations(coverImage, new Uint32Array(0), "adapt-locations");
  drawLocations(coverImage, new Uint32Array(0), "seq-locations");
  drawResidual(coverImage, "residual-seq", RESIDUAL_GAIN);
  drawResidual(coverImage, "residual-adapt", RESIDUAL_GAIN);
  drawChiPlot("chi-plot", 127, 127);
}

/** Reset every exhibit's derived state to a fresh cover image. */
function setCoverImage(image: ImageData, sourceLabel: string): void {
  coverImage = image;
  lsbStegoImage = cloneImageData(coverImage);
  dctState = computeDctBlocks(coverImage);
  dctStegoImage = cloneImageData(coverImage);
  adaptiveGradient = sobelGradient(coverImage);
  adaptiveStego = cloneImageData(coverImage);
  sequentialStego = cloneImageData(coverImage);
  lsbHasEmbedded = false;
  lsbEmbedded = null;
  dctHasEmbedded = false;
  adaptHasEmbedded = false;
  seqHasEmbedded = false;

  coverSourceName.textContent = `${sourceLabel} · ${coverImage.width}×${coverImage.height}`;
  redrawAll();
  getCtx("dct-before").clearRect(0, 0, 240, 240);
  getCtx("dct-after").clearRect(0, 0, 240, 240);
  lsbStats.textContent = "";
  chiResults.textContent = "";
  chiCurve.textContent = "";
  dctStats.textContent = "";
  adaptStats.textContent = "";
  updateCapacityMeter();
  resetWalk();
  refreshDepHints();
}

/** Scale + center-crop an arbitrary image to a square cover of the given size. */
async function fileToCoverImage(file: File, size: number): Promise<ImageData> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not get a 2D context for image import.");
  }
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const drawW = bitmap.width * scale;
  const drawH = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size);
}

/** Decode a PNG to ImageData at its natural size, preserving exact pixels for extraction. */
async function fileToExactImage(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file);
  // close() releases the bitmap AND zeroes its width/height, so the dimensions
  // have to be read before it. Reading bitmap.width after the close made the
  // getImageData call below a 0x0 read, which throws — and the caller's catch
  // turned every upload into "Could not read that PNG", so the whole
  // download-then-re-upload extraction path was dead.
  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not get a 2D context for image import.");
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, width, height);
}

// --- Initial render ---

redrawAll();

// --- Capacity meter ---

function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

function updateCapacityMeter(): void {
  const message = lsbMessageEl.value;
  const encrypt = lsbEncryptEl.checked;
  const payloadBytes = encrypt ? AES_OVERHEAD_BYTES + utf8Length(message) : utf8Length(message);
  const neededBits = lsbPacketBytes(payloadBytes) * 8;
  const capacity = lsbCapacityBits(coverImage);
  const ratio = capacity > 0 ? neededBits / capacity : 1;
  const pct = Math.min(100, ratio * 100);
  capacityFill.style.width = `${pct}%`;
  capacityFill.classList.toggle("over", neededBits > capacity);
  const overBudget = neededBits > capacity;
  capacityText.innerHTML = overBudget
    ? `<span class="status-warn">Payload needs ${neededBits.toLocaleString()} bits but only ${capacity.toLocaleString()} are available.</span>`
    : `Payload ${neededBits.toLocaleString()} bits of ${capacity.toLocaleString()} available (${pct.toFixed(2)}%)${
        encrypt ? " · includes AES salt/IV/tag overhead" : ""
      }.`;
}

lsbMessageEl.addEventListener("input", updateCapacityMeter);
lsbEncryptEl.addEventListener("change", updateCapacityMeter);
updateCapacityMeter();

// --- Async busy-state helper ---

async function withBusy<T>(button: HTMLButtonElement, busyLabel: string, fn: () => Promise<T> | T): Promise<T> {
  const original = button.textContent;
  button.disabled = true;
  button.dataset.busy = "true";
  button.textContent = busyLabel;
  try {
    return await fn();
  } finally {
    button.disabled = false;
    delete button.dataset.busy;
    button.textContent = original;
  }
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Render a recovered message with a copy-to-clipboard affordance. */
function renderRecovered(target: HTMLElement, message: string, suffix: string): void {
  target.innerHTML = `Recovered: <strong>${escapeHtml(message)}</strong> <button type="button" class="copy-btn" data-copy="${escapeHtml(
    message
  )}">Copy</button><br/>${suffix}`;
  const btn = target.querySelector(".copy-btn") as HTMLButtonElement | null;
  if (btn) {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(message);
        btn.textContent = "Copied ✓";
        window.setTimeout(() => {
          btn.textContent = "Copy";
        }, 1500);
      } catch {
        btn.textContent = "Copy failed";
      }
    });
  }
}

type ParsedLsb = { mode: number; payload: Uint8Array };

/** Safely read an LSB packet out of an image, guarding against non-stego carriers. */
function readLsbPacket(image: ImageData): ParsedLsb | { error: string } {
  const capacity = lsbCapacityBits(image);
  const headerBits = extractBitsSpatial(image, 32);
  const packetLen = bytesToU32(bitsToBytes(headerBits), 0);
  if (packetLen <= 0 || (packetLen + 4) * 8 > capacity) {
    return { error: "No valid hidden packet found in this image." };
  }
  const totalBits = (packetLen + 4) * 8;
  const bits = extractBitsSpatial(image, totalBits);
  const packet = bitsToBytes(bits);
  const body = parsePacketBytes(packet);
  const parsed = parseLsbBody(body);
  if (parsed.payload.length + 5 > body.length) {
    return { error: "Hidden packet is malformed or truncated." };
  }
  return parsed;
}

async function decodeLsbPacket(parsed: ParsedLsb): Promise<{ packet: LsbPacket } | { error: string }> {
  if (parsed.mode === LSB_MODE_AES_GCM_LEGACY || parsed.mode === LSB_MODE_AES_GCM_PBKDF2_600K) {
    const passphrase = lsbPassphraseEl.value;
    if (!passphrase) {
      return { error: parsed.mode === LSB_MODE_AES_GCM_LEGACY
        ? "Legacy encrypted payload (120,000 PBKDF2 iterations): enter the passphrase to decrypt."
        : "Encrypted payload found: enter the passphrase to decrypt." };
    }
    try {
      const message = await decryptAesGcm(parsed.payload, passphrase, parsed.mode);
      return { packet: { mode: "encrypted", message, passphraseUsed: true, legacyKdf: parsed.mode === LSB_MODE_AES_GCM_LEGACY } };
    } catch {
      return { error: "Decryption failed. Check the passphrase." };
    }
  }
  if (parsed.mode !== LSB_MODE_PLAIN) {
    return { error: "Unsupported hidden packet mode." };
  }
  return { packet: { mode: "plain", message: payloadDecoder.decode(parsed.payload), passphraseUsed: false, legacyKdf: false } };
}

function recoveredModeDescription(packet: LsbPacket, label = "Mode"): string {
  const mode = `${label}: ${packet.mode}${packet.passphraseUsed ? " (passphrase used)" : ""}`;
  return packet.legacyKdf
    ? `${mode}. <span class="status-warn">Legacy encryption used 120,000 PBKDF2 iterations; re-embed with a strong passphrase to use the newer 600,000-round mode.</span>`
    : mode;
}

// --- Beginner front-section ---
// Mounted before the exhibit wiring below: it is the first thing on the page,
// and it shares their embed, extract and detector rather than copying them.
mountFirstLook();

// --- Cover source controls ---

(document.getElementById("cover-sample") as HTMLButtonElement).addEventListener("click", () => {
  setCoverImage(createSampleImageData(CANVAS_SIZE, CANVAS_SIZE, SAMPLE_SEED), "Sample landscape");
});

(document.getElementById("cover-upload") as HTMLInputElement).addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    return;
  }
  try {
    const image = await fileToCoverImage(file, CANVAS_SIZE);
    setCoverImage(image, `Uploaded: ${file.name}`);
  } catch {
    coverSourceName.innerHTML = `<span class="status-warn">Could not load that image. Try a PNG or JPEG.</span>`;
  } finally {
    input.value = "";
  }
});

// --- LSB exhibit ---

const lsbEmbedBtn = document.getElementById("lsb-embed") as HTMLButtonElement;
lsbEmbedBtn.addEventListener("click", async () => {
  const message = lsbMessageEl.value;
  const encrypt = lsbEncryptEl.checked;
  const passphrase = lsbPassphraseEl.value;

  if (!message) {
    lsbStats.innerHTML = `<span class="status-warn">Provide a message first.</span>`;
    return;
  }

  if (encrypt && !passphrase) {
    lsbStats.innerHTML = `<span class="status-warn">Encryption selected: passphrase is required.</span>`;
    return;
  }

  await withBusy(lsbEmbedBtn, "Embedding…", async () => {
    const plainBytes = new TextEncoder().encode(message);
    const payload = encrypt ? await encryptAesGcm(message, passphrase) : plainBytes;
    const body = makeLsbBody(encrypt ? LSB_MODE_AES_GCM_PBKDF2_600K : LSB_MODE_PLAIN, payload);
    const packet = buildPacketBytes(body);
    const bits = bytesToBits(packet);
    const capacity = lsbCapacityBits(coverImage);

    if (bits.length > capacity) {
      lsbStats.innerHTML = `<span class="status-warn">Payload too large: ${bits.length} bits required, ${capacity} bits available.</span>`;
      return;
    }

    const result = embedBitsSpatial(coverImage, bits);
    lsbStegoImage = result.stego;
    lsbHasEmbedded = true;
    lsbEmbedded = { bits, message, passphrase: encrypt ? passphrase : undefined };
    refreshDepHints();
    drawImageData(lsbStegoCtx, lsbStegoImage);
    drawZoom(lsbStegoImage, "lsb-zoom-stego", 80, 80);
    drawHistogram(computeHistogram(lsbStegoImage), "lsb-hist-stego");

    const metrics = distortion(coverImage, lsbStegoImage);
    const psnrText = metrics.psnr === Infinity ? "∞ (identical)" : `${metrics.psnr.toFixed(2)} dB`;
    const info = result.firstChange
      ? `Pixel (${result.firstChange.x}, ${result.firstChange.y}) channel before ${result.firstChange.valueBefore} (LSB ${result.firstChange.valueBefore & 1}), after ${result.firstChange.valueAfter} (LSB ${result.firstChange.valueAfter & 1}), payload bit ${result.firstChange.bit}.`
      : "No first-change sample available (all initial bits matched existing LSBs).";

    lsbStats.innerHTML = `
      <div>Payload: ${plainBytes.length} bytes plaintext, ${payload.length} bytes stored. Capacity: ${(capacity / 8).toFixed(0)} bytes.</div>
      <div>Mode: ${encrypt ? "AES-256-GCM then steganography (PBKDF2-HMAC-SHA-256, 600,000 iterations)" : "Plaintext steganography"}.</div>
      <div>Fidelity: PSNR ${psnrText}, max channel change ${metrics.maxDelta}, ${metrics.changedChannels.toLocaleString()} channels modified.</div>
      <div>${info}</div>
    `;
  });
});

const lsbExtractBtn = document.getElementById("lsb-extract") as HTMLButtonElement;
lsbExtractBtn.addEventListener("click", async () => {
  if (!lsbHasEmbedded) {
    lsbStats.innerHTML = `<span class="status-warn">No message embedded yet. Embed a message first.</span>`;
    return;
  }
  await withBusy(lsbExtractBtn, "Extracting…", async () => {
    const parsed = readLsbPacket(lsbStegoImage);
    if ("error" in parsed) {
      lsbStats.innerHTML = `<span class="status-warn">${parsed.error}</span>`;
      return;
    }
    const decoded = await decodeLsbPacket(parsed);
    if ("error" in decoded) {
      lsbStats.innerHTML = `<span class="status-warn">${decoded.error}</span>`;
      return;
    }
    const { packet } = decoded;
    renderRecovered(lsbStats, packet.message, recoveredModeDescription(packet));
  });
});

(document.getElementById("lsb-download") as HTMLButtonElement).addEventListener("click", () => {
  const c = document.createElement("canvas");
  c.width = lsbStegoImage.width;
  c.height = lsbStegoImage.height;
  const ctx = c.getContext("2d");
  if (!ctx) {
    return;
  }
  ctx.putImageData(lsbStegoImage, 0, 0);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = "stego-lsb.png";
  a.click();
});

const lsbExtractFileEl = document.getElementById("lsb-extract-file") as HTMLInputElement;
lsbExtractFileEl.addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    return;
  }
  try {
    const image = await fileToExactImage(file);
    const parsed = readLsbPacket(image);
    if ("error" in parsed) {
      lsbStats.innerHTML = `<span class="status-warn">No valid hidden packet was found in this image. The packet header may be absent or damaged; lossy re-encoding is one possible cause.</span>`;
      return;
    }
    const decoded = await decodeLsbPacket(parsed);
    if ("error" in decoded) {
      lsbStats.innerHTML = `<span class="status-warn">${decoded.error}</span>`;
      return;
    }
    renderRecovered(
      lsbStats,
      decoded.packet.message,
      `Extracted from uploaded PNG (${image.width}×${image.height}) · ${recoveredModeDescription(decoded.packet, "mode")}`
    );
  } catch {
    lsbStats.innerHTML = `<span class="status-warn">Could not read that PNG.</span>`;
  } finally {
    input.value = "";
  }
});

// --- Carrier survival comparison (Exhibit 2) ---

/** Encode the image with the browser's own encoder and decode it again, as saving and reopening would. */
async function canvasRoundTrip(image: ImageData, type: "image/png" | "image/jpeg", quality?: number): Promise<ImageData> {
  const src = document.createElement("canvas");
  src.width = image.width;
  src.height = image.height;
  src.getContext("2d")!.putImageData(image, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => src.toBlob(b => (b ? resolve(b) : reject(new Error("Encoding failed."))), type, quality));
  const bitmap = await createImageBitmap(blob);
  const dst = document.createElement("canvas");
  dst.width = bitmap.width;
  dst.height = bitmap.height;
  const ctx = dst.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, dst.width, dst.height);
}

/** Flip the least significant bit of one embedded slot (red, green, blue order; alpha skipped). */
function flipEmbeddedBit(image: ImageData, slot: number): ImageData {
  const out = cloneImageData(image);
  out.data[Math.floor(slot / 3) * 4 + (slot % 3)] ^= 1;
  return out;
}

function survivalTransforms(bitCount: number): Transform[] {
  return [
    { name: "Exact PNG reload", apply: img => canvasRoundTrip(img, "image/png") },
    { name: "JPEG, quality 0.95", apply: img => canvasRoundTrip(img, "image/jpeg", 0.95) },
    { name: "JPEG, quality 0.75", apply: img => canvasRoundTrip(img, "image/jpeg", 0.75) },
    { name: "JPEG, quality 0.50", apply: img => canvasRoundTrip(img, "image/jpeg", 0.5) },
    { name: "Resize to 90% (bilinear)", apply: img => scaleBilinear(img, 0.9) },
    { name: "Crop 4 pixels from the left", apply: img => cropLeft(img, 4) },
    { name: "Noise: ±1 on 1% of colour channels", apply: img => perturb(img, 0.01, 7) },
    { name: "One bit flipped in the packet header", apply: img => flipEmbeddedBit(img, 2) },
    { name: "One bit flipped in the message body", apply: img => flipEmbeddedBit(img, bitCount - 20) }
  ];
}

const SURVIVAL_LABELS: Record<SurvivalRow["outcome"], string> = {
  "recovered": "Recovered",
  "carrier failure": "Carrier failure",
  "authentication failure": "Authentication failure",
  "message altered": "Message altered"
};

function renderSurvivalRow(row: SurvivalRow): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const th = document.createElement("th");
  th.scope = "row";
  th.textContent = row.name;
  const change = row.psnr === null ? `Size changed: ${row.sizeNote}` : row.psnr === Infinity ? "Identical (PSNR ∞)" : `PSNR ${row.psnr.toFixed(1)} dB`;
  const bits = `${row.bitErrors} of ${row.comparedBits} (${((100 * row.bitErrors) / row.comparedBits).toFixed(1)}%)`;
  const tdChange = document.createElement("td");
  tdChange.textContent = change;
  const tdBits = document.createElement("td");
  tdBits.textContent = bits;
  const tdResult = document.createElement("td");
  const label = document.createElement("strong");
  label.textContent = SURVIVAL_LABELS[row.outcome];
  const detail = document.createElement("span");
  detail.textContent = row.detail;
  tdResult.append(label, document.createElement("br"), detail);
  tr.append(th, tdChange, tdBits, tdResult);
  return tr;
}

const lsbSurvivalBtn = document.getElementById("lsb-survival-run") as HTMLButtonElement;
const lsbSurvivalBody = (document.getElementById("lsb-survival-table") as HTMLTableElement).tBodies[0];
const lsbSurvivalStatus = document.getElementById("lsb-survival-status") as HTMLParagraphElement;
const lsbSurvivalWrap = document.getElementById("lsb-survival-wrap") as HTMLDivElement;
lsbSurvivalBtn.addEventListener("click", async () => {
  if (!lsbEmbedded) {
    lsbSurvivalBody.replaceChildren();
    lsbSurvivalWrap.hidden = true;
    lsbSurvivalStatus.textContent = "Embed a message first; the comparison measures what happens to that message.";
    return;
  }
  const embedded = lsbEmbedded;
  await withBusy(lsbSurvivalBtn, "Comparing…", async () => {
    const rows = await compareTransforms(lsbStegoImage, embedded.bits, embedded.message, embedded.passphrase, survivalTransforms(embedded.bits.length));
    lsbSurvivalBody.replaceChildren(...rows.map(renderSurvivalRow));
    lsbSurvivalWrap.hidden = false;
    lsbSurvivalStatus.textContent = `Measured just now on this ${lsbStegoImage.width}×${lsbStegoImage.height} image${embedded.passphrase ? " with encryption on" : ""}. Change the cover, message or settings and run it again to compare.`;
  });
});

(document.getElementById("lsb-reset") as HTMLButtonElement).addEventListener("click", () => {
  lsbStegoImage = cloneImageData(coverImage);
  lsbHasEmbedded = false;
  lsbEmbedded = null;
  refreshDepHints();
  drawImageData(lsbStegoCtx, lsbStegoImage);
  drawZoom(lsbStegoImage, "lsb-zoom-stego", 80, 80);
  drawHistogram(computeHistogram(lsbStegoImage), "lsb-hist-stego");
  lsbStats.innerHTML = "Stego image reset to the current cover.";
});

// --- LSB bit-by-bit walkthrough ---
//
// Shows how the FIRST few payload bits are hidden, one at a time, using the exact
// same spatial LSB rule the bulk embed uses: bit k is written to the LSB of channel
// k, walking R,G,B across pixels (alpha skipped). We derive the real packet bits from
// the current message so the walkthrough is honest, not scripted output. Encryption
// changes only WHICH bytes get hidden, never how each bit hides, so the walkthrough
// always visualizes the plaintext packet and says so.

const WALK_STEPS = 10; // first 10 payload bits — enough to cross from R into G/B channels
const CHANNEL_NAMES = ["red", "green", "blue"] as const;
const walkByteEl = document.getElementById("lsb-walk-byte") as HTMLDivElement;
const walkCaptionEl = document.getElementById("lsb-walk-caption") as HTMLElement;
let walkStep = 0;

/** Real packet bits for the current message (plaintext packet — the mechanism is byte-agnostic). */
function walkBits(): number[] {
  const message = lsbMessageEl.value || " ";
  const body = makeLsbBody(0, new TextEncoder().encode(message));
  const packet = buildPacketBytes(body);
  return bytesToBits(packet);
}

/** Map linear bit index -> {pixel, channel} under the R,G,B (alpha-skipped) embed order. */
function bitSite(bitIndex: number): { pixel: number; channel: number } {
  return { pixel: Math.floor(bitIndex / 3), channel: bitIndex % 3 };
}

function channelValueAt(image: ImageData, pixel: number, channel: number): number {
  return image.data[pixel * 4 + channel];
}

function toBinary8(v: number): number[] {
  const out: number[] = [];
  for (let b = 7; b >= 0; b -= 1) {
    out.push((v >> b) & 1);
  }
  return out;
}

function renderWalk(): void {
  const bits = walkBits();
  const clampedStep = Math.min(walkStep, bits.length - 1);
  const site = bitSite(clampedStep);
  const before = channelValueAt(coverImage, site.pixel, site.channel);
  const msgBit = bits[clampedStep];
  const after = (before & 0xfe) | msgBit;
  const changed = before !== after;
  const beforeBinary = toBinary8(before);
  const afterBinary = toBinary8(after);
  const x = site.pixel % coverImage.width;
  const y = Math.floor(site.pixel / coverImage.width);

  // Render the 8 bit-cells; the LSB (index 7) is highlighted and flips to the message bit.
  const cells = beforeBinary
    .map((b, i) => {
      const isLsb = i === 7;
      const shownBit = isLsb ? afterBinary[7] : b;
      const flipped = isLsb && changed;
      const cls = ["walk-bit", isLsb ? "walk-bit-lsb" : "", flipped ? "walk-bit-flip" : ""].filter(Boolean).join(" ");
      return `<span class="${cls}" aria-hidden="true">${shownBit}</span>`;
    })
    .join("");

  walkByteEl.innerHTML =
    `<span class="walk-channel walk-channel-${site.channel}">${CHANNEL_NAMES[site.channel].toUpperCase()}</span>` +
    `<span class="walk-cells">${cells}</span>` +
    `<span class="walk-value">= ${after}</span>`;

  const changeText = changed
    ? `its LSB flips <strong>${beforeBinary[7]} → ${afterBinary[7]}</strong>, so the value goes <strong>${before} → ${after}</strong> (a change of 1).`
    : `its LSB is already <strong>${msgBit}</strong>, so the value stays <strong>${before}</strong> — no change needed.`;

  // Which packet byte this payload bit came from. `clampedStep` counts BITS, so
  // the byte is step/8 (+1 to make it 1-based); printing the bit index as a byte
  // position claimed bit 10 lived in byte 10, and asserted every one of the first
  // ten bits was in the 4-byte length header, which stops being true at byte 5.
  const packetByte = Math.floor(clampedStep / 8) + 1;
  const bitInByte = (clampedStep % 8) + 1;
  const bytePart =
    packetByte <= 4
      ? ", part of the 4-byte length header the demo writes before your text"
      : packetByte === 5
        ? ", the mode byte that records whether the payload was encrypted"
        : packetByte <= 9
          ? ", part of the 4-byte payload-length field"
          : " of your message text itself";

  walkCaptionEl.innerHTML =
    `<strong>Bit ${clampedStep + 1} of ${bits.length}</strong> — message bit <strong>${msgBit}</strong> → ` +
    `${CHANNEL_NAMES[site.channel]} channel of pixel (${x}, ${y}). ` +
    `Reading the byte in binary, ${changeText} ` +
    `<span class="walk-note">That is bit ${bitInByte} of packet byte ${packetByte}${bytePart}.</span>`;

  (document.getElementById("lsb-walk-prev") as HTMLButtonElement).disabled = clampedStep <= 0;
  (document.getElementById("lsb-walk-next") as HTMLButtonElement).disabled = clampedStep >= Math.min(WALK_STEPS, bits.length) - 1;
}

(document.getElementById("lsb-walk-next") as HTMLButtonElement).addEventListener("click", () => {
  walkStep = Math.min(walkStep + 1, WALK_STEPS - 1);
  renderWalk();
});
(document.getElementById("lsb-walk-prev") as HTMLButtonElement).addEventListener("click", () => {
  walkStep = Math.max(walkStep - 1, 0);
  renderWalk();
});
function resetWalk(): void {
  walkStep = 0;
  renderWalk();
}
(document.getElementById("lsb-walk-reset") as HTMLButtonElement).addEventListener("click", resetWalk);
lsbMessageEl.addEventListener("input", resetWalk);
renderWalk();

// --- Chi-squared toy histogram ---
//
// A hand-built 8-pair histogram that models the SAME statistic the real test uses.
// LSB embedding randomizes the least-significant bit of a fraction f of samples;
// randomizing swaps a value only with its pair-partner, so each pair (a,b) relaxes
// toward its mean: a' = a(1 - f/2) + b(f/2). At f=1 both columns equal (a+b)/2.
// We also show the resulting chi-squared over these 8 pairs so the toy connects
// numerically to the full-histogram statistic on the real image.

const TOY_PAIRS: Array<[number, number]> = [
  [82, 30],
  [64, 20],
  [70, 44],
  [38, 12],
  [90, 55],
  [26, 8],
  [58, 34],
  [46, 18]
];
const toyCanvasEl = document.getElementById("chi-toy-canvas") as HTMLCanvasElement;
const toySlider = document.getElementById("chi-toy-slider") as HTMLInputElement;
const toyReadout = document.getElementById("chi-toy-readout") as HTMLSpanElement;

function drawToyHistogram(fraction: number): void {
  const ctx = toyCanvasEl.getContext("2d");
  if (!ctx) {
    return;
  }
  const w = toyCanvasEl.width;
  const h = toyCanvasEl.height;
  ctx.clearRect(0, 0, w, h);

  const pad = 16;
  const baseY = h - 24;
  const usableH = baseY - pad;
  let maxCount = 1;
  for (const [a, b] of TOY_PAIRS) {
    maxCount = Math.max(maxCount, a, b);
  }

  const pairW = (w - pad * 2) / TOY_PAIRS.length;
  const barW = pairW * 0.32;
  const evenColor = cssVar("--accent-2");
  const oddColor = cssVar("--accent");
  let chi2 = 0;

  TOY_PAIRS.forEach(([a, b], i) => {
    const mean = (a + b) / 2;
    const a2 = a * (1 - fraction / 2) + b * (fraction / 2);
    const b2 = b * (1 - fraction / 2) + a * (fraction / 2);
    // Chi-squared contribution against the "pair is equal" expectation (the mean).
    // One term per pair (the even member), matching chiSquaredSteganalysis.
    if (mean > 0) {
      chi2 += ((a2 - mean) * (a2 - mean)) / mean;
    }
    const x0 = pad + i * pairW + pairW * 0.1;
    const ha = (a2 / maxCount) * usableH;
    const hb = (b2 / maxCount) * usableH;
    ctx.fillStyle = evenColor;
    ctx.fillRect(x0, baseY - ha, barW, ha);
    ctx.fillStyle = oddColor;
    ctx.fillRect(x0 + barW + 3, baseY - hb, barW, hb);
  });

  // Baseline.
  ctx.strokeStyle = cssVar("--border");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, baseY + 0.5);
  ctx.lineTo(w - pad, baseY + 0.5);
  ctx.stroke();

  // Chi-squared readout drawn onto the caption (text, not just canvas, for a11y).
  toyReadout.textContent = `${Math.round(fraction * 100)}%`;
  const captionEl = document.getElementById("chi-toy-caption") as HTMLElement;
  const detected = chi2 < 2; // heuristic: near-equalized pairs give a small residual
  captionEl.innerHTML =
    `Embedded fraction <strong>${Math.round(fraction * 100)}%</strong> · residual χ² over these 8 pairs = ` +
    `<strong>${chi2.toFixed(1)}</strong>. ` +
    (detected
      ? `<span class="status-warn">Pairs nearly equalized — the test checks for this pattern.</span>`
      : `Pairs still lopsided in this model.`);
}

function updateToy(): void {
  drawToyHistogram(Number(toySlider.value) / 100);
}
toySlider.addEventListener("input", updateToy);
updateToy();

// --- Chi-squared exhibit ---

// Imported from ./lib/chi so this exhibit and the front-section share one number.

function renderChiResult(label: string, res: { chi2: number; pEmbed: number; dof: number }): string {
  const detected = res.pEmbed > DETECT_THRESHOLD;
  return `
    ${label}: χ²=${res.chi2.toFixed(2)}, upper-tail p-value=${(res.pEmbed * 100).toFixed(2)}%
    <span class="${detected ? "status-warn" : "status-ok"}">${detected ? "This run — Pattern flagged" : "This run — Pattern below or at threshold"}</span>
  `;
}

(document.getElementById("chi-test-cover") as HTMLButtonElement).addEventListener("click", () => {
  const res = chiSquaredSteganalysis(coverImage);
  drawChiPlot("chi-plot", res.chi2, res.dof);
  chiResults.innerHTML = renderChiResult("Cover test", res);
});

(document.getElementById("chi-test-stego") as HTMLButtonElement).addEventListener("click", () => {
  if (!lsbHasEmbedded) {
    chiResults.innerHTML = `<span class="status-warn">No LSB embedding done yet. Embed a message in Exhibit 2 first.</span>`;
    return;
  }
  const res = chiSquaredSteganalysis(lsbStegoImage);
  drawChiPlot("chi-plot", res.chi2, res.dof);
  chiResults.innerHTML = renderChiResult("Stego test", res);
});

(document.getElementById("chi-run-curve") as HTMLButtonElement).addEventListener("click", () => {
  const rates = [0.1, 0.5, 1.0];
  const capacity = lsbCapacityBits(coverImage);
  const rows = rates.map((r) => {
    const bitCount = Math.floor(capacity * r);
    const randomBytes = crypto.getRandomValues(new Uint8Array(Math.ceil(bitCount / 8)));
    const bits = bytesToBits(randomBytes).slice(0, bitCount);
    const stego = embedBitsSpatial(coverImage, bits).stego;
    const res = chiSquaredSteganalysis(stego);
    const flag = res.pEmbed > DETECT_THRESHOLD ? "Pattern flagged this run" : "At or below threshold this run";
    return `<tr><td>${Math.round(r * 100)}%</td><td>${bitCount.toLocaleString()}</td><td>${res.chi2.toFixed(2)}</td><td>${(res.pEmbed * 100).toFixed(2)}%</td><td>${flag}</td></tr>`;
  });
  chiCurve.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Payload detectability curve"><table><thead><tr><th scope="col">Payload rate</th><th scope="col">Bits</th><th scope="col">χ²</th><th scope="col">Upper-tail p-value</th><th scope="col">Verdict</th></tr></thead><tbody>${rows.join("")}</tbody></table></div><small>Each row applies the same classroom threshold. The bundled landscape typically crosses it as the random fill nears full capacity. A flag can also occur on an untouched image.</small>`;
});

// --- DCT exhibit ---

// DCT basis-pattern preview: render the 8×8 wave the hovered coefficient controls.
// Basis(u,v) at pixel (i,j) = cos((2i+1)uπ/16)·cos((2j+1)vπ/16), normalized to gray.
const dctBasisCanvas = document.getElementById("dct-basis-canvas") as HTMLCanvasElement;
const dctBasisText = document.getElementById("dct-basis-text") as HTMLSpanElement;

const basisU = document.getElementById("dct-basis-u") as HTMLSelectElement;
const basisV = document.getElementById("dct-basis-v") as HTMLSelectElement;
for (const select of [basisU, basisV]) {
  select.addEventListener("change", () => drawDctBasis(Number(basisU.value), Number(basisV.value)));
  select.addEventListener("keydown", (event) => {
    if (event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    select.value = event.key === "Home" ? "0" : "7";
    drawDctBasis(Number(basisU.value), Number(basisV.value));
  });
}

function drawDctBasis(u: number, v: number): void {
  basisU.value = String(u);
  basisV.value = String(v);
  const ctx = dctBasisCanvas.getContext("2d");
  if (!ctx) {
    return;
  }
  const size = 8;
  const img = new ImageData(size, size);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const val = Math.cos(((2 * i + 1) * u * Math.PI) / 16) * Math.cos(((2 * j + 1) * v * Math.PI) / 16);
      const g = clamp255(128 + val * 127);
      const idx = (j * size + i) * 4;
      img.data[idx] = g;
      img.data[idx + 1] = g;
      img.data[idx + 2] = g;
      img.data[idx + 3] = 255;
    }
  }
  const tmp = document.createElement("canvas");
  tmp.width = size;
  tmp.height = size;
  tmp.getContext("2d")?.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 64, 64);
  ctx.drawImage(tmp, 0, 0, 64, 64);

  const kind = u === 0 && v === 0 ? "DC term — 8 × (mean luminance − 128)" : "AC term — carries texture at this frequency";
  dctBasisText.textContent = `Coefficient (u=${u}, v=${v}): ${kind}. Brighter/darker bands show the wave this coefficient scales.`;
}

function attachBasisHover(canvasId: string): void {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
  if (!canvas) {
    return;
  }
  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const u = Math.min(7, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * 8)));
    const v = Math.min(7, Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * 8)));
    drawDctBasis(u, v);
  });
}
attachBasisHover("dct-before");
attachBasisHover("dct-after");
drawDctBasis(1, 0);

(document.getElementById("dct-transform") as HTMLButtonElement).addEventListener("click", () => {
  dctState = computeDctBlocks(coverImage);
  drawDctHeatmap("dct-before", dctState.blocks[0], new Set<string>(), 0);
  const dc = dctState.blocks[0][0][0];
  const displayDc = Math.round(dc * 100) / 100;
  dctStats.textContent = `Computed 8×8 block DCT over the image. Block 0 DC = ${displayDc.toFixed(2)}. Mean luminance = ${(128 + dc / 8).toFixed(2)}.`;
});

(document.getElementById("dct-embed") as HTMLButtonElement).addEventListener("click", () => {
  const message = (document.getElementById("dct-message") as HTMLTextAreaElement).value;
  const bits = encodeTextPacket(message);
  dctState = computeDctBlocks(coverImage);
  const written = embedBitsDct(dctState, bits);
  dctHasEmbedded = dctState.embedded;
  drawDctHeatmap("dct-before", computeDctBlocks(coverImage).blocks[0], new Set<string>(), 0);
  drawDctHeatmap("dct-after", dctState.blocks[0], dctState.modified, 0);
  dctStats.innerHTML = `Embedded ${written} bits into non-zero AC coefficients with ±1 coefficient edits. ${
    dctState.embedded ? "Complete payload embedded." : "Capacity reached before full payload."
  }`;
});

(document.getElementById("dct-inverse") as HTMLButtonElement).addEventListener("click", () => {
  dctStegoImage = renderDctToImage(dctState);
  drawImageData(dctImageCtx, dctStegoImage);
  dctStats.innerHTML += " Inverse DCT rendered to spatial-domain image.";
});

(document.getElementById("dct-extract") as HTMLButtonElement).addEventListener("click", () => {
  if (!dctHasEmbedded) {
    dctStats.innerHTML = `<span class="status-warn">No message embedded in DCT yet. Embed first.</span>`;
    return;
  }
  const head = extractBitsDct(dctState, 32);
  const packetLen = bytesToU32(bitsToBytes(head), 0);
  const total = (packetLen + 4) * 8;
  const bits = extractBitsDct(dctState, total);
  const message = decodeTextPacket(bits);
  renderRecovered(dctStats, message, "Recovered from the DCT coefficient stream.");
});

// --- Adaptive exhibit ---

(document.getElementById("adapt-map") as HTMLButtonElement).addEventListener("click", () => {
  adaptiveGradient = sobelGradient(coverImage);
  drawCostMap(adaptiveGradient, coverImage, "adapt-map-canvas");
  adaptStats.innerHTML = "Texture map computed via Sobel gradient magnitude. Green = busy/textured = low embedding cost (safe to hide in); red = smooth = high cost (risky).";
});

(document.getElementById("adapt-embed") as HTMLButtonElement).addEventListener("click", () => {
  const message = (document.getElementById("adapt-message") as HTMLTextAreaElement).value;
  const bits = encodeTextPacket(message);
  const totalPixels = coverImage.width * coverImage.height;
  if (bits.length > totalPixels) {
    adaptStats.innerHTML = `<span class="status-warn">Payload too large for adaptive blue-channel carrier.</span>`;
    return;
  }
  const order = new Uint32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    order[i] = i;
  }
  order.sort((a, b) => adaptiveGradient[b] - adaptiveGradient[a]);
  const { stego, changed } = embedByOrder(coverImage, bits, order);
  adaptiveStego = stego;
  adaptiveChanged = changed;
  adaptHasEmbedded = true;
  refreshDepHints();
  drawLocations(coverImage, changed, "adapt-locations");
  markFirstBitsOnCostMap(changed);
  drawResidual(adaptiveStego, "residual-adapt", RESIDUAL_GAIN, changed);
  adaptStats.innerHTML = `Adaptive embedding wrote ${bits.length} bits, clustered in textured regions first. Compare the two residual maps below — adaptive's changes hide in texture.`;
});

(document.getElementById("adapt-seq") as HTMLButtonElement).addEventListener("click", () => {
  const message = (document.getElementById("adapt-message") as HTMLTextAreaElement).value;
  const bits = encodeTextPacket(message);
  const totalPixels = coverImage.width * coverImage.height;
  if (bits.length > totalPixels) {
    adaptStats.innerHTML = `<span class="status-warn">Payload too large for sequential baseline.</span>`;
    return;
  }
  const order = new Uint32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    order[i] = i;
  }
  const { stego, changed } = embedByOrder(coverImage, bits, order);
  sequentialStego = stego;
  sequentialChanged = changed;
  seqHasEmbedded = true;
  refreshDepHints();
  drawLocations(coverImage, changed, "seq-locations");
  drawResidual(sequentialStego, "residual-seq", RESIDUAL_GAIN, changed);
  adaptStats.innerHTML += " Sequential baseline plotted — its residual map shows changes on the smooth sky.";
});

(document.getElementById("adapt-compare") as HTMLButtonElement).addEventListener("click", () => {
  if (!adaptHasEmbedded || !seqHasEmbedded) {
    adaptStats.innerHTML = `<span class="status-warn">Run both adaptive and sequential embedding first.</span>`;
    return;
  }
  const adaptive = chiSquaredSteganalysis(adaptiveStego);
  const seq = chiSquaredSteganalysis(sequentialStego);
  const adaptTexture = meanGradientAt(adaptiveGradient, adaptiveChanged);
  const seqTexture = meanGradientAt(adaptiveGradient, sequentialChanged);
  const adaptSmooth = smoothFractionAt(adaptiveGradient, adaptiveChanged);
  const seqSmooth = smoothFractionAt(adaptiveGradient, sequentialChanged);
  // Read the chi-square verdict off the statistic instead of asserting it. The usual
  // outcome at these payload sizes is that the global test flags neither, but that is
  // an observation about this run, not a fact we get to state before measuring it.
  const seqSeen = seq.pEmbed > DETECT_THRESHOLD;
  const adaptSeen = adaptive.pEmbed > DETECT_THRESHOLD;
  const chiVerdict =
    !seqSeen && !adaptSeen
      ? "Whole-image chi-square flags neither at this payload — both scores are at or below the classroom threshold."
      : seqSeen && adaptSeen
        ? "Whole-image chi-square flags both at this payload — both scores exceed the classroom threshold."
        : seqSeen
          ? "Whole-image chi-square flags the sequential carrier but not the adaptive one."
          : "Whole-image chi-square flags the adaptive carrier but not the sequential one.";
  adaptStats.innerHTML = `
    <div>Same ${adaptiveChanged.length.toLocaleString()}-bit payload, different placement:</div>
    <div>Mean texture at embedding sites — adaptive <strong>${adaptTexture.toFixed(1)}</strong> vs sequential <strong>${seqTexture.toFixed(1)}</strong> (higher = busier in this image).</div>
    <div>Bits landing in smooth regions — adaptive <strong>${(adaptSmooth * 100).toFixed(1)}%</strong> vs sequential <strong>${(seqSmooth * 100).toFixed(1)}%</strong> (lower = fewer changes in smooth regions).</div>
    <div>${chiVerdict} (Upper-tail p-value: sequential ${(seq.pEmbed * 100).toFixed(2)}%, adaptive ${(adaptive.pEmbed * 100).toFixed(2)}%.) The experiment measures placement and pair counts. Performance against a trained classifier requires a separate evaluation.</div>
  `;
});

refreshDepHints();
