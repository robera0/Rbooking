// One line of a `.group` that leads somewhere or does something.
import { ChevronRight } from "lucide-react";

export default function Item({ icon: Icon, title, detail, danger = false, leads = true, onClick }) {
  return (
    <button type="button" className={danger ? "item danger" : "item"} onClick={onClick}>
      <Icon size={22} aria-hidden="true" />
      <span>
        {title}
        {detail && <span className="muted">{detail}</span>}
      </span>
      {leads && <ChevronRight className="chevron" size={20} aria-hidden="true" />}
    </button>
  );
}
