import { Prop_Type } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ listUserKeys: vi.fn(), getUserSigned: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: api, is4xx: () => true }));

import { signed, signer } from "./fixtures";
import { RecordMark } from "./RecordMark";

const content = { topicId: "t1", type: Prop_Type.Statement, description: "Creatine improves short-term memory." };

describe("RecordMark", () => {
  // The browser's check is RecordMark's effect, which browser/protection-mark.pw.ts runs.
  it("draws no mark before the browser has checked a signature, nor reads a key while rendering", async () => {
    const record = { id: "s1", authorId: "u1", ...(await signed(await signer(), content, "metacensus.v1.Prop", { origin: "http://localhost" })) };
    expect(renderToStaticMarkup(<RecordMark record={record} contentType="metacensus.v1.Prop" signerId="u1" />)).toBe("");
    expect(api.listUserKeys).not.toHaveBeenCalled();
  });

  it("draws no mark for an unsigned record", () => {
    expect(renderToStaticMarkup(<RecordMark record={{ content }} contentType="metacensus.v1.Prop" signerId="u1" />)).toBe("");
  });
});
