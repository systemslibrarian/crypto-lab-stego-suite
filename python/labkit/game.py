"""The Stego Suite Challenge on your own computer: cover or full LSB fill.

For this classroom game only. It follows the page: the same fresh cover (the lab's
sample-picture generator with a random seed and size, cut to a random 64 x 64
window), the same full LSB fill, the same limits, the same order of checks and the
same words. run_game.py keeps this game in its own process; your program talks to
it only through oracle.image().
"""

import math
import secrets

WIDTH = 64
HEIGHT = 64
SOURCE_SIZES = 64            # the generator's picture is 64 to 127 pixels wide and high
COVER_PARAMETER_BYTES = 12   # seed (4 bytes), width, height, window left, window top (2 bytes each)
PAYLOAD_BYTES = WIDTH * HEIGHT * 3 // 8
PAYLOAD_RATE = 1
THRESHOLD = 0.5              # DETECT_THRESHOLD in src/lib/chi.ts

NO_ARGUMENT = "image takes no argument."
ONE_CALL = "image may be called once."
CLOSED = "This game is already closed."
GUESS = "Return exactly integer 0 or 1."


class GameError(Exception):
    """A broken rule. It ends the game; it is never counted as a loss."""


class Outcome:
    """The result of one finished game, with the page's title and detail."""

    __slots__ = ("won", "bit", "guess", "title", "detail")

    def __init__(self, bit, guess):
        self.bit = bit
        self.guess = guess
        self.won = guess == bit
        self.title = "Correct answer" if self.won else "Wrong answer"
        picture = "a cover (0)" if bit == 0 else "a full LSB fill (1)"
        self.detail = f"You returned {guess}. This game's picture was {picture}."


def _round(value):
    """Math.round in JavaScript: halves go up."""
    return math.floor(value + 0.5)


def _clamp(value):
    return max(0, min(255, _round(value)))


def _noise(x, y, seed):
    value = math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453
    return value - math.floor(value)


def sample_picture(width, height, seed):
    """The lab's sample-picture generator (createSampleImageData in src/lib/image.ts) as RGB bytes."""
    data = bytearray(width * height * 3)
    for y in range(height):
        for x in range(width):
            t = y / height
            nx = x / width
            noise = _noise(x, y, seed)
            hills = math.sin(nx * math.pi * 6) * 0.5 + 0.5
            sky_mix = 0.58 - t
            ground_fade = min(1, max(0, (t - 0.4) / 0.25))
            red = _clamp(40 + 95 * hills + 30 * noise * ground_fade + 70 * max(0, sky_mix))
            green = _clamp(65 + 110 * hills + 70 * t + 25 * noise * ground_fade)
            blue = _clamp(90 + 80 * t + 20 * noise * ground_fade + 80 * max(0, sky_mix))
            if y > height * 0.58:
                texture = _noise(x * 2, y * 2, seed + 9) * 60
                green = _clamp(green + texture)
                red = _clamp(red + texture * 0.3)
                blue = _clamp(blue + (_noise(x * 2 + 1, y * 2 + 1, seed + 21) - 0.5) * 44)
            index = (y * width + x) * 3
            data[index:index + 3] = bytes((red, green, blue))
    return bytes(data)


def cover_parameters(random):
    """Read (seed, width, height, x, y) from 12 random bytes, big-endian, as the page does."""
    if not isinstance(random, bytes) or len(random) != COVER_PARAMETER_BYTES:
        raise GameError("Random source returned an invalid cover sample.")

    def word(at):
        return random[at] << 8 | random[at + 1]

    seed = int.from_bytes(random[0:4], "big")
    source_width = WIDTH + word(4) % SOURCE_SIZES
    source_height = HEIGHT + word(6) % SOURCE_SIZES
    x = word(8) % (source_width - WIDTH + 1)
    y = word(10) % (source_height - HEIGHT + 1)
    return seed, source_width, source_height, x, y


def sample_cover(random):
    """The cover for these 12 random bytes: the 64 x 64 window of the lab's sample picture."""
    seed, source_width, source_height, x, y = cover_parameters(random)
    source = sample_picture(source_width, source_height, seed)
    row = WIDTH * 3
    return b"".join(
        source[((y + line) * source_width + x) * 3:((y + line) * source_width + x) * 3 + row]
        for line in range(HEIGHT)
    )


def embed_full(cover, payload):
    """Full LSB replacement: value i keeps its upper 7 bits and gets payload bit i (most significant bit first)."""
    if len(payload) * 8 < len(cover):
        raise GameError("Random source returned an invalid payload sample.")
    return bytes((value & 0xFE) | ((payload[index // 8] >> (7 - index % 8)) & 1) for index, value in enumerate(cover))


class StegoGame:
    """One fresh game. The hidden bit, the cover and the payload stay inside this object."""

    def __init__(self, entropy=secrets.token_bytes):
        sample = entropy(1)
        if not isinstance(sample, bytes) or len(sample) != 1:
            raise GameError("Random source returned an invalid hidden-bit sample.")
        self._bit = sample[0] & 1
        cover = sample_cover(entropy(COVER_PARAMETER_BYTES))
        if self._bit == 0:
            self._rgb = cover
        else:
            payload = entropy(PAYLOAD_BYTES)
            if not isinstance(payload, bytes) or len(payload) != PAYLOAD_BYTES:
                raise GameError("Random source returned an invalid payload sample.")
            self._rgb = embed_full(cover, payload)
        self._calls = 0
        self._closed = False
        self._failure = None

    def _fail(self, message):
        if self._failure is None:
            self._failure = GameError(message)
        raise self._failure

    def _check_open(self):
        if self._failure is not None:
            raise self._failure
        if self._closed:
            raise GameError(CLOSED)

    def image(self, argument=None):
        """image() -> dict with width, height, rgb, payload_rate and threshold. One call per game."""
        self._check_open()
        if not (argument is None or argument == []):
            self._fail(NO_ARGUMENT)
        if self._calls >= 1:
            self._fail(ONE_CALL)
        self._calls += 1
        return {
            "width": WIDTH,
            "height": HEIGHT,
            "rgb": bytes(self._rgb),
            "payload_rate": PAYLOAD_RATE,
            "threshold": THRESHOLD,
        }

    def finish(self, answer):
        """Score the answer (exactly 0 or 1) and close the game."""
        self._check_open()
        if type(answer) is not int or answer not in (0, 1):
            self._fail(GUESS)
        self._closed = True
        return Outcome(self._bit, answer)
