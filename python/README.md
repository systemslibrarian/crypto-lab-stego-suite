# Stego Suite Python Challenge kit

Practise the page's Challenge on your own computer. You need Python 3.10 or newer and nothing else.

## Start here

```bash
python3 run_game.py starters/detector.py --trials 10
python3 run_game.py solutions/pair_detector.py --trials 200
python3 -m unittest discover -s tests -v
```

Open `starters/detector.py`, write your idea where it says `# TODO`, and run it again.

## The game: cover or full LSB fill

Each game flips a fair coin (the hidden bit):

- **0: cover.** A new picture from the lab's sample-picture generator, unchanged.
- **1: full LSB fill.** A new cover in which every red, green and blue value got a random last bit
  (its least significant bit, LSB). A value changes by at most 1.

The cover is new in every game: the generator draws a picture with a random seed and a random size
(64 to 127 pixels wide and high), and the game cuts a random 64 × 64 window out of it. So you cannot
win by remembering an earlier picture.

## What your program gets and returns

Write `def adversary(oracle) -> int:`.

`oracle.image()` returns a dict:

| key | value |
| --- | --- |
| `width`, `height` | 64 and 64 |
| `rgb` | 12,288 bytes: red, green and blue of pixel 0, then of pixel 1, and so on, row by row |
| `payload_rate` | always 1: the whole picture is filled in a fill game |
| `threshold` | 0.5, the score limit of Exhibit 3 |

Return exactly `0` (cover) or `1` (full LSB fill). `True` and `False` count as 1 and 0, as on the page.

## How to win and what stops a run

You win a game when you return the hidden bit. The success rate is the share of games you win;
the advantage is 2 × success rate − 1. A program that always returns the same number wins about half
of the games.

As on the page:

- `image()` takes no argument, and you may call it once in each game.
- Each game may take at most 4 seconds.
- An argument, a second call, an answer that is not 0 or 1, an error or the time limit stops the whole run, even if
  your program catches the error. A stopped game is never counted as a loss.
- Your program runs in a separate Python process. It gets `oracle.image` and nothing else: the
  hidden bit, the cover and the payload bits stay in the game's process.

## What to expect

The worked program in `solutions/pair_detector.py` uses the pair-count test of Exhibit 3. It is right
in nearly every game here, because a full fill makes the two counts in every pair (0, 1), (2, 3), …
almost equal, while these computer-made covers have very unequal pairs. The same program with the
pairs shifted by one value, (1, 2), (3, 4), …, stays near 50%. A constant answer also stays near 50%.

## What is in the kit

| file | what it is |
| --- | --- |
| `run_game.py` | plays fresh games against your program and prints the wins |
| `oracle.py`, `labkit/game.py` | the game: the cover, the fill, the rules and the words of the page |
| `labkit/helpers.py` | the byte helpers that the page also gives your program |
| `starters/detector.py` | the starter program |
| `solutions/pair_detector.py` | the worked program, with comments |
| `fixtures/vectors.json` | values that the page's tests and the kit's tests both reproduce |
| `tests/test_kit.py` | tests of the kit's rules |

The page is the reference: the kit follows its rules, limits and messages.
