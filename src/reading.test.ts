import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXHIBIT_NOTES, READING_LIST, withReading } from "./reading";

const expected = [
  "10.1007/10719724_5",
  "10.1117/12.465263",
  "10.1007/3-540-45496-9_21",
  "10.1007/978-1-4684-4730-9_5",
  "10.1109/5.771065",
  "10.1109/TIFS.2012.2190402",
  "10.1186/1687-417x-2014-1",
  "10.48550/arXiv.1410.6656",
] as const;

/** The first five sources were checked on 12 December 2026; the three added later on 23 December 2026. */
const added = new Set<string>(["10.1117/12.465263", "10.1109/5.771065", "10.1186/1687-417x-2014-1"]);

/** The exhibits the notes name, with the element id of each on the page. */
const exhibitIds: Readonly<Record<string, string>> = {
  "Exhibit 1 — Steganography vs Cryptography": "exhibit-1",
  "Exhibit 2 — LSB Substitution": "exhibit-2",
  "Exhibit 3 — Chi-Squared Steganalysis": "exhibit-3",
  "Exhibit 4 — DCT-Domain Embedding": "exhibit-4",
  "Exhibit 5 — Adaptive Embedding": "exhibit-5",
  "Exhibit 6 — Steganography in the Real World": "exhibit-6",
  Challenge: "challenge-host",
};

describe("Further reading data", () => {
  it("pins the eight selected catalog sources and registry check dates", () => {
    expect(READING_LIST.map((record) => record.doi)).toEqual(expected);
    expect(READING_LIST.map((record) => record.catalogId)).toEqual([
      "CL18608", "CL27425", "CL18616", "CL29764", "CL18600", "CL27600", "CL18596", "ARX-1410.6656v1",
    ]);
    expect(READING_LIST.every((record) => record.checkedUtc === (added.has(record.doi) ? "2026-12-23" : "2026-12-12"))).toBe(true);
    const page = readFileSync("index.html", "utf8");
    const markup = page.slice(
      page.indexOf("<!-- BEGIN GENERATED FURTHER READING -->"),
      page.indexOf("<!-- END GENERATED FURTHER READING -->"),
    );
    for (const doi of expected) {
      expect(markup).toContain(`href="https://doi.org/${doi}"`);
      expect(markup).toContain(`>doi:${doi}</a>`);
    }
  });

  it("names only real exhibit ids and keeps Challenge card notes free of decimal fractions", () => {
    const source = readFileSync("src/main.ts", "utf8");
    const named = new Set<string>();
    for (const record of READING_LIST) {
      for (const label of record.label.split(", ")) {
        named.add(label);
        expect(record.note).toContain(`${label}: `);
      }
    }
    expect([...named].sort()).toEqual(Object.keys(exhibitIds).sort());
    for (const id of Object.values(exhibitIds)) expect(source).toContain(`id="${id}"`);
    const card = withReading("challenge", { construction: "c", game: "g", budget: "b", predict: "p" });
    expect(card.notes).toHaveLength(2);
    expect(card.notes?.join(" ")).not.toMatch(/\b\d+\.\d+\b/);
    // Each sentence on the Challenge card is the one that closes that source's Further reading note.
    for (const entry of EXHIBIT_NOTES.challenge) {
      const record = READING_LIST.find((item) => item.doi === entry.paper);
      expect(record?.note.endsWith(`Challenge: ${entry.why}`)).toBe(true);
    }
  });

  it("keeps README source links synchronized", () => {
    const readme = readFileSync("README.md", "utf8");
    for (const doi of expected) expect(readme).toContain(`doi:${doi}`);
  });
});
