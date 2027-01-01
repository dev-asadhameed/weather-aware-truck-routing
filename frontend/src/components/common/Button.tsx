import type { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

export function Button({ className, loading = false, disabled, children, ...props }: ButtonProps) {
  return (
    <button
      className={["btn", className].filter(Boolean).join(" ")}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="btn-content">
          <span className="spinner" aria-hidden="true" />
          {children}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
