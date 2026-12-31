import { tx } from "../../../src/i18n/index.js";
import { clockLabel } from "../../../src/lib/timeFormat.js";
import { addisClock } from "../../../telegram/lib/events.js";
import { longDate } from "../../events/format.js";

const SavedLine = ({ savedAt }) => (
  <p className="saved" role="status">
    {tx("No internet. Saved on this phone {when}.", { when: `${longDate(savedAt)}, ${clockLabel(addisClock(savedAt))}` })}
  </p>
);

export default SavedLine;
