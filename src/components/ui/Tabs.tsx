import { cx } from "./cx";

export function Tabs<T extends string>({
  value,
  items,
  onChange,
}: {
  value: T;
  items: ReadonlyArray<readonly [T, string]>;
  onChange: (id: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          className={cx("tab-btn", value === id && "is-active")}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
