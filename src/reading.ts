import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from "crypto-lab-hidden-bit/experiments";

/** Relevant sections were read before these notes were written. DOI metadata
 * was checked against Crossref, with the expected DataCite fallback, on
 * 12 December 2026. */
export const READING_DATA = {
  papers: {
    pairAttack: {
      doi: "10.1007/10719724_5",
      cite: "Andreas Westfeld and Andreas Pfitzmann, “Attacks on Steganographic Systems,” Lecture Notes in Computer Science, 2000, pp. 61–76",
      short: "Westfeld and Pfitzmann (2000)",
      library: "CL18608",
      checkedUtc: "2026-12-12",
    },
    f5: {
      doi: "10.1007/3-540-45496-9_21",
      cite: "Andreas Westfeld, “F5—A Steganographic Algorithm,” Lecture Notes in Computer Science, 2001, pp. 289–302",
      short: "Westfeld (2001)",
      library: "CL18616",
      checkedUtc: "2026-12-12",
    },
    prisoners: {
      doi: "10.1007/978-1-4684-4730-9_5",
      cite: "Gustavus J. Simmons, “The Prisoners’ Problem and the Subliminal Channel,” Advances in Cryptology, 1984, pp. 51–67",
      short: "Simmons (1984)",
      library: "CL29764",
      checkedUtc: "2026-12-12",
    },
    richModels: {
      doi: "10.1109/TIFS.2012.2190402",
      cite: "Jessica Fridrich and Jan Kodovsky, “Rich Models for Steganalysis of Digital Images,” IEEE Transactions on Information Forensics and Security, vol. 7, no. 3, 2012, pp. 868–882",
      short: "Fridrich and Kodovsky (2012)",
      library: "CL27600",
      checkedUtc: "2026-12-12",
    },
    stegExpose: {
      doi: "10.48550/arXiv.1410.6656",
      cite: "Benedikt Boehm, “StegExpose - A Tool for Detecting LSB Steganography,” arXiv, 2014",
      short: "Boehm (2014)",
      library: "ARX-1410.6656v1",
      checkedUtc: "2026-12-12",
    },
  },
  exhibits: {
    "exhibit-1": [
      { paper: "prisoners", why: "The prisoners-and-warden model separates covert communication from ordinary secrecy and supplies the threat vocabulary used here." },
    ],
    "exhibit-2": [
      { paper: "pairAttack", why: "Sections four point one and four point two explain how replacement changes adjacent value-pair counts and motivates the LSB walkthrough." },
    ],
    "exhibit-3": [
      { paper: "pairAttack", why: "Section four point two gives the pair-count chi-square attack that this exhibit implements as a deliberately narrow classroom detector." },
      { paper: "stegExpose", why: "The detector construction, threshold sweep and ROC evaluation show why a score must be interpreted against a stated operating point." },
    ],
    "exhibit-4": [
      { paper: "f5", why: "The F5 construction introduces coefficient-domain embedding, matrix encoding and shrinkage handling behind this inspired teaching model." },
    ],
    "exhibit-5": [
      { paper: "richModels", why: "The residual filters, quantization and ensemble model show how modern steganalysis uses many local residual features rather than one global statistic." },
      { paper: "stegExpose", why: "The combined-detector evaluation supplies a practical contrast to the single pair-count score shown on this page." },
    ],
    "exhibit-6": [
      { paper: "prisoners", why: "The active warden and authentication discussion frames the real-world distinction between hiding, detecting and disrupting a channel." },
    ],
    challenge: [
      { paper: "pairAttack", why: "The pair-count attack supplies the statistic used to distinguish a fixed cover from full-capacity random LSB replacement." },
      { paper: "stegExpose", why: "Its threshold and ROC treatment explains why the Challenge reports measured success rather than treating one score as proof of a message." },
    ],
  },
  labels: {
    "exhibit-1": "Exhibit 1 — Steganography vs Cryptography",
    "exhibit-2": "Exhibit 2 — LSB Substitution",
    "exhibit-3": "Exhibit 3 — Chi-Squared Steganalysis",
    "exhibit-4": "Exhibit 4 — DCT-Domain Embedding",
    "exhibit-5": "Exhibit 5 — Adaptive Embedding",
    "exhibit-6": "Exhibit 6 — Steganography in the Real World",
    challenge: "Challenge",
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA);
}
