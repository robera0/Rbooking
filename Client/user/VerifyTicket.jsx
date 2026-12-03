import React, { useState } from "react";
import { useParams, useLocation, useNavigate, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck,
  Ticket,
  CheckCircle,
  XCircle,
  ChevronRight,
  Copy,
  Clock3,
  EyeOff,
  ArrowLeft,
  Loader2,
  Fingerprint,
} from "lucide-react";
import { useService } from "@/Context/ServiceContext";
import toast from "react-hot-toast";
import { useVerify } from "@/Context/api/userVerify";
import { useCbeEnabled } from "@/lib/useCbeEnabled";
import BankTabs from "@/components/BankTabs";
import { useEffect } from "react";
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
  const { API_URL } = useService();

  // Pull data passed from the CheckoutModal via router state
  const { orderNo, eventName, eventId, totalAmount, quantity } =
    location.state || {};

  const [verifyLink, setVerifyLink] = useState("");
  const cbeEnabled = useCbeEnabled();
  const [bank, setBank] = useState(location.state?.bank || "Telebirr");
  const isCbe = cbeEnabled && bank === "CBE";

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
    isError,
    reset: resetVerify,
  } = useVerify();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [userTicketId]);

  const handleVerify = async () => {
    if (!verifyLink.trim() || isPending) return;
    setIsLoading(true);
    setErrorMsg("");
    verifyDate(
      { userTicketId, receiptUrl: verifyLink, bank: isCbe ? "cbe" : "telebirr" },
      {
        onSuccess: (data) => {
          setConfirmedTicket(data?.userTicket || null);
          setStatus("success");
          setIsLoading(false);
        },
        onError: (err) => {
          const serverMsg = err?.response?.data?.message;
          setErrorMsg(
            serverMsg || "The link is not correct. Please check and try again.",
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
              Ticket Confirmed
            </p>
            <h1 className="text-4xl font-black italic uppercase tracking-tighter">
              You&rsquo;re In!
            </h1>
            <p className="text-sm text-gray-500 font-medium">
              {eventName || "Your event ticket has been verified"}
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
                    Paysso · Verified Ticket
                  </p>
                  <h2 className="text-xl font-black uppercase tracking-tight text-black leading-tight">
                    {eventName || "Event Ticket"}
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
                  label: "Order No",
                  value: confirmedTicket?.orderNo || orderNo || "—",
                },
                {
                  label: "Qty",
                  value: confirmedTicket?.quantity ?? quantity ?? "—",
                },
                {
                  label: "Amount Paid",
                  value: `${(
                    confirmedTicket?.totalAmount ??
                    totalAmount ??
                    0
                  ).toLocaleString()} ETB`,
                },
                { label: "Status", value: "✓ PAID & VERIFIED" },
                {
                  label: "Ticket Type",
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
                      label === "Status" || label === "Ticket Type"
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
              View Ticket
            </Link>
            <Link
              to="/"
              className="flex-1 py-4 text-center bg-white/[0.03] border border-white/10 text-gray-400 font-black uppercase text-[11px] tracking-widest rounded-2xl hover:bg-white/[0.06] transition-colors"
            >
              Explore Events
            </Link>
          </motion.div>
        </motion.div>
      </div>
    );
  }

  /* ────────────── MAIN / ERROR STATE ────────────── */
  return (
    <div className="min-h-screen bg-[#121417] text-[#F4F4F5] flex items-center justify-center p-6 relative overflow-hidden">
      <Orb className="w-[600px] h-[600px] top-[-220px] left-[-220px] bg-[#FF7A00]/[0.06]" />
      <Orb className="w-[400px] h-[400px] bottom-[-150px] right-[-150px] bg-purple-600/[0.04]" />

      {/* Top ribbon */}
      <div className="absolute top-0 left-0 right-0 h-[2px] flex">
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformOrigin: "left" }}
          className="h-full w-[40%] bg-gradient-to-r from-[#FF7A00] to-amber-300"
        />
        <div className="h-full flex-1 bg-white/[0.03]" />
      </div>

      {/* Back link */}
      <Link
        to="/tickets_home"
        className="absolute top-6 left-6 flex items-center gap-2 text-gray-500 hover:text-white transition-colors text-[10px] font-black uppercase tracking-widest"
      >
        <ArrowLeft size={14} />
        My Tickets
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[460px] space-y-6"
      >
        {/* Page header */}
        <div className="text-center space-y-2">
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[#FF7A00]/10 border border-[#FF7A00]/20 mb-4"
          >
            <ShieldCheck size={28} className="text-[#FF7A00]" />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="flex items-center justify-center gap-2 mb-3"
          >
            <Fingerprint size={12} className="text-[#FF7A00]" />
            <span className="text-[9px] font-bold text-gray-500 uppercase tracking-[0.45em]">
              ID — {userTicketId?.slice(-14)?.toUpperCase()}
            </span>
          </motion.div>

          <h1 className="text-3xl  uppercase tracking-tighter">
            Verify Ticket
          </h1>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3.5 text-left">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 border border-amber-400/15">
            <Clock3 size={15} className="text-amber-300" />
          </div>

          <div className="space-y-1">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
              Important Notice
            </p>

            <p className="text-[12px] leading-relaxed text-gray-300">
              Please complete your payment verification within{" "}
              <span className="font-bold text-white">30 minutes</span>.
              <span className="text-gray-400">
                {" "}
                Unverified tickets will expire automatically.
              </span>
            </p>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="rounded-2xl border border-[#FF7A00]/20 bg-[#FF7A00]/[0.04] p-5"
        >
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-400 mb-1.5">
            How to verify
          </p>
          <p className="text-[12px] leading-relaxed text-gray-300">
            {isCbe
              ? "After paying with CBE, open the transfer receipt, copy its link and paste it below to verify your ticket."
              : "After paying with Telebirr, copy the confirmation URL sent via SMS and paste it below to verify your ticket."}
          </p>
        </motion.div>

        {/* Main verify card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="rounded-3xl border border-white/[0.08] bg-[#0e0f11] p-8 space-y-6 shadow-2xl"
        >
          {cbeEnabled && (
            <div className="space-y-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">
                How did you pay?
              </p>
              <BankTabs banks={["Telebirr", "CBE"]} value={bank} onChange={setBank} />
            </div>
          )}

          {/* Input field */}
          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-gray-500">
              {isCbe ? "CBE receipt link" : "Telebirr Url"}
            </label>
            <div className="relative">
              <input
                placeholder={
                  isCbe
                    ? "Paste the link from your CBE receipt"
                    : "e.g. https://transactioninfo.ethiotelecom.et/receipt/XXXXX"
                }
                value={verifyLink}
                onChange={(e) => {
                  setVerifyLink(e.target.value);
                  if (status === "error") setStatus("idle");
                }}
                onKeyDown={(e) => e.key === "Enter" && handleVerify()}
                className={`w-full bg-white/[0.03] border ${
                  status === "error"
                    ? "border-red-500/50 focus:border-red-500"
                    : "border-white/10 focus:border-[#FF7A00]"
                } transition-all rounded-2xl px-5 py-4 pr-12 outline-none focus-none font-mono font-bold text-base text-sm tracking-widest`}
              />
            </div>

            {/* Error message */}
            <AnimatePresence>
              {status === "error" && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex items-center gap-2 pt-1"
                >
                  <XCircle size={13} className="text-red-400 shrink-0" />
                  <p className="text-[11px] text-red-400 font-semibold">
                    {errorMsg}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Info row */}
          {eventName && (
            <div className="flex items-center justify-between py-3 border-t border-b border-white/[0.04]">
              <span className="text-[9px] font-black text-gray-600 uppercase tracking-widest">
                Event
              </span>
              <span className="text-[11px] font-bold text-gray-300 text-right max-w-[200px] truncate">
                {eventName}
              </span>
            </div>
          )}

          {/* Submit button */}
          <motion.button
            whileHover={!isLoading ? { scale: 1.02 } : {}}
            whileTap={!isLoading ? { scale: 0.97 } : {}}
            onClick={handleVerify}
            disabled={isPending || isSuccess || isLoading}
            className="relative w-full py-5 rounded-2xl flex items-center justify-center gap-3 overflow-hidden font-black uppercase text-sm tracking-widest text-black disabled:opacity-70 disabled:cursor-not-allowed"
            style={{
              background:
                "linear-gradient(135deg, #FF7A00 0%, #FF9D00 50%, #FF7A00 100%)",
            }}
          >
            {/* Shimmer */}
            {!isPending ||
              (isLoading && (
                <motion.div
                  animate={{ x: ["-100%", "200%"] }}
                  transition={{
                    repeat: Infinity,
                    duration: 2.5,
                    ease: "easeInOut",
                    repeatDelay: 1,
                  }}
                  className="absolute inset-0 w-1/2 bg-white/20 skew-x-[-20deg] pointer-events-none"
                />
              ))}
            {isLoading || isPending ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <ShieldCheck size={18} />
                <span>Verify &amp; Confirm Ticket</span>
                <ChevronRight size={16} />
              </>
            )}
          </motion.button>

          {/* Trust badges */}
          <div className="flex justify-around pt-1">
            {[
              { icon: ShieldCheck, label: "Secure" },
              { icon: Ticket, label: "Official" },
              { icon: CheckCircle, label: "Instant" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex flex-col items-center gap-1">
                <Icon size={13} className="text-gray-700" />
                <span className="text-[7px] font-black text-gray-700 uppercase tracking-wide">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Barcode decoration */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="flex justify-center"
        >
          <Barcode />
        </motion.div>
      </motion.div>
    </div>
  );
};

export default VerifyTicket;
