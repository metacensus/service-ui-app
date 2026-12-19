import "@/features/pdf-reader";
import { isMember, memberName, useTopicMembers, useUsers } from "@/features/members";
import { identifiersLine } from "@/features/papers";
import { RecordMark } from "@/features/protection";
import { useSelf } from "@/hooks/useGetUserId";
import { isUnserved } from "@/lib/apiClient";
import { formatDateTime } from "@/lib/date";
import type { UserRecord } from "@metacensus/library-api";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
} from "@metacensus/library-ui";
import { PdfReader } from "@metacensus/library-ui/pdf";
import { useQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import {
  fileSource,
  filesQuery,
  isStanding,
  stageLabel,
  type StandingFile,
  versionsQuery,
} from "./files";
import { Upload } from "./Upload";

/** A file's name, its uploader with the mark the browser verified, and when. */
function FileLabel({ file, users }: { file: StandingFile; users: { data?: readonly UserRecord[]; isPending: boolean } }) {
  const { authorId, recorded } = file;
  const user = users.data?.find((candidate) => candidate.id === authorId);
  return (
    <>
      {file.content.name || "PDF"}
      {authorId && (
        <>
          {" · "}
          {memberName({ id: authorId, user, userPending: users.isPending })}
          <RecordMark record={file} contentType="metacensus.v1.PublicationFile" signerId={authorId} />
        </>
      )}
      {recorded && ` · ${formatDateTime(recorded)}`}
    </>
  );
}

/** A publication's versions, the files of each, a reader for the one opened, and the upload of another. */
export function Versions({ topicId, publicationId }: { topicId: string; publicationId: string }) {
  const heading = useId();
  const self = useSelf().data?.id;
  const members = useTopicMembers(topicId).members;
  const users = useUsers();
  const canUpload = !!self && !!members && isMember(members, self);
  const versions = useQuery(versionsQuery(publicationId));
  const files = useQuery(filesQuery(publicationId));
  const [opened, setOpened] = useState<StandingFile>();
  const source = useMemo(
    () => opened && fileSource(publicationId, opened.id, opened.content.sha256),
    [publicationId, opened]
  );
  const unserved = isUnserved(files.error);

  // A removed file has no content, so it names no version.
  const filesOf = (versionId: string) =>
    (files.data ?? []).filter(isStanding).filter((file) => file.content.publicationVersionId === versionId);

  return (
    <section aria-labelledby={heading} className="flex flex-col gap-4">
      <h2 id={heading} className="text-lg font-semibold">
        Versions and files
      </h2>

      {versions.isPending ? (
        <LoadingState label="Loading the versions" />
      ) : versions.isError ? (
        <ErrorState onRetry={() => void versions.refetch()}>
          The versions could not be loaded.
        </ErrorState>
      ) : versions.data.length === 0 ? (
        <EmptyState>No version of this publication has been named yet.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {versions.data.map((version) => (
            <li key={version.id}>
              <Card
                level={3}
                title={stageLabel(version.stage)}
                meta={version.published && `Published ${version.published}`}
                tags={
                  version.identifiers.length > 0 &&
                  version.identifiers.map((identifier) => (
                    <Chip key={`${identifier.scheme}:${identifier.value}`} family="grey">
                      {identifiersLine([identifier])}
                    </Chip>
                  ))
                }
              >
                {files.isSuccess &&
                  (filesOf(version.id).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No file of this version yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {filesOf(version.id).map((file) => (
                        <li key={file.id}>
                          <Button
                            variant="text"
                            className="max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
                            aria-pressed={opened?.id === file.id}
                            onClick={() => setOpened(file)}
                          >
                            <FileLabel file={file} users={users} />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ))}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {unserved ? (
        <Notice tone="info">Files are not available yet.</Notice>
      ) : files.isError ? (
        <ErrorState onRetry={() => void files.refetch()}>The files could not be loaded.</ErrorState>
      ) : (
        files.isSuccess &&
        versions.isSuccess && (
          <>
            {source && (
              <div className="flex h-[80vh] min-h-0 flex-col">
                <PdfReader source={source} className="min-h-0 flex-1" />
              </div>
            )}
            {canUpload && <Upload publicationId={publicationId} versions={versions.data} />}
          </>
        )
      )}
    </section>
  );
}
