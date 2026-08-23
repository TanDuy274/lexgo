"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

import { apiFetch } from "@/lib/api";

export function GoalSettingForm() {
  const router = useRouter();
  const [targetScore, setTargetScore] = useState(700);
  const [targetDate, setTargetDate] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    async function fetchGoal() {
      try {
        const res = await apiFetch("/api/user-svc/exam-goals/1");
        if (res.ok) {
          const data = await res.json();
          if (data.targetScore) setTargetScore(parseInt(data.targetScore, 10));
          if (data.targetDate) {
            const dateObj = new Date(data.targetDate);
            setTargetDate(dateObj.toISOString().split("T")[0]);
          }
        }
      } catch (err) {
        console.error("Failed to fetch existing goal:", err);
      }
    }
    fetchGoal();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const res = await apiFetch("/api/user-svc/exam-goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: 1,
          targetScore: targetScore.toString(),
          targetDate: new Date(targetDate).toISOString(),
        }),
      });

      if (res.ok) {
        // Check if user has a current score
        try {
          const analyticsRes = await apiFetch(
            "/api/practice-svc/attempts/analytics/dashboard",
          );
          if (analyticsRes.ok) {
            const data = await analyticsRes.json();
            if (data.currentScore === 0) {
              router.push(
                "/exam/5eef904b-fa1b-45af-a8d3-d53f1b264f5d?mode=exam&scope=all",
              );
              return;
            }
          }
        } catch (err) {
          console.error("Failed to check analytics:", err);
        }

        router.push("/");
      } else {
        alert("Failed to save goal.");
      }
    } catch (err) {
      console.error(err);
      alert("Network error");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white/80 backdrop-blur-xl shadow-2xl rounded-2xl p-8 space-y-6 border border-white"
    >
      <div>
        <label className="block text-sm font-medium text-gray-700">
          Target Score:{" "}
          <span className="font-bold text-indigo-600">{targetScore}</span>
        </label>
        <input
          type="range"
          min="10"
          max="990"
          step="5"
          value={targetScore}
          onChange={(e) => setTargetScore(Number(e.target.value))}
          className="w-full mt-2 accent-indigo-600"
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>10</span>
          <span>990</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700">
          Target Date
        </label>
        <input
          type="date"
          required
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className="mt-2 block w-full rounded-lg border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 p-2 border"
        />
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all hover:shadow-lg disabled:opacity-50"
      >
        {isLoading ? "Generating AI Path..." : "Start My Journey 🎯"}
      </button>
    </form>
  );
}
