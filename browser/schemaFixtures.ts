/** The Schema specs' builders for the API's wire JSON: a frame's fields, a result's values and cells, a vocabulary's entries. */

export const field = (name: string, rest: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", ...rest });

export const value = (kind: string, rest: Record<string, unknown> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest });
export const text = (t: string) => value("Text", { text: t });
export const cell = (name: string, ...values: unknown[]) => ({ field: name, values, evidenceKeys: [], derivations: [] });

export const entry = (id: string, label: string, scope = "") => ({ id, label, status: "Active", scope, excludes: "", aliases: [], broader: "", components: [], attributes: [] });
