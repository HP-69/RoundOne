import { Brand } from "./Brand";

/** Full-page message for missing pages and errors. */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-5 py-20">
      <Brand />
      <h1 className="font-display text-4xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted">{children}</p>
      {action}
    </main>
  );
}

export const noticeActionClass = "rounded-xl bg-pine px-6 py-3 font-semibold text-white hover:bg-pine-deep";
