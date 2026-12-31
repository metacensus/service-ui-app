/** A PMID, bare or labelled, as the server reads one: a positive integer of at most ten digits. */
const PMID = /^(?:pmid:)?[1-9]\d{0,9}$/i;
/** A PMCID, "PMC" and digits, or the digits alone, which the server reads as a PMID. */
const PMCID = /^PMC\d+$/i;
/** A DOI as the server reads one: `10.<registrant>/<suffix>`, bare or after `doi:` or a doi.org address. */
const DOI = /^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)*10\.\d{4,9}\/\S+$/i;

export type Entries = {
  /** Each entry once, in the order typed; a DOI's case does not tell two apart. */
  entries: string[];
  /** The entries that are not an identifier the server reads. */
  invalid: string[];
};

/** The identifiers a field holds: entries separated by spaces, commas or new lines. */
export function parseEntries(text: string): Entries {
  const seen = new Set<string>();
  const entries = text
    // A label and its value are one entry, as the server reads them.
    .replace(/\b(pmid|doi):\s+/gi, "$1:")
    .split(/[\s,]+/)
    .filter((entry) => {
      const key = entry.toLowerCase();
      if (!entry || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return { entries, invalid: entries.filter((entry) => !PMID.test(entry) && !PMCID.test(entry) && !DOI.test(entry)) };
}

/** What an entry that is not an identifier the server reads says on its row. */
export const notIdentifier = (entry: string): string => `${entry} is not a DOI, a PMID or a PMCID.`;
