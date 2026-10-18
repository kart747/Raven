export default function Spinner({ label }) {
  return (
    <div className="flex items-center justify-center gap-2 text-[13px] text-muted">
      <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden="true"></div>
      {label}
    </div>
  );
}
