import React, { useState } from "react";
import { useParams, useLocation, useNavigate, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Ticket,
  CheckCircle,
} from "lucide-react";
import { useVerify } from "@/Context/api/userVerify";
import PayAndVerify from "./checkout/PayAndVerify";
import { useEffect } from "react";
import { tx } from "@/i18n";
/* ── Ambient orb decoration ── */
const Orb = ({ className }) => (
  <div
    className={`absolute rounded-full blur-[120px] pointer-events-none ${className}`}
  />
);

/* ── Animated barcode strip ── */
const Barcode = ({ color = "#FF7A00" }) => (
  <div className="flex items-end gap-[2px] h-8 opacity-50">
    {Array.from({ length: 22 }).map((_, i) => (
      <div
        key={i}
        className="rounded-sm"
        style={{
          backgroundColor: color,
          width: i % 3 === 0 ? "3px" : "1.5px",
          height: `${40 + (i % 5) * 12}%`,
        }}
      />
    ))}
  </div>
);

/* ── Particle burst on success ── */
const Particles = () =>
  Array.from({ length: 14 }).map((_, i) => {
    const angle = (i / 14) * 360;
    const distance = 60 + Math.random() * 80;
    const x = Math.cos((angle * Math.PI) / 180) * distance;
    const y = Math.sin((angle * Math.PI) / 180) * distance;
    const colors = ["#FF7A00", "#FACC15", "#34D399", "#60A5FA", "#F472B6"];
    return (
      <motion.div
        key={i}
        initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
        animate={{ x, y, opacity: 0, scale: 0 }}
        transition={{ duration: 0.8, delay: i * 0.03, ease: "easeOut" }}
        className="absolute w-2.5 h-2.5 rounded-full"
        style={{
          backgroundColor: colors[i % colors.length],
          left: "50%",
          top: "50%",
          marginLeft: -5,
          marginTop: -5,
        }}
      />
    );
  });

