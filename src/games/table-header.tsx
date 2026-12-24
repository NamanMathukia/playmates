import type { ReactNode } from 'react';

export function TableHeader({
  title,
  context,
  rules,
  tools,
}: {
  title: string;
  context?: ReactNode;
  rules: ReactNode;
  tools?: ReactNode;
}) {
  return (
    <header className="table-heading">
      <h2>{title}</h2>
      <details className="table-rules">
        <summary className="button outline compact">Rules</summary>
        <div className="table-rules-content">{rules}</div>
      </details>
      <div className="table-heading-context">
        {context && <p>{context}</p>}
        {tools}
      </div>
    </header>
  );
}
