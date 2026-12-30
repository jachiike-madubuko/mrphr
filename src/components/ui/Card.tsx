import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

type CardProps = HTMLAttributes<HTMLElement> & {
  nested?: boolean;
  children: ReactNode;
};

export function Card({ nested = false, className, children, ...props }: CardProps) {
  return (
    <section className={cx("layer", nested && "layer-nested", className)} {...props}>
      {children}
    </section>
  );
}

export function SectionHead({
  label,
  title,
  actions,
}: {
  label?: string;
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        {label ? <span className="label">{label}</span> : null}
        <h2 className="section-title">{title}</h2>
      </div>
      {actions}
    </div>
  );
}
