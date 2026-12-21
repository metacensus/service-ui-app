import { apiPrefix, type Paper, type Publication, type PublicationFile } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { paperNamer } from "@metacensus/library-ui";
import { paperRefOf } from "@/features/papers/model/names";

/** A paper the fake serves: its title, and the lines its one-page PDF prints. */
export type FakePaper = { id: string; title: string; lines?: readonly string[] };

/** The publication the fake names for a paper, and the file a run read of it. */
export const publicationOf = (paperId: string) => `pub-${paperId}`;
export const fileOf = (paperId: string) => `file-${paperId}`;

const escaped = (line: string) => line.replace(/[\\()]/g, (c) => `\\${c}`);

/** A one-page PDF printing each of `lines` in Helvetica, its xref offsets
 *  counted. The lines are ASCII, so its text is its bytes. */
export function pdfPrinting(lines: readonly string[]): string {
  const stream = `BT /F1 11 Tf 40 760 Td 14 TL ${lines.map((line) => `(${escaped(line)}) '`).join(" ")} ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}

const digest = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");

const publicationFor = ({ id, title }: FakePaper): Publication => ({
  id: publicationOf(id),
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [],
  title,
  journal: "",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [],
});

const paperOf = ({ id, title }: FakePaper): Paper => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  authorId: "u1",
  topicId: "t1",
  publicationId: publicationOf(id),
  publication: publicationFor({ id, title }),
});

/** The papers a fixture's titles name, as the API serves them. */
export const papersOf = (titles: Record<string, string>): Paper[] => Object.entries(titles).map(([id, title]) => paperOf({ id, title }));

/** Each of a fixture's papers named as the app names it, by library-ui's namer over the publications `papersOf` serves. */
export function namesOf<K extends string>(titles: Record<K, string>): Record<K, string> {
  const papers = Object.entries<string>(titles).map(([id, title]) => ({ id, publication: publicationFor({ id, title }) }));
  const refs = papers.map((paper) => ({ id: paper.id, ref: paperRefOf(paper.publication) }));
  const name = paperNamer(refs.map(({ ref }) => ref));
  return Object.fromEntries(refs.map(({ id, ref }) => [id, name(ref)])) as Record<K, string>;
}

/** Serves topic `t1`'s papers to a browser page, and each one's file as its PDF. */
export async function servePapers(page: Page, papers: readonly FakePaper[]): Promise<void> {
  await page.route(`**${apiPrefix}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papers.map(paperOf) }) }),
  );
  for (const paper of papers) {
    const pdf = pdfPrinting([paper.title, ...(paper.lines ?? [])]);
    const file: PublicationFile = {
      id: fileOf(paper.id),
      recorded: "2026-01-02T00:00:00Z",
      authorId: "u1",
      publicationVersionId: `version-${paper.id}`,
      sha256: await digest(pdf),
    };
    await page.route(`**${apiPrefix}/publication/${publicationOf(paper.id)}/file`, (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [file] }) }),
    );
    await page.route(`**${apiPrefix}/publication/${publicationOf(paper.id)}/file/${file.id}`, (route) =>
      route.fulfill({ contentType: "application/pdf", body: pdf }),
    );
  }
}
