import { paperNamer, type PaperRefPaper } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { papersQuery } from "../../data/queries";
import { publicationsOf } from "../../model/names";
import { hitKey } from "./hits";
import type { HitRow } from "./queries";

const paperOfHit = (hit: HitRow, at: number): PaperRefPaper => ({
  ...hit.publication,
  id: hit.publication.id || hitKey(hit) || `hit ${at}`,
});

/** Each of `rows` named as the topic names its papers: the topic's publications lead, so a hit it already holds keeps the topic's name. */
export function useHitNames(topicId: string, rows: HitRow[]): (hit: HitRow) => string {
  const topicPapers = useQuery(papersQuery(topicId)).data;
  const namer = useMemo(
    () => paperNamer([...publicationsOf(topicPapers ?? []), ...rows.map(paperOfHit)]),
    [topicPapers, rows],
  );
  return (hit) => namer(paperOfHit(hit, rows.indexOf(hit)));
}
