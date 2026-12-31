import type { Author, Publication } from "@metacensus/library-api";
import { DescriptionList, publicationDateText } from "@metacensus/library-ui";
import { identifiersLine } from "@/features/papers";

const authorName = ({ literal, given, family }: Author) =>
  literal || [given, family].filter(Boolean).join(" ");

/** What a member judges a paper by: its authors, journal, identifiers and date, then its abstract, or that PubMed holds none. */
export function Facts({ publication }: { publication: Publication }) {
  const { journal, published, identifiers, abstract, authors } = publication;
  const items = [
    { label: "Authors", value: authors.map(authorName).filter(Boolean).join(", ") },
    { label: "Journal", value: journal },
    { label: "Identifiers", value: identifiersLine(identifiers) },
    { label: "Published", value: publicationDateText(published) },
  ].filter((item) => item.value);
  return (
    <>
      {items.length > 0 && <DescriptionList items={items} />}
      <p className={abstract ? undefined : "text-muted-foreground"}>{abstract || "PubMed holds no abstract for it."}</p>
    </>
  );
}
