import { useId } from 'react';

/** Original illustrations used to explain the product; never presented as generated records. */
export function Avatar({
  variant = 0,
  className = '',
}: {
  variant?: number;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const looks = [
    {
      skin: '#d9a37b',
      shade: '#bc8058',
      hair: '#40302a',
      shirt: '#7963cf',
      bg: '#e3dcfc',
      lips: '#935e4d',
    },
    {
      skin: '#9e6349',
      shade: '#7e4735',
      hair: '#272126',
      shirt: '#f3a78c',
      bg: '#e0f0e8',
      lips: '#683c32',
    },
    {
      skin: '#efc9ad',
      shade: '#d4a182',
      hair: '#bb7242',
      shirt: '#4d8e85',
      bg: '#f7e4d7',
      lips: '#b6746b',
    },
  ];
  const look = looks[variant % looks.length];
  return (
    <svg
      className={className}
      viewBox="0 0 240 260"
      fill="none"
      role="img"
      aria-label="Example avatar illustration"
    >
      <defs>
        <linearGradient
          id={`${id}s`}
          x1="70"
          y1="75"
          x2="166"
          y2="212"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor={look.skin} />
          <stop offset="1" stopColor={look.shade} />
        </linearGradient>
        <radialGradient id={`${id}h`} cx=".3" cy=".15" r=".9">
          <stop stopColor={look.skin} />
          <stop offset="1" stopColor={look.shade} />
        </radialGradient>
        <linearGradient
          id={`${id}t`}
          x1="88"
          y1="210"
          x2="160"
          y2="260"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor={look.shirt} />
          <stop offset="1" stopColor={look.shirt} stopOpacity=".65" />
        </linearGradient>
      </defs>
      <ellipse cx="120" cy="241" rx="79" ry="12" fill="#332542" opacity=".09" />
      {variant === 1 && (
        <path
          d="M58 119C37 56 73 30 119 30s88 36 66 109l-10 72H64z"
          fill={look.hair}
        />
      )}
      <path
        d="M36 252c0-36 31-57 66-60h36c35 3 66 24 66 60"
        fill={`url(#${id}t)`}
      />
      <path d="M104 179h32v27c-9 12-23 12-32 0z" fill={`url(#${id}s)`} />
      <ellipse cx="63" cy="126" rx="12" ry="18" fill={look.shade} />
      <ellipse cx="177" cy="126" rx="12" ry="18" fill={look.shade} />
      <path
        d="M63 107c0-43 21-66 57-66s57 23 57 66v34c0 38-25 59-57 59s-57-21-57-59z"
        fill={`url(#${id}h)`}
      />
      <path
        d="M77 113c8-5 16-5 24-1M140 112c9-5 17-4 23 1"
        stroke={look.hair}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <ellipse cx="92" cy="129" rx="8" ry="10" fill="#fff" />
      <ellipse cx="150" cy="129" rx="8" ry="10" fill="#fff" />
      <ellipse cx="94" cy="130" rx="4.5" ry="6" fill="#352b30" />
      <ellipse cx="148" cy="130" rx="4.5" ry="6" fill="#352b30" />
      <circle cx="95" cy="127" r="1.5" fill="white" />
      <circle cx="149" cy="127" r="1.5" fill="white" />
      <path
        d="M119 133l-5 17c3 3 8 3 11 0"
        stroke={look.shade}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M103 166c8 10 24 10 34-1-9 3-22 3-34 1z" fill={look.lips} />
      <path
        d="M106 166c7 4 18 4 27 0"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {variant === 0 && (
        <>
          <path
            d="M59 116C42 82 52 48 85 35c30-14 68-8 85 10 21 17 23 47 7 73l-7-39c-30 8-54 5-77-7-5 18-16 26-29 27z"
            fill={look.hair}
          />
          <path
            d="M75 63c21-22 55-25 82-6"
            stroke="#695044"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d="M78 122h30v23H78zM134 122h30v23h-30z"
            stroke="#4b415b"
            strokeWidth="3"
          />
          <path
            d="M108 129h26M65 126l13 3m86 0 13-3"
            stroke="#4b415b"
            strokeWidth="3"
          />
        </>
      )}
      {variant === 1 && (
        <>
          <path
            d="M63 111c8-12 10-26 8-38 36 17 65 17 99 0l7 38c12-14 8-47-4-61-17-27-58-29-81-14-21 4-37 27-29 75"
            fill={look.hair}
          />
          <path
            d="M79 55c23-19 54-19 78-4"
            stroke="#493c47"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <circle cx="64" cy="150" r="5" stroke="#f1d28c" strokeWidth="3" />
          <circle cx="176" cy="150" r="5" stroke="#f1d28c" strokeWidth="3" />
        </>
      )}
      {variant === 2 && (
        <>
          <path
            d="M61 113c-5-23-7-48 14-64 7-23 38-30 56-19 29-9 57 12 51 42 8 16 0 28-7 41l-7-40c-17 15-55 19-84 5l-13 35z"
            fill={look.hair}
          />
          <path
            d="M77 58c18-18 39-10 56-17M98 68c20 5 41-4 55-13"
            stroke="#d9985f"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <g fill={look.shade} opacity=".6">
            <circle cx="83" cy="147" r="2" />
            <circle cx="94" cy="151" r="2" />
            <circle cx="154" cy="150" r="2" />
            <circle cx="161" cy="144" r="2" />
          </g>
        </>
      )}
    </svg>
  );
}
