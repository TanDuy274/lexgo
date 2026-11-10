"use client";

import { useState, useEffect, use, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  X,
  Menu,
  Headphones,
  BookOpen,
  LayoutGrid,
  Eye,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

import { QuestionData, QuestionGroup } from "@/types/exam";
import {
  MEDIA_BASE_URL,
  PART_DIRECTIONS,
  sampleGroups,
} from "@/constants/exam";
import { QuestionGrid } from "../../../components/exam/QuestionGrid";
import { PassagePane } from "../../../components/exam/PassagePane";
import { QuestionListPane } from "../../../components/exam/QuestionListPane";
import { ExamDialogs } from "../../../components/exam/ExamDialogs";
import { IntroDirectionPane } from "../../../components/exam/IntroDirectionPane";
import { AudioPlayerUI } from "../../../components/exam/AudioPlayerUI";
import { TextSelectionSave } from "../../../components/vocab/TextSelectionSave";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { skillMinutes } from "@/lib/toeic";
import { DRAFT_TTL_MS, draftKeyOf, type ExamDraft } from "@/lib/exam-draft";

/** Phiên bản câu lúc học viên làm bài (content-svc POST /questions/revisions/lookup) */
type RevisionSnapshot = {
  questionId: string;
  versionNo: number;
  content: string;
  choices: { label: string; content: string }[];
  correctLabel: string | null;
};

export default function ExamRoom({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();

  const mode = searchParams.get("mode") || "exam";
  const scope = searchParams.get("scope") || "full";
  const attemptId = searchParams.get("attemptId");
  const sourceAttemptId = searchParams.get("sourceAttemptId");
  const filter = searchParams.get("filter");
  // Mở từ gợi ý AI Coach (link có rec=<id>): gửi kèm khi nộp để ghi gợi ý đã được làm xong (FR-20)
  const recommendationId = searchParams.get("rec");
  // Admin bấm "Xem như học viên": làm thử y như học viên nhưng không ghi bài làm (không gọi practice-svc)
  const preview = searchParams.get("preview") === "1";
  const [previewScore, setPreviewScore] = useState<{
    correct: number;
    answered: number;
  } | null>(null);

  const [groups, setGroups] = useState<QuestionGroup[]>(sampleGroups);
  const [examInfo, setExamInfo] = useState<any>(null);
  const [testTitle, setTestTitle] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [isReview, setIsReview] = useState(false);
  const [flagged, setFlagged] = useState<Set<number>>(new Set());
  const [phase, setPhase] = useState<
    "main_intro" | "part_direction" | "question"
  >(mode === "review" || mode === "practice" ? "question" : "main_intro");
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Dialog states
  const [confirmExit, setConfirmExit] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const [durationStr, setDurationStr] = useState("0:00");
  // Quỹ thời gian (giây) lấy theo thời lượng thật của đề; phần Nghe / Đọc của đề Full theo chuẩn 45 / 75 phút
  const [timeBudget, setTimeBudget] = useState(120 * 60);
  const [timeLeft, setTimeLeft] = useState(120 * 60);
  const [testMeta, setTestMeta] = useState<{
    type: string;
    skill?: string | null;
    durationMinutes: number | null;
  } | null>(null);
  const [questionTime, setQuestionTime] = useState<Record<string, number>>({});

  const { user } = useAuth();
  // Xem lại / xem trước không lưu nháp; khoá theo tài khoản để máy dùng chung không lẫn bài
  const draftKey =
    user?.id && !preview && mode !== "review" && !attemptId
      ? draftKeyOf(user.id, examId, mode, scope, filter)
      : null;
  const draftRestored = useRef(false);
  const submitted = useRef(false);
  const autoSubmitTried = useRef(false);

  const isDev = process.env.NODE_ENV === "development";
  // Người soạn xem trước được tự do chuyển câu cả ở phần Nghe
  const freeNav = isDev || preview;
  // Thoát bài đang làm: quay lại đúng nơi đã vào (trang đề, luyện Nghe / Đọc, luyện mục tiêu, lộ trình…).
  // Mở thẳng bằng đường link (không có trang trước) thì về danh sách theo loại đề.
  const exitExam = () => {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    const skill = testMeta?.skill;
    router.push(
      testMeta?.type === "full_test" || testMeta?.type === "mini_test"
        ? "/practice/full-test"
        : skill === "listening" || skill === "reading"
          ? `/practice/${skill}`
          : "/practice/full-test",
    );
  };
  const leavePreview = () => {
    window.close();
    // Tab mở bằng liên kết có thể không cho script đóng → về trang đề trong admin
    setTimeout(() => {
      window.location.href = `/admin/dashboard/content/tests/${examId}`;
    }, 300);
  };
  const g = groups[current];
  const total = groups.reduce((acc, grp) => acc + grp.questions.length, 0);
  const totalGroups = groups.length;

  const currentAudioSrc = (() => {
    if (loading || !g) return undefined;
    if (phase === "main_intro")
      return (
        examInfo?.introAudioUrl || `${MEDIA_BASE_URL}/media/intro/intro.mp3`
      );
    if (phase === "part_direction")
      return g.directionAudioUrl || PART_DIRECTIONS[g.partCode]?.audioUrl;
    if (phase === "question") return g.audioUrl;
    return undefined;
  })();

  const onAudioEnded = () => {
    setPlaying(false);
    if (progressRef.current) progressRef.current.style.width = "100%";

    if (phase === "main_intro") {
      setPhase("part_direction");
    } else if (phase === "part_direction") {
      setPhase("question");
    } else if (phase === "question") {
      // Auto move to next listening part (only in non-review mode)
      if (!isReview && g.section === "L" && current < totalGroups - 1) {
        const nextG = groups[current + 1];
        setCurrent(current + 1);
        if (nextG.partCode !== g.partCode && mode === "exam") {
          setPhase("part_direction");
        }
      }
    }
  };
  useEffect(() => {
    if (mode === "review") return;

    let lastTime = Date.now();
    let visibleQuestions = new Set<string>();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = (now - lastTime) / 1000;
      lastTime = now;

      if (visibleQuestions.size > 0 && phase === "question") {
        setQuestionTime((prev) => {
          const next = { ...prev };
          visibleQuestions.forEach((id) => {
            // Split the delta time evenly among all visible questions
            next[id] = (next[id] || 0) + delta / visibleQuestions.size;
          });
          return next;
        });
      }
    }, 1000);

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.getAttribute("data-question-id");
          if (!id) return;
          if (entry.isIntersecting) {
            visibleQuestions.add(id);
          } else {
            visibleQuestions.delete(id);
          }
        });
      },
      { threshold: 0.5 },
    );

    // Give React a moment to render the new question containers
    setTimeout(() => {
      document.querySelectorAll(".question-container").forEach((el) => {
        observer.observe(el);
      });
    }, 100);

    return () => {
      clearInterval(interval);
      observer.disconnect();
    };
  }, [current, phase, mode]);
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      if (currentAudioSrc) {
        audioRef.current.src = currentAudioSrc;
        audioRef.current.load();
        audioRef.current
          .play()
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false));
      } else {
        setPlaying(false);
      }
    }
    if (progressRef.current) progressRef.current.style.width = "0%";
    if (timeRef.current) timeRef.current.textContent = "0:00";
  }, [currentAudioSrc]);

  const togglePlay = () => {
    if (audioRef.current) {
      if (playing) {
        audioRef.current.pause();
      } else {
        audioRef.current
          .play()
          .catch((e) => console.error("Audio play failed", e));
      }
      setPlaying(!playing);
    }
  };

  useEffect(() => {
    async function fetchTest() {
      try {
        const { apiFetch } = await import("@/lib/api");
        const [res, typesRes] = await Promise.all([
          apiFetch(`/api/content-svc/tests/${examId}`),
          apiFetch(`/api/content-svc/taxonomy/passage-types`).catch(() => null),
        ]);
        // code loại văn bản → tên tiếng Anh cho câu dẫn nhóm
        const typeLabels: Record<string, string> = {};
        if (typesRes?.ok)
          for (const t of await typesRes.json())
            if (t.labelEn) typeLabels[t.code] = t.labelEn;

        let loadedAnswers: Record<string, string> = {};
        let attemptAnswers: any[] = [];
        // FR-15: câu đã sửa sau khi làm → hiện đúng phiên bản lúc làm (questionId → snapshot)
        const snapshots: Record<string, RevisionSnapshot> = {};

        const targetAttemptId = attemptId || sourceAttemptId;
        if (targetAttemptId) {
          if (mode === "review") {
            setIsReview(true);
          }
          const attemptRes = await apiFetch(
            `/api/practice-svc/attempts/${targetAttemptId}`,
          );
          if (attemptRes.ok) {
            const attemptData = await attemptRes.json();
            if (attemptData.answers) {
              attemptAnswers = attemptData.answers;
              attemptAnswers.forEach((ans: any) => {
                if (mode === "review") {
                  loadedAnswers[ans.questionId] = ans.answerText;
                }
              });
              const revisionIds = attemptAnswers
                .map((a: any) => a.questionRevisionId)
                .filter(Boolean);
              if (mode === "review" && revisionIds.length) {
                const revRes = await apiFetch(
                  `/api/content-svc/questions/revisions/lookup`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ids: revisionIds }),
                  },
                ).catch(() => null);
                if (revRes?.ok) {
                  const byRevision = (await revRes.json()) as Record<
                    string,
                    RevisionSnapshot
                  >;
                  for (const snap of Object.values(byRevision))
                    snapshots[snap.questionId] = snap;
                }
              }
            }
          }
        }
        if (res.ok) {
          const testData = await res.json();
          if (testData.title) setTestTitle(testData.title);
          setTestMeta({
            type: testData.type,
            skill: testData.skill,
            durationMinutes: testData.durationMinutes ?? null,
          });
          const skillCount = { listening: 0, reading: 0 };
          for (const q of testData.questions ?? [])
            skillCount[
              q.part?.skill === "listening" ? "listening" : "reading"
            ]++;
          const budgetMinutes =
            scope === "listening" || scope === "reading"
              ? skillMinutes(scope, testData, skillCount)
              : (testData.durationMinutes ?? 120);
          setTimeBudget(budgetMinutes * 60);
          setTimeLeft(budgetMinutes * 60);
          if (testData.exam) {
            setExamInfo(testData.exam);
          }
          if (testData.questions && testData.questions.length > 0) {
            const newGroups: QuestionGroup[] = [];
            let currentGroupId: string | null = null;

            // Lọc câu hỏi dựa trên scope
            const filteredQuestions = testData.questions.filter((q: any) => {
              if (filter === "wrong") {
                const ans = attemptAnswers.find(
                  (a: any) => a.questionId === q.id,
                );
                if (ans && ans.isCorrect) return false;
              }

              if (scope === "full" || scope === "all" || scope === "targeted")
                return true;

              const isL =
                q.part?.skill === "listening" ||
                (q.part?.name || "").includes("1") ||
                (q.part?.name || "").includes("2") ||
                (q.part?.name || "").includes("3") ||
                (q.part?.name || "").includes("4");

              if (scope === "listening" && isL) return true;
              if (scope === "reading" && !isL) return true;

              if (scope.startsWith("parts-")) {
                const selectedPartsStr = scope.replace("parts-", "");
                const selectedPartsList = selectedPartsStr.split("_");
                const partMatch = (q.part?.code || q.part?.name || "").match(
                  /\d+/,
                );
                if (partMatch) {
                  return selectedPartsList.includes(`part${partMatch[0]}`);
                }
              }

              return false;
            });

            filteredQuestions.forEach((q: any, i: number) => {
              const isL =
                q.part?.skill === "listening" ||
                (q.part?.name || "").includes("1") ||
                (q.part?.name || "").includes("2") ||
                (q.part?.name || "").includes("3") ||
                (q.part?.name || "").includes("4");
              const partName = q.part?.name || "Part 1";
              const partCode = q.part?.code || (isL ? "part_1" : "part_5");
              const section = isL ? "L" : "R";

              const snap = snapshots[q.id];
              const snapChoice = (label: string) =>
                snap?.choices.find((c) => c.label === label);
              const correctChoice = q.choices?.find((c: any) => c.isCorrect);
              const qContent =
                (snap ? snap.content : q.content)
                  ?.replace(/!\[.*?\]\((.*?)\)/g, "")
                  .trim() || "";

              const qn = q.orderNo || i + 1;

              const qData: QuestionData = {
                id: q.id,
                n: qn,
                content: qContent,
                // Bản dịch thuộc phiên bản hiện tại → bỏ khi đang hiện phiên bản cũ
                translation: snap ? undefined : q.translation,
                options: (q.choices || []).map((c: any) => {
                  const old = snap ? snapChoice(c.label) : undefined;
                  return {
                    id: c.id,
                    k: c.label || "A",
                    t: old ? old.content : c.content,
                    translation: snap ? undefined : c.translation,
                  };
                }),
                // Tài khoản học viên không có isCorrect → để trống, không đoán (trước đây mặc định "A")
                correct: snap?.correctLabel ?? correctChoice?.label,
                explanation: q.explanation,
                revisedVersion: snap?.versionNo,
              };

              if (loadedAnswers[q.id]) {
                setAnswers((prev) => ({ ...prev, [qn]: loadedAnswers[q.id] }));
              }

              const groupId = q.passage?.id || q.id;

              if (currentGroupId === groupId && newGroups.length > 0) {
                newGroups[newGroups.length - 1].questions.push(qData);
              } else {
                currentGroupId = groupId;
                const imgMatch = (q.passage?.content || q.content)?.match(
                  /!\[.*?\]\((.*?)\)/,
                );
                const imageUrl =
                  q.passage?.imageUrl ||
                  q.imageUrl ||
                  (imgMatch ? imgMatch[1] : undefined);
                // Bài nghe: content của nhóm chính là transcript → không hiện lúc đang nghe
                const passageText = isL
                  ? ""
                  : (q.passage?.content || "")
                      .replace(/!\[.*?\]\((.*?)\)/g, "")
                      .trim();
                const transcript = isL
                  ? q.passage?.transcript || q.passage?.content || undefined
                  : undefined;

                newGroups.push({
                  id: groupId,
                  part: partName,
                  partCode,
                  section,
                  passageContent: passageText,
                  passageTranslation: q.passage?.translation,
                  transcript,
                  heading: q.passage
                    ? {
                        partCode,
                        typeLabel: q.passage.type?.labelEn,
                        documentLabels: (q.passage.documents ?? []).map(
                          (d: { type: string }) => typeLabels[d.type] ?? d.type,
                        ),
                        speakerCount: q.passage.speakerCount,
                        hasGraphic: isL && !!q.passage.imageUrl,
                      }
                    : undefined,
                  imageUrl,
                  // Ảnh Part 1 từ Unsplash: ghi công đi cùng câu (ảnh của nhóm câu không có)
                  imageCredit: q.passage?.imageUrl ? null : q.imageCredit,
                  audioUrl: q.passage?.audioUrl || q.audioUrl,
                  topic: "Chủ đề",
                  directionText: q.part?.directionText,
                  exampleImageUrl: q.part?.exampleImageUrl,
                  exampleExplanation: q.part?.exampleExplanation,
                  directionAudioUrl: q.part?.directionAudioUrl,
                  questions: [qData],
                });
              }
            });
            setGroups(newGroups);
          }
        }
      } catch (error) {
        console.error("Failed to fetch test:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchTest();
  }, [examId]);

  useEffect(() => {
    if (!loading && groups.length > 0) {
      if (phase === "main_intro" && groups[0].section !== "L") {
        setPhase("question");
      }
    }
  }, [loading, groups, phase]);
  const handleSubmitTest = async () => {
    if (preview) {
      // Chấm tại chỗ bằng đáp án admin đã có, chuyển sang xem lại; không tạo lượt làm bài
      const all = groups.flatMap((grp) => grp.questions);
      setPreviewScore({
        correct: all.filter((q) => q.correct && answers[q.n] === q.correct)
          .length,
        answered: Object.keys(answers).length,
      });
      setConfirmSubmit(false);
      setIsReview(true);
      return;
    }
    try {
      setIsSubmitting(true);
      const { apiFetch } = await import("@/lib/api");

      const formattedAnswers = Object.entries(answers).map(([nStr, k]) => {
        const n = parseInt(nStr);
        const qData = groups.flatMap((g) => g.questions).find((q) => q.n === n);
        const selectedChoice = qData?.options.find((opt) => opt.k === k);
        return {
          questionId: qData?.id,
          selectedChoiceId: selectedChoice?.id,
          answerText: k,
          timeSpent: qData?.id ? Math.round(questionTime[qData.id] || 0) : 0,
        };
      });

      const payload = {
        examId,
        mode,
        scope,
        answers: formattedAnswers,
        totalTimeSpent: timeBudget - timeLeft,
        submittedAt: new Date().toISOString(),
        ...(recommendationId ? { recommendationId } : {}),
      };

      // POST to your backend service (replace with actual endpoint when ready)
      const res = await apiFetch("/api/practice-svc/attempts/submit", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        submitted.current = true;
        if (draftKey) {
          try {
            localStorage.removeItem(draftKey);
          } catch {
            // trình duyệt chặn bộ nhớ
          }
        }
        setConfirmSubmit(false);
        const data = await res.json();
        router.push(`/practice/results/${data.attemptId}`);
      } else {
        // Ở lại trang: bài làm còn nguyên (và có bản nháp trên máy), người học bấm Nộp bài lại
        const body = await res.json().catch(() => null);
        setConfirmSubmit(false);
        toast.error(
          res.status === 401
            ? "Phiên đăng nhập đã hết hạn. Bài làm vẫn được lưu trên máy này: đăng nhập lại rồi mở lại đề để nộp."
            : `Chưa nộp được bài (${body?.message ?? `lỗi ${res.status}`}). Bài làm vẫn được giữ, bấm Nộp bài để thử lại.`,
          { duration: 10000 },
        );
      }
    } catch (err) {
      console.error("Error submitting test:", err);
      setConfirmSubmit(false);
      toast.error(
        "Không kết nối được máy chủ. Bài làm vẫn được giữ, kiểm tra mạng rồi bấm Nộp bài để thử lại.",
        { duration: 10000 },
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (loading || mode !== "exam") return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [loading, mode]);

  useEffect(() => {
    // Tự nộp khi hết giờ đúng một lần: nộp lỗi thì không lặp lại liên tục, người học bấm Nộp bài
    if (
      mode === "exam" &&
      timeLeft === 0 &&
      !isSubmitting &&
      !loading &&
      !autoSubmitTried.current
    ) {
      autoSubmitTried.current = true;
      handleSubmitTest();
    }
  }, [timeLeft, isSubmitting, loading, mode]);

  // Khôi phục bài làm dang dở (một lần, sau khi tải đề và biết tài khoản)
  useEffect(() => {
    if (loading || !draftKey || draftRestored.current) return;
    draftRestored.current = true;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as ExamDraft;
      const n = Object.keys(d.answers ?? {}).length;
      if (!n || Date.now() - d.savedAt > DRAFT_TTL_MS) {
        localStorage.removeItem(draftKey);
        return;
      }
      // Đồng bộ một lần từ localStorage (ngoài React) sau khi đề tải xong, không phải state suy ra
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAnswers(d.answers);
      setFlagged(new Set(d.flagged ?? []));
      setQuestionTime(d.questionTime ?? {});
      // Hết giờ mà chưa nộp được (timeLeft = 0) → khôi phục xong tự nộp
      if (mode === "exam" && typeof d.timeLeft === "number")
        setTimeLeft(d.timeLeft);
      toast.info(`Đã khôi phục ${n} câu bạn làm dở trước đó.`);
    } catch {
      // nháp hỏng / trình duyệt chặn bộ nhớ → làm bài như mới
    }
  }, [loading, draftKey, mode]);

  // Lưu nháp mỗi khi đổi đáp án / đánh dấu, và theo đồng hồ (giữ thời gian còn lại)
  useEffect(() => {
    if (!draftKey || !draftRestored.current || submitted.current || isReview)
      return;
    if (!Object.keys(answers).length) return;
    try {
      const draft: ExamDraft = {
        answers,
        flagged: [...flagged],
        timeLeft,
        questionTime,
        savedAt: Date.now(),
        total,
      };
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // bỏ qua: không lưu được nháp thì vẫn làm bài bình thường
    }
  }, [draftKey, answers, flagged, timeLeft, questionTime, isReview, total]);

  // Thi tính giờ: hỏi lại trước khi đóng tab / tải lại trang
  const warnOnLeave =
    mode === "exam" && !preview && !isReview && Object.keys(answers).length > 0;
  useEffect(() => {
    if (!warnOnLeave) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (submitted.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [warnOnLeave]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const answeredCount = Object.keys(answers).length;
  const isPractice = mode === "practice" || mode === "review";
  // Đề thuộc mục Full test (Full / Mini): ẩn các công tắc dịch / transcript / giải thích khi đang thi tính giờ (lúc đó
  // chúng bị khóa, chỉ gây rối). Luyện tập và xem lại vẫn có đủ công tắc để học từ bài làm.
  const hideAssist =
    mode === "exam" &&
    (testMeta?.type === "full_test" || testMeta?.type === "mini_test");

  const formatTime = (time: number) => {
    if (isNaN(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  const select = (qd: QuestionData) => (k: string) => {
    if (!isReview) {
      setAnswers((a) => ({ ...a, [qd.n]: k }));
    }
  };

  const toggleFlag = (nVal: number) => {
    setFlagged((f) => {
      const n = new Set(f);
      n.has(nVal) ? n.delete(nVal) : n.add(nVal);
      return n;
    });
  };

  const scopeLabel = (() => {
    if (scope === "full") {
      const typeLabel =
        {
          full_test: "Full test",
          mini_test: "Mini test",
          part_practice: "Luyện theo Part",
        }[testMeta?.type ?? ""] ?? "Đề thi";
      return [
        typeLabel,
        total ? `${total} câu` : null,
        testMeta?.durationMinutes ? `${testMeta.durationMinutes} phút` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (scope === "listening" || scope === "reading")
      return `${scope === "listening" ? "Listening" : "Reading"} · ${total} câu · ${Math.round(timeBudget / 60)} phút`;
    if (scope === "all") return "Luyện tập toàn bộ đề";
    if (scope === "targeted") return "Luyện tập Mục tiêu";
    if (scope.startsWith("parts-"))
      return `Theo part · ${scope.replace("parts-", "").split("_").join(", ")}`;
    return scope;
  })();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-muted/20 selection:bg-primary/20">
      {/* Lưu từ khi bôi đen: tắt lúc đang thi tính giờ để không làm phân tâm / tra từ trong lúc thi */}
      {!preview && (mode !== "exam" || isReview) && <TextSelectionSave />}
      {/* Top Header */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b bg-background px-3 shadow-sm sm:h-16 sm:px-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => {
              if (preview) {
                leavePreview();
              } else if (isReview) {
                router.back();
              } else {
                setConfirmExit(true);
              }
            }}
          >
            <X className="h-5 w-5" />
          </Button>
          <div className="hidden h-5 w-px bg-border sm:block" />
          <div className="min-w-0">
            <h1 className="truncate font-display font-semibold sm:text-lg">
              {testTitle || "Bài làm"}
            </h1>
            <p className="truncate text-xs text-muted-foreground">
              {scopeLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <div className="hidden items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-sm font-medium sm:flex">
            <Clock className="h-4 w-4 text-primary" />
            <span className="tabular-nums">
              {mode === "review" ? (
                "Hoàn thành"
              ) : mode === "practice" ? (
                "Không giới hạn"
              ) : (
                <>
                  {Math.floor(timeLeft / 60)}:
                  {(timeLeft % 60).toString().padStart(2, "0")}
                </>
              )}
            </span>
          </div>
          {/* Question grid toggle */}
          <Sheet>
            <SheetTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!freeNav && g?.section === "L"}
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span className="hidden sm:inline">Bảng câu hỏi</span>
                </Button>
              }
            />
            <SheetContent side="right" className="w-75 p-0 sm:w-90">
              <div className="h-full overflow-y-auto p-4">
                <QuestionGrid
                  current={current}
                  answers={answers}
                  flagged={flagged}
                  onJump={setCurrent}
                  groups={groups}
                />
              </div>
            </SheetContent>
          </Sheet>
          {!isReview && (
            <Button size="sm" onClick={() => setConfirmSubmit(true)}>
              Nộp bài
            </Button>
          )}
        </div>
      </header>

      {preview && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-warning/30 bg-warning/15 px-3 py-1.5 text-center text-xs sm:text-sm">
          <Eye className="h-4 w-4 shrink-0" />
          <span>
            {previewScore
              ? `Xem trước: đúng ${previewScore.correct}/${total} câu (đã làm ${previewScore.answered}). Bài làm không được lưu.`
              : "Chế độ xem trước của quản trị: làm thử như học viên, bài làm không được lưu."}
          </span>
          <button
            type="button"
            onClick={leavePreview}
            className="font-semibold underline underline-offset-2"
          >
            Về trang quản trị
          </button>
        </div>
      )}

      {/* SINGLE AUDIO PLAYER FOR ALL PHASES */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const target = e.currentTarget;
          const progress = (target.currentTime / (target.duration || 1)) * 100;
          if (progressRef.current)
            progressRef.current.style.width = `${progress}%`;
          if (timeRef.current)
            timeRef.current.textContent = `${formatTime(target.currentTime)} / ${durationStr}`;
        }}
        onLoadedMetadata={(e) => {
          // Tải file mới thì trình duyệt đặt lại tốc độ về 1x: áp lại tốc độ học viên đã chọn
          e.currentTarget.playbackRate = playbackRate;
          const dur = formatTime(e.currentTarget.duration);
          setDurationStr(dur);
          if (timeRef.current) timeRef.current.textContent = `0:00 / ${dur}`;
        }}
        onEnded={onAudioEnded}
      />

      {phase !== "question" ? (
        <IntroDirectionPane
          phase={phase}
          g={g}
          examInfo={examInfo}
          playing={playing}
          togglePlay={togglePlay}
          durationStr={durationStr}
          timeRef={timeRef}
          progressRef={progressRef}
          currentAudioSrc={currentAudioSrc}
          mode={mode}
          onAudioEnded={onAudioEnded}
        />
      ) : (
        <div className="mx-auto grid w-full max-w-none flex-1 min-h-0 gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* LEFT: Đề thi */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card p-5 shadow-(--shadow-card) lg:p-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="rounded-md">
                Question {g.questions.map((qd) => qd.n).join("-")} / {total}
              </Badge>
              {/* <Badge variant="outline" className="rounded-md">
                {g.section === "L" ? <Headphones className="mr-1 h-3 w-3" /> : <BookOpen className="mr-1 h-3 w-3" />}
                {g.part}
              </Badge>
              <Badge variant="outline" className="rounded-md">
                {g.topic}
              </Badge> */}
              <button
                type="button"
                onClick={() => toggleFlag(g.questions[0].n)}
                className={cn(
                  "ml-auto grid h-8 w-8 place-items-center rounded-lg border transition",
                  flagged.has(g.questions[0].n)
                    ? "border-warning bg-warning/15 text-warning"
                    : "border-border text-muted-foreground hover:text-warning",
                )}
                title="Đánh dấu"
              >
                <Flag className="h-3.5 w-3.5" />
              </button>
              {/* Nút "Lưu" (dấu trang) tạm ẩn: chưa nối vào chức năng nào */}
            </div>

            {currentAudioSrc && mode !== "exam" && (
              <AudioPlayerUI
                playing={playing}
                togglePlay={togglePlay}
                title="Audio"
                durationStr={durationStr}
                timeRef={timeRef}
                progressRef={progressRef}
                showSkipButton={false}
                onSkip={(seconds) => {
                  const a = audioRef.current;
                  if (a)
                    a.currentTime = Math.max(
                      0,
                      Math.min(a.duration || 0, a.currentTime + seconds),
                    );
                }}
                rate={playbackRate}
                onRateChange={(r) => {
                  setPlaybackRate(r);
                  if (audioRef.current) audioRef.current.playbackRate = r;
                }}
                onSeek={
                  mode !== "exam"
                    ? (percent) => {
                        if (audioRef.current) {
                          audioRef.current.currentTime =
                            percent * (audioRef.current.duration || 0);
                        }
                      }
                    : undefined
                }
              />
            )}

            <PassagePane
              // Mỗi nhóm câu một bản riêng: công tắc dịch / transcript của nhóm trước không sang nhóm sau
              key={g.id}
              g={g}
              isPractice={isPractice}
              answers={answers}
              isReview={isReview}
              showTranslation={showTranslation}
              hideAssist={hideAssist}
            />
          </section>

          {/* RIGHT (middle in 3-col): Answers */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card p-5 shadow-(--shadow-card) lg:p-6">
            <QuestionListPane
              g={g}
              isPractice={isPractice}
              answers={answers}
              select={select}
              isReview={isReview}
              showTranslation={showTranslation}
              hideAssist={hideAssist}
            />

            <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4">
              <div className="flex items-center gap-2 ml-auto">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={current === 0 || (!freeNav && g?.section === "L")}
                  onClick={() => setCurrent((c) => Math.max(0, c - 1))}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" /> Câu trước
                </Button>
                {/* Câu cuối: nút Câu tiếp thành Nộp bài (mở cùng hộp xác nhận với nút trên header) */}
                {current === totalGroups - 1 && !isReview ? (
                  <Button size="sm" onClick={() => setConfirmSubmit(true)}>
                    Nộp bài
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={
                      current === totalGroups - 1 ||
                      (!freeNav && g?.section === "L")
                    }
                    onClick={() =>
                      setCurrent((c) => Math.min(totalGroups - 1, c + 1))
                    }
                  >
                    Câu tiếp <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {!isReview && (
        <ExamDialogs
          confirmExit={confirmExit}
          setConfirmExit={setConfirmExit}
          onExit={exitExam}
          confirmSubmit={confirmSubmit}
          setConfirmSubmit={setConfirmSubmit}
          answeredCount={answeredCount}
          total={total}
          onSubmit={handleSubmitTest}
          isSubmitting={isSubmitting}
        />
      )}
    </div>
  );
}
