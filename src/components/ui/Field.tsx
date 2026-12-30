import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

export function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("field-group", className)}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { compact?: boolean; mono?: boolean };

export function Input({ compact = false, mono = false, className, ...props }: InputProps) {
  return <input className={cx("input", compact && "input-compact", mono && "mono", className)} {...props} />;
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { compact?: boolean };

export function Select({ compact = false, className, ...props }: SelectProps) {
  return <select className={cx("select", compact && "input-compact", className)} {...props} />;
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { resume?: boolean };

export function Textarea({ resume = false, className, ...props }: TextareaProps) {
  return <textarea className={cx("textarea", resume && "textarea-resume", className)} {...props} />;
}
