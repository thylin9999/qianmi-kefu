export function BrandMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1a3d72" />
      <path d="M7 16.5h18" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M7 12.2v8.6M25 12.2v8.6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16.5" r="2.3" fill="#d7e7ff" />
    </svg>
  );
}
