import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download } from "lucide-react";
import api from "@/Context/api/api.config";
import { displayValue, responsesToCsv } from "@/lib/registrationForm";

const downloadCsv = (rows, name) => {
  // The marker at the start lets spreadsheet apps read Amharic correctly.
  const blob = new Blob(["﻿", responsesToCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-answers.csv`;
  link.click();
  URL.revokeObjectURL(url);
};

export default function FormResponses() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const { data, isPending, isError } = useQuery({
    queryKey: ["formResponses", eventId],
    queryFn: async () => (await api.get(`/api/auth/admin/events/${eventId}/responses`)).data,
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const all = data?.responses || [];
    if (!term) return all;
    return all.filter((r) =>
      [r.orderNo, r.phone, ...r.answers.map((a) => displayValue(a.value))].some((v) => v.toLowerCase().includes(term)),
    );
  }, [data, search]);

  return (
    <div className="w-full max-w-3xl space-y-5">
      <button type="button" onClick={() => navigate(-1)} className="inline-flex min-h-10 items-center gap-2 text-xs font-bold text-gray-400">
        <ArrowLeft size={14} /> Back
      </button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{data?.event?.name || "Event"} answers</h1>
          <p className="text-sm text-gray-500">{data ? `${data.responses.length} people` : "Loading..."}</p>
        </div>
        <button
          type="button"
          disabled={!data?.responses?.length}
          onClick={() => downloadCsv(data.responses, data.event.name)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF7A00] px-4 text-sm font-bold text-black disabled:opacity-40"
        >
          <Download size={16} /> Download CSV
        </button>
      </div>
      <input
        aria-label="Search answers"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search name, phone or order"
        className="min-h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-base outline-none focus:border-[#FF7A00]"
      />
      {isError && <p className="text-sm text-red-300">Could not load the answers. Try again.</p>}
      {isPending && <p className="text-sm text-gray-500">Loading...</p>}
      {data && rows.length === 0 && <p className="text-sm text-gray-500">No answers to show.</p>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={`${r.orderNo}-${r.person}`} className="rounded-2xl border border-white/10 bg-[#16181b] p-4">
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{displayValue(r.answers[0]?.value) || r.orderNo}</span>
                  <span className="block text-xs text-gray-500">
                    {r.ticket}{r.of > 1 ? ` · person ${r.person} of ${r.of}` : ""} · {r.phone}
                  </span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${r.paid ? "bg-green-500/10 text-green-400" : "bg-yellow-500/10 text-yellow-400"}`}>
                  {r.paid ? "Paid" : "Not paid"}
                </span>
              </summary>
              <dl className="mt-3 space-y-2 border-t border-white/10 pt-3 text-sm">
                {r.answers.map((a) => (
                  <div key={a.fieldId}>
                    <dt className="text-xs text-gray-500">{a.label}</dt>
                    <dd className="break-words">{displayValue(a.value) || "—"}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
