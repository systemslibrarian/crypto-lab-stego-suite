def adversary(oracle) -> int:
    sample = oracle.image()  # you may call image() once in each game
    rgb = sample["rgb"]
    # rgb is bytes: red, green, blue of pixel 0, then of pixel 1, and so on.
    # 64 * 64 pixels * 3 = 12,288 values, each from 0 to 255.
    print(sample["width"], sample["height"], len(rgb), list(rgb[:6]))
    # TODO: look at the values in rgb and decide.
    # Return 0 if you think the picture is an untouched cover.
    # Return 1 if you think every least significant bit was replaced (a full LSB fill).
    return 0
