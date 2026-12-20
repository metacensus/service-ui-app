import { useUsers } from "@/features/members";
import { taggedName } from "@/lib/accountTag";
import {
  DataTable,
  ErrorState,
  PageHeader,
  type DataTableColumn,
} from "@metacensus/library-ui";
import type { UserRecord } from "@metacensus/library-api";

const columns: DataTableColumn<UserRecord>[] = [
  // Sorted and searched by the self-chosen name, shown with its tag.
  {
    key: "name",
    header: "Name",
    value: (user) => user.name || user.id,
    render: (user) => taggedName(user.name, user.id),
    sortable: true,
  },
  { key: "country", header: "Country", sortable: true, facet: true },
];

const Contributors = () => {
  const { data, isPending, isError, refetch } = useUsers();

  return (
    <div className="flex flex-col gap-4 mt-6">
      <PageHeader title="Contributors" />
      {isError && !data ? (
        <ErrorState onRetry={() => refetch()}>
          The contributors did not load.
        </ErrorState>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Search contributors.</p>
          <DataTable
            label="Contributors"
            filterLabel="Search contributors"
            rows={data ?? []}
            columns={columns}
            rowKey={(user) => user.id}
            defaultSort={{ column: "name", direction: "ascending" }}
            loading={isPending}
            empty="No contributors yet."
          />
        </div>
      )}
    </div>
  );
};

export default Contributors;
