// One line of a list that leads somewhere or does something.
import { ChevronRight } from "lucide-react";

export default function Row({ title, detail, danger = false, leads = true, onClick }) {
  return (
    <button type="button" className={danger ? "line danger" : "line"} onClick={onClick}>
      <span>
        {title}
        {detail && <small>{detail}</small>}
      </span>
      {leads && <ChevronRight size={20} aria-hidden="true" />}
    </button>
  );
}
