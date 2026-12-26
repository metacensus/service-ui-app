"use client";

import { useState } from "react";
import {
  readReviewSessionFlag,
  writeReviewSessionFlag,
  type ReviewSessionFlag,
} from "../model/reviewSession";

const sessionStore = () =>
  typeof window === "undefined" ? null : window.sessionStorage;

function useSessionValue<T>(
  read: (storage: Storage | null) => T,
  write: (storage: Storage | null, value: T) => void,
  /** A value kept per key is read again when the key changes. */
  key = ""
): [T, (value: T) => void] {
  const [value, setValue] = useState(() => read(sessionStore()));
  const [readKey, setReadKey] = useState(key);
  if (readKey !== key) {
    setReadKey(key);
    setValue(read(sessionStore()));
  }
  const update = (next: T) => {
    setValue(next);
    write(sessionStore(), next);
  };
  return [value, update];
}

export const useReviewSessionFlag = (flag: ReviewSessionFlag, runId?: string) =>
  useSessionValue(
    (storage) => readReviewSessionFlag(storage, flag, runId),
    (storage, value) => writeReviewSessionFlag(storage, flag, value, runId),
    runId
  );
