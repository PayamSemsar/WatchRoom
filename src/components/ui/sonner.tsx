"use client";

import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            "group rounded-2xl border border-white/10 bg-slate-900/90 text-slate-100 shadow-glass backdrop-blur-xl",
          description: "text-slate-400",
          actionButton: "bg-violet-500 text-white",
          cancelButton: "bg-white/10 text-slate-200",
        },
      }}
      {...props}
    />
  );
}
