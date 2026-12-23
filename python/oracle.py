"""The Stego Suite Challenge game for run_game.py: cover (0) or full LSB fill (1)."""

import secrets

from labkit.game import StegoGame

EXERCISES = ("full-lsb",)


def create_game(exercise="full-lsb", entropy=secrets.token_bytes):
    """A fresh game: a fair hidden bit, a fresh cover and, for a fill, fresh payload bits."""
    if exercise not in EXERCISES:
        raise ValueError(f"Unknown exercise {exercise!r}. This kit has: {', '.join(EXERCISES)}.")
    return StegoGame(entropy)
