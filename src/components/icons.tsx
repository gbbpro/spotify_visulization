import type { SVGProps } from "react";

const base = (props: SVGProps<SVGSVGElement>) => ({
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "currentColor",
  "aria-hidden": true,
  ...props,
});

export const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" /></svg>
);
export const PauseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><rect x="6" y="4.5" width="4" height="15" rx="1.2" /><rect x="14" y="4.5" width="4" height="15" rx="1.2" /></svg>
);
export const NextIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M5 6.2v11.6a1 1 0 0 0 1.55.83L15 13v4.5a1 1 0 0 0 2 0v-11a1 1 0 0 0-2 0V11L6.55 5.37A1 1 0 0 0 5 6.2Z" /></svg>
);
export const PrevIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L9 13v4.5a1 1 0 0 1-2 0v-11a1 1 0 0 1 2 0V11l8.45-5.63A1 1 0 0 1 19 6.2Z" /></svg>
);
export const VolumeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.6a.75.75 0 0 0 1.23-.58V5.48a.75.75 0 0 0-1.23-.58L8 8.5H5a1 1 0 0 0-1 1Z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);
export const DevicesIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 1.8, ...p })}><rect x="3" y="4" width="13" height="10" rx="1.5" /><path d="M7 18h5" strokeLinecap="round" /><rect x="17.5" y="8" width="4" height="12" rx="1" /></svg>
);
export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" strokeLinecap="round" /></svg>
);
export const ExpandIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" /></svg>
);
export const BarsMark = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><rect x="3" y="10" width="3" height="8" rx="1.5" /><rect x="8" y="5" width="3" height="14" rx="1.5" /><rect x="13" y="8" width="3" height="10" rx="1.5" /><rect x="18" y="12" width="3" height="6" rx="1.5" /></svg>
);
export const ShuffleIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8C14.3 16 15.5 17 17.5 17H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M14.3 8.4C15.1 7.5 16.1 7 17.5 7H21" strokeLinecap="round" strokeLinejoin="round" /><path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 14.5l2.5 2.5-2.5 2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const SlidersIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" strokeLinecap="round" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>
);
export const MicIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" strokeLinecap="round" /></svg>
);
export const QueueIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="M4 6h12M4 11h12M4 16h7" strokeLinecap="round" /><path d="M15 14.5v5l4.5-2.5-4.5-2.5Z" fill="currentColor" strokeLinejoin="round" /></svg>
);
export const QueueAddIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ fill: "none", stroke: "currentColor", strokeWidth: 2, ...p })}><path d="M4 6h12M4 11h12M4 16h7M17 14v6M14 17h6" strokeLinecap="round" /></svg>
);
