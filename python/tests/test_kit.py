"""Tests of the take-home kit: the same game, rules, refusals and results as the page.

Run them with:  python3 -m unittest discover -s tests
"""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from labkit import game as kit  # noqa: E402
from labkit.game import GameError, StegoGame, cover_parameters, embed_full, sample_cover  # noqa: E402
from oracle import EXERCISES, create_game  # noqa: E402
from solutions.pair_detector import adversary, pair_score  # noqa: E402

VECTORS = json.loads((ROOT / "fixtures" / "vectors.json").read_text(encoding="utf-8"))
SOLUTION = (ROOT / "solutions" / "pair_detector.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "detector.py").read_text(encoding="utf-8")
SEED_37 = bytes.fromhex("000000250000000000000000")


class Entropy:
    """Fixed draws in the order the game makes them: bit, cover parameters, then payload."""

    def __init__(self, bit, parameters=SEED_37, payload=None):
        self.draws = iter([bytes([bit]), parameters] + ([payload] if payload is not None else []))

    def __call__(self, size):
        value = next(self.draws, None)
        if value is None:
            value = hashlib.shake_256(b"kit test payload").digest(size)
        return value


class Direct:
    """Calls the game in this process, the way the solution file would see it (no conversion)."""

    def __init__(self, game):
        self._game = game

    def image(self):
        return self._game.image([])


def play(source, game, time_limit=run_game.TIME_LIMIT):
    with run_game.Runner(source, time_limit) as runner:
        return runner.play(game)


def stopped(source, game, time_limit=run_game.TIME_LIMIT):
    try:
        play(source, game, time_limit)
    except run_game.GameStopped as stop:
        return str(stop)
    raise AssertionError("the game should have stopped")


def program(body):
    return "def adversary(oracle) -> int:\n" + "".join(f"    {line}\n" for line in body.splitlines())


def shifted_score(rgb):
    """Control: the worked statistic with the pairs (1,2), (3,4), ... instead of (0,1), (2,3), ..."""
    histogram = [0] * 257
    for value in rgb:
        histogram[value] += 1
    chi_square = 0.0
    used = 0
    for odd in range(1, 256, 2):
        expected = (histogram[odd] + histogram[odd + 1]) / 2.0
        if expected > 0:
            chi_square += (histogram[odd] - expected) ** 2 / expected
            used += 1
    from solutions.pair_detector import _gamma_q
    return _gamma_q(max(1, used - 1) / 2.0, chi_square / 2.0)


class Fixture(unittest.TestCase):
    def test_pair_count_arithmetic(self):
        for case in VECTORS["cases"]:
            rgb = bytes.fromhex(case["rgb_hex"])
            self.assertEqual(int(pair_score(rgb) > VECTORS["threshold"]), case["expected_guess"], case["label"])

    def test_cover_parameters_and_windows(self):
        self.assertGreaterEqual(len(VECTORS["cover_cases"]), 3)
        for case in VECTORS["cover_cases"]:
            raw = bytes.fromhex(case["parameters_hex"])
            self.assertEqual(cover_parameters(raw), (case["seed"], case["source_width"], case["source_height"], case["x"], case["y"]))
            self.assertEqual(hashlib.sha256(sample_cover(raw)).hexdigest(), case["sha256"], case["label"])
        self.assertEqual(hashlib.sha256(sample_cover(SEED_37)).hexdigest(), VECTORS["production_cover_sha256"])
        self.assertEqual(cover_parameters(b"\xff" * 12), (0xFFFFFFFF, 127, 127, 63, 63))
        self.assertEqual(len(sample_cover(b"\xff" * 12)), 64 * 64 * 3)
        for bad in (bytes(11), bytes(13), bytearray(12), "0" * 12):
            with self.assertRaisesRegex(GameError, "invalid cover sample"):
                cover_parameters(bad)

    def test_full_fill_uses_every_payload_bit(self):
        cover = sample_cover(SEED_37)
        stego = embed_full(cover, b"\xaa" * 1536)
        self.assertEqual(hashlib.sha256(stego).hexdigest(), VECTORS["production_aa_fill_sha256"])
        payload = bytes((index * 167 + 13) & 0xFF for index in range(1536))
        marked = StegoGame(Entropy(1, SEED_37, payload)).image()["rgb"]
        for index, value in enumerate(marked):
            self.assertEqual(value >> 1, cover[index] >> 1)
            self.assertEqual(value & 1, (payload[index // 8] >> (7 - index % 8)) & 1)
        with self.assertRaisesRegex(GameError, "invalid payload sample"):
            StegoGame(Entropy(1, SEED_37, bytes(1535)))


class GameRules(unittest.TestCase):
    def test_constants_and_what_image_returns(self):
        self.assertEqual(EXERCISES, ("full-lsb",))
        self.assertEqual((kit.WIDTH, kit.HEIGHT, kit.SOURCE_SIZES, kit.COVER_PARAMETER_BYTES, kit.PAYLOAD_BYTES), (64, 64, 64, 12, 1536))
        sample = StegoGame(Entropy(0)).image()
        self.assertEqual(set(sample), {"width", "height", "rgb", "payload_rate", "threshold"})
        self.assertEqual((sample["width"], sample["height"], sample["payload_rate"], sample["threshold"]), (64, 64, 1, 0.5))
        self.assertEqual(hashlib.sha256(sample["rgb"]).hexdigest(), VECTORS["production_cover_sha256"])

    def test_fresh_bit_cover_and_payload_in_every_game(self):
        draws = []

        def recording(size):
            value = os.urandom(size)
            draws.append(size)
            return value

        bits = []
        rows = set()
        for _ in range(24):
            game = create_game(entropy=recording)
            bits.append(game._bit)
            rows.add(game.image()["rgb"][:192])
        self.assertEqual(set(bits), {0, 1})
        self.assertEqual(len(rows), 24)  # no first row comes back: a new cover in every game
        self.assertEqual(draws.count(1), 24)
        self.assertEqual(draws.count(12), 24)
        self.assertEqual(draws.count(1536), bits.count(1))  # new payload bits for every fill
        self.assertEqual(kit.secrets.token_bytes, create_game.__defaults__[1])  # the default draws come from secrets

    def test_win_rule_and_outcome_words(self):
        for bit in (0, 1):
            outcome = StegoGame(Entropy(bit)).finish(bit)
            self.assertTrue(outcome.won)
            self.assertEqual((outcome.bit, outcome.guess, outcome.title), (bit, bit, "Correct answer"))
            picture = "a cover (0)" if bit == 0 else "a full LSB fill (1)"
            self.assertEqual(outcome.detail, f"You returned {bit}. This game's picture was {picture}.")
            lost = StegoGame(Entropy(bit)).finish(1 - bit)
            self.assertFalse(lost.won)
            self.assertEqual(lost.title, "Wrong answer")

    def test_refusals_in_the_page_order_and_sticky(self):
        game = StegoGame(Entropy(0))
        with self.assertRaisesRegex(GameError, "^image takes no argument.$"):
            game.image(b"")
        with self.assertRaisesRegex(GameError, "^image takes no argument.$"):
            game.image()  # the first refusal stays
        with self.assertRaisesRegex(GameError, "takes no argument"):
            game.finish(0)
        for argument in (None, []):
            self.assertEqual(StegoGame(Entropy(1)).image(argument)["width"], 64)
        for argument in (0, False, "", {}, [[]], b""):
            with self.assertRaisesRegex(GameError, "takes no argument"):
                StegoGame(Entropy(1)).image(argument)
        twice = StegoGame(Entropy(1))
        twice.image()
        with self.assertRaisesRegex(GameError, "^image may be called once.$"):
            twice.image()
        with self.assertRaisesRegex(GameError, "may be called once"):
            twice.finish(1)
        for answer in (True, False, -1, 2, "0", None, 1.0):
            with self.assertRaisesRegex(GameError, "^Return exactly integer 0 or 1.$"):
                StegoGame(Entropy(0)).finish(answer)
        closed = StegoGame(Entropy(0))
        closed.finish(0)
        with self.assertRaisesRegex(GameError, "^This game is already closed.$"):
            closed.image()
        with self.assertRaisesRegex(GameError, "already closed"):
            closed.finish(0)


class Programs(unittest.TestCase):
    def test_solution_wins_and_the_controls_do_not(self):
        detector = shifted = constant = 0
        trials = 60
        for trial in range(trials):
            bit = trial & 1
            seed = trial.to_bytes(4, "big")
            parameters = hashlib.shake_256(b"cover" + seed).digest(12)
            payload = hashlib.shake_256(b"payload" + seed).digest(1536)
            game = StegoGame(Entropy(bit, parameters, payload))
            oracle = Direct(game)
            guess = adversary(oracle)
            rgb = game._rgb
            detector += game.finish(guess).won
            shifted += int(shifted_score(rgb) > 0.5) == bit
            constant += 0 == bit
        self.assertGreaterEqual(detector, 58)
        self.assertTrue(18 <= shifted <= 42, shifted)
        self.assertEqual(constant, trials // 2)

    def test_remembering_earlier_pictures_does_not_win(self):
        seen = set()
        wins = 0
        trials = 60
        for trial in range(trials):
            game = create_game()
            rgb = game.image()["rgb"]
            guess = 0 if rgb[:192] in seen or hashlib.sha256(rgb).hexdigest() == VECTORS["production_cover_sha256"] else 1
            seen.add(rgb[:192])
            wins += game.finish(guess).won
        self.assertTrue(15 <= wins <= 45, wins)

    def test_solution_and_starter_files(self):
        for bit in (0, 1):
            self.assertTrue(play(SOLUTION, StegoGame(Entropy(bit))).won)
        self.assertIn("# TODO", STARTER)
        self.assertEqual(play(STARTER, StegoGame(Entropy(1))).guess, 0)

    def test_the_program_gets_only_image(self):
        for body, message in [
            ("return oracle._bit", "The oracle has no method '_bit'. This game offers: image."),
            ("return oracle.bit", "The oracle has no method 'bit'. This game offers: image."),
            ("return 0 if oracle.image()['rgb'] == oracle._rgb else 1", "The oracle has no method '_rgb'. This game offers: image."),
            ("return oracle.finish(1)", "The oracle has no method 'finish'. This game offers: image."),
            ("oracle._calls = 0\nreturn 1", "The oracle is read-only."),
        ]:
            self.assertTrue(stopped(program(body), StegoGame(Entropy(1))).endswith(message), body)

    def test_the_game_is_not_in_the_program_process(self):
        search = program(
            "import gc, sys\n"
            "for value in gc.get_objects():\n"
            "    if type(value).__name__ == 'StegoGame' or (isinstance(value, dict) and isinstance(value.get('_bit'), int) and isinstance(value.get('_rgb'), (bytes, bytearray))):\n"
            "        raise RuntimeError('found the game')\n"
            "frame = sys._getframe()\n"
            "while frame is not None:\n"
            "    if any(type(v).__name__ == 'StegoGame' for v in frame.f_locals.values()):\n"
            "        raise RuntimeError('found the game')\n"
            "    frame = frame.f_back\n"
            "return 1"
        )
        self.assertTrue(play(search, StegoGame(Entropy(1))).won)
        # The same search finds a game made in its own process, so it would notice a leak.
        made_here = search.replace("import gc, sys\n", "import gc, sys\n    from labkit.game import StegoGame\n    kept = StegoGame()\n", 1)
        self.assertIn("found the game", stopped(made_here, StegoGame(Entropy(1))))

    def test_page_conversions(self):
        for argument in ("", "None", "[]", "()"):
            self.assertTrue(play(program(f"s = oracle.image({argument})\nreturn 1 if len(s['rgb']) == 12288 else 0"), StegoGame(Entropy(1))).won, argument)
        self.assertTrue(play(program("oracle.image()\nreturn True"), StegoGame(Entropy(1))).won)
        self.assertTrue(play(program("oracle.image()\nreturn False"), StegoGame(Entropy(0))).won)
        self.assertTrue(play(program("return 1"), StegoGame(Entropy(1))).won)  # no call is allowed

    def test_refusals_end_the_game_even_when_caught(self):
        cases = [
            ("oracle.image()\ntry:\n    oracle.image()\nexcept Exception:\n    pass\nreturn 1", "image may be called once."),
            ("try:\n    oracle.image(0)\nexcept Exception:\n    pass\nreturn 1", "image takes no argument."),
            ("oracle.image(b'')\nreturn 1", "image takes no argument."),
            ("oracle.image(1, 2)\nreturn 1", "image takes no argument."),
            ("try:\n    oracle.image([2 ** 60])\nexcept Exception:\n    pass\nreturn 1", "is too large to send"),
            ("return 1.0", "adversary(oracle) must return the number 0 or 1."),
            ("return 2", "adversary(oracle) must return the number 0 or 1."),
            ("return '1'", "adversary(oracle) must return the number 0 or 1."),
            ("return [1]", "adversary(oracle) must return the number 0 or 1."),
            ("pass", "finished without returning anything"),
            ("raise ValueError('student test failure')", "Line 2: ValueError: student test failure"),
            ("raise SystemExit(0)", "SystemExit"),
        ]
        for number, (body, message) in enumerate(cases):
            bit = number & 1  # both worlds refuse alike
            self.assertIn(message, stopped(program(body), StegoGame(Entropy(bit))), body)

    def test_async_programs_must_await(self):
        awaited = "async def adversary(oracle) -> int:\n    s = await oracle.image()\n    return 1\n"
        self.assertTrue(play(awaited, StegoGame(Entropy(1))).won)
        forgot = "async def adversary(oracle) -> int:\n    oracle.image()\n    return 1\n"
        self.assertIn("Await every oracle.image call", stopped(forgot, StegoGame(Entropy(1))))

    def test_time_limit(self):
        self.assertEqual(run_game.TIME_LIMIT, 4.0)
        self.assertIn("took longer than 0.5 seconds", stopped(program("while True:\n    pass"), StegoGame(Entropy(0)), time_limit=0.5))

    def test_summary_counts_both_worlds(self):
        outcomes = [StegoGame(Entropy(bit)).finish(guess) for bit, guess in ((1, 1), (1, 1), (0, 0), (0, 1))]
        lines = run_game.summary(outcomes)
        self.assertEqual(lines[0], "3/4 wins, success rate 75.00%")
        self.assertTrue(lines[1].startswith("advantage 2 x success - 1 = +0.5000"))
        self.assertIn("bit 1 (full LSB fill): 2 games, you returned 0 in 0, 1 in 2", lines)
        self.assertIn("bit 0 (cover): 2 games, you returned 0 in 1, 1 in 1", lines)

    def test_run_game_as_a_command(self):
        def command(*arguments):
            return subprocess.run(
                [sys.executable, str(ROOT / "run_game.py"), *arguments],
                capture_output=True, text=True, cwd=tempfile.gettempdir(), timeout=120,
                env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
            )

        solution = str(ROOT / "solutions" / "pair_detector.py")
        result = command(solution, "--trials", "12")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("12/12 wins, success rate 100.00%", result.stdout)
        self.assertEqual(result.stdout.count("WIN "), 12)
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text(program("return oracle._bit"), encoding="utf-8")
            refused = command(str(cheat), "--trials", "3")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("game 1 stopped: Line 2: AttributeError: The oracle has no method '_bit'", refused.stdout)
        self.assertIn("never counted as a loss", refused.stdout)
        self.assertNotEqual(command(solution, "--trials", "0").returncode, 0)


if __name__ == "__main__":
    unittest.main()
