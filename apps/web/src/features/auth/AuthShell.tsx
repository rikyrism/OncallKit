import type { ReactNode } from "react";
import { Wordmark } from "@/app/Logo";

/** The frame around the pages people see before they are inside an organization. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-[calc(1.25rem+env(safe-area-inset-top,0px))] md:px-10 md:pt-8">
      <Wordmark />
      <div className="flex flex-1 justify-center pb-10 pt-[clamp(2.5rem,14svh,9rem)]">{children}</div>
    </div>
  );
}
