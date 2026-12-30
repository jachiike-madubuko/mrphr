import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export type TagTone = "default" | "master" | "role" | "positive" | "warning" | "error";

type TagProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: TagTone;
  children: ReactNode;
};

function toneClass(tone: TagTone): string {
  switch (tone) {
    case "default":
      return "";
    case "master":
      return "tag-master";
    case "role":
      return "tag-role";
    case "positive":
      return "tag-positive";
    case "warning":
      return "tag-warning";
    case "error":
      return "tag-error";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}

export function Tag({ tone = "default", className, children, ...props }: TagProps) {
  return (
    <span className={cx("tag", toneClass(tone), className)} {...props}>
      {children}
    </span>
  );
}