const VerifyTicket = () => {
  const { userTicketId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Pull data passed from the checkout via router state
  const { orderNo, eventName, eventId, totalAmount, quantity } =
    location.state || {};

  const [verifyLink, setVerifyLink] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | success | error
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmedTicket, setConfirmedTicket] = useState(null);

  // The event id is carried from checkout (or the verify response) so the
  // "View Ticket" link can address the ticket by event + ticket id.
  const verifiedEventId =
    confirmedTicket?.ticketId?.eventId?._id ||
    confirmedTicket?.ticketId?.eventId ||
    eventId ||
    null;

  const {
    mutate: verifyDate,
    isPending,
    isSuccess,
  } = useVerify();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [userTicketId]);

  const handleVerify = (bank) => {
    if (!verifyLink.trim() || isPending) return;
    setIsLoading(true);
    setErrorMsg("");
    verifyDate(
      { userTicketId, receiptUrl: verifyLink, bank },
      {
        onSuccess: (data) => {
          setConfirmedTicket(data?.userTicket || null);
          setStatus("success");
          setIsLoading(false);
        },
        onError: (err) => {
          const serverMsg = err?.response?.data?.message;
          setErrorMsg(
            serverMsg || tx("The link is not correct. Please check and try again."),
          );
          setStatus("error");
          setIsLoading(false);
        },
      },
    );
  };

  /* ────────────── SUCCESS STATE ────────────── */
  if (status === "success") {
    return (
      <div className="min-h-screen bg-[#121417] text-[#F4F4F5] flex items-center justify-center p-6 relative overflow-hidden">
        <Orb className="w-[500px] h-[500px] top-[-180px] left-[-180px] bg-emerald-500/[0.07]" />
        <Orb className="w-[400px] h-[400px] bottom-[-120px] right-[-120px] bg-[#FF7A00]/[0.06]" />

        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 30 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[420px] space-y-6"
        >
          {/* Confetti icon */}
          <div className="flex justify-center">
            <div className="relative w-24 h-24">
              <AnimatePresence>
                <Particles />
              </AnimatePresence>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{
                  type: "spring",
                  stiffness: 250,
                  damping: 18,
                  delay: 0.1,
                }}
                className="absolute inset-0 flex items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/30"
              >
                <CheckCircle size={44} className="text-emerald-400" />
              </motion.div>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-center space-y-2"
          >
            <p className="text-[10px] font-black uppercase tracking-[0.4em] text-emerald-400">
              {tx("Ticket Confirmed")}
            </p>
            <h1 className="text-4xl font-black italic uppercase tracking-tighter">
              {tx("You’re In!")}
            </h1>
            <p className="text-sm text-gray-500 font-medium">
              {eventName || tx("Your event ticket has been verified")}
            </p>
          </motion.div>

          {/* Ticket card */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: 0.45,
              duration: 0.6,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="rounded-3xl overflow-hidden border border-white/[0.08] shadow-2xl"
            style={{
              background: "linear-gradient(160deg, #141416 0%, #0e0e10 100%)",
            }}
          >
            {/* Green band */}
            <div
              className="relative px-8 pt-7 pb-6 overflow-hidden"
              style={{
                background:
                  "linear-gradient(120deg, #10B981 0%, #34D399 60%, #6EE7B7 100%)",
              }}
            >
              <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10" />
              <div className="relative z-10 flex items-start justify-between">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.45em] text-black/60 mb-1">
                    {tx("Paysso · Verified Ticket")}
                  </p>
                  <h2 className="text-xl font-black uppercase tracking-tight text-black leading-tight">
                    {eventName || tx("Event Ticket")}
                  </h2>
                </div>
                <div className="h-12 w-12 rounded-2xl bg-black/15 flex items-center justify-center shrink-0">
                  <Ticket size={22} className="text-black/70" />
                </div>
              </div>
            </div>

            {/* Tear line */}
            <div className="relative flex items-center">
              <div className="w-5 h-5 rounded-full -ml-2.5 bg-[#080809] shrink-0" />
              <div className="flex-1 border-t-2 border-dashed border-white/[0.07]" />
              <div className="w-5 h-5 rounded-full -mr-2.5 bg-[#080809] shrink-0" />
            </div>

            {/* Body */}
            <div className="px-8 py-6 space-y-4">
              {[
                {
                  label: tx("Order No"),
                  value: confirmedTicket?.orderNo || orderNo || "—",
                },
                {
                  label: tx("Qty"),
                  value: confirmedTicket?.quantity ?? quantity ?? "—",
                },
                {
                  label: tx("Amount Paid"),
                  value: tx("{amount} ETB", {
                    amount: (
                      confirmedTicket?.totalAmount ??
                      totalAmount ??
                      0
                    ).toLocaleString(),
                  }),
                },
                { label: tx("Status"), value: tx("✓ PAID & VERIFIED") },
                {
                  label: tx("Ticket Type"),
                  value:
                    confirmedTicket?.ticketType ||
                    confirmedTicket?.ticketId?.name ||
                    "—",
                },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="flex justify-between py-2 border-b border-white/[0.04]"
                >
                  <span className="text-[9px] font-black text-gray-600 uppercase tracking-widest">
                    {label}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      label === tx("Status") || label === tx("Ticket Type")
                        ? "text-emerald-400"
                        : "text-gray-300"
                    }`}
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>

            {/* Barcode stub */}
            <div className="relative">
              <div className="relative flex items-center">
                <div className="w-5 h-5 rounded-full -ml-2.5 bg-[#080809] shrink-0" />
                <div className="flex-1 border-t-2 border-dashed border-white/[0.07]" />
                <div className="w-5 h-5 rounded-full -mr-2.5 bg-[#080809] shrink-0" />
              </div>
              <div className="px-8 py-5 flex items-center justify-between">
                <Barcode color="#10B981" />
                <p className="text-[9px] font-black text-gray-500 tracking-widest">
                  #{userTicketId?.slice(-8)?.toUpperCase()}
                </p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
            className="flex gap-3"
          >
            <Link
              to={
                verifiedEventId
                  ? `/tickets_home/${verifiedEventId}/${userTicketId}`
                  : `/tickets_home/${userTicketId}`
              }
              className="flex-1 py-4 text-center bg-[#FF7A00] text-black font-black uppercase text-[11px] tracking-widest rounded-2xl hover:bg-white transition-colors"
            >
              {tx("View Ticket")}
            </Link>
            <Link
              to="/"
              className="flex-1 py-4 text-center bg-white/[0.03] border border-white/10 text-gray-400 font-black uppercase text-[11px] tracking-widest rounded-2xl hover:bg-white/[0.06] transition-colors"
            >
              {tx("Explore Events")}
            </Link>
          </motion.div>
        </motion.div>
      </div>
    );
  }

  /* ────────────── PAY + VERIFY ────────────── */
  return (
    <PayAndVerify
      orderId={userTicketId}
      passedState={location.state}
      link={verifyLink}
      error={status === "error" ? errorMsg : ""}
      busy={isPending || isSuccess || isLoading}
      onLinkChange={(value) => {
        setVerifyLink(value);
        if (status === "error") setStatus("idle");
      }}
      onVerify={handleVerify}
    />
  );
};

export default VerifyTicket;
