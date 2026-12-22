import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}

/**
 * Reusable empty state block for zero-data views, disconnected stores, or clean filter results.
 */
export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="fp-empty-state" role="status">
      {icon ? <div className="fp-empty-icon">{icon}</div> : null}
      <h3 className="fp-empty-title">{title}</h3>
      <p className="fp-empty-description">{description}</p>
      {action ? <div style={{ marginTop: 4 }}>{action}</div> : null}
    </div>
  );
}
