import { tx } from "../../src/i18n/index.js";

export const Loading = ({ rows = 3 }) => (
  <div aria-busy="true" aria-label={tx("Loading")}>
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="card skeleton" />
    ))}
  </div>
);

export const Empty = ({ icon: Icon, title, text, action }) => (
  <div className="state">
    {Icon && (
      <span className="state-icon">
        <Icon size={32} strokeWidth={1.75} aria-hidden="true" />
      </span>
    )}
    <h2>{title}</h2>
    {text && <p className="muted">{text}</p>}
    {action}
  </div>
);

export const Failed = ({ error, onRetry }) => (
  <div className="state" role="alert">
    <p>{error.message}</p>
    {onRetry && (
      <button type="button" className="button secondary" onClick={onRetry}>
        {tx("Try again")}
      </button>
    )}
  </div>
);
