import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  COVER_PARAMETER_BYTES,
  coverParameters,
  createStegoChallenge,
  detectorGuess,
  imageFromRgb,
  sampleCover,
  type Bit,
  type StegoChallengeFixture,
  type StegoChallengePlatform,
} from "./stego-challenge";
import { chiSquaredSteganalysis, DETECT_THRESHOLD, gammaQ } from "./lib/chi";

interface VectorFile {
  width: number;
  height: number;
  threshold: number;
  production_cover_sha256: string;
  production_aa_fill_sha256: string;
  cover_cases: Array<{
    label: string;
    parameters_hex: string;
    seed: number;
    source_width: number;
    source_height: number;
    x: number;
    y: number;
    sha256: string;
  }>;
  cases: Array<{
    label: string;
    rgb_hex: string;
    chi_square: number;
    degrees_of_freedom: number;
    expected_guess: Bit;
  }>;
}

const vectors = JSON.parse(readFileSync("python/fixtures/vectors.json", "utf8")) as VectorFile;

function fromHex(value: string): Uint8Array {
  return Uint8Array.from(value.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}

function seededPlatform(bit: Bit, seed: number): StegoChallengePlatform {
  let first = true;
  let state = seed >>> 0;
  return {
    randomBytes(length): Uint8Array {
      if (first && length === 1) {
        first = false;
        return Uint8Array.of(bit);
      }
      first = false;
      const out = new Uint8Array(length);
      for (let index = 0; index < out.length; index += 1) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        out[index] = state & 0xff;
      }
      return out;
    },
  };
}

/** Returns the given byte strings in order; each draw must ask for exactly that many bytes. */
function scriptedPlatform(...draws: Uint8Array[]): StegoChallengePlatform {
  const queue = [...draws];
  return {
    randomBytes(length): Uint8Array {
      const next = queue.shift();
      if (!next) throw new Error(`unexpected random draw of ${length} bytes`);
      return next;
    },
  };
}

const SEED_37 = fromHex("000000250000000000000000");

