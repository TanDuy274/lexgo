"use client";

import { ChevronRight, Headphones, BookOpen } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PartPracticePanel } from "@/components/practice/PartPracticePanel";
import { usePracticeTests } from "@/hooks/use-practice-tests";
import type { Test } from "@/types/practice";

const META = {
  listening: {
    title: "Luyện tập Listening",
    crumb: "Listening",
    icon: Headphones,
    hint: "Nghe chép và luyện từng Part 1–4",
  },
  reading: {
    title: "Luyện tập Reading",
    crumb: "Reading",
    icon: BookOpen,
    hint: "Luyện từng Part 5–7",
  },
} as const;

const TAB_TRIGGER = "rounded-lg px-4 text-sm data-active:shadow-sm";

/**
 * Trang luyện tập một kỹ năng (Listening / Reading) — cùng một khung cho hai trang: tiêu đề, thanh tab (tab đặc thù
 * nếu có + mỗi Part một tab), nội dung từng Part. Tab đang mở nằm trên URL (?tab=) để quay lại từ bài làm vẫn đúng tab.
 * Cần bọc trong <Suspense> vì đọc useSearchParams.
 */
export function SkillPracticePage({
  skill,
  parts,
  extraTab,
  partExtra,
}: {
  skill: "listening" | "reading";
  parts: number[];
  /** Tab đứng đầu, không thuộc Part nào (vd. Nghe chép); là tab mở mặc định nếu có */
  extraTab?: {
    value: string;
    label: React.ReactNode;
    content: React.ReactNode;
  };
  /** Phần đặc thù của kỹ năng đặt trên các bộ đề của một Part (vd. luyện theo dạng câu Listening) */
  partExtra?: (part: number) => React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { tests, miniTests, loading } = usePracticeTests(skill);
  const { title, crumb, icon: Icon, hint } = META[skill];

  const tabs = [
    ...(extraTab ? [extraTab.value] : []),
    ...parts.map((p) => `part-${p}`),
  ];
  const tabParam = searchParams.get("tab");
  const tab = tabParam && tabs.includes(tabParam) ? tabParam : tabs[0];
  const setTab = (value: string) => {
    const q = new URLSearchParams(searchParams);
    q.set("tab", value);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  const open = (t: Test) =>
    router.push(`/exam/${t.id}?mode=practice&scope=all`);

  return (
    <AppShell>
      <div className="mx-auto max-w-350 p-4 sm:p-6 lg:p-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Luyện tập</span>
            <ChevronRight className="h-3 w-3" />
            <span>{crumb}</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold sm:text-3xl">
            <Icon className="h-6 w-6 text-primary" />
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="gap-5">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
              {extraTab && (
                <TabsTrigger value={extraTab.value} className={TAB_TRIGGER}>
                  {extraTab.label}
                </TabsTrigger>
              )}
              {parts.map((p) => (
                <TabsTrigger
                  key={p}
                  value={`part-${p}`}
                  className={TAB_TRIGGER}
                >
                  Part {p}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {extraTab && (
            <TabsContent value={extraTab.value} className="mt-0">
              {extraTab.content}
            </TabsContent>
          )}
          {parts.map((p) => (
            <TabsContent key={p} value={`part-${p}`} className="mt-0">
              <PartPracticePanel
                part={p}
                loading={loading}
                tests={tests.filter((t) => t.parts?.includes(p))}
                miniTests={miniTests.filter((t) => t.parts?.includes(p))}
                onOpen={open}
              >
                {partExtra?.(p)}
              </PartPracticePanel>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </AppShell>
  );
}
