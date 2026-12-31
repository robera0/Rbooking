// The same choice as on the website: one code for the group, or one a person.
import { useState } from "react";
import { tx } from "../../../src/i18n/index.js";

const admits = (order, seat) => {
  if (seat) return tx("Person {number} of {total}", { number: seat.seat, total: order.quantity });
  return order.quantity > 1 ? tx("Lets in {count} people", { count: order.quantity }) : tx("Lets in one person");
};

export default function TicketCodes({ order, seats = [] }) {
  const [shown, setShown] = useState(0);
  const seat = seats.find((option) => option.seat === shown);
  return (
    <div className="codes">
      <img
        className={seat?.used || order.checked?.checkedIn ? "qr used" : "qr"}
        src={seat ? seat.qrCode : order.qrCode}
        alt={seat ? tx("Entry QR for person {number}", { number: seat.seat }) : tx("Entry QR code")}
      />
      <p>{admits(order, seat)}</p>
      {(seat?.used || order.checked?.checkedIn) && <p className="flag">{tx("Already used")}</p>}
      {seats.length > 0 && (
        <div className="seats">
          <button type="button" aria-pressed={!seat} onClick={() => setShown(0)}>
            {tx("Enter together")}
          </button>
          {seats.map((option) => (
            <button key={option.seat} type="button" aria-pressed={shown === option.seat} onClick={() => setShown(option.seat)}>
              {tx("Ticket {number}", { number: option.seat })}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
