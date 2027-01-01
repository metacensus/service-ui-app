import { memberName } from "@/features/members";
import { formatDateTime } from "@/lib/date";
import type { PublicationFile, UserRecord } from "@metacensus/library-api";
import { SignedRecordMark } from "@metacensus/library-ui";

/** A file as the paper's page and the screening drawer name it: its name, who uploaded it, its seal and when. */
export function FileLabel({ file, users }: { file: PublicationFile; users: { data?: readonly UserRecord[]; isPending: boolean } }) {
  const { authorId, recorded } = file;
  const user = users.data?.find((candidate) => candidate.id === authorId);
  return (
    <>
      {file.name || "PDF"}
      {authorId && (
        <>
          {" · "}
          {memberName({ id: authorId, user, userPending: users.isPending })}
        </>
      )}
      <SignedRecordMark record={file} readAs="metacensus.v1.PublicationFile" className="ms-1.5" />
      {recorded && ` · ${formatDateTime(recorded)}`}
    </>
  );
}
