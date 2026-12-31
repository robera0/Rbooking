// Who is entering and what was paid, under a gate scan result.
const money = (amount) => (Number(amount) > 0 ? `${Number(amount).toLocaleString()} ETB` : "Free");

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-3">
    <span className="font-medium text-gray-400">{label}</span>
    <span className="min-w-0 break-words text-right font-bold text-white">{children}</span>
  </div>
);

export default function ScanDetails({ scan, invitation }) {
  if (invitation) {
    return (
      <div className="mt-2 space-y-1 border-t border-white/10 pt-2 text-xs">
        <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Guest invitation</p>
        <p className="break-words text-xl font-black text-white">{invitation.guestName || "Guest"}</p>
        {invitation.eventName && <Row label="Event">{invitation.eventName}</Row>}
        {invitation.checkedInAt && <Row label="Checked in">{new Date(invitation.checkedInAt).toLocaleString()}</Row>}
      </div>
    );
  }
  if (!scan) return null;
  const partOfGroup = scan.quantity < scan.orderQuantity;
  return (
    <div className="mt-2 space-y-1 border-t border-white/10 pt-2 text-xs">
      <p className="break-words text-xl font-black text-white">{scan.buyer}</p>
      <Row label={partOfGroup ? "Paid for the whole order" : "Paid"}>{money(scan.amount)}</Row>
      <Row label="Ticket">{scan.ticketName}</Row>
      <Row label="Admit">{partOfGroup ? `${scan.quantity} of ${scan.orderQuantity}` : scan.quantity}</Row>
      <Row label="Order">#{scan.orderNo}</Row>
    </div>
  );
}
