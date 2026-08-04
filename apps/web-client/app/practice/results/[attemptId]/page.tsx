"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowLeft, CheckCircle } from "lucide-react";

export default function ResultPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = params.attemptId as string;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchResult = async () => {
      try {
        const res = await apiFetch(`/api/practice-svc/attempts/${attemptId}`);
        if (!res.ok) {
          throw new Error("Không thể tải kết quả");
        }
        const json = await res.json();
        setData(json);
      } catch (err: any) {
        setError(err.message || "Đã có lỗi xảy ra");
      } finally {
        setLoading(false);
      }
    };
    
    if (attemptId) {
      fetchResult();
    }
  }, [attemptId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="mt-4 text-muted-foreground">Đang tải điểm...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <p className="text-destructive mb-4">{error}</p>
        <Button onClick={() => router.push("/practice/full-test")}>
          Quay lại danh sách đề thi
        </Button>
      </div>
    );
  }

  const { scores } = data;

  return (
    <div className="container max-w-4xl py-10 mx-auto">
      <div className="text-center mb-10">
        <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
        <h1 className="text-3xl font-bold mb-2">Chúc mừng bạn đã hoàn thành bài thi!</h1>
        <p className="text-muted-foreground text-lg">Dưới đây là kết quả của bạn</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-center text-primary text-xl">Điểm Tổng</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-5xl font-bold text-center text-primary">{scores?.total}</p>
            <p className="text-center text-muted-foreground mt-2">/ 990</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-center text-lg">Listening</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-bold text-center">{scores?.listening}</p>
            <p className="text-center text-muted-foreground mt-2">/ 495</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-center text-lg">Reading</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-bold text-center">{scores?.reading}</p>
            <p className="text-center text-muted-foreground mt-2">/ 495</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-center gap-4">
        <Button 
          variant="outline" 
          onClick={() => router.push("/practice/full-test")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Về danh sách đề
        </Button>
        <Button 
          onClick={() => router.push("/analytics")}
        >
          Xem phân tích chi tiết
        </Button>
      </div>
    </div>
  );
}
