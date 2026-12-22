import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-white/[0.06] bg-[length:200%_100%] bg-gradient-to-r from-white/[0.04] via-white/[0.1] to-white/[0.04]",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
