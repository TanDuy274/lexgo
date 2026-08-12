'use client';

import { Button } from '@/components/ui/button';
import { 
  FolderOpen, 
  Upload, 
  Lock, 
  Save 
} from 'lucide-react';

const programs = [
  { code: 'toeic', name: 'TOEIC', active: true },
  { code: 'ielts', name: 'IELTS', active: false },
  { code: 'hsk', name: 'HSK', active: false },
];

const auditLog = [
  { at: '2026-08-12 14:30', who: 'nguyenvana@gmail.com', what: 'Đã duyệt câu hỏi Q_100234' },
  { at: '2026-08-12 13:45', who: 'tranthib@gmail.com', what: 'Cập nhật đề TOEIC Test 1' },
  { at: '2026-08-12 10:15', who: 'admin@lexgo.vn', what: 'Đã thay đổi quyền của user usr_7p1q4w thành Học viên' },
  { at: '2026-08-11 09:00', who: 'system', what: 'Tự động sao lưu dữ liệu' },
  { at: '2026-08-10 16:20', who: 'admin@lexgo.vn', what: 'Đã thêm part mới vào hệ thống' },
];

function Row({ label, hint, action, icon: Icon }: { label: string; hint: string; action: string; icon?: React.ElementType }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-4 py-3 hover:bg-slate-50 transition-colors last:border-b-0">
      <div>
        <p className="text-[13px] font-semibold text-slate-800">{label}</p>
        <p className="text-[12px] text-slate-500 mt-0.5">{hint}</p>
      </div>
      <Button variant="ghost" className="h-8 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200">
        {Icon && <Icon className="w-3.5 h-3.5 mr-1.5" />}
        {action}
      </Button>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h2>
          <p className="mt-1 text-sm text-slate-500">Cấu hình dùng chung cho toàn bộ chương trình luyện thi.</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Panel 1: Chương trình chứng chỉ */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 font-semibold text-sm border-b border-slate-100 text-slate-900 bg-slate-50/50">
            Chương trình chứng chỉ
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {programs.map((p) => (
              <div key={p.code} className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors">
                <div>
                  <p className="text-[13px] font-semibold text-slate-800">{p.name}</p>
                  <p className="text-[12px] text-slate-500 font-mono mt-0.5">Mã: {p.code}</p>
                </div>
                {p.active ? (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md">
                    Đang bật
                  </span>
                ) : (
                  <Button variant="ghost" className="h-8 px-3 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50">
                    Kích hoạt
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Panel 2: Vận hành */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 font-semibold text-sm border-b border-slate-100 text-slate-900 bg-slate-50/50">
            Vận hành
          </div>
          <div className="flex-1">
            <Row label="Kho media" hint="Audio và hình ảnh dùng trong passages" action="Mở kho" icon={FolderOpen} />
            <Row label="Nhập hàng loạt" hint="Import passages/questions từ file CSV" action="Nhập file" icon={Upload} />
            <Row label="Khoá chỉnh sửa" hint="Chặn sửa nội dung đang có kỳ thi chạy" action="Cấu hình" icon={Lock} />
            <Row label="Sao lưu" hint="Bản gần nhất: 10/08/2026 03:00" action="Sao lưu ngay" icon={Save} />
          </div>
        </div>

        {/* Panel 3: Nhật ký thao tác */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden xl:col-span-2">
          <div className="px-4 py-3 font-semibold text-sm border-b border-slate-100 text-slate-900 bg-slate-50/50">
            Nhật ký thao tác
          </div>
          <ul className="divide-y divide-slate-100">
            {auditLog.map((e, i) => (
              <li key={i} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-4 py-2.5 hover:bg-slate-50 transition-colors">
                <span className="font-mono text-[12px] text-slate-400 shrink-0 w-36">{e.at}</span>
                <span className="font-medium text-[13px] text-slate-800 shrink-0 sm:w-48 truncate" title={e.who}>{e.who}</span>
                <span className="text-[13px] text-slate-600 truncate">{e.what}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
