"""Native mirror of the Stego Suite cover-or-full-LSB game."""

import math
import secrets

WIDTH = 64
HEIGHT = 64
SAMPLE_SEED = 37
PAYLOAD_RATE = 1
THRESHOLD = 0.5


class GameError(Exception):
    """A fail-closed game contract violation."""


def _clamp(value):
    return max(0, min(255, math.floor(value + 0.5)))


def _noise(x, y, seed):
    value = math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453
    return value - math.floor(value)


def sample_cover(width=WIDTH, height=HEIGHT, seed=SAMPLE_SEED):
    """Reproduce the browser lab's deterministic RGB sample generator."""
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


def embed_full(cover, payload):
    if len(payload) * 8 < len(cover):
        raise GameError("Payload randomness is too short for the carrier.")
    return bytes((value & 0xFE) | ((payload[index // 8] >> (7 - index % 8)) & 1) for index, value in enumerate(cover))


class StegoGame:
    """One fresh fair cover-or-full-capacity-LSB classification experiment."""

    def __init__(self, bit=None, payload=None, cover=None):
        self.bit = secrets.randbits(1) if bit is None else bit
        if type(self.bit) is not int or self.bit not in (0, 1):
            raise GameError("The fixture bit must be 0 or 1.")
        self.cover = sample_cover() if cover is None else bytes(cover)
        if len(self.cover) != WIDTH * HEIGHT * 3:
            raise GameError("The cover must contain exactly the declared RGB dimensions.")
        required = math.ceil(len(self.cover) / 8)
        self.payload = secrets.token_bytes(required) if payload is None else bytes(payload)
        if len(self.payload) != required:
            raise GameError("Payload randomness has the wrong length.")
        self.rgb = self.cover if self.bit == 0 else embed_full(self.cover, self.payload)
        self.calls = 0
        self.closed = False
        self.failure = None

    def _fail(self, error):
        if self.failure is None:
            self.failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self.failure

    def _open(self):
        if self.failure is not None:
            raise self.failure
        if self.closed:
            raise GameError("This game is already closed.")

    def image(self):
        self._open()
        try:
            if self.calls >= 1:
                raise GameError("image may be called once.")
            self.calls += 1
            return {
                "width": WIDTH,
                "height": HEIGHT,
                "rgb": bytes(self.rgb),
                "payload_rate": PAYLOAD_RATE,
                "threshold": THRESHOLD,
            }
        except Exception as error:
            self._fail(error)

    def finish(self, answer):
        self._open()
        if type(answer) is not int or answer not in (0, 1):
            self._fail(GameError("Return exactly integer 0 for cover or 1 for full LSB fill."))
        self.closed = True
        return answer == self.bit
