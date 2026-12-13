import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createStegoChallenge,
  detectorGuess,
  imageFromRgb,
  type Bit,
  type StegoChallengeFixture,
  type StegoChallengePlatform,
} from "./stego-challenge";
import { chiSquaredSteganalysis } from "./lib/chi";

interface VectorFile {
  width: number;
  height: number;
  threshold: number;
  production_cover_sha256: string;
  production_aa_fill_sha256: string;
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

function repeatedPlatform(bit: Bit, value: number): StegoChallengePlatform {
  let first = true;
  return {
    randomBytes(length): Uint8Array {
      if (first && length === 1) {
        first = false;
        return Uint8Array.of(bit);
      }
      first = false;
      return new Uint8Array(length).fill(value);
    },
  };
}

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

  it("uses the existing deterministic cover and real spatial embedder with fresh payload bytes", async () => {
    const cover = await publicSample(0, 7);
    const first = await publicSample(1, 7);
    const second = await publicSample(1, 8);
    expect(cover).toMatchObject({ width: 64, height: 64, payload_rate: 1, threshold: 0.5 });
    expect(cover.rgb).toHaveLength(64 * 64 * 3);
    expect(sha256(cover.rgb)).toBe(vectors.production_cover_sha256);
    const fixedFill = createStegoChallenge(undefined, repeatedPlatform(1, 0xaa));
    const fixedSample = await fixedFill.oracles.image(undefined) as { rgb: Uint8Array };
    expect(sha256(fixedSample.rgb)).toBe(vectors.production_aa_fill_sha256);
    expect(first.rgb).not.toEqual(cover.rgb);
    expect(second.rgb).not.toEqual(first.rgb);
    for (let index = 0; index < cover.rgb.length; index += 1) {
      expect(Math.abs(first.rgb[index]! - cover.rgb[index]!)).toBeLessThanOrEqual(1);
    }
    const shortRandom: StegoChallengePlatform = { randomBytes: (length) => length === 1 ? Uint8Array.of(1) : new Uint8Array(length - 1) };
    expect(() => createStegoChallenge(undefined, shortRandom)).toThrow("invalid payload sample");
  });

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
  });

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
      expect((await won.finish(bit)).won).toBe(true);
      const lost = createStegoChallenge(undefined, seededPlatform(bit, 32));
      await lost.oracles.image(undefined);
      expect((await lost.finish((bit ^ 1) as Bit)).won).toBe(false);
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
