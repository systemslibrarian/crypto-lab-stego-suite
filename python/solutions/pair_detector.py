import math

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
