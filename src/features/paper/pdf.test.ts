import { describe, expect, it, vi } from "vitest";
import { pdfError, pdfHint } from "./pdf";
import { maxFileBytesQuery } from "./queries";

const healthcheck = vi.hoisted(() => vi.fn());
vi.mock("@/lib/apiClient", () => ({ apiClient: { healthcheck } }));

const file = (name: string, type: string, size = 1) => new File([new Uint8Array(size)], name, { type });

describe("pdfError", () => {
  it("takes no file, or one PDF", () => {
    expect(pdfError([])).toBeUndefined();
    expect(pdfError([file("paper.pdf", "application/pdf")])).toBeUndefined();
    expect(pdfError([file("paper.PDF", "")])).toBeUndefined();
  });

  it("says one file is accepted when several are dropped, though each is a PDF", () => {
    expect(pdfError([file("a.pdf", "application/pdf"), file("b.pdf", "application/pdf")])).toBe(
      "One file is accepted. Choose a single PDF.",
    );
  });

  it("names a file that is not a PDF", () => {
    expect(pdfError([file("notes.txt", "text/plain")])).toBe("The file must be a PDF.");
  });

  it("names a file over the cap, in the cap's own size", () => {
    const big = file("big.pdf", "application/pdf", 3 * 1024 * 1024 + 1);
    expect(pdfError([big], 3 * 1024 * 1024)).toBe("The file is larger than 3 MiB.");
    expect(pdfError([big], 64 * 1024 * 1024)).toBeUndefined();
  });

  it("skips the size check when the server reports no cap", () => {
    const big = file("big.pdf", "application/pdf", 64 * 1024 * 1024);
    expect(pdfError([big])).toBeUndefined();
    expect(pdfError([big], null)).toBeUndefined();
  });
});

describe("maxFileBytesQuery", () => {
  const read = () => maxFileBytesQuery.queryFn!({} as never);

  it("reads the cap from the healthcheck", async () => {
    healthcheck.mockResolvedValue({ status: "ok", ledger: false, maxFileBytes: 5 * 1024 * 1024 });
    const cap = await read();
    expect(cap).toBe(5 * 1024 * 1024);
    expect(pdfError([file("big.pdf", "application/pdf", cap! + 1)], cap)).toBe("The file is larger than 5 MiB.");
    expect(pdfHint(cap)).toBe("One PDF, at most 5 MiB.");
  });

  it("reads no cap where the healthcheck reports 0", async () => {
    healthcheck.mockResolvedValue({ status: "ok", ledger: false, maxFileBytes: 0 });
    expect(await read()).toBeNull();
    expect(pdfHint(null)).toBe("One PDF.");
  });
});
