"use client";

import { Notice, noticeActionClass } from "@/shared/ui/Notice";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  return (
    <Notice
      title="This page didn't load."
      action={
        <button onClick={() => window.location.reload()} className={noticeActionClass}>
          Reload the page
        </button>
      }
    >
      Your interviews are saved. If it keeps happening, check that the database is running.
      {error.digest && <span className="mt-2 block text-sm">Error reference: {error.digest}</span>}
    </Notice>
  );
}
