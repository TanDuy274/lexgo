"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { BookOpen, Headphones, Book, FileText, Video, Settings } from "lucide-react";

export type DailyGoalItem = {
  enabled: boolean;
  value: number;
};

export type DailyGoalConfig = {
  reading: DailyGoalItem;
  listening: DailyGoalItem;
  vocab: DailyGoalItem;
  practice: DailyGoalItem;
};

export const defaultDailyGoalConfig: DailyGoalConfig = {
  reading: { enabled: true, value: 30 },
  listening: { enabled: true, value: 30 },
  vocab: { enabled: true, value: 20 },
  practice: { enabled: true, value: 40 },
};

type DailyGoalModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialConfig?: DailyGoalConfig;
  onSave: (config: DailyGoalConfig) => void;
};

export function DailyGoalModal({ isOpen, onClose, initialConfig, onSave }: DailyGoalModalProps) {
  const [config, setConfig] = useState<DailyGoalConfig>(initialConfig || defaultDailyGoalConfig);

  useEffect(() => {
    if (isOpen) {
      setConfig(initialConfig || defaultDailyGoalConfig);
    }
  }, [isOpen, initialConfig]);

  const handleToggle = (key: keyof DailyGoalConfig) => {
    setConfig((prev) => ({
      ...prev,
      [key]: { ...prev[key], enabled: !prev[key].enabled },
    }));
  };

  const handleChange = (key: keyof DailyGoalConfig, valueStr: string) => {
    const value = parseInt(valueStr, 10);
    if (isNaN(value) || value < 0) return;
    setConfig((prev) => ({
      ...prev,
      [key]: { ...prev[key], value },
    }));
  };

  const handleSave = () => {
    onSave(config);
    onClose();
  };

  const SKILLS = [
    { key: "reading" as const, label: "Đọc", icon: BookOpen, iconColor: "text-emerald-500", iconBg: "bg-emerald-50", max: 200, unit: "câu" },
    { key: "listening" as const, label: "Nghe", icon: Headphones, iconColor: "text-blue-500", iconBg: "bg-blue-50", max: 200, unit: "câu" },
    { key: "vocab" as const, label: "Từ vựng", icon: Book, iconColor: "text-emerald-500", iconBg: "bg-emerald-50", max: 400, unit: "từ" },
    { key: "practice" as const, label: "Luyện đề", icon: FileText, iconColor: "text-orange-500", iconBg: "bg-orange-50", max: 1000, unit: "câu" },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden bg-white rounded-3xl">
        <div className="p-6 pb-2">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-bold text-slate-800">
              <Settings className="w-5 h-5 text-blue-500" />
              Cài đặt mục tiêu hằng ngày
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-500 mt-2">
            Đặt mục tiêu cho từng kỹ năng. Tắt mục bạn không muốn theo dõi hôm nay.
          </p>
        </div>

        <div className="p-6 pt-2 space-y-4 max-h-[60vh] overflow-y-auto">
          {SKILLS.map((skill) => {
            const current = config[skill.key];
            return (
              <div
                key={skill.key}
                className={`flex flex-col gap-3 p-4 rounded-2xl border transition-colors ${
                  current.enabled ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50 opacity-60"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${skill.iconBg} ${skill.iconColor}`}>
                      <skill.icon className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-slate-800">{skill.label}</span>
                  </div>
                  <Switch
                    checked={current.enabled}
                    onCheckedChange={() => handleToggle(skill.key)}
                  />
                </div>
                
                {current.enabled && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={skill.max}
                        value={current.value}
                        onChange={(e) => handleChange(skill.key, e.target.value)}
                        className="w-20 font-bold text-center border-slate-200 focus-visible:ring-blue-500 rounded-xl"
                      />
                      <span className="text-sm text-slate-500">{skill.unit} / ngày</span>
                    </div>
                    <span className="text-xs text-slate-400">1-{skill.max}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-6 border-t border-slate-100 flex gap-3 bg-slate-50/50">
          <Button variant="outline" className="flex-1 rounded-xl" onClick={onClose}>
            Hủy
          </Button>
          <Button className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white" onClick={handleSave}>
            Lưu thay đổi
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
