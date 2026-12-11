import type { ReactNode } from "react";
import { createPortal } from "react-dom";

// Fixed overlays must escape route animations, which otherwise become their containing block.
export function ViewportPortal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
