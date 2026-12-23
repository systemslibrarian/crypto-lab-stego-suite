import {
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from "crypto-lab-hidden-bit/experiments";
import readingList from "./reading.json";

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). Relevant sections
 * were read before its notes were written. DOI metadata was checked against Crossref, with the
 * expected DataCite fallback, on 12 December 2026. */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string;
  readonly catalogId: string;
  readonly checkedUtc: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

/** The Challenge card also points at two sources from inside its own panel: the Further reading
 * entries with these DOIs, under the short names the card's links show. */
const PAIR_ATTACK = "10.1007/10719724_5";
const STEG_EXPOSE = "10.48550/arXiv.1410.6656";
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [PAIR_ATTACK]: "Westfeld and Pfitzmann (2000)",
  [STEG_EXPOSE]: "Boehm (2014)",
};

function paperFromList(doi: string): ReadingPaper {
  const record = READING_LIST.find((entry) => entry.doi === doi);
  if (!record) throw new Error(`The Challenge cites ${doi}, which is not in src/reading.json.`);
  return {
    doi: record.doi,
    cite: record.citation.replace(/\.$/, ""),
    short: SHORT_NAMES[doi]!,
    library: record.catalogId,
    checkedUtc: record.checkedUtc,
  };
}

/** Panel id (an element id on the page) to the Further reading entries its card cites, with the
 * card's own sentence. The same sentences close those entries' notes in src/reading.json. */
export const EXHIBIT_NOTES = {
  challenge: [
    { paper: PAIR_ATTACK, why: "The pair-count attack gives the statistic that the worked program uses to tell a cover from a full LSB fill." },
    { paper: STEG_EXPOSE, why: "It measures LSB detectors at many thresholds on many images, which is why the Challenge measures a success rate instead of trusting one score." },
  ],
} as const;

const CARD_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((doi) => [doi, paperFromList(doi)])),
  exhibits: EXHIBIT_NOTES,
  labels: {},
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(CARD_READING, id, card);
}
