"use client";

import { DataTable, type Column } from "@/components/data/data-table";
import { BouncedPill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { useTableState } from "@/components/data/table-state";
import { SearchBox } from "@/components/shell/page-header";
import { formatDate } from "@/lib/format";
import { useList } from "@/lib/use-list";

interface AddressRow {
  id: string;
  email: string;
  name: string | null;
  bounced: boolean;
  addedAt: string;
  list: { id: string; name: string };
}

/** "Total emails" (PRD §4.2 Admin – Users): every address across the user's mailing lists, with its list. */
export function UserAddressesPopup({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const t = useTableState({ sort: "email", order: "asc" });
  const list = useList<AddressRow>(`/api/admin/users/${id}/addresses`, t.params);
  const columns: Column<AddressRow>[] = [
    {
      key: "email",
      label: "Email",
      sort: "email",
      render: (a) => (
        <span className="flex items-center gap-2">
          {a.email}
          {a.bounced ? <BouncedPill /> : null}
        </span>
      ),
    },
    { key: "name", label: "Name", sort: "name", render: (a) => a.name ?? "—" },
    { key: "list", label: "Mailing list", sort: "list", render: (a) => a.list.name },
    { key: "added", label: "Added", sort: "addedAt", render: (a) => formatDate(a.addedAt) },
  ];
  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={`Email addresses — ${name}`}
      description="Every address across this user's mailing lists."
    >
      <div className="flex flex-col gap-3">
        <SearchBox label="Search addresses" value={t.search} onChange={t.setSearch} />
        <DataTable
          label={`Email addresses of ${name}`}
          columns={columns}
          rows={list.data?.items ?? null}
          total={list.data?.total ?? 0}
          page={t.page}
          onPage={t.setPage}
          sort={t.sort}
          onSort={t.setSort}
          rowKey={(a) => a.id}
          loading={list.loading}
          error={list.error?.message}
          onRetry={list.reload}
          empty="No email addresses."
        />
      </div>
    </Popup>
  );
}
