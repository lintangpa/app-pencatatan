"use client";

import { createElement } from "react";
import { iconOf, colorOf } from "@/lib/categories";
import { cn } from "@/lib/utils";

// Lingkaran ikon berwarna untuk kategori / dompet
export function CategoryIcon({ icon, color, size = "md", className }) {
  const c = colorOf(color);
  const box = { xs: "w-7 h-7 rounded-lg", sm: "w-9 h-9 rounded-xl", md: "w-11 h-11 rounded-2xl", lg: "w-14 h-14 rounded-2xl" }[size];
  const ico = { xs: "w-3.5 h-3.5", sm: "w-4 h-4", md: "w-5 h-5", lg: "w-7 h-7" }[size];
  return (
    <span className={cn("inline-flex items-center justify-center shrink-0", box, c.soft, c.text, className)}>
      {createElement(iconOf(icon), { className: ico })}
    </span>
  );
}
