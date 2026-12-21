import { applyPatch, contentOf, type SpecChange, type SpecContent, type SpecPatch, type SpecView } from "./model";
import { writeSpec, type SpecApi, type WriteBase, type WriteOutcome } from "./write";

export const STALE_NOTICE = "This exploration has a newer revision, shown now. Your change was not saved: make it again on this one.";

export type SpecState = {
  /** What the last write left: the held draft, or the spec it created, saved or reread. */
  written: WriteBase | undefined;
  proposed: SpecPatch | undefined;
  saving: boolean;
  notice: string | undefined;
};

/** The newer of what a write left and what was read: any spec over a draft, a
 *  written draft over a read one, and the higher revision, the read one at the
 *  same revision, since a reread carries what the server fills after a write
 *  (`confirmation`, `preview`, `changes`). */
const newer = (written: WriteBase | undefined, read: WriteBase | undefined): WriteBase | undefined => {
  if (!written || !read) return written ?? read;
  return "spec" in read && (!("spec" in written) || read.spec.revision >= written.spec.revision) ? read : written;
};

/** The spec's writes, one after another. Each write applies to the base the
 *  one before it left, so a held exploration keeps every clause, is created
 *  once, and is updated at the revision its own last write made. */
export class SpecStore {
  #api: SpecApi;
  #topicId: string;
  #read: WriteBase | undefined;
  #state: SpecState = { written: undefined, proposed: undefined, saving: false, notice: undefined };
  #queue: Promise<unknown> = Promise.resolve();
  #pending = 0;
  /** The revisions this tab's writes made. */
  #ours = new Set<number>();
  #listeners = new Set<() => void>();
  /** Told of every outcome once the store has taken it. */
  onWritten: (outcome: WriteOutcome) => void = () => {};

  constructor(api: SpecApi, topicId: string) {
    this.#api = api;
    this.#topicId = topicId;
  }

  getState = (): SpecState => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  /** Takes what the reads hold, the latest revision or a new exploration's
   *  draft. It notifies no one: the reader renders from it already. */
  read(base: WriteBase | undefined) {
    this.#read = base;
  }

  /** What the next write applies to. */
  base = (): WriteBase | undefined => newer(this.#state.written, this.#read);

  /** What the spec holds, without a preview. */
  content(): SpecContent | undefined {
    const base = this.base();
    return base && ("spec" in base ? contentOf(base.spec) : base.draft);
  }

  view(): SpecView | undefined {
    const base = this.base();
    const content = this.content();
    if (!base || !content) return undefined;
    const { proposed } = this.#state;
    return {
      content: proposed ? applyPatch(content, proposed) : content,
      revision: "spec" in base ? base.spec.revision : undefined,
      proposed,
    };
  }

  preview = (proposed: SpecPatch | undefined) => this.#set({ proposed });

  write = (patch: SpecChange): Promise<WriteOutcome> => {
    this.#pending++;
    this.#set({ saving: true });
    const base = this.base();
    const madeOn = base && "spec" in base ? base.spec.revision : undefined;
    const run = this.#queue.then(() => this.#write(patch, madeOn));
    this.#queue = run.catch(() => undefined);
    return run.finally(() => {
      if (--this.#pending === 0) this.#set({ saving: false });
    });
  };

  /** Applies `change` over a held draft, the revision `madeOn` it was made on, or a revision this tab wrote since; a
   *  change that leaves the content as it is sends nothing, and resolves with the base. */
  async #write(change: SpecChange, madeOn: number | undefined): Promise<WriteOutcome> {
    const base = this.base();
    if (!base) throw new Error("the spec is not read yet");
    if ("spec" in base && base.spec.revision !== madeOn && !this.#ours.has(base.spec.revision)) {
      // Made before the member saw this revision: it is not applied, and the notice stays.
      const outcome: WriteOutcome = { kind: "stale", latest: base.spec };
      this.#set({ notice: STALE_NOTICE });
      this.onWritten(outcome);
      return outcome;
    }
    const content = "spec" in base ? contentOf(base.spec) : base.draft;
    const patch = typeof change === "function" ? change(content) : change;
    if (JSON.stringify(applyPatch(content, patch)) === JSON.stringify(content))
      return "spec" in base ? { kind: "saved", spec: base.spec } : { kind: "held", draft: base.draft };
    const outcome = await writeSpec(this.#api, this.#topicId, base, patch);
    if (outcome.kind === "created" || outcome.kind === "saved") this.#ours.add(outcome.spec.revision);
    this.#set({
      written: outcome.kind === "held" ? { draft: outcome.draft } : { spec: outcome.kind === "stale" ? outcome.latest : outcome.spec },
      notice: outcome.kind === "stale" ? STALE_NOTICE : outcome.kind === "held" ? this.#state.notice : undefined,
    });
    this.onWritten(outcome);
    return outcome;
  }

  #set(next: Partial<SpecState>) {
    this.#state = { ...this.#state, ...next };
    for (const listener of this.#listeners) listener();
  }
}
