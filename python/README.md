# Stego Suite Python Challenge kit

Write `def adversary(oracle) -> int:` and return `0` for the untouched cover or `1` for the full-capacity random LSB fill. `oracle.image()` may be called once and returns copied RGB bytes, width, height, the public payload-rate preset, and the classroom threshold.

Run the starter or worked program from this directory:

```bash
python3 run_game.py starters/detector.py --trials 100
python3 run_game.py solutions/pair_detector.py --trials 100
python3 -m unittest discover -s tests -v
```

The native game mirrors the browser contract without dependencies: every trial samples a fair class; marked trials sample fresh random payload bits and use the same deterministic cover formula and full-capacity spatial LSB replacement. The browser remains authoritative for the shipped TypeScript implementation. `fixtures/vectors.json` pins the cross-runtime RGB schema and two analytically derived pair-count cases longer than one block.
