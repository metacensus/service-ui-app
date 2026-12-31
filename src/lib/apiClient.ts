import {
  ApiError,
  apiPrefix,
  Client,
  isFailure,
  type KeyRequestSessionCreateRequest,
  type LoginRequest,
  type LogoutRequest,
  type LogoutResponse,
  type RefreshRequest,
  type Session,
} from "@metacensus/library-api";

import { isUnserved } from "@/lib/failure";
import type { Passkey } from "@/lib/passkey";
import { passkeySigner, signWith } from "@/lib/passkeySigner";
import { logInHref } from "@/lib/returnPath";
import { closeKeyWarning, LOGIN_PATH, markAccountGone } from "@/lib/session";

/** A 401 from these is the caller's: a passkey no account holds, no session left, or a key request's session secret refused. */
const exempt = new Set(
  ["/login", "/signup", "/refresh"].map((path) => apiPrefix + path)
);
const exempted = (url: string): boolean => exempt.has(url) || new RegExp(`^${apiPrefix}/key-request/[^/]+/session$`).test(url);

export const is4xx = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

/** A read is tried again at most twice, unless the API refused it or the route is not served. */
export const retryUnlessServed = (count: number, error: Error): boolean =>
  !is4xx(error) && !isUnserved(error) && count < 2;

/** The API's refusal for rate: a 429, its `retryAfter` saying when to try again if it names a time. */
const isRateLimited = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status === 429;

/** A refresh the server refused for the session itself, which ends it; a 429 refuses only the moment. */
const endsSession = (error: unknown): boolean => is4xx(error) && !isRateLimited(error);

const afterWords = (seconds: number): string =>
  seconds < 90
    ? `${seconds} second${seconds === 1 ? "" : "s"}`
    : `${Math.ceil(seconds / 60)} minutes`;

/**
 * What a rate refusal says for the action it stopped, naming the limit and
 * when to try again if the server said when; undefined for any other error.
 */
export const rateLimitMessage = (error: unknown, action: string): string | undefined => {
  if (!isRateLimited(error)) return undefined;
  const when = error.retryAfter !== undefined
    ? `Try again in ${afterWords(Math.max(1, error.retryAfter))}.`
    : "Try again in a few minutes.";
  return `Too many attempts to ${action}: the rate limit is reached. ${when}`;
};

/** A request's limit: the base, plus its body at the floor rate, since an upload's bytes travel in the body. */
const TIMEOUT_BASE_MS = 10_000;
const TIMEOUT_BYTES_PER_SECOND = 256 * 1024;

const timeoutFor = (body: BodyInit | null | undefined): number =>
  TIMEOUT_BASE_MS +
  (typeof body === "string"
    ? Math.ceil((body.length / TIMEOUT_BYTES_PER_SECOND) * 1000)
    : 0);

const send: typeof globalThis.fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(timeoutFor(init?.body)) });

/**
 * The seam under the generated Client. A 401 refreshes once and retries with
 * the new token. A refresh the server rejects, or a second 401, ends the
 * session; any other failed refresh, a 429 among them, fails the request.
 */
