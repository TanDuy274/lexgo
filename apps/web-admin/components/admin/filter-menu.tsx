"use client";

import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Nút lọc của các trang danh sách admin: hiện tên bộ lọc, chọn xong thì hiện giá trị đang lọc. */
export function FilterMenu({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string | null) => void;
}) {
  const current = options.find(([k]) => k === value)?.[1];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(current && "border-primary/40 bg-primary/5 text-primary")}
          />
        }
      >
        {current ?? label}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        <DropdownMenuItem onClick={() => onChange(null)}>Tất cả</DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.map(([k, v]) => (
          <DropdownMenuItem key={k} onClick={() => onChange(k)}>
            {v}
            {k === value && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
