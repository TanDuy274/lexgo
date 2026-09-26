"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Check, Target, ChevronLeft, ChevronRight, Clock, Map, Brain, Rocket, Calendar, HelpCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

type Step = 1 | 2 | 3 | 4 | 5;

const STEPS = [
  { id: 1, name: "Mục tiêu" },
  { id: 2, name: "Xuất phát" },
  { id: 3, name: "Thời gian" },
  { id: 4, name: "Sở thích" },
  { id: 5, name: "Xác nhận" },
];

export function GoalSettingForm() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(true);
  const [hasExistingGoal, setHasExistingGoal] = useState(false);

  // Form State
  const [targetScore, setTargetScore] = useState<number>(750);
  const [targetDate, setTargetDate] = useState<string>("");
  const [hasNoDate, setHasNoDate] = useState(false);
  const [purpose, setPurpose] = useState<string>("");

  const [currentLevel, setCurrentLevel] = useState<string>("");
  const [recentScore, setRecentScore] = useState<string>("");

  const [dailyMinutes, setDailyMinutes] = useState<number>(30);
  const [studyDays, setStudyDays] = useState<string[]>(["T2", "T3", "T4", "T5", "T6"]);

  const [focusSkills, setFocusSkills] = useState<string[]>([]);
  const [timeSlot, setTimeSlot] = useState<string>("");

  useEffect(() => {
    async function fetchGoal() {
      try {
        const res = await apiFetch("/api/user-svc/exam-goals/1");
        if (res.ok) {
          const data = await res.json();
          let foundGoal = false;
          
          if (data.targetScore) {
            setTargetScore(parseInt(data.targetScore, 10));
            foundGoal = true;
          }
          if (data.targetDate) {
            const dateObj = new Date(data.targetDate);
            setTargetDate(dateObj.toISOString().split("T")[0]);
            foundGoal = true;
          }
          if (data.purpose) setPurpose(data.purpose);
          if (data.currentLevel) setCurrentLevel(data.currentLevel);
          if (data.recentScore) setRecentScore(data.recentScore);
          if (data.dailyMinutes) setDailyMinutes(data.dailyMinutes);
          if (data.studyDays) setStudyDays(data.studyDays);
          if (data.focusSkills) setFocusSkills(data.focusSkills);
          if (data.timeSlot) setTimeSlot(data.timeSlot);

          if (foundGoal) {
            setHasExistingGoal(true);
            setIsEditing(false); // Show view mode if goal exists
          }
        }
      } catch (err) {
        console.error("Failed to fetch existing goal:", err);
      }
    }
    fetchGoal();
  }, []);

  const handleNext = () => {
    if (currentStep < 5) setCurrentStep((prev) => (prev + 1) as Step);
  };

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep((prev) => (prev - 1) as Step);
  };

  const handleSubmit = async () => {
    setIsLoading(true);
    try {
      // Current API only accepts examId, targetScore, targetDate
      const finalDate = hasNoDate 
        ? new Date(new Date().setMonth(new Date().getMonth() + 3)).toISOString() // Fallback 3 months
        : new Date(targetDate).toISOString();

      const res = await apiFetch("/api/user-svc/exam-goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: 1,
          targetScore: targetScore.toString(),
          targetDate: finalDate,
          purpose,
          currentLevel,
          recentScore,
          dailyMinutes,
          studyDays,
          focusSkills,
          timeSlot
        }),
      });

      if (res.ok) {
        // Luôn điều hướng về trang chủ sau khi lưu thành công
        router.push("/");
        router.refresh();
      } else {
        alert("Có lỗi xảy ra khi lưu mục tiêu.");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối.");
    } finally {
      setIsLoading(false);
    }
  };

  const isStep1Valid = targetScore > 0 && (targetDate !== "" || hasNoDate) && purpose !== "";
  const isStep2Valid = currentLevel !== "";
  const isStep3Valid = dailyMinutes > 0 && studyDays.length > 0;
  const isStep4Valid = focusSkills.length > 0 && timeSlot !== "";

  // Render Step 1
  const renderStep1 = () => (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center p-3 bg-primary/10 rounded-full mb-2">
          <Target className="w-6 h-6 text-primary" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Bạn nhắm tới bao nhiêu điểm?</h2>
        <p className="text-slate-500">Điểm đích và ngày thi sẽ được AI dùng để chia nhỏ lộ trình.</p>
      </div>

      <div className="space-y-6">
        <div className="space-y-3">
          <label className="text-sm font-semibold text-slate-700">Mục tiêu TOEIC</label>
          <div className="grid grid-cols-4 gap-3">
            {[450, 600, 750, 900].map((score) => (
              <button
                key={score}
                type="button"
                onClick={() => setTargetScore(score)}
                className={cn(
                  "py-3 px-2 rounded-xl border-2 transition-all font-medium text-sm sm:text-base",
                  targetScore === score 
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-slate-200 text-slate-600 hover:border-primary/30"
                )}
              >
                {score}{score === 900 ? "+" : ""}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <label className="text-sm font-semibold text-slate-700">Ngày thi dự kiến</label>
          <div className="flex items-center gap-4">
            <Input
              type="date"
              disabled={hasNoDate}
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full sm:w-1/2"
            />
            <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input 
                type="checkbox" 
                checked={hasNoDate}
                onChange={(e) => setHasNoDate(e.target.checked)}
                className="rounded border-slate-300 text-primary focus:ring-primary h-4 w-4"
              />
              Chưa có lịch thi
            </label>
          </div>
        </div>

        <div className="space-y-3">
          <label className="text-sm font-semibold text-slate-700">Bạn thi TOEIC để làm gì?</label>
          <div className="flex flex-wrap gap-2">
            {["Tốt nghiệp / Chuẩn đầu ra", "Xin việc", "Thăng tiến / Yêu cầu công ty", "Du học", "Nâng cao tiếng Anh"].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPurpose(p)}
                className={cn(
                  "py-2 px-4 rounded-full border text-sm transition-all",
                  purpose === p
                    ? "border-primary bg-primary text-white shadow-md"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  // Render Step 2
  const renderStep2 = () => (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center p-3 bg-secondary/20 rounded-full mb-2">
          <Map className="w-6 h-6 text-secondary" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Bạn đang ở mức nào?</h2>
        <p className="text-slate-500">Giúp hệ thống điều chỉnh độ khó của bài học ban đầu.</p>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        {[
          { id: "newbie", title: "Mới bắt đầu", desc: "Chưa thi hoặc dưới 450" },
          { id: "medium", title: "Trung bình", desc: "Khoảng 450 - 650" },
          { id: "advanced", title: "Khá / Giỏi", desc: "Trên 650" }
        ].map((level) => (
          <button
            key={level.id}
            type="button"
            onClick={() => setCurrentLevel(level.id)}
            className={cn(
              "p-5 rounded-2xl border-2 text-left transition-all",
              currentLevel === level.id
                ? "border-secondary bg-secondary/5"
                : "border-slate-200 hover:border-secondary/30"
            )}
          >
            <div className={cn("font-bold text-lg mb-1", currentLevel === level.id ? "text-secondary" : "text-slate-700")}>
              {level.title}
            </div>
            <div className="text-xs text-slate-500">{level.desc}</div>
          </button>
        ))}
      </div>

      <div className="space-y-3 mt-8">
        <label className="text-sm font-semibold text-slate-700">Điểm TOEIC gần nhất (nếu đã thi)</label>
        <Input
          type="number"
          placeholder="VD: 550"
          value={recentScore}
          onChange={(e) => setRecentScore(e.target.value)}
          className="max-w-[200px]"
        />
      </div>
    </div>
  );

  // Render Step 3
  const renderStep3 = () => (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center p-3 bg-accent/20 rounded-full mb-2">
          <Clock className="w-6 h-6 text-accent" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Mỗi ngày bạn học được bao lâu?</h2>
        <p className="text-slate-500">Dùng để phân bổ khối lượng bài tập mỗi tuần vừa sức với bạn.</p>
      </div>

      <div className="space-y-6">
        <div className="flex flex-wrap gap-3 justify-center">
          {[15, 30, 45, 60, 90].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => setDailyMinutes(mins)}
              className={cn(
                "py-3 px-5 rounded-full border-2 transition-all font-semibold",
                dailyMinutes === mins
                  ? "border-accent bg-accent text-white shadow-md"
                  : "border-slate-200 text-slate-600 hover:border-accent/30"
              )}
            >
              {mins} phút
            </button>
          ))}
        </div>

        <div className="space-y-4 pt-4 border-t">
          <label className="text-sm font-semibold text-slate-700 text-center block">
            Những ngày bạn học trong tuần
          </label>
          <div className="flex gap-2 justify-center">
            {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => {
              const isSelected = studyDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    if (isSelected) setStudyDays(studyDays.filter(d => d !== day));
                    else setStudyDays([...studyDays, day]);
                  }}
                  className={cn(
                    "w-12 h-12 rounded-full font-bold transition-all text-sm",
                    isSelected
                      ? "bg-accent text-white shadow-md"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        {dailyMinutes > 0 && studyDays.length > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl mt-6">
            <div className="flex items-start gap-3">
              <HelpCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-emerald-800 text-sm">Khớp với lịch của bạn</h4>
                <p className="text-emerald-700 text-xs mt-1 leading-relaxed">
                  Với mục tiêu {targetScore} điểm, bạn cần khoảng 80 giờ học. 
                  Bạn đang dành {(dailyMinutes * studyDays.length / 60).toFixed(1)} giờ/tuần.
                  AI sẽ tự động nén hoặc giãn lộ trình để phù hợp nhất!
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Render Step 4
  const renderStep4 = () => (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center p-3 bg-purple-100 rounded-full mb-2">
          <Brain className="w-6 h-6 text-purple-600" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Bạn muốn tập trung vào đâu?</h2>
        <p className="text-slate-500">Chọn 1-2 kỹ năng để ưu tiên trong tuần đầu. Có thể đổi sau.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {[
          { id: "listening", title: "Nghe", desc: "Part 1-4, nghe chép chính tả" },
          { id: "reading", title: "Đọc", desc: "Part 5-7, ngữ pháp" },
          { id: "vocab", title: "Từ vựng", desc: "Flashcard lặp lại ngắt quãng" },
          { id: "writing", title: "Viết", desc: "Dịch câu, bài mẫu" }
        ].map((skill) => {
          const isSelected = focusSkills.includes(skill.id);
          return (
            <button
              key={skill.id}
              type="button"
              onClick={() => {
                if (isSelected) setFocusSkills(focusSkills.filter(s => s !== skill.id));
                else {
                  if (focusSkills.length < 2) setFocusSkills([...focusSkills, skill.id]);
                  else {
                    const newSkills = [...focusSkills];
                    newSkills.shift();
                    newSkills.push(skill.id);
                    setFocusSkills(newSkills);
                  }
                }
              }}
              className={cn(
                "p-4 rounded-xl border-2 text-left transition-all",
                isSelected
                  ? "border-purple-500 bg-purple-50"
                  : "border-slate-200 hover:border-purple-200"
              )}
            >
              <div className="font-bold text-slate-800">{skill.title}</div>
              <div className="text-xs text-slate-500 mt-1">{skill.desc}</div>
            </button>
          )
        })}
      </div>

      <div className="space-y-4 pt-4 border-t">
        <label className="text-sm font-semibold text-slate-700 block">Khung giờ bạn hay học</label>
        <div className="flex flex-wrap gap-2">
          {["Sáng sớm (5h-8h)", "Trưa (11h-14h)", "Tối (18h-21h)", "Khuya (Sau 21h)"].map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => setTimeSlot(slot)}
              className={cn(
                "py-2 px-4 rounded-full border text-sm transition-all",
                timeSlot === slot
                  ? "border-purple-500 bg-purple-500 text-white"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              {slot}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  // Helper to format level
  const getLevelLabel = () => {
    let label = currentLevel === "newbie" ? "Mới bắt đầu" : currentLevel === "medium" ? "Trung bình" : "Khá / giỏi";
    if (recentScore) label += ` · ~${recentScore} điểm`;
    return label;
  };

  // Helper to format skills
  const getSkillsLabel = () => {
    const map: Record<string, string> = { listening: "Nghe", reading: "Đọc", vocab: "Từ vựng", writing: "Viết" };
    return focusSkills.map(s => map[s] || s).join(", ");
  };

  const renderStep5 = () => (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center p-3 bg-blue-100 rounded-full mb-2">
          <Check className="w-6 h-6 text-blue-600" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Kiểm tra lại thông tin</h2>
        <p className="text-slate-500">Mục tiêu, điểm hiện tại và lịch thi sẽ hiện trên trang chủ. Bạn có thể chỉnh lại bất cứ lúc nào.</p>
      </div>
      
      <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 bg-white shadow-sm">
        <div className="flex justify-between items-center p-4">
          <span className="text-slate-500 font-medium">Điểm mục tiêu</span>
          <span className="font-bold text-slate-900">{targetScore}{targetScore === 900 ? "+" : ""} điểm</span>
        </div>
        <div className="flex justify-between items-center p-4 bg-slate-50/50">
          <span className="text-slate-500 font-medium">Ngày thi</span>
          <span className="font-bold text-slate-900">{hasNoDate ? "Chưa có lịch thi" : new Date(targetDate).toLocaleDateString("vi-VN")}</span>
        </div>
        <div className="flex justify-between items-center p-4">
          <span className="text-slate-500 font-medium">Mục đích</span>
          <span className="font-bold text-slate-900">{purpose || "Chưa xác định"}</span>
        </div>
        <div className="flex justify-between items-center p-4 bg-slate-50/50">
          <span className="text-slate-500 font-medium">Trình độ hiện tại</span>
          <span className="font-bold text-slate-900">{getLevelLabel()}</span>
        </div>
        <div className="flex justify-between items-center p-4">
          <span className="text-slate-500 font-medium">Thời gian học</span>
          <span className="font-bold text-slate-900">{dailyMinutes} phút/ngày × {studyDays.length} ngày/tuần</span>
        </div>
        <div className="flex justify-between items-center p-4 bg-slate-50/50">
          <span className="text-slate-500 font-medium">Ưu tiên</span>
          <span className="font-bold text-slate-900">{getSkillsLabel() || "Chưa chọn"}</span>
        </div>
        <div className="flex justify-between items-center p-4">
          <span className="text-slate-500 font-medium">Khung giờ</span>
          <span className="font-bold text-slate-900">{timeSlot ? timeSlot.split(" ")[0] : "Chưa chọn"}</span>
        </div>
      </div>
    </div>
  );

  if (!isEditing) {
    return (
      <Card className="border-0 shadow-2xl bg-white/90 backdrop-blur-xl overflow-hidden rounded-3xl p-6 sm:p-10 max-w-2xl mx-auto">
        <div className="space-y-8 animate-in fade-in duration-500">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center p-3 bg-blue-100 rounded-full mb-2">
              <Check className="w-6 h-6 text-blue-600" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Mục tiêu của bạn</h2>
            <p className="text-slate-500">AI dùng các thông tin này cùng kết quả làm bài để thiết kế lộ trình riêng cho bạn.</p>
          </div>
          
          <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 bg-white shadow-sm">
            <div className="flex justify-between items-center p-4">
              <span className="text-slate-500 font-medium">Điểm mục tiêu</span>
              <span className="font-bold text-slate-900">{targetScore}{targetScore === 900 ? "+" : ""} điểm</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-slate-50/50">
              <span className="text-slate-500 font-medium">Ngày thi</span>
              <span className="font-bold text-slate-900">{hasNoDate || !targetDate ? "Chưa có lịch thi" : new Date(targetDate).toLocaleDateString("vi-VN")}</span>
            </div>
            <div className="flex justify-between items-center p-4">
              <span className="text-slate-500 font-medium">Mục đích</span>
              <span className="font-bold text-slate-900">{purpose || "Chưa xác định"}</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-slate-50/50">
              <span className="text-slate-500 font-medium">Trình độ hiện tại</span>
              <span className="font-bold text-slate-900">{getLevelLabel()}</span>
            </div>
            <div className="flex justify-between items-center p-4">
              <span className="text-slate-500 font-medium">Thời gian học</span>
              <span className="font-bold text-slate-900">{dailyMinutes} phút/ngày × {studyDays.length} ngày/tuần</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-slate-50/50">
              <span className="text-slate-500 font-medium">Ưu tiên</span>
              <span className="font-bold text-slate-900">{getSkillsLabel() || "Chưa chọn"}</span>
            </div>
            <div className="flex justify-between items-center p-4">
              <span className="text-slate-500 font-medium">Khung giờ</span>
              <span className="font-bold text-slate-900">{timeSlot ? timeSlot.split(" ")[0] : "Chưa chọn"}</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              variant="outline"
              onClick={() => router.push("/journey")}
              className="w-full py-6 rounded-xl font-bold"
            >
              Xem lộ trình AI
            </Button>
            <Button
              onClick={() => setIsEditing(true)}
              className="w-full py-6 bg-primary hover:bg-primary/90 text-white rounded-xl font-bold shadow-lg transition-all"
            >
              Chỉnh sửa mục tiêu
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-2xl bg-white/90 backdrop-blur-xl overflow-hidden rounded-3xl">
      {/* Stepper Header */}
      <div className="bg-slate-50/50 border-b px-6 py-4">
        <div className="flex items-center justify-between max-w-2xl mx-auto relative">
          <div className="absolute left-0 top-4 -translate-y-1/2 w-full h-0.5 bg-slate-200 -z-10" />
          {STEPS.map((step) => {
            const isCompleted = currentStep > step.id;
            const isCurrent = currentStep === step.id;
            return (
              <div key={step.id} className="flex flex-col items-center gap-2 bg-slate-50/50 px-2">
                <div 
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-colors duration-300",
                    isCompleted 
                      ? "bg-emerald-500 text-white" 
                      : isCurrent 
                        ? "bg-primary text-white ring-4 ring-primary/20" 
                        : "bg-slate-200 text-slate-400"
                  )}
                >
                  {isCompleted ? <Check className="w-4 h-4" /> : step.id}
                </div>
                <span className={cn(
                  "text-[10px] sm:text-xs font-semibold uppercase tracking-wider hidden sm:block",
                  isCurrent || isCompleted ? "text-slate-700" : "text-slate-400"
                )}>
                  {step.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <CardContent className="p-6 sm:p-10 min-h-[400px]">
        {currentStep === 1 && renderStep1()}
        {currentStep === 2 && renderStep2()}
        {currentStep === 3 && renderStep3()}
        {currentStep === 4 && renderStep4()}
        {currentStep === 5 && renderStep5()}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between mt-10 pt-6 border-t border-slate-100">
          <Button
            variant="ghost"
            onClick={currentStep === 1 && hasExistingGoal ? () => setIsEditing(false) : handleBack}
            disabled={(currentStep === 1 && !hasExistingGoal) || isLoading}
            className={cn(
              "text-slate-500 hover:text-slate-800",
              currentStep === 1 && !hasExistingGoal ? "invisible" : ""
            )}
          >
            {currentStep === 1 && hasExistingGoal ? (
              "Hủy chỉnh sửa"
            ) : (
              <><ChevronLeft className="w-4 h-4 mr-2" /> Quay lại</>
            )}
          </Button>

          {currentStep < 5 ? (
            <Button
              onClick={handleNext}
              disabled={
                (currentStep === 1 && !isStep1Valid) ||
                (currentStep === 2 && !isStep2Valid) ||
                (currentStep === 3 && !isStep3Valid) ||
                (currentStep === 4 && !isStep4Valid)
              }
              className="px-8 bg-primary hover:bg-primary/90 text-white rounded-full shadow-lg hover:shadow-xl transition-all"
            >
              Tiếp tục <ChevronRight className="w-4 h-4 ml-2" />
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              disabled={isLoading}
              className="px-8 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all"
            >
              {isLoading ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Đang thiết lập...</>
              ) : (
                <>Hoàn tất <ChevronRight className="w-4 h-4 ml-2" /></>
              )}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
