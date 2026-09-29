"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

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

export function DailyGoalModal({
  isOpen,
  onClose,
  initialConfig,
  onSave,
}: DailyGoalModalProps) {
  // Bên gọi chỉ render hộp thoại khi mở → mỗi lần mở lấy lại cấu hình đang lưu
  const [config, setConfig] = useState<DailyGoalConfig>(
    initialConfig || defaultDailyGoalConfig,
  );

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
    { key: "reading" as const, label: "Đọc", max: 200, unit: "câu" },
    { key: "listening" as const, label: "Nghe", max: 200, unit: "câu" },
    { key: "vocab" as const, label: "Từ vựng", max: 400, unit: "từ" },
    { key: "practice" as const, label: "Luyện đề", max: 1000, unit: "câu" },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            Mục tiêu hằng ngày
          </DialogTitle>
          <DialogDescription>
            Tắt mục bạn không muốn theo dõi.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y">
          {SKILLS.map((skill) => {
            const current = config[skill.key];
            const id = `daily-${skill.key}`;
            return (
              <li
                key={skill.key}
                className="flex min-h-14 items-center justify-between gap-4 py-2"
              >
                <span className="flex items-center gap-3">
                  <Switch
                    checked={current.enabled}
                    onCheckedChange={() => handleToggle(skill.key)}
                    aria-label={`Theo dõi ${skill.label}`}
                  />
                  <label
                    htmlFor={id}
                    className={cn(
                      "font-semibold",
                      !current.enabled && "text-muted-foreground",
                    )}
                  >
                    {skill.label}
                  </label>
                </span>
                {current.enabled && (
                  <span className="flex items-center gap-2">
                    <Input
                      id={id}
                      type="number"
                      min={1}
                      max={skill.max}
                      value={current.value}
                      onChange={(e) => handleChange(skill.key, e.target.value)}
                      className="w-20 text-center font-bold"
                    />
                    <span className="w-16 text-sm text-muted-foreground">
                      {skill.unit} / ngày
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={handleSave}>Lưu</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
