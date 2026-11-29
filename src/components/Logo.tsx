export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="logo"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="16" fill="var(--accent)" />
      <rect x="12" y="20" width="40" height="28" rx="6" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="32" cy="34" r="8" fill="none" stroke="#fff" strokeWidth="4" />
      <rect x="22" y="14" width="12" height="6" rx="2" fill="#fff" />
    </svg>
  );
}
