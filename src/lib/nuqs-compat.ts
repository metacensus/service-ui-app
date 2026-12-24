// Minimal compatibility shim for the `useQueryState` hook from `nuqs`, backed
// by TanStack Router's location + native URLSearchParams. Only the string
// variant with `{ defaultValue, clearOnDefault }` is supported, which is all
// the UI uses.

import { useCallback } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

type Options = {
  defaultValue?: string;
  clearOnDefault?: boolean;
};

type Setter = (
  value: string | ((old: string) => string)
) => void;

export function useQueryState(
  key: string,
  options: Options = {}
): [string, Setter] {
  const { defaultValue = "", clearOnDefault = true } = options;
  const navigate = useNavigate();
  const searchStr = useLocation().searchStr;

  const params = new URLSearchParams(searchStr ?? "");
  const value = params.get(key) ?? defaultValue;

  const setValue = useCallback<Setter>(
    (next) => {
      const current = new URLSearchParams(
        window.location.search ?? ""
      ).get(key);
      const resolved =
        typeof next === "function" ? next(current ?? defaultValue) : next;

      const cleared = clearOnDefault && (resolved === defaultValue || resolved === "");

      // The updater edits the router's own search, so values it holds as numbers stay numbers.
      navigate({
        to: ".",
        replace: true,
        resetScroll: false,
        search: (prev: Record<string, unknown>) => {
          const { [key]: _, ...rest } = prev;
          return cleared ? rest : { ...rest, [key]: resolved };
        },
      } as never);
    },
    [key, defaultValue, clearOnDefault, navigate]
  );

  return [value, setValue];
}
