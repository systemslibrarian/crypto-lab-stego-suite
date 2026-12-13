import { mountStudentWorkspace, type StudentExercise } from "crypto-lab-hidden-bit/experiments";
import { withReading } from "./reading";
import { createStegoChallenge } from "./stego-challenge";

export const STARTER = `def adversary(oracle) -> int:
    sample = oracle.image()
    rgb = sample["rgb"]
    # TODO: classify the copied RGB bytes as cover (0) or full LSB fill (1).
    _ = rgb
    return 0
`;

export const SOLUTION = `import math

def _gamma_log(x):
    coefficients = [76.18009172947146, -86.50532032941677,
                    24.01409824083091, -1.231739572450155,
                    0.001208650973866179, -0.000005395239384953]
    y = x - 1.0
    tmp = y + 5.5
    tmp -= (y + 0.5) * math.log(tmp)
    series = 1.000000000190015
    for value in coefficients:
        y += 1.0
        series += value / y
    return -tmp + math.log(2.5066282746310005 * series)

def _gamma_q(a, x):
    if x == 0:
        return 1.0
    if x < a + 1.0:
        total = term = 1.0 / a
        ap = a
        for _ in range(100):
            ap += 1.0
            term *= x / ap
            total += term
            if abs(term) < abs(total) * 3e-7:
                break
        return 1.0 - total * math.exp(-x + a * math.log(x) - _gamma_log(a))
    tiny = 1e-30
    b = x + 1.0 - a
    c = 1.0 / tiny
    d = 1.0 / b
    result = d
    for i in range(1, 101):
        an = -i * (i - a)
        b += 2.0
        d = an * d + b
        if abs(d) < tiny:
            d = tiny
        c = b + an / c
        if abs(c) < tiny:
            c = tiny
        d = 1.0 / d
        change = d * c
        result *= change
        if abs(change - 1.0) < 3e-7:
            break
    return math.exp(-x + a * math.log(x) - _gamma_log(a)) * result

def _pair_score(rgb):
    histogram = [0] * 256
    for value in rgb:
        histogram[value] += 1
    chi_square = 0.0
    used_pairs = 0
    for even in range(0, 256, 2):
        expected = (histogram[even] + histogram[even + 1]) / 2.0
        if expected > 0:
            chi_square += (histogram[even] - expected) ** 2 / expected
            used_pairs += 1
    degrees = max(1, used_pairs - 1)
    return _gamma_q(degrees / 2.0, chi_square / 2.0)

def adversary(oracle) -> int:
    sample = oracle.image()
    return 1 if _pair_score(sample["rgb"]) > sample["threshold"] else 0
`;

const jsStarter = `async function attack(oracle) {
  const sample = await oracle.image();
  void sample;
  return 0;
}`;

const exercises: StudentExercise<0 | 1>[] = [
  {
    id: "full-lsb",
    label: "Cover or full-capacity LSB fill",
    description: "Classify copied RGB bytes as the deterministic cover or the same cover after random full-capacity spatial LSB replacement.",
    inputHint: "Every trial samples a fair class. Class zero uses the fixed sixty-four-pixel cover; class one also samples fresh independent payload bits for every color channel.",
    apiHint: "image() returns one copied RGB byte string, width, height, the public payload-rate preset and the classroom threshold. Return exactly 0 for cover or 1 for full LSB fill.",
    metric: {
      kind: "distinguishing",
      explanation: "Success is the fraction of correct class guesses; signed distinguishing advantage is twice that rate minus one. A constant guess has success one half.",
    },
    card: withReading("challenge", {
      construction: "The lab’s deterministic sample-cover generator and existing spatial LSB replacement implementation",
      game: "Distinguish the untouched cover from fresh full-capacity random replacement using only copied RGB bytes.",
      budget: "One image() call. Arguments, repeated calls, invalid answers and post-close calls fail closed.",
      predict: "With this lab’s implemented statistic and fixed carrier, the pair-count program classifies nearly every full random fill and the unchanged cover. A constant guess stays at the fair half baseline.",
    }),
    starter: jsStarter,
    python: {
      starter: STARTER,
      apiHint: "def adversary(oracle) -> int calls image() at most once and returns exact integer 0 or 1.",
    },
    worked: {
      source: jsStarter,
      pythonSource: SOLUTION,
      title: "Apply the lab’s pair-count statistic",
      prediction: "Success near one and signed advantage near one for this fixed carrier and full-capacity preset.",
      explanation: "The fixed cover falls below the classroom threshold. Full random replacement balances adjacent values strongly enough that this lab’s implemented one-sided statistic lands above its classroom threshold in nearly every marked trial at the declared image size.",
    },
    createGame: () => createStegoChallenge(),
  },
];

export function mountStegoChallenge(panel: HTMLElement): { dispose(): void } {
  const section = document.createElement("section");
  section.id = "challenge";
  section.className = "student-workspace";
  section.setAttribute("aria-label", "Challenge");
  panel.append(section);
  return mountStudentWorkspace(section, {
    exercises,
    kind: "Distinguish",
    level: "Intermediate",
    heading: "Challenge",
    kicker: "STUDENT-WRITTEN PYTHON",
    goal: "Write a detector, run it on fresh hidden classes, and measure how often this narrow statistic is right.",
    intro: "Human vision barely notices least-significant-bit replacement, but replacement changes how neighboring color values are distributed. Your program receives copied pixels from either the lab’s cover or a fully filled carrier and must decide which world produced them. The measured result shows both the signal and the detector’s limits: even the known program is not expected to win every marked trial.",
    rules: "Every trial samples a fair hidden class. The marked class also samples fresh independent payload bits; the cover is the lab’s declared deterministic sample. The oracle returns copied public image data once. Invalid calls, wrong return types, exceptions and timeouts fail closed.",
    worlds: [
      { label: "b = 0", title: "Cover", description: "The deterministic sample cover is returned unchanged." },
      { label: "b = 1", title: "Full LSB fill", description: "Fresh random payload bits replace every RGB least-significant bit." },
    ],
    runtimeHint: "The browser uses the existing image generator, spatial embedder and one authoritative game. Python runs in a dedicated worker with an external deadline.",
    traceHint: "The trace records only the public query shape. It never stores the hidden class, payload randomness or a mutable production image.",
    languages: ["python"],
    defaultTrials: 50,
    maxTrials: 500,
    pythonKit: { href: "stego-suite-python-kit.zip", label: "Download the Python kit" },
    exportFilename: "stego-suite-lsb-distinguishing-experiment.json",
  });
}
