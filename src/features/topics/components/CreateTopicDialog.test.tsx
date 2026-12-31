import { ApiError, Prop_Type } from "@metacensus/library-api";
import { MutationObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { propsQuery, topicsQuery } from "@/hooks/queries";

const { createTopic, createProp, failure } = vi.hoisted(() => ({
  createTopic: vi.fn(),
  createProp: vi.fn(),
  failure: { error: undefined as Error | undefined },
}));
vi.mock("@/lib/apiClient", () => ({ apiClient: { createTopic, createProp } }));
// A server render runs no submit, so a failed one is set on the mutation's result.
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useMutation: ((options) => {
      const result = actual.useMutation(options);
      return failure.error ? { ...result, error: failure.error } : result;
    }) as typeof actual.useMutation,
  };
});

import { markSigned, setSigningPhase, useSigningPhase } from "@/lib/signingActivity";
import { badgesOf } from "@/components/shared/SignedWrite";
import { badgesOn } from "@/test/badges";
import { createTopicMutation, type NewTopic, topicAsks } from "../data/createTopic";
import { CreateTopicDialog } from "./CreateTopicDialog";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
// The device signs for the account, read before the dialog opens.
vi.mock("@/hooks/useCanSign", () => ({ useCanSign: () => "yes" }));

const render = () =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <CreateTopicDialog open onClose={() => {}} />
    </QueryClientProvider>
  );

const topic = { name: "Statins", description: "Do statins help?", question: "Do statins cut cardiac events?" };
const proposal = {
  topicId: "topic:1",
  content: { topicId: "topic:1", type: Prop_Type.TopicQuestion, description: topic.question },
};

function submitter() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const onTopicCreated = vi.fn();
  const onCreated = vi.fn();
  const observer = new MutationObserver(
    queryClient,
    createTopicMutation(queryClient, onTopicCreated, onCreated)
  );
  const submit = (variables: NewTopic) => observer.mutate(variables).catch(() => {});
  return { observer, invalidate, onTopicCreated, onCreated, submit };
}

describe("creating a topic", () => {
  beforeEach(() => {
    createTopic.mockReset().mockResolvedValue({ id: "topic:1", name: topic.name, description: topic.description });
    createProp.mockReset().mockResolvedValue({ id: "prop:1" });
  });

  it("signs the topic, proposes its question, refreshes both, then closes", async () => {
    const { invalidate, onTopicCreated, onCreated, submit } = submitter();

    await submit(topic);

    expect(createTopic).toHaveBeenCalledWith({ content: { name: topic.name, description: topic.description } });
    expect(onTopicCreated).toHaveBeenCalledWith("topic:1");
    expect(createProp).toHaveBeenCalledWith(proposal);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: topicsQuery.queryKey });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: propsQuery("topic:1").queryKey });
    expect(onCreated.mock.calls[0]?.[0]).toBe("topic:1");
    // Each write is one signature, which is one badge on the button.
    expect(createTopic.mock.calls.length + createProp.mock.calls.length).toBe(badgesOf(topicAsks()).length);
    expect(badgesOn(render(), "Create topic")).toBe(2);
  });

  it("goes back to waiting between the topic's prompt and its question's", async () => {
    const phases: string[] = [];
    const phase = () =>
      renderToStaticMarkup(createElement(() => createElement("i", null, useSigningPhase()))).replace(/<\/?i>/g, "");
    createTopic.mockImplementation(async () => {
      setSigningPhase("signed");
      return { id: "topic:1" };
    });
    createProp.mockImplementation(async () => {
      phases.push(phase());
      return { id: "prop:1" };
    });

    await submitter().submit(topic);

    expect(phases).toEqual(["idle"]);
  });

  it("keeps the dialog open on a failed create", async () => {
    createTopic.mockRejectedValue(new ApiError("POST", "/topic", 400, "bad"));
    const { observer, onCreated, submit } = submitter();

    await submit(topic);

    expect(observer.getCurrentResult().error).toBeInstanceOf(ApiError);
    expect(createProp).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("keeps the created topic when its question fails, and a retry proposes only the question", async () => {
    createProp.mockRejectedValueOnce(new ApiError("POST", "/topic/topic:1/prop", 400, "bad"));
    const { observer, invalidate, onTopicCreated, onCreated, submit } = submitter();

    await submit(topic);

    expect(onTopicCreated).toHaveBeenCalledWith("topic:1");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: topicsQuery.queryKey });
    expect(observer.getCurrentResult().error).toBeInstanceOf(ApiError);
    expect(onCreated).not.toHaveBeenCalled();

    await submit({ ...topic, topicId: "topic:1" });

    expect(createTopic).toHaveBeenCalledOnce();
    expect(createProp).toHaveBeenCalledTimes(2);
    expect(createProp).toHaveBeenLastCalledWith(proposal);
    expect(onCreated).toHaveBeenCalledOnce();
    // The retry signed the question alone, which is the one badge the button then shows.
    expect(createProp).toHaveBeenCalledTimes(1 + badgesOf(topicAsks("topic:1")).length);
  });

  it("holds the name, description and question fields", () => {
    const html = render();

    expect(html).toContain("Create a topic");
    expect(html).toMatch(/<label[^>]*>Name<\/label>/);
    expect(html).toMatch(/<label[^>]*>Description<\/label>/);
    expect(html).toMatch(/<label[^>]*>Scientific question<\/label>/);
  });

  it("says before the first submit that the device asks twice, and what for", () => {
    expect(render()).toContain(
      "Your device will ask for your fingerprint, face or PIN twice: once for the topic, once for its question."
    );
  });

  it("says why a create failed, in an alert", () => {
    failure.error = new ApiError("POST", "/topic", 400, "bad");
    markSigned();
    try {
      expect(render()).toMatch(
        /<div[^>]*role="alert"[^>]*>(?:<[^>]+>)*Your signature was made, but the topic was not saved\. Your text is kept\. Check your details and try again\./
      );
    } finally {
      failure.error = undefined;
    }
  });
});
