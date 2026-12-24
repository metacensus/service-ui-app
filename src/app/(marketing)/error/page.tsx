import { Button, ErrorState } from "@metacensus/library-ui";
import { useQueryClient } from "@tanstack/react-query";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouterLink } from "@/lib/routerLink";

/** What a route draws when it throws: inside the layout that held it, so the shell and the topic's stages stay, with a retry and a way back. */
export default function ErrorPage({ error, reset }: ErrorComponentProps) {
  const queryClient = useQueryClient();
  const dashboard = useRouterLink()("/dashboard");
  return (
    <div className="mx-auto max-w-2xl py-12">
      <h1 className="mb-4 text-2xl font-semibold">This page could not be drawn.</h1>
      <ErrorState
        // The records it drew from are read again, not served from the cache that failed.
        onRetry={() => void queryClient.resetQueries().then(reset)}
      >
        Something in it failed while it was being shown. Trying again reads it afresh.
      </ErrorState>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button variant="secondary" href={dashboard.href} {...dashboard.linkProps}>
          Back to dashboard
        </Button>
      </div>
      <details className="mt-6 text-sm">
        <summary className="cursor-pointer">What failed</summary>
        <code className="mt-2 block break-all font-mono">{error instanceof Error ? error.message : String(error)}</code>
      </details>
    </div>
  );
}
