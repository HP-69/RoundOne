import { Brand } from "@/shared/ui/Brand";

export default function LoadingReport() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8" role="status">
      <header className="py-6">
        <Brand />
      </header>
      <span className="sr-only">Loading your report</span>
      <div className="h-44 animate-pulse rounded-3xl bg-pine-deep/80" />
      <div className="mt-14 h-28 animate-pulse rounded-2xl bg-line/60" />
      <div className="mt-14 h-80 animate-pulse rounded-2xl bg-line/60" />
    </div>
  );
}
