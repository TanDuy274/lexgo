"use client";

import { useState, useEffect } from "react";
import { fetchApi } from "@/lib/api";
import { Plus } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ExamTable, Exam } from "@/components/admin/exam-table";
import { PartTable, Part } from "@/components/admin/part-table";

export default function TaxonomyPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [examsData, partsData] = await Promise.all([
        fetchApi("/content-svc/taxonomy/exams"),
        fetchApi("/content-svc/taxonomy/parts"),
      ]);
      setExams(examsData);
      setParts(partsData);
    } catch (error: any) {
      console.error("Failed to load taxonomy data", error);
      if (error?.message !== 'Session expired') {
        alert("Failed to load data. See console for details.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Taxonomy Management
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            View structure of exams and parts.
          </p>
        </div>
        <Button
          disabled
          variant="secondary"
          title="Thêm mới hiện đang bị vô hiệu hóa"
        >
          <Plus className="mr-2 h-4 w-4" />
          Add Item
        </Button>
      </div>

      <Tabs defaultValue="exams" className="w-full">
        <TabsList className="grid w-full grid-cols-2 max-w-sm mb-4">
          <TabsTrigger value="exams">Exams</TabsTrigger>
          <TabsTrigger value="parts">Parts</TabsTrigger>
        </TabsList>
        <TabsContent value="exams" className="mt-0">
          <ExamTable exams={exams} loading={loading} />
        </TabsContent>
        <TabsContent value="parts" className="mt-0">
          <PartTable parts={parts} loading={loading} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
