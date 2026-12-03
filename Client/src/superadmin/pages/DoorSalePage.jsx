// Door Sale tab: the same screen organizers use, pointed at the super admin
// API so it can sell for any organizer's event.
import DoorSale from "../../../admin/DoorSale";
import { SUPERADMIN_DOOR_SALE } from "../../../admin/api/doorSale.api";

export default function DoorSalePage() {
  return <DoorSale apiBase={SUPERADMIN_DOOR_SALE} />;
}
