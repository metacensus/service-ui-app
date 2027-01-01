import { isMember, useTopicMembers, useUsers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { isUnserved } from "@/lib/failure";
import { useRouterLink } from "@/lib/routerLink";
import { Button, ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { FileLabel } from "./FileLabel";
import { filesQuery, versionsQuery } from "./queries";
import { Upload } from "./Upload";

/**
 * A publication's files, each named as the paper's page names it, the upload of another for a member, and a link to
 * read the paper on its page, at the path `to`.
 */
export function FullText({ topicId, publicationId, to }: { topicId: string; publicationId: string; to: string }) {
  const heading = useId();
  const link = useRouterLink()(to);
  const self = useSelf().data?.id;
  const members = useTopicMembers(topicId).members;
  const users = useUsers();
  const files = useQuery(filesQuery(publicationId));
  const versions = useQuery(versionsQuery(publicationId));
  const canUpload = !!self && !!members && isMember(members, self);

  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h3 id={heading} className="text-lg font-semibold">
        Full text
      </h3>
      <LoadingState label="Loading the files" loading={files.isPending || files.isFetching}>
        {!files.isPending &&
          (isUnserved(files.error) ? (
            <Notice tone="info">Files are not available yet.</Notice>
          ) : files.isError ? (
            <ErrorState onRetry={() => void files.refetch()}>The files could not be loaded.</ErrorState>
          ) : files.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No PDF yet</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {files.data.map((file) => (
                <li key={file.id} className="[overflow-wrap:anywhere]">
                  <FileLabel file={file} users={users} />
                </li>
              ))}
            </ul>
          ))}
      </LoadingState>
      {canUpload && files.isSuccess && versions.isError && (
        <ErrorState onRetry={() => void versions.refetch()}>The versions could not be loaded, so a file cannot be uploaded.</ErrorState>
      )}
      {canUpload && files.isSuccess && versions.isSuccess && <Upload publicationId={publicationId} versions={versions.data} />}
      <div>
        <Button variant="text" href={link.href} {...link.linkProps}>
          Read the paper on its page
        </Button>
      </div>
    </section>
  );
}
