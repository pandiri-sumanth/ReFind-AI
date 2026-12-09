import React from 'react';

export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#123a55" />
      <circle cx="17" cy="17" r="7.5" stroke="#e5f3f0" strokeWidth="2.4" />
      <path
        d="M22.5 22.5L27.5 27.5"
        stroke="#2dd4bf"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M14 17.2L16.2 19.4L20.4 14.8"
        stroke="#2dd4bf"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
