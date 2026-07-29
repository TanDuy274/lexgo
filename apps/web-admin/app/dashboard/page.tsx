import { Activity, BookOpen, Users, Trophy } from "lucide-react";

const stats = [
  {
    name: "Total Users",
    value: "2,845",
    icon: Users,
    color: "text-blue-600",
    bg: "bg-blue-50",
  },
  {
    name: "Total Exams",
    value: "42",
    icon: BookOpen,
    color: "text-purple-600",
    bg: "bg-purple-50",
  },
  {
    name: "Active Practice Sessions",
    value: "1,452",
    icon: Activity,
    color: "text-green-600",
    bg: "bg-green-50",
  },
  {
    name: "Average Score",
    value: "645",
    icon: Trophy,
    color: "text-amber-600",
    bg: "bg-amber-50",
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">
          Welcome back, Admin!
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Here's what's happening on your platform today.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.name}
            className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 flex items-start gap-4 transition-all hover:shadow-md"
          >
            <div className={`p-3 rounded-xl ${stat.bg}`}>
              <stat.icon className={`w-6 h-6 ${stat.color}`} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">{stat.name}</p>
              <p className="text-2xl font-semibold text-gray-900 mt-1">
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 flex flex-col items-center justify-center text-center mt-8 min-h-75">
        <div className="w-16 h-16 bg-indigo-50 rounded-full flex items-center justify-center mb-4">
          <BookOpen className="w-8 h-8 text-indigo-500" />
        </div>
        <h3 className="text-lg font-semibold text-gray-900">Manage Taxonomy</h3>
        <p className="text-sm text-gray-500 mt-2 max-w-md">
          Start by setting up your exams, parts, and content structure in the
          Taxonomy section. This is the foundation for all TOEIC practice
          materials.
        </p>
      </div>
    </div>
  );
}