const apiTransport: typeof globalThis.fetch = async (input, init) => {
  if (apiClient.ended && !String(input).endsWith("/logout")) {
    const headers = new Headers(init?.headers);
    headers.delete("Authorization");
    init = { ...init, headers };
  }
  const response = await send(input, init);
  if (response.status !== 401 || exempted(String(input))) return response;
  const retried = await apiClient.refresh().then(
    () => {
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${apiClient.token}`);
      return send(input, { ...init, headers });
    },
    (error) => {
      if (endsSession(error)) return response;
      throw error;
    }
  );
  if (retried.status === 401) toLogInPage();
  return retried;
};

/**
 * Sends a session that ended under a request to log in, which returns to this
 * page, its search and hash included. After a logout it stays, since the
 * logout's caller owns navigation; on log-in it stays too, which keeps the
 * page's own return path.
 */
function toLogInPage(): void {
  const { pathname, search, hash } = window.location;
  if (apiClient.ended || pathname === LOGIN_PATH) return;
  window.location.assign(logInHref(pathname + search + hash));
}

/** How long a refresh waits out a 429, and how often it tries, before the request fails instead. */
const REFRESH_WAIT_LIMIT_S = 60;
const REFRESH_ATTEMPTS = 3;

/** The passkey the sign-up in flight signs with, before it is stored. */
let enrolling: Passkey | undefined;

/**
 * The Client, plus how long its session lives: the token is opaque, so
 * `expiresIn` is the only expiry signal.
 */
class SessionClient extends Client {
  #expiresAt = 0;
  #refreshing?: Promise<Session>;
  #ended = false;

  /**
   * From a logout until the next login or sign-up, whether or not the server
   * heard the logout: no request carries the token and no refresh resumes the
   * session, but a retried logout still goes out with it.
   */
  get ended(): boolean {
    return this.#ended;
  }

  #begin = (session: Session): Session => {
    this.#ended = false;
    return this.#record(session);
  };

  #record = (session: Session): Session => {
    this.#expiresAt = Date.now() + session.expiresIn * 1000;
    return session;
  };

  login(req: LoginRequest): Promise<Session> {
    return super.login(req).then(this.#begin);
  }

  /** A key request traded for a session begins one, as a login does. */
  createKeyRequestSession(req: KeyRequestSessionCreateRequest): Promise<Session> {
    return super.createKeyRequestSession(req).then(this.#begin);
  }

  /**
   * Signs with `passkey`, not the stored one: sign-up stores it only once this resolves. The new account begins with no
   * log-in's one-key warning, though a session that ended without a logout left it open in this tab.
   */
  async signUp(req: Parameters<Client["signUp"]>[0], passkey?: Passkey): Promise<Session> {
    enrolling = passkey;
    try {
      const session = this.#begin(await super.signUp(req));
      closeKeyWarning();
      return session;
    } finally {
      enrolling = undefined;
    }
  }

  /** `mc_refresh` rotates on use, so concurrent callers share one call. */
  refresh(req: RefreshRequest = { refreshToken: "" }): Promise<Session> {
    if (this.#ended) return Promise.reject(new ApiError("POST", `${apiPrefix}/refresh`, 401, "logged out"));
    this.#refreshing ??= this.#refreshWaiting(req)
      .then(this.#record, (error: unknown) => {
        if (isFailure(error, "account_gone")) markAccountGone();
        throw error;
      })
      .finally(() => {
        this.#refreshing = undefined;
      });
    return this.#refreshing;
  }

  /** Ends the wait of a rate-limited refresh, so a logout need not sit it out. */
  #stopWaiting?: () => void;

  /** A 429 that names a wait within REFRESH_WAIT_LIMIT_S is waited out, and the refresh tried again; a logout ends the wait with the 429. */
  async #refreshWaiting(req: RefreshRequest): Promise<Session> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await super.refresh(req);
      } catch (error) {
        const wait = isRateLimited(error) ? error.retryAfter : undefined;
        if (wait === undefined || wait > REFRESH_WAIT_LIMIT_S || attempt >= REFRESH_ATTEMPTS) throw error;
        const waited = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(true), wait * 1000);
          this.#stopWaiting = () => {
            clearTimeout(timer);
            resolve(false);
          };
        }).finally(() => {
          this.#stopWaiting = undefined;
        });
        if (!waited) throw error;
      }
    }
  }

  async logout(
    req: LogoutRequest = { refreshToken: "" }
  ): Promise<LogoutResponse> {
    this.#stopWaiting?.();
    await this.#refreshing?.catch(() => {});
    // Ended before the request, which apiTransport still sends with its token.
    this.#ended = true;
    try {
      return await super.logout(req);
    } finally {
      this.#expiresAt = 0;
    }
  }

  async resume(): Promise<boolean> {
    if (Date.now() < this.#expiresAt) return true;
    return this.refresh().then(
      () => true,
      (error) => {
        if (endsSession(error)) return false;
        throw error;
      }
    );
  }
}

/**
 * The one `@metacensus/library-api` Client the SPA calls the API through, on the SPA's
 * own origin: `credentials` stays at fetch's `same-origin`, which carries
 * `mc_refresh`.
 */
export const apiClient = new SessionClient({
  baseUrl: "",
  fetch: apiTransport,
  signer: (content, contentType) =>
    (enrolling ? signWith(enrolling) : passkeySigner)(content, contentType),
});

/**
 * The session's token as headers for a fetch of an API url outside the Client;
 * a session that can't be resumed goes to log in.
 */
export async function sessionHeaders(): Promise<HeadersInit> {
  if (await apiClient.resume()) return { Authorization: `Bearer ${apiClient.token}` };
  toLogInPage();
  return {};
}
