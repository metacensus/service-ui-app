import { FIELD_MAP_FIELDS } from "../src/features/reviewer-workspace/model/drilldown/fieldMap";

/** A frame of a run the topic's field map reads: a group holding every field the map names, and findings holding `fields`. */
export const mapFrame = (fields: { name: string; mode?: string }[], version = "s1") => ({
  version,
  sha256: "",
  entities: [
    { name: "group", parent: "", key: [], fields: FIELD_MAP_FIELDS.map((name) => ({ name })) },
    { name: "finding", parent: "group", key: [], fields },
  ],
});
