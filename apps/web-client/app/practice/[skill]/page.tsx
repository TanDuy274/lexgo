"use client";

import { Suspense, use } from "react";
import { PracticeList } from "../../../components/practice/PracticeList";
import { ListeningPractice } from "../../../components/practice/ListeningPractice";

export default function PracticePage({
  params,
}: {
  params: Promise<{ skill: string }>;
}) {
  const { skill } = use(params);

  if (skill !== "listening" && skill !== "reading") {
    return (
      <div className="p-8 text-center text-muted-foreground">
        Skill not found
      </div>
    );
  }

  // ListeningPractice đọc ?tab= (useSearchParams) nên cần Suspense
  return skill === "listening" ? (
    <Suspense>
      <ListeningPractice />
    </Suspense>
  ) : (
    <PracticeList skill={skill} />
  );
}
