"use client";

import { use } from "react";
import { PracticeList } from "../../../components/practice/PracticeList";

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

  return <PracticeList skill={skill} />;
}
