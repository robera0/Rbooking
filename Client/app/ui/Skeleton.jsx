// Plain blocks where the content will be.
import { tx } from "../../src/i18n/index.js";

export default function Skeleton({ blocks }) {
  return (
    <div className="blocks" aria-busy="true" aria-label={tx("Loading")}>
      {blocks.map(([height, width = "100%"], index) => (
        <div key={index} style={{ height, width }} />
      ))}
    </div>
  );
}
