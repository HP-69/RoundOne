import Link from "next/link";
import { Brand } from "@/components/Brand";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-5 py-20">
      <Brand />
      <h1 className="font-display text-4xl font-bold tracking-tight">We couldn&apos;t find that interview.</h1>
      <p className="text-muted">The link may be incomplete, or the interview may have been deleted.</p>
      <Link href="/" className="rounded-xl bg-pine px-6 py-3 font-semibold text-white hover:bg-pine-deep">Start a new interview</Link>
    </main>
  );
}
