"use client";

import * as React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type Exam = {
  id: number;
  code: string;
  name: string;
  language: string;
  scoringScale: string;
};

export function ExamTable({
  exams,
  loading,
}: {
  exams: Exam[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        Loading data...
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-white">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Code</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Language</TableHead>
            <TableHead>Scoring Scale</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {exams.map((item) => (
            <TableRow key={item.id} className="hover:bg-muted/50">
              <TableCell className="text-muted-foreground">
                #{item.id}
              </TableCell>
              <TableCell className="font-medium text-primary">
                {item.code}
              </TableCell>
              <TableCell className="font-medium">{item.name}</TableCell>
              <TableCell className="text-muted-foreground">
                {item.language}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {item.scoringScale || "-"}
              </TableCell>
            </TableRow>
          ))}
          {exams.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={5}
                className="h-24 text-center text-muted-foreground"
              >
                No data found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
