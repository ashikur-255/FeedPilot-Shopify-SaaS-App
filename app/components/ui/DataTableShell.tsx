import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { TableSkeleton } from "./LoadingSkeletons";

export interface DataTableShellProps {
  header?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  loading?: boolean;
  error?: string | null;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  children: ReactNode;
}

/**
 * Responsive Shopify-consistent table shell with toolbar, horizontal scroll guard, and empty/error states.
 */
export function DataTableShell({
  header,
  toolbar,
  footer,
  loading = false,
  error = null,
  isEmpty = false,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search query or filters.",
  emptyAction,
  children,
}: DataTableShellProps) {
  if (loading) {
    return <TableSkeleton />;
  }

  return (
    <div className="fp-table-shell">
      {header}
      {toolbar ? <div className="fp-table-toolbar">{toolbar}</div> : null}

      {error ? (
        <div style={{ padding: 20 }}>
          <s-banner tone="critical" heading="Failed to load records">
            {error}
          </s-banner>
        </div>
      ) : isEmpty ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <div className="fp-table-scroll">{children}</div>
      )}

      {footer ? <div className="fp-table-footer">{footer}</div> : null}
    </div>
  );
}
