import type { ReactNode } from "react";
import { cx } from "./cx";
import { Button } from "./Button";

export function Notice({
  children,
  tone = "default",
  onDismiss,
}: {
  children: ReactNode;
  tone?: "default" | "error";
  onDismiss?: () => void;
}) {
  return (
    <div className={cx("notice", tone === "error" && "is-error")} role="status">
      <span>{children}</span>
      {onDismiss ? (
        <Button variant="ghost" compact onClick={onDismiss}>
          Dismiss
        </Button>
      ) : null}
    </div>
  );
}
