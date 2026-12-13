def adversary(oracle) -> int:
    sample = oracle.image()
    rgb = sample["rgb"]
    # TODO: classify the copied RGB bytes as cover (0) or full LSB fill (1).
    _ = rgb
    return 0
