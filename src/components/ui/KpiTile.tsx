import type { ReactNode } from "react";
import { cx } from "./cx";

export function KpiTile({
  label,
  value,
  detail,
  featured = false,
  warn = false,
}: {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  featured?: boolean;
  warn?: boolean;
}) {
  return (
    <div className={cx("kpi-tile", featured && "key-tile")}>
      <span className="label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className={cx("kpi-delta", warn && "is-warn")}>{detail}</span>
    </div>
  );
}
