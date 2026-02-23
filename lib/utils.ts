import clsx from "clsx";

export function cn(...values: Array<string | undefined | null | false>) {
  return clsx(values);
}

export function formatDate(date: Date | string) {
  const normalized = typeof date === "string" ? new Date(date) : date;
  return normalized.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
