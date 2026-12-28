type Names = Readonly<Record<string, string>> | ((paperId: string) => string);

/** A lookup of `titles`, an id with no title naming itself. */
export const titled = (titles: Readonly<Record<string, string>>) => (paperId: string) => titles[paperId] ?? paperId;

/** The papers module with `PaperLink` drawn as a plain anchor naming the paper as `names` says, for unit tests that render without a router or the papers query. */
export const withPaperLink = <T extends object>(papers: T, names: Names): T => {
  const name = typeof names === "function" ? names : titled(names);
  return { ...papers, PaperLink: ({ paperId }: { paperId: string }) => <a href="/">{name(paperId)}</a> };
};
