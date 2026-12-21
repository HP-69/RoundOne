import Link from "next/link";
import { Notice, noticeActionClass } from "@/shared/ui/Notice";

export default function NotFound() {
  return (
    <Notice
      title="We couldn't find that page."
      action={
        <Link href="/" className={noticeActionClass}>
          Start a new interview
        </Link>
      }
    >
      The link may be incomplete, the interview may have been deleted, or it may belong to a different browser.
    </Notice>
  );
}
