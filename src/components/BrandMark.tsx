export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="brand-mark"
    >
      <rect width="40" height="40" rx="11.5" fill="#1F4C3A" />
      <rect x="10.4" y="8.2" width="14.2" height="20.4" rx="2.7" transform="rotate(-7 10.4 8.2)" fill="#F7F2E6" opacity="0.48" />
      <rect x="15.2" y="10.2" width="14.4" height="21" rx="2.8" fill="#FFFDF7" />
      <path d="M19 15.2H26" stroke="#1F4C3A" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M19 19.1H25.4" stroke="#1F4C3A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
      <path d="M19 23H23.4" stroke="#1F4C3A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
      <path d="M19 27H25.2" stroke="#D58B38" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
