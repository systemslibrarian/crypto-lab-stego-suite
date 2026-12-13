import json
import hashlib
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from labkit.game import GameError, StegoGame, embed_full, sample_cover
from solutions.pair_detector import adversary, pair_score


class KitTests(unittest.TestCase):
    def setUp(self):
        self.vectors = json.loads((ROOT / "fixtures" / "vectors.json").read_text(encoding="utf-8"))

    def test_shared_browser_python_fixture_arithmetic(self):
        for case in self.vectors["cases"]:
            rgb = bytes.fromhex(case["rgb_hex"])
            guess = int(pair_score(rgb) > self.vectors["threshold"])
            self.assertEqual(guess, case["expected_guess"])

    def test_known_detector_and_constant_control_have_the_predicted_ranges(self):
        detector_wins = 0
        constant_wins = 0
        trials = 400
        cover = sample_cover()
        for trial in range(trials):
            bit = trial & 1
            payload = bytes(((trial * 73 + index * 29 + 11) & 0xFF) for index in range(len(cover) // 8))
            detector_wins += int(StegoGame(bit, payload, cover).finish(adversary(StegoGame(bit, payload, cover))))
            constant_wins += int(StegoGame(bit, payload, cover).finish(0))
        self.assertGreater(detector_wins / trials, 0.95)
        self.assertLessEqual(detector_wins / trials, 1)
        self.assertEqual(constant_wins, trials // 2)

    def test_native_cover_and_embedding_match_the_declared_shape(self):
        cover = sample_cover()
        self.assertEqual(len(cover), 64 * 64 * 3)
        self.assertEqual(hashlib.sha256(cover).hexdigest(), self.vectors["production_cover_sha256"])
        payload = bytes([0xAA]) * (len(cover) // 8)
        stego = embed_full(cover, payload)
        self.assertEqual(hashlib.sha256(stego).hexdigest(), self.vectors["production_aa_fill_sha256"])
        self.assertEqual(len(stego), len(cover))
        self.assertTrue(all(abs(left - right) <= 1 for left, right in zip(cover, stego)))

    def test_contract_budgets_types_and_closed_state_fail_closed(self):
        game = StegoGame(0, bytes(1536))
        sample = game.image()
        self.assertEqual(set(sample), {"width", "height", "rgb", "payload_rate", "threshold"})
        with self.assertRaisesRegex(GameError, "once"):
            game.image()
        with self.assertRaisesRegex(GameError, "once"):
            game.finish(0)
        for answer in (True, False, -1, 2, "0", None):
            invalid = StegoGame(0, bytes(1536))
            with self.assertRaisesRegex(GameError, "exactly integer"):
                invalid.finish(answer)


if __name__ == "__main__":
    unittest.main()
