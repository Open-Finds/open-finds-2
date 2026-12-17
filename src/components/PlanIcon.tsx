import type { SVGProps } from 'react';

/**
 * "Create a plan": two people side by side, touching (founder, 5 Dec). Replaces the + there,
 * because + now means save. Drawn like the lucide icons it sits beside.
 */
export function PlanIcon({ size = 24, strokeWidth = 2, className, ...props }: SVGProps<SVGSVGElement> & { size?: number | string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" data-icon="plan" {...props}>
      <circle cx="7.5" cy="8" r="3" />
      <circle cx="16.5" cy="8" r="3" />
      <path d="M3 20v-2a4.5 4.5 0 0 1 9 0v2" />
      <path d="M12 20v-2a4.5 4.5 0 0 1 9 0v2" />
    </svg>
  );
}