function sha256(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

async function publicSample(bit: Bit, seed: number): Promise<{ width: number; height: number; rgb: Uint8Array; payload_rate: number; threshold: number }> {
  const game = createStegoChallenge(undefined, seededPlatform(bit, seed));
  return await game.oracles.image(undefined) as { width: number; height: number; rgb: Uint8Array; payload_rate: number; threshold: number };
}

describe("Stego Suite Challenge contract", () => {
  it("reproduces the frozen cross-runtime adapter vectors and their independent pair-count arithmetic", () => {
    expect(vectors).toMatchObject({ width: 4, height: 4, threshold: 0.5 });
    for (const vector of vectors.cases) {
      const rgb = fromHex(vector.rgb_hex);
      expect(rgb).toHaveLength(vectors.width * vectors.height * 3);
      const result = chiSquaredSteganalysis(imageFromRgb(vectors.width, vectors.height, rgb));
      expect(result.chi2).toBe(vector.chi_square);
      expect(result.dof).toBe(vector.degrees_of_freedom);
      expect(detectorGuess(vectors.width, vectors.height, rgb)).toBe(vector.expected_guess);
    }
  });

  it("uses the lab's sample picture and real spatial embedder with fresh payload bytes", async () => {
    const coverGame = createStegoChallenge(undefined, scriptedPlatform(Uint8Array.of(0), SEED_37));
    const cover = await coverGame.oracles.image(undefined) as { width: number; height: number; rgb: Uint8Array; payload_rate: number; threshold: number };
    expect(cover).toMatchObject({ width: 64, height: 64, payload_rate: 1, threshold: 0.5 });
    expect(cover.rgb).toHaveLength(64 * 64 * 3);
    expect(sha256(cover.rgb)).toBe(vectors.production_cover_sha256);
    const fixedFill = createStegoChallenge(undefined, scriptedPlatform(Uint8Array.of(1), SEED_37, new Uint8Array(1536).fill(0xaa)));
    const fixedSample = await fixedFill.oracles.image(undefined) as { rgb: Uint8Array };
    expect(sha256(fixedSample.rgb)).toBe(vectors.production_aa_fill_sha256);
    // A full fill keeps every value's upper seven bits and puts payload bit i (most significant bit first) into value i.
    const payload = new Uint8Array(1536);
    for (let index = 0; index < payload.length; index += 1) payload[index] = (index * 167 + 13) & 0xff;
    const marked = createStegoChallenge(undefined, scriptedPlatform(Uint8Array.of(1), SEED_37, payload));
    const markedSample = await marked.oracles.image(undefined) as { rgb: Uint8Array };
    for (let index = 0; index < cover.rgb.length; index += 1) {
      expect(markedSample.rgb[index]! >> 1).toBe(cover.rgb[index]! >> 1);
      expect(markedSample.rgb[index]! & 1).toBe((payload[index >> 3]! >> (7 - (index & 7))) & 1);
    }
    const first = await publicSample(1, 7);
    const second = await publicSample(1, 8);
    expect(second.rgb).not.toEqual(first.rgb);
    const shortPayload = scriptedPlatform(Uint8Array.of(1), SEED_37, new Uint8Array(1535));
    expect(() => createStegoChallenge(undefined, shortPayload)).toThrow("invalid payload sample");
  });

  it("draws a fresh cover in every game: seed, source size and window", async () => {
    expect(vectors.cover_cases.length).toBeGreaterThanOrEqual(3);
    for (const vector of vectors.cover_cases) {
      const parameters = coverParameters(fromHex(vector.parameters_hex));
      expect(parameters).toEqual({
        seed: vector.seed,
        sourceWidth: vector.source_width,
        sourceHeight: vector.source_height,
        x: vector.x,
        y: vector.y,
      });
      const game = createStegoChallenge(undefined, scriptedPlatform(Uint8Array.of(0), fromHex(vector.parameters_hex)));
      const sample = await game.oracles.image(undefined) as { rgb: Uint8Array };
      expect(sha256(sample.rgb), vector.label).toBe(vector.sha256);
    }
    expect(COVER_PARAMETER_BYTES).toBe(12);
    expect(() => coverParameters(new Uint8Array(11))).toThrow("invalid cover sample");
    expect(() => createStegoChallenge(undefined, scriptedPlatform(Uint8Array.of(0), new Uint8Array(11)))).toThrow("invalid cover sample");
    // The largest values reach the largest source and the last window position.
    expect(coverParameters(new Uint8Array(12).fill(0xff))).toEqual({ seed: 0xffffffff, sourceWidth: 127, sourceHeight: 127, x: 63, y: 63 });
    expect(sampleCover(coverParameters(new Uint8Array(12).fill(0xff))).data).toHaveLength(64 * 64 * 4);
    const firstRows = new Set<string>();
    for (let seed = 1; seed <= 20; seed += 1) {
      const sample = await publicSample(0, seed);
      firstRows.add(Array.from(sample.rgb.subarray(0, 192)).join(","));
    }
    expect(firstRows.size).toBe(20);
  });

  it("a program that remembers earlier pictures does not win", async () => {
    // Fair-prior games in pairs. Under the old fixed cover, this program won every game after its first cover.
    const seenRows = new Set<string>();
    let wins = 0;
    const trials = 200;
    for (let trial = 0; trial < trials; trial += 1) {
      const bit = (trial & 1) as Bit;
      const game = createStegoChallenge(undefined, seededPlatform(bit, 5000 + trial));
      const sample = await game.oracles.image(undefined) as { rgb: Uint8Array };
      const row = Array.from(sample.rgb.subarray(0, 192)).join(",");
      const guess: Bit = seenRows.has(row) || sha256(sample.rgb) === vectors.production_cover_sha256 ? 0 : 1;
      seenRows.add(row);
      wins += Number((await game.finish(guess)).won);
    }
    expect(wins).toBeGreaterThanOrEqual(90);
    expect(wins).toBeLessThanOrEqual(110);
  }, 60_000);

  it("known pair-count program measures the implemented near-certain full-fill outcome", async () => {
    let wins = 0;
    const trials = 400;
    for (let trial = 0; trial < trials; trial += 1) {
      const bit = (trial & 1) as Bit;
      const game = createStegoChallenge(undefined, seededPlatform(bit, trial + 1));
      const sample = await game.oracles.image(undefined) as { width: number; height: number; rgb: Uint8Array };
      wins += Number((await game.finish(detectorGuess(sample.width, sample.height, sample.rgb))).won);
    }
    expect(wins / trials).toBeGreaterThan(0.95);
    expect(wins / trials).toBeLessThanOrEqual(1);
  }, 60_000);

  it("the same program with pairs shifted by one value stays near one half", async () => {
    // Control: the worked program, but the pairs are (1,2), (3,4), ... instead of (0,1), (2,3), ...
    // LSB replacement only moves a value inside its own pair (2k, 2k+1), so these pairs never become equal.
    const shiftedGuess = (rgb: Uint8Array): Bit => {
      const histogram = new Array<number>(257).fill(0);
      for (const value of rgb) histogram[value]! += 1;
      let chi2 = 0;
      let used = 0;
      for (let odd = 1; odd < 256; odd += 2) {
        const expected = (histogram[odd]! + histogram[odd + 1]!) / 2;
        if (expected > 0) {
          chi2 += (histogram[odd]! - expected) ** 2 / expected;
          used += 1;
        }
      }
      return gammaQ(Math.max(1, used - 1) / 2, chi2 / 2) > DETECT_THRESHOLD ? 1 : 0;
    };
    let wins = 0;
    const trials = 200;
    for (let trial = 0; trial < trials; trial += 1) {
      const bit = (trial & 1) as Bit;
      const game = createStegoChallenge(undefined, seededPlatform(bit, 9000 + trial));
      const sample = await game.oracles.image(undefined) as { rgb: Uint8Array };
      wins += Number((await game.finish(shiftedGuess(sample.rgb))).won);
    }
    expect(wins).toBeGreaterThanOrEqual(80);
    expect(wins).toBeLessThanOrEqual(120);
  }, 60_000);

  it("constant control is exactly one half on a paired fair prior", async () => {
    let wins = 0;
    for (const bit of [0, 1] as const) {
      const game = createStegoChallenge(undefined, seededPlatform(bit, 91));
      await game.oracles.image(undefined);
      wins += Number((await game.finish(0)).won);
    }
    expect(wins).toBe(1);
  });

  it("exposes only copied public fields and scores exact integer guesses", async () => {
    for (const bit of [0, 1] as const) {
      const won = createStegoChallenge(undefined, seededPlatform(bit, 31));
      const sample = await won.oracles.image(undefined) as Record<string, unknown>;
      expect(Object.keys(sample).sort()).toEqual(["height", "payload_rate", "rgb", "threshold", "width"]);
      const result = await won.finish(bit);
      expect(result.won).toBe(true);
      expect(result.title).toBe("Correct answer");
      expect(result.detail).toBe(`You returned ${bit}. This game's picture was ${bit === 0 ? "a cover (0)" : "a full LSB fill (1)"}.`);
      expect(result.distinguishing).toEqual({ bit, guess: bit });
      expect(result.queries).toEqual([{ method: "image", input: "none", output: "a 64 by 64 picture (12,288 colour values), payload_rate 1, threshold 0.5" }]);
      const lost = createStegoChallenge(undefined, seededPlatform(bit, 32));
      await lost.oracles.image(undefined);
      const lostResult = await lost.finish((bit ^ 1) as Bit);
      expect(lostResult.won).toBe(false);
      expect(lostResult.title).toBe("Wrong answer");
      expect(lostResult.detail).toContain(`You returned ${bit ^ 1}.`);
    }
  });

  it("fails closed on arguments, repeat calls and sticky failures", async () => {
    const argument = createStegoChallenge(undefined, seededPlatform(0, 1));
    await expect(argument.oracles.image("leak")).rejects.toThrow("takes no argument");
    await expect(argument.oracles.image(undefined)).rejects.toThrow("takes no argument");

    const repeat = createStegoChallenge(undefined, seededPlatform(1, 2));
    await repeat.oracles.image(undefined);
    await expect(repeat.oracles.image(undefined)).rejects.toThrow("may be called once");
    expect(() => repeat.finish(1)).toThrow("may be called once");
  });

  it("rejects wrong return types, malformed fixtures and post-close calls", async () => {
    const wrong = createStegoChallenge(undefined, seededPlatform(0, 1));
    await wrong.oracles.image(undefined);
    expect(() => wrong.parseResult(true)).toThrow("exactly integer 0 or 1");
    const two = createStegoChallenge(undefined, seededPlatform(0, 2));
    await two.oracles.image(undefined);
    expect(() => two.parseResult(2)).toThrow("exactly integer 0 or 1");
    const fixture: StegoChallengeFixture = { bit: 0, width: 2, height: 2, rgb: Uint8Array.of(1), payloadRate: 1 };
    expect(() => createStegoChallenge(fixture)).toThrow("does not match");
    const zeroWidth: StegoChallengeFixture = { bit: 0, width: 0, height: 1, rgb: new Uint8Array(), payloadRate: 1 };
    expect(() => createStegoChallenge(zeroWidth)).toThrow("positive integers");
    const wrongRate: StegoChallengeFixture = { bit: 0, width: 1, height: 1, rgb: Uint8Array.of(1, 2, 3), payloadRate: 0.5 };
    expect(() => createStegoChallenge(wrongRate)).toThrow("full capacity");
    const closed = createStegoChallenge(undefined, seededPlatform(0, 2));
    await closed.oracles.image(undefined);
    await closed.finish(0);
    await expect(closed.oracles.image(undefined)).rejects.toThrow("already closed");
  });

  it("the page's starter and worked program are the kit's files", () => {
    const panel = readFileSync("src/student-challenge.ts", "utf8");
    const text = (name: string): string => panel.match(new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`))?.[1] ?? "";
    expect(text("STARTER")).toBe(readFileSync("python/starters/detector.py", "utf8"));
    expect(text("SOLUTION")).toBe(readFileSync("python/solutions/pair_detector.py", "utf8"));
    expect(text("STARTER")).toContain("# TODO");
    expect(text("STARTER")).not.toContain("histogram");
  });

  it("keeps fixture and returned bytes independent while erasing only retained private data", async () => {
    const rgb = fromHex(vectors.cases[0]!.rgb_hex);
    const fixture: StegoChallengeFixture = { bit: 0, width: 4, height: 4, rgb, payloadRate: 1 };
    const game = createStegoChallenge(fixture);
    const sample = await game.oracles.image(undefined) as { rgb: Uint8Array };
    const returned = sample.rgb.slice();
    game.dispose?.();
    expect(fixture.rgb).toEqual(rgb);
    expect(sample.rgb).toEqual(returned);
    await expect(game.oracles.image(undefined)).rejects.toThrow("already closed");
  });
});
