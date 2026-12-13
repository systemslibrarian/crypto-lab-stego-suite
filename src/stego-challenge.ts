import type { StudentGame, StudentQuery, WireValue } from "crypto-lab-hidden-bit/experiments";
import { bytesToBits } from "./lib/bits";
import { chiSquaredSteganalysis, DETECT_THRESHOLD } from "./lib/chi";
import { createSampleImageData } from "./lib/image";
import { embedBitsSpatial, lsbCapacityBits } from "./lib/stego";

export type Bit = 0 | 1;

export interface StegoChallengePlatform {
  randomBytes(length: number): Uint8Array;
}

export interface StegoChallengeFixture {
  readonly bit: Bit;
  readonly width: number;
  readonly height: number;
  readonly rgb: Uint8Array;
  readonly payloadRate: number;
}

const WIDTH = 64;
const HEIGHT = 64;
const SAMPLE_SEED = 37;
const PAYLOAD_RATE = 1;

const webPlatform: StegoChallengePlatform = {
  randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
};

function noArgument(raw: unknown): boolean {
  return raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0);
}

function freshBit(platform: StegoChallengePlatform): Bit {
  const sample = platform.randomBytes(1);
  if (!(sample instanceof Uint8Array) || sample.length !== 1) {
    throw new Error("Random source returned an invalid hidden-bit sample.");
  }
  return (sample[0]! & 1) as Bit;
}

function rgbFromImage(image: ImageData): Uint8Array {
  const rgb = new Uint8Array(image.width * image.height * 3);
  for (let rgba = 0, out = 0; rgba < image.data.length; rgba += 4) {
    rgb[out++] = image.data[rgba]!;
    rgb[out++] = image.data[rgba + 1]!;
    rgb[out++] = image.data[rgba + 2]!;
  }
  return rgb;
}

export function imageFromRgb(width: number, height: number, rgb: Uint8Array): ImageData {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new TypeError("Challenge image dimensions must be positive integers.");
  }
  if (!(rgb instanceof Uint8Array) || rgb.length !== width * height * 3) {
    throw new TypeError("Challenge RGB data does not match its dimensions.");
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let input = 0, out = 0; input < rgb.length; input += 3) {
    rgba[out++] = rgb[input]!;
    rgba[out++] = rgb[input + 1]!;
    rgba[out++] = rgb[input + 2]!;
    rgba[out++] = 255;
  }
  return new ImageData(rgba, width, height);
}

export function detectorGuess(width: number, height: number, rgb: Uint8Array): Bit {
  return chiSquaredSteganalysis(imageFromRgb(width, height, rgb)).pEmbed > DETECT_THRESHOLD ? 1 : 0;
}

function productionFixture(bit: Bit, platform: StegoChallengePlatform): StegoChallengeFixture {
  const cover = createSampleImageData(WIDTH, HEIGHT, SAMPLE_SEED);
  if (bit === 0) {
    return { bit, width: WIDTH, height: HEIGHT, rgb: rgbFromImage(cover), payloadRate: PAYLOAD_RATE };
  }
  const bitCount = lsbCapacityBits(cover);
  const random = platform.randomBytes(Math.ceil(bitCount / 8));
  if (!(random instanceof Uint8Array) || random.length !== Math.ceil(bitCount / 8)) {
    throw new Error("Random source returned an invalid payload sample.");
  }
  const bits = bytesToBits(random).slice(0, bitCount);
  const stego = embedBitsSpatial(cover, bits).stego;
  return { bit, width: WIDTH, height: HEIGHT, rgb: rgbFromImage(stego), payloadRate: PAYLOAD_RATE };
}

function checkedFixture(input: StegoChallengeFixture): StegoChallengeFixture {
  if (input.bit !== 0 && input.bit !== 1) throw new TypeError("Challenge bit must be zero or one.");
  if (input.payloadRate !== PAYLOAD_RATE) throw new TypeError("Challenge payload rate must be full capacity.");
  imageFromRgb(input.width, input.height, input.rgb);
  return { ...input, rgb: input.rgb.slice() };
}

export function createStegoChallenge(
  fixture?: StegoChallengeFixture,
  platform: StegoChallengePlatform = webPlatform,
): StudentGame<Bit> {
  const bit = fixture?.bit ?? freshBit(platform);
  const sample = checkedFixture(fixture ?? productionFixture(bit, platform));
  const transcript: StudentQuery[] = [];
  let calls = 0;
  let closed = false;
  let failure: Error | undefined;

  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error("The oracle failed.");
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error("This game is already closed.");
  };
  const parseResult = (raw: unknown): Bit => {
    checkOpen();
    if (raw !== 0 && raw !== 1) return fail(new TypeError("Return exactly integer 0 or 1."));
    return raw;
  };

  return {
    oracles: Object.freeze({
      image: async (raw: unknown): Promise<WireValue> => {
        checkOpen();
        if (!noArgument(raw)) fail(new TypeError("image takes no argument."));
        if (calls >= 1) fail(new RangeError("image may be called once."));
        calls += 1;
        transcript.push({
          method: "image",
          input: "none",
          output: `${sample.width} by ${sample.height} copied RGB image and public full-capacity preset`,
        });
        return {
          width: sample.width,
          height: sample.height,
          rgb: sample.rgb.slice(),
          payload_rate: sample.payloadRate,
          threshold: DETECT_THRESHOLD,
        };
      },
    }),
    parseResult,
    finish: (answer: Bit) => {
      const guess = parseResult(answer);
      closed = true;
      const won = guess === bit;
      return {
        won,
        title: won ? "Correct classification" : "Incorrect classification",
        detail: `Your guess was ${guess}; this trial used class ${bit}.`,
        queries: transcript.map((entry) => ({ ...entry })),
        distinguishing: { bit, guess },
        record: {
          construction: "Stego Suite spatial LSB replacement",
          width: sample.width,
          height: sample.height,
          payloadRate: sample.payloadRate,
          detectorThreshold: DETECT_THRESHOLD,
        },
      };
    },
    dispose: () => {
      closed = true;
      sample.rgb.fill(0);
    },
  };
}
