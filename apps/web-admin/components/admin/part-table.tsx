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
import { Exam } from "./exam-table";

export type Part = {
  id: number;
  name: string;
  description?: string;
  exam?: Exam;
};

export function PartTable({
  parts,
  loading,
}: {
  parts: Part[];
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
            <TableHead>Name</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Exam</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {parts.map((item) => (
            <TableRow key={item.id} className="hover:bg-muted/50">
              <TableCell className="text-muted-foreground">
                #{item.id}
              </TableCell>
              <TableCell className="font-medium text-primary">
                {item.name}
              </TableCell>
              <TableCell className="text-muted-foreground max-w-xs truncate">
                {item.description || "-"}
              </TableCell>
              <TableCell>
                {item.exam ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    {item.exam.name}
                  </span>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </TableCell>
            </TableRow>
          ))}
          {parts.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={4}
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
