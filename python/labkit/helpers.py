"""Byte helpers shared with the browser Challenge."""

__all__ = ["hex", "xor", "blocks", "concat", "equal", "complement", "fill"]


def hex(text):
    if not isinstance(text, str):
        raise TypeError("hex: pass hexadecimal text, for example hex('00ff').")
    return bytes.fromhex(text)


def _as_bytes(value, name, helper):
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value)
    if isinstance(value, (list, tuple)) and all(type(item) is int and 0 <= item <= 255 for item in value):
        return bytes(value)
    raise TypeError(f"{helper}: {name} must be bytes or a list of numbers from 0 through 255.")


def xor(*parts):
    if len(parts) < 2:
        raise TypeError("xor: give at least two byte strings.")
    arrays = [_as_bytes(part, f"argument {index + 1}", "xor") for index, part in enumerate(parts)]
    size = len(arrays[0])
    if any(len(array) != size for array in arrays):
        raise ValueError("xor: all inputs must have the same length.")
    return bytes(value for value in (0 for _ in range(size))) if not arrays else bytes(
        __import__("functools").reduce(lambda left, right: left ^ right, (array[index] for array in arrays), 0)
        for index in range(size)
    )


def blocks(data, size=16):
    raw = _as_bytes(data, "its first argument", "blocks")
    if type(size) is not int or size < 1:
        raise ValueError("blocks: the block size must be a positive whole number.")
    if len(raw) % size:
        raise ValueError(f"blocks: {len(raw)} bytes do not split into whole {size}-byte blocks.")
    return [raw[index:index + size] for index in range(0, len(raw), size)]


def concat(*parts):
    return b"".join(_as_bytes(part, f"argument {index + 1}", "concat") for index, part in enumerate(parts))


def equal(left, right):
    return _as_bytes(left, "the first argument", "equal") == _as_bytes(right, "the second argument", "equal")


def complement(data):
    return bytes(value ^ 0xFF for value in _as_bytes(data, "its argument", "complement"))


def fill(length, value=0):
    if type(length) is not int or not 0 <= length <= 4096:
        raise ValueError("fill: the length must be a whole number from 0 through 4096.")
    if type(value) is not int or not 0 <= value <= 255:
        raise ValueError("fill: the byte value must be a whole number from 0 through 255.")
    return bytes([value]) * length
