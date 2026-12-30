import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  compact?: boolean;
};

function variantClass(variant: ButtonVariant): string {
  switch (variant) {
    case "primary":
      return "btn-primary";
    case "secondary":
      return "btn-secondary";
    case "ghost":
      return "btn-ghost";
    case "danger":
      return "btn-danger";
    default: {
      const exhaustive: never = variant;
      return exhaustive;
    }
  }
}

export function Button({ variant = "primary", compact = false, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cx("btn", variantClass(variant), compact && "btn-compact", className)} {...props} />;
}
