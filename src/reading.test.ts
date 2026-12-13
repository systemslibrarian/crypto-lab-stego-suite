import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { READING_DATA, readingSectionMarkup, withReading } from "./reading";

const expected = [
  "10.1007/10719724_5",
  "10.1007/3-540-45496-9_21",
  "10.1007/978-1-4684-4730-9_5",
  "10.1109/TIFS.2012.2190402",
  "10.48550/arXiv.1410.6656",
] as const;

describe("Further reading data", () => {
  it("pins the five selected catalog sources and registry check date", () => {
    expect(Object.values(READING_DATA.papers).map((paper) => paper.doi)).toEqual(expected);
    expect(Object.values(READING_DATA.papers).map((paper) => paper.library)).toEqual([
      "CL18608", "CL18616", "CL29764", "CL27600", "ARX-1410.6656v1",
    ]);
    expect(Object.values(READING_DATA.papers).every((paper) => paper.checkedUtc === "2026-12-12")).toBe(true);
    const markup = readingSectionMarkup();
    for (const doi of expected) {
      expect(markup).toContain(`href="https://doi.org/${doi}"`);
      expect(markup).toContain(`>doi:${doi}</a>`);
    }
  });

  it("names only real exhibit ids and keeps Challenge card notes free of decimal fractions", () => {
    const source = readFileSync("src/main.ts", "utf8");
    for (const id of ["exhibit-1", "exhibit-2", "exhibit-3", "exhibit-4", "exhibit-5", "exhibit-6"]) {
      expect(source).toContain(`id="${id}"`);
    }
    expect(source).toContain('id="challenge-host"');
    const card = withReading("challenge", { construction: "c", game: "g", budget: "b", predict: "p" });
    expect(card.notes?.join(" ")).not.toMatch(/\b\d+\.\d+\b/);
  });

  it("keeps README source links synchronized", () => {
    const readme = readFileSync("README.md", "utf8");
    for (const doi of expected) expect(readme).toContain(`doi:${doi}`);
  });
});
