export const TYPE_LABELS = {
  wristband: "Wristbands",
  gate_staff: "Gate staff",
};

export const STATUS_LABELS = {
  pending_payment: "Awaiting payment",
  paid: "Paid",
  in_progress: "In progress",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const STATUS_STYLES = {
  pending_payment: "border-white/10 bg-white/5 text-gray-300",
  paid: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
  in_progress: "border-[#FF7A00]/25 bg-[#FF7A00]/10 text-[#FF9A3D]",
  delivered: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  cancelled: "border-red-500/25 bg-red-500/10 text-red-400",
};

export const formatBirr = (n) =>
  `${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} Birr`;
