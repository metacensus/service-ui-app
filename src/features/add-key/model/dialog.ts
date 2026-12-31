import { type PasskeyError, passkeyReasons } from "@/lib/passkey";
import { type Refusal, type Stop, stopOf } from "./stops";

/** What the signed-in dialog keeps across a reload: the request its link carries, so polling resumes. */
export type DialogPending = { id: string };

/**
 * A read of the request while the link shows, in the terms the approval screen needs: the device as the server parsed
 * it, when it asked, the coarse networks of the device that asked and of this one, and whether the new device has
 * posted its key, which makes it ready to approve.
 */
export type RequestRead = {
  deviceName: string;
  requestedAt: Date;
  requesterNetwork?: string;
  callerNetwork?: string;
  keyPosted: boolean;
};

/** The request as the approval screen shows it. */
type Asked = { deviceName: string; requestedAt: Date; differentNetwork: boolean };

/** Whether the request came from another network than this device's: only when both are known and differ. */
export const differentNetwork = ({ requesterNetwork, callerNetwork }: RequestRead): boolean =>
  !!requesterNetwork && !!callerNetwork && requesterNetwork !== callerNetwork;

/**
 * Where the signed-in dialog stands. `choose` offers the two ways. `here` adds a key through this browser in three
 * prompts over two presses: the first makes the new key and signs for it, the second has this session's key add it;
 * `asked` counts the prompts done and `keyRef` is the key made, by its credential id. `invite` shows the link and QR
 * while it polls; `approve` names the device that answered it.
 */
export type DialogState =
  | { at: "choose" }
  | { at: "here"; asked: number; keyRef?: string; prompting: boolean; failed?: string }
  | { at: "invite"; id: string }
  | { at: "approve"; id: string; asked: Asked; prompting: boolean; failed?: string }
  | { at: "done"; deviceName?: string }
  | { at: "stopped"; stop: Stop; way: "here" | "invite"; asked?: number; keyRef?: string };

/**
 * What moves it. `here` and `invite` pick a way, `invite` with the id this browser minted; `back` returns to the choice;
 * `prompting` is a press that opens a prompt; `made` the first prompt's key, by its credential id, and `prompted` each
 * later prompt finished, the step-1 press ending with its second; `read` a poll of the request; `added`
 * the key on the account; `refused` a refusal from the key-request routes or a renewal; `failed` a failure to state and
 * retry; `retry` Try again from the stop that kept a key.
 */
export type DialogEvent =
  | { type: "here" }
  | { type: "invite"; id: string }
  | { type: "back" }
  | { type: "prompting" }
  | { type: "made"; keyRef: string }
  | { type: "prompted" }
  | { type: "promptFailed"; reason: PasskeyError["reason"] }
  | { type: "read"; request: RequestRead }
  | { type: "added" }
  | { type: "refused"; refusal: Refusal; message: string }
  | { type: "failed"; message: string }
  | { type: "retry" };

/** The prompts the `here` way asks, and how many of them make and sign for the new key. */
export const HERE_PROMPTS = 3;
const NEW_KEY_PROMPTS = 2;

/**
 * The signatures each press makes. Making a key signs nothing, so the step-1 press makes one, the new key's possession of
 * itself; the step-2 press one, this session's key adding it; an approval one.
 */
export const MAKE_SIGNATURES = 1;
export const ADD_SIGNATURES = 1;
export const APPROVE_SIGNATURES = 1;

/** Where the dialog opens: on the link it showed before a reload, else the choice. */
export const dialogStart = (kept?: DialogPending): DialogState => (kept ? { at: "invite", id: kept.id } : { at: "choose" });

/** The step a screen of a way is, of how many; none on the choice, done and stopped screens, which carry no step bar. */
export function stepOf(state: DialogState): { step: number; of: number } | undefined {
  if (state.at === "here") return { step: state.asked < NEW_KEY_PROMPTS ? 1 : 2, of: 2 };
  if (state.at === "invite") return { step: 1, of: 2 };
  if (state.at === "approve") return { step: 2, of: 2 };
  return undefined;
}

export function dialog(state: DialogState, event: DialogEvent): DialogState {
  if (state.at === "done") return state;
  switch (event.type) {
    case "here":
      return state.at === "choose" ? { at: "here", asked: 0, prompting: false } : state;
    case "invite":
      return state.at === "choose" || state.at === "stopped" ? { at: "invite", id: event.id } : state;
    case "back":
      return { at: "choose" };
    case "prompting":
      return state.at === "here" || state.at === "approve" ? { ...state, prompting: true, failed: undefined } : state;
    case "made":
      return state.at === "here" && state.asked === 0 ? { ...state, asked: 1, keyRef: event.keyRef } : state;
    case "prompted": {
      if (state.at !== "here" || !state.keyRef) return state;
      const asked = state.asked + 1;
      return { ...state, asked, prompting: state.prompting && asked !== NEW_KEY_PROMPTS };
    }
    case "promptFailed": {
      if (state.at !== "here" && state.at !== "approve") return state;
      const way = state.at === "here" ? "here" : "invite";
      if (event.reason === "unsupported") return { at: "stopped", stop: "unsupported", way };
      // The new key made, the `here` way stops holding it, for Try again.
      if (state.at === "here" && state.keyRef) return { at: "stopped", stop: "halfway", way, asked: state.asked, keyRef: state.keyRef };
      return { ...state, prompting: false, failed: passkeyReasons[event.reason] };
    }
    case "read":
      if (state.at === "invite" && event.request.keyPosted) {
        const { deviceName, requestedAt } = event.request;
        return { at: "approve", id: state.id, asked: { deviceName, requestedAt, differentNetwork: differentNetwork(event.request) }, prompting: false };
      }
      return state;
    case "added":
      return state.at === "here" || state.at === "approve"
        ? { at: "done", deviceName: state.at === "approve" ? state.asked.deviceName : undefined }
        : state;
    case "refused": {
      const stop = stopOf(event.refusal);
      if (stop) return { at: "stopped", stop, way: state.at === "here" ? "here" : "invite" };
      return state.at === "here" || state.at === "approve" ? { ...state, prompting: false, failed: event.message } : state;
    }
    case "failed":
      return state.at === "here" || state.at === "approve" ? { ...state, prompting: false, failed: event.message } : state;
    case "retry":
      return state.at === "stopped" && state.stop === "halfway" && state.asked !== undefined && state.keyRef
        ? { at: "here", asked: state.asked, keyRef: state.keyRef, prompting: false }
        : state;
  }
}

/** What to keep in session storage for a state: the request while its link or approval shows, and nothing otherwise. */
export const dialogKept = (state: DialogState): DialogPending | null =>
  state.at === "invite" || state.at === "approve" ? { id: state.id } : null;
