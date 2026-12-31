import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router-dom";
import { useEffect } from "react";
import { AlertTriangle, ArrowLeft, RotateCw } from "lucide-react";
import { reloadIfStale } from "@/lib/versionCheck";
import { noteIssue } from "@/insights/track.js";

const isNotFound = (error) =>
  (isRouteErrorResponse(error) && error.status === 404) ||
  error?.response?.status === 404;

// Rendered inside the admin layout when a route loader or page throws, so the
// organizer sees a readable message instead of React Router's raw error page.
export default function AdminErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();
  const notFound = isNotFound(error);

  // A page that breaks right after a deploy is usually an old cached copy of
  // the site talking to the new server. Load the new copy automatically.
  useEffect(() => {
    if (!notFound) reloadIfStale();
  }, [notFound]);

  useEffect(() => {
    noteIssue({ kind: "route", text: error?.statusText || error?.message || "Page failed to open" });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <div
        role="alert"
        className="w-full max-w-md rounded-3xl border border-white/[0.08] bg-[#1C1F22] p-6 text-center"
      >
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF7A00]/10 text-[#FF9A3D]">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-black uppercase tracking-tighter text-white">
          {notFound ? "Event not found" : "Something went wrong"}
        </h1>
        <p className="mt-2 text-sm text-gray-400">
          {notFound
            ? "This event doesn't exist or was deleted."
            : "We couldn't load this page. Please try again."}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          {notFound ? null : (
            <button
              type="button"
              onClick={async () => {
                if (!(await reloadIfStale())) navigate(0);
              }}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#FF7A00] text-[11px] font-black uppercase tracking-widest text-white hover:bg-white hover:text-[#FF7A00]"
            >
              <RotateCw size={14} /> Try again
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate("/admin/events", { replace: true })}
            className={`flex h-12 items-center justify-center gap-2 rounded-full text-[11px] font-black uppercase tracking-widest ${
              notFound
                ? "bg-[#FF7A00] text-white hover:bg-white hover:text-[#FF7A00]"
                : "border border-white/10 text-gray-400 hover:text-white"
            }`}
          >
            <ArrowLeft size={14} /> Back to events
          </button>
        </div>
      </div>
    </div>
  );
}
