import { mountStudentWorkspace, type StudentExercise } from "crypto-lab-hidden-bit/experiments";
import { HINTS } from "./challenge-hints";
import { withReading } from "./reading";
import { createStegoChallenge } from "./stego-challenge";

/** The same text as python/starters/detector.py (a unit test checks this). */
export const STARTER = `def adversary(oracle) -> int:
    sample = oracle.image()  # you may call image() once in each game
    rgb = sample["rgb"]
    # rgb is bytes: red, green, blue of pixel 0, then of pixel 1, and so on.
    # 64 * 64 pixels * 3 = 12,288 values, each from 0 to 255.
    print(sample["width"], sample["height"], len(rgb), list(rgb[:6]))
    # TODO: look at the values in rgb and decide.
    # Return 0 if you think the picture is an untouched cover.
    # Return 1 if you think every least significant bit was replaced (a full LSB fill).
    return 0
`;

/** The same text as python/solutions/pair_detector.py (a unit test checks this). */
export const SOLUTION = `import math

# The worked detector: the pair-count test of Exhibit 3 (Westfeld and Pfitzmann).
# Values come in pairs that differ only in the last bit: (0, 1), (2, 3), ..., (254, 255).
# LSB replacement can change a value only into the other value of its own pair.
# So after a full fill, the two counts in every pair are almost equal.
# In a cover, the two counts of a pair are usually far apart.


def _gamma_log(x):
    # The logarithm of the gamma function, as in this lab's chi-squared code.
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
    # Q(a, x): the upper-tail probability that the lab shows as its score.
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


def pair_score(rgb):
    # 1. Count how often each value 0 to 255 appears among all red, green and blue values.
    histogram = [0] * 256
    for value in rgb:
        histogram[value] += 1
    # 2. In each pair, compare the count of the even value with the pair's average.
    chi_square = 0.0
    used_pairs = 0
    for even in range(0, 256, 2):
        expected = (histogram[even] + histogram[even + 1]) / 2.0
        if expected > 0:
            chi_square += (histogram[even] - expected) ** 2 / expected
            used_pairs += 1
    # 3. Turn the sum into the lab's score. Nearly equal pairs give a small sum and a score near 1.
    degrees = max(1, used_pairs - 1)
    return _gamma_q(degrees / 2.0, chi_square / 2.0)


def adversary(oracle) -> int:
    sample = oracle.image()
    # The lab's rule: a score above the threshold (0.5) means "a message is hidden".
    return 1 if pair_score(sample["rgb"]) > sample["threshold"] else 0
`;

const jsStarter = `async function attack(oracle) {
  const sample = await oracle.image();
  void sample;
  return 0;
}`;

const exercises: StudentExercise<0 | 1>[] = [
  {
    id: "full-lsb",
    label: "Cover or full LSB fill",
    description: "Your program gets one 64 × 64 picture. Return 0 if it is an untouched cover, or 1 if every least significant bit was replaced with a random bit (a full LSB fill).",
    inputHint: "Each game flips a fair coin. On 0 you get a cover; on 1 you get a cover after a full LSB fill: every red, green and blue value gets a random last bit. The cover is new in every game: the lab's sample picture with a random seed and size, cut to a random 64 × 64 window.",
    apiHint: "oracle.image() returns a dict: width (64), height (64), rgb (12,288 bytes: red, green and blue of each pixel, row by row), payload_rate (1 in every game, also for a cover; it means that a fill replaces every last bit) and threshold (0.5, the score limit of Exhibit 3). You may call it once in each game. Return exactly 0 or 1.",
    metric: {
      kind: "distinguishing",
      explanation: "Success rate: the share of games your program answered correctly. Advantage = 2 × success rate − 1. A program that always returns the same number is right in about half of the games, so its advantage is about 0.",
    },
    card: withReading("challenge", {
      construction: "The lab's sample-picture generator (the one the exhibits use) and the lab's LSB replacement from Exhibit 2, filling all 12,288 colour values.",
      game: "A fair coin picks cover (0) or full LSB fill (1). Your program sees only the picture's bytes and must say which one it is.",
      budget: "One image() call per game. An argument, a second call, an answer that is not 0 or 1, an error or the time limit stops the run without a result.",
      predict: "Before you run: how often do you expect the pair-count test of Exhibit 3 to be right here? How often is a program right that always returns 0?",
    }),
    starter: jsStarter,
    python: {
      starter: STARTER,
      apiHint: "def adversary(oracle) -> int: call oracle.image() once, then return 0 (cover) or 1 (full LSB fill).",
    },
    worked: {
      source: jsStarter,
      pythonSource: SOLUTION,
      title: "Use the pair-count test of Exhibit 3",
      prediction: "A success rate close to 100% and an advantage close to 1. The same program with the pairs shifted by one value, (1, 2), (3, 4), and so on, stays near 50%.",
      explanation: "LSB replacement can change a value only into the other value of its pair (2k, 2k + 1). A full fill with random bits therefore makes the two counts in every pair almost equal, and the lab's score goes close to 1, above the threshold 0.5. The covers here come from a smooth, computer-made picture with very unequal pairs, so their score stays close to 0. That is why this test is right in nearly every game here. It does not mean that the test works this well everywhere: with one short sentence hidden (Start here, step 4) it finds nothing, and Exhibit 3 explains that a plain ramp can score 100% with no message. A program that looks for another sign of LSB replacement, such as the small noise it adds to smooth areas (Exhibit 5), can also be right in more than half of the games.",
    },
    hints: HINTS["full-lsb"],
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
    level: "Beginner",
    heading: "Challenge",
    kicker: "STUDENT-WRITTEN PYTHON",
    goal: "Write a program that tells an untouched picture from one whose last bits were all replaced, and measure how often it is right.",
    intro: "Changing the last bit (the least significant bit, LSB) of a colour value changes the value by at most 1. You cannot see that in a picture. But it changes how often each value appears. In each game your program gets one picture and must say which kind it is. The panel counts how many games your program gets right.",
    rules: "Every game is new: a fair coin, a new cover and, for a fill, new random bits. Your program may call image() once and must return 0 or 1. Any error stops the run without a result.",
    worlds: [
      { label: "b = 0", title: "Cover", description: "A new picture from the lab's sample-picture generator, unchanged." },
      { label: "b = 1", title: "Full LSB fill", description: "A new cover in which every red, green and blue value got a random last bit." },
    ],
    runtimeHint: "Your program runs in Python inside this page. Each game runs it again from the start, with a time limit of 4 seconds per game. The coin and the pictures stay in the page, out of your program's reach.",
    traceHint: "This shows the last completed game: whether your answer was right, and a short note of the image() call. Every game starts from scratch.",
    languages: ["python"],
    defaultTrials: 50,
    maxTrials: 500,
    pythonKit: { href: "stego-suite-python-kit.zip", label: "Download the Python kit" },
    exportFilename: "stego-suite-lsb-distinguishing-experiment.json",
  });
}
