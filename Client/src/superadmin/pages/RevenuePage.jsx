// src/superadmin/pages/RevenuePage.jsx
// Revenue tab: platform summary cards, an "issues only" toggle and one
// accordion card per admin that expands into their pending ticket queue.
// Maps to GET /api/superadmin/admins, GET /api/superadmin/pending-tickets and
// PATCH /api/superadmin/pending-tickets/:id/{approve|reject}.

import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Coins, Ticket, Wallet } from "lucide-react";
import {
  approveTicket,
  getOrganizerRevenue,
  getPendingTickets,
  rejectTicket,
} from "../services/superadmin.service";
import { ISSUES } from "../constants";
import { formatBirr, formatNumber } from "../utils/format";
import StatCard from "../components/common/StatCard";
import EmptyState from "../components/common/EmptyState";
import AdminRevenueCard from "../components/revenue/AdminRevenueCard";

const SkeletonBlock = ({ className = "" }) => (
  <div
    className={`animate-pulse rounded-[1.5rem] border border-white/[0.06] bg-[#1C1F22] ${className}`}
  />
);

export default function RevenuePage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [admins, setAdmins] = useState([]);
  const [tickets, setTickets] = useState([]);

  const [expandedAdminId, setExpandedAdminId] = useState(null);
  const [busy, setBusy] = useState({ id: null, action: null });

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [adminsResponse, ticketsResponse] = await Promise.all([
          getOrganizerRevenue(),
          getPendingTickets(),
        ]);
        if (!active) return;
        setAdmins(adminsResponse.admins);
        setTickets(ticketsResponse.tickets);
      } catch {
        if (active) setError("Could not load revenue data. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  /* ── summary ── */
  const summary = useMemo(() => {
    const totalRevenue = admins.reduce(
      (sum, admin) => sum + Number(admin.revenue || 0),
      0,
    );
    const pendingValue = tickets.reduce(
      (sum, ticket) => sum + Number(ticket.amount || 0),
      0,
    );

    return {
      totalRevenue,
      pendingCount: tickets.length,
      pendingValue,
    };
  }, [admins, tickets]);

  /* ── per-admin pending queues ── */
  const ticketsByAdmin = useMemo(() => {
    const map = new Map();
    admins.forEach((admin) => map.set(admin.id, []));
    tickets.forEach((ticket) => {
      if (!map.has(ticket.adminId)) map.set(ticket.adminId, []);
      map.get(ticket.adminId).push(ticket);
    });
    return map;
  }, [admins, tickets]);

  const visibleTicketsFor = useCallback(
    (adminId) => ticketsByAdmin.get(adminId) || [],
    [ticketsByAdmin],
  );

  /* ── actions ── */
  const handleApprove = useCallback(async (ticket) => {
    if (!window.confirm(`Mark ${ticket.reference} as paid? The ticket becomes valid for entry.`)) return;
    setBusy({ id: ticket.id, action: "approve" });
    try {
      const response = await approveTicket(ticket.id);
      if (!response.success) {
        toast.error(response.message || "Could not approve this ticket");
        return;
      }
      setTickets((previous) =>
        previous.filter((item) => item.id !== ticket.id),
      );
      toast.success(
        `Approved ${ticket.reference} · ${ticket.buyerName || "No name"}`,
      );
      // Revenue changed, so read the totals again.
      getOrganizerRevenue().then((r) => setAdmins(r.admins)).catch(() => {});
    } catch (failure) {
      toast.error(failure.message || "Could not approve this ticket");
    } finally {
      setBusy({ id: null, action: null });
    }
  }, []);

  const handleReject = useCallback(async (ticket) => {
    if (!window.confirm(`Cancel ${ticket.reference}? Its seats go back on sale.`)) return;
    setBusy({ id: ticket.id, action: "reject" });
    try {
      const response = await rejectTicket(
        ticket.id,
        ticket.issue || ISSUES.paymentNotVerified,
      );
      if (!response.success) {
        toast.error(response.message || "Could not reject this ticket");
        return;
      }
      setTickets((previous) =>
        previous.filter((item) => item.id !== ticket.id),
      );
      toast(`Rejected ${ticket.reference}`, { icon: "🚫" });
    } catch (failure) {
      toast.error(failure.message || "Could not reject this ticket");
    } finally {
      setBusy({ id: null, action: null });
    }
  }, []);

  return (
    <div>
      {/* Header + toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-black uppercase tracking-tighter text-2xl text-white sm:text-3xl">
            Revenue
          </h2>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-600">
            Platform earnings · pending approvals
          </p>
        </div>

      </div>

      {/* Summary */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <>
            <SkeletonBlock className="h-[7.5rem]" />
            <SkeletonBlock className="h-[7.5rem]" />
            <SkeletonBlock className="h-[7.5rem]" />
          </>
        ) : (
          <>
            <StatCard
              label="Total Revenue"
              value={formatBirr(summary.totalRevenue)}
              hint={`${formatNumber(admins.length)} admins`}
              icon={Wallet}
              tone="accent"
              delay={0}
            />
            <StatCard
              label="Total Pending"
              value={formatNumber(summary.pendingCount)}
              hint="awaiting approval"
              icon={Ticket}
              delay={0.05}
            />
            <StatCard
              label="Pending Value"
              value={formatBirr(summary.pendingValue)}
              hint="held in pending tickets"
              icon={Coins}
              delay={0.1}
            />
          </>
        )}
      </div>

      {/* Admin cards */}
      <div className="mt-8">
        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-600">
          Per admin
        </p>

        {loading ? (
          <div className="grid gap-4">
            <SkeletonBlock className="h-[13rem]" />
            <SkeletonBlock className="h-[13rem]" />
            <SkeletonBlock className="h-[13rem]" />
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Something went wrong"
            message={error}
          />
        ) : admins.length > 0 ? (
          <div className="grid gap-4">
            {admins.map((admin, index) => {
              const allTickets = ticketsByAdmin.get(admin.id) || [];
              const hasIssue = allTickets.some((ticket) =>
                Boolean(ticket.issue),
              );

              return (
                <AdminRevenueCard
                  key={admin.id}
                  admin={admin}
                  tickets={visibleTicketsFor(admin.id)}
                  pendingCount={allTickets.length}
                  hasIssue={hasIssue}
                  expanded={expandedAdminId === admin.id}
                  onToggle={(id) =>
                    setExpandedAdminId((current) =>
                      current === id ? null : id,
                    )
                  }
                  onApprove={handleApprove}
                  onReject={handleReject}
                  busyId={busy.id}
                  busyAction={busy.action}
                  index={index}
                />
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={Wallet}
            title="No admins yet"
            message="Once admins create events, their revenue shows up here."
          />
        )}
      </div>
    </div>
  );
}
