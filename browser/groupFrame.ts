/** A run's frame: a group holding `outcome_id`, and findings beneath it holding `fields`. */
export const groupFrame = (fields: { name: string; mode?: string }[], version = "s1") => ({
  version,
  sha256: "",
  entities: [
    { name: "group", parent: "", key: [], fields: [{ name: "outcome_id" }] },
    { name: "finding", parent: "group", key: [], fields },
  ],
});
