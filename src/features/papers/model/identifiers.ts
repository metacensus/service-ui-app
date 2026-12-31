/** A PMID, bare or labelled. */
const PMID = /^(?:pmid:)?\d+$/i;
/** A DOI, bare, labelled `doi:` or as a doi.org address. */
const DOI = /^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d+(?:\.\d+)*\/\S+$/i;

export type Entries = {
  /** Each entry once, in the order typed; a DOI's case does not tell two apart. */
  entries: string[];
  /** The entries that are neither a DOI nor a PMID. */
  invalid: string[];
};

/** The identifiers a field holds: entries separated by spaces, commas or new lines. */
export function parseEntries(text: string): Entries {
  const seen = new Set<string>();
  const entries = text.split(/[\s,]+/).filter((entry) => {
    const key = entry.toLowerCase();
    if (!entry || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { entries, invalid: entries.filter((entry) => !PMID.test(entry) && !DOI.test(entry)) };
}

/** What an entry that is neither a DOI nor a PMID says on its row. */
export const notIdentifier = (entry: string): string => `${entry} is not a DOI or a PMID.`;
