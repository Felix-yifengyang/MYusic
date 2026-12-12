import type { ButtonHTMLAttributes } from "react";

export function Button({
  variant = "primary",
  size = "default",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
  size?: "default" | "compact";
}) {
  const classes = [
    "button",
    variant === "secondary" && "secondary",
    variant === "danger" && "danger",
    size === "compact" && "compact",
    className
  ].filter(Boolean).join(" ");

  return <button className={classes} type={type} {...props} />;
}
