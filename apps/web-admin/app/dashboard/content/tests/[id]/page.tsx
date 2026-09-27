"use client";

import { use } from "react";
import { NewTestForm } from "@/components/admin/tests/new-test-form";
import { TestBuilder } from "@/components/admin/tests/test-builder";

export default function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return id === "new" ? <NewTestForm /> : <TestBuilder id={id} />;
}
