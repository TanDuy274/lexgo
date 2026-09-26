import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export type Crumb = { label: string; href?: string };

/**
 * Đầu trang cho mọi trang trừ Tổng quan: breadcrumb, tiêu đề, một dòng mô tả,
 * tối đa một hành động phụ bên phải (Button outline hoặc Tabs).
 */
export function PageHeader({
  title,
  description,
  breadcrumb,
  action,
}: {
  title: string;
  description?: ReactNode;
  breadcrumb?: Crumb[];
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-xs font-semibold text-muted-foreground"
          >
            {breadcrumb.map((c, i) => (
              <Fragment key={`${c.label}-${i}`}>
                {i > 0 && <ChevronRight className="size-3" />}
                {c.href ? (
                  <Link href={c.href} className="hover:text-foreground">
                    {c.label}
                  </Link>
                ) : (
                  <span>{c.label}</span>
                )}
              </Fragment>
            ))}
          </nav>
        )}
        <h1 className="font-display text-[32px] leading-10 font-bold text-balance">
          {title}
        </h1>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </header>
  );
}
