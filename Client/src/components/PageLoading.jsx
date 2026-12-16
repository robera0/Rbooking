// Shown for the moment a page's code is still downloading.
export default function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-[60vh] w-full items-center justify-center bg-[#121417]">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-[#FF7A00]" />
    </div>
  );
}
