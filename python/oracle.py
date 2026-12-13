"""Home-practice entry point for the Stego Suite Challenge."""

from labkit.game import StegoGame


def create_game(bit=None):
    return StegoGame(bit=bit)
