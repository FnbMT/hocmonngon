import React, { useMemo, useState, useRef } from 'react';
import {
  DollarSign,
  TrendingUp,
  Search,
  Calendar,
  BookOpen,
  Users,
  ChefHat,
  ChevronRight,
  X,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { Course, Enrollment, Instructor, Student } from '../types';

interface AdminRevenueTabProps {
  instructors: Instructor[];
  courses: Course[];
  students: Student[];
  validEnrollments: Enrollment[];
}

interface InstructorRevenueSummary {
  instructor: Instructor;
  totalRevenue: number;
  orderCount: number;
  distinctStudentCount: number;
  soldCourseCount: number;
  enrollments: Enrollment[];
}

function formatPrice(price: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price || 0);
}

function formatDateTime(enrolledAt?: string, lastActiveAt?: string): { dateStr: string; timeStr: string } {
  const raw = enrolledAt || lastActiveAt || '';
  if (!raw) return { dateStr: '—', timeStr: '' };

  // Check if ISO datetime string with time component
  if (raw.includes('T') || raw.includes(':')) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return { dateStr: `${dd}/${mm}/${yyyy}`, timeStr: `${hh}:${min}` };
    }
  }

  // Handle YYYY-MM-DD
  const parts = raw.split('-');
  if (parts.length === 3) {
    const [yyyy, mm, dd] = parts;
    // Try extracting time from lastActiveAt if it's on the same day or has time
    let timeStr = '';
    if (lastActiveAt && (lastActiveAt.includes('T') || lastActiveAt.includes(':'))) {
      const ld = new Date(lastActiveAt);
      if (!Number.isNaN(ld.getTime())) {
        timeStr = `${String(ld.getHours()).padStart(2, '0')}:${String(ld.getMinutes()).padStart(2, '0')}`;
      }
    }
    return { dateStr: `${dd.slice(0, 2)}/${mm}/${yyyy}`, timeStr };
  }

  return { dateStr: raw, timeStr: '' };
}

export const AdminRevenueTab: React.FC<AdminRevenueTabProps> = ({
  instructors,
  courses,
  students,
  validEnrollments,
}) => {
  // 'all' = xem chi tiết toàn hệ thống, instructorId = xem chi tiết giảng viên đó, null = chưa mở bảng chi tiết
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [detailSearch, setDetailSearch] = useState('');
  const [detailCourseFilter, setDetailCourseFilter] = useState('all');
  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  const courseMap = useMemo(() => {
    const map = new Map<string, Course>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const instructorMap = useMemo(() => {
    const map = new Map<string, Instructor>();
    instructors.forEach((i) => map.set(i.id, i));
    return map;
  }, [instructors]);

  // All valid paid enrollments sorted newest first
  const paidEnrollments = useMemo(() => {
    return validEnrollments
      .filter((e) => e.type === 'paid')
      .sort((a, b) => {
        const tA = new Date(a.enrolledAt || a.lastActiveAt || 0).getTime() || 0;
        const tB = new Date(b.enrolledAt || b.lastActiveAt || 0).getTime() || 0;
        return tB - tA;
      });
  }, [validEnrollments]);

  const totalSystemRevenue = useMemo(() => {
    return paidEnrollments.reduce((sum, e) => sum + (e.pricePaid || 0), 0);
  }, [paidEnrollments]);

  const totalDistinctBuyers = useMemo(() => {
    return new Set(paidEnrollments.map((e) => e.studentId)).size;
  }, [paidEnrollments]);

  // Revenue breakdown by instructor
  const instructorSummaries: InstructorRevenueSummary[] = useMemo(() => {
    return instructors
      .map((inst) => {
        const instCourseIds = new Set(
          courses.filter((c) => c.instructorId === inst.id).map((c) => c.id)
        );
        const instPaid = paidEnrollments.filter((e) => instCourseIds.has(e.courseId));
        const totalRevenue = instPaid.reduce((sum, e) => sum + (e.pricePaid || 0), 0);
        const distinctStudentCount = new Set(instPaid.map((e) => e.studentId)).size;
        const soldCourseCount = new Set(instPaid.map((e) => e.courseId)).size;

        return {
          instructor: inst,
          totalRevenue,
          orderCount: instPaid.length,
          distinctStudentCount,
          soldCourseCount,
          enrollments: instPaid,
        };
      })
      .sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [instructors, courses, paidEnrollments]);

  const handleSelectTarget = (target: string) => {
    setSelectedTarget(target);
    setDetailSearch('');
    setDetailCourseFilter('all');
    setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Enrollments for the currently selected detail view
  const selectedBaseEnrollments = useMemo(() => {
    if (!selectedTarget) return [];
    if (selectedTarget === 'all') return paidEnrollments;
    const summary = instructorSummaries.find((s) => s.instructor.id === selectedTarget);
    return summary ? summary.enrollments : [];
  }, [selectedTarget, paidEnrollments, instructorSummaries]);

  // Courses available in the detail filter dropdown
  const availableCoursesInDetail = useMemo(() => {
    const ids = new Set(selectedBaseEnrollments.map((e) => e.courseId));
    return courses.filter((c) => ids.has(c.id));
  }, [selectedBaseEnrollments, courses]);

  // Filtered rows for the detail table
  const filteredDetailRows = useMemo(() => {
    let list = selectedBaseEnrollments;
    if (detailCourseFilter !== 'all') {
      list = list.filter((e) => e.courseId === detailCourseFilter);
    }
    if (detailSearch.trim()) {
      const q = detailSearch.trim().toLowerCase();
      list = list.filter((e) => {
        const st = studentMap.get(e.studentId);
        const crs = courseMap.get(e.courseId);
        const courseTitle = (crs?.title || e.courseTitle || '').toLowerCase();
        const studentName = (st?.name || '').toLowerCase();
        const studentPhone = (st?.phone || e.studentPhone || '').toLowerCase();
        const studentEmail = (st?.email || e.studentEmail || '').toLowerCase();
        return (
          courseTitle.includes(q) ||
          studentName.includes(q) ||
          studentPhone.includes(q) ||
          studentEmail.includes(q)
        );
      });
    }
    return list;
  }, [selectedBaseEnrollments, detailCourseFilter, detailSearch, studentMap, courseMap]);

  const filteredDetailTotal = useMemo(() => {
    return filteredDetailRows.reduce((sum, e) => sum + (e.pricePaid || 0), 0);
  }, [filteredDetailRows]);

  const selectedInstructorObj =
    selectedTarget && selectedTarget !== 'all' ? instructorMap.get(selectedTarget) : null;

  return (
    <div className="space-y-6">
      {/* Banner Tổng Doanh Thu Toàn Hệ Thống */}
      <div
        onClick={() => handleSelectTarget('all')}
        className={`bg-gradient-to-br from-emerald-950 via-emerald-900 to-stone-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg border transition-all cursor-pointer group ${
          selectedTarget === 'all'
            ? 'border-amber-400 ring-2 ring-amber-400/50'
            : 'border-emerald-800 hover:border-emerald-500'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[11px] font-black uppercase tracking-wider">
              <DollarSign className="w-3.5 h-3.5" />
              <span>BÁO CÁO DOANH THU TOÀN HỆ THỐNG</span>
            </div>
            <p className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              {formatPrice(totalSystemRevenue)}
            </p>
            <p className="text-xs text-emerald-200/90 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <b>{paidEnrollments.length}</b> lượt mua khóa học
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <b>{totalDistinctBuyers}</b> học viên đã thanh toán
              </span>
              <span className="inline-flex items-center gap-1">
                <ChefHat className="w-3.5 h-3.5 text-emerald-400" />
                <b>{instructors.length}</b> giảng viên
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-4 py-2.5 bg-white/10 group-hover:bg-white/20 border border-white/20 rounded-xl text-xs font-extrabold text-white flex items-center gap-1.5 transition-colors">
              <span>Xem bảng chi tiết toàn bộ</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </div>
      </div>

      {/* Doanh Thu Theo Từng Giảng Viên */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base sm:text-lg font-black text-stone-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-red-700" />
              <span>Doanh Thu Theo Từng Giảng Viên</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Bấm vào từng giảng viên để mở bảng thống kê chi tiết ngày giờ, khóa học và học viên đã mua.
            </p>
          </div>
        </div>

        {instructorSummaries.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-500">
            Chưa có giảng viên nào trên hệ thống.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {instructorSummaries.map((item) => {
              const isSelected = selectedTarget === item.instructor.id;
              const sharePercent =
                totalSystemRevenue > 0
                  ? Math.round((item.totalRevenue / totalSystemRevenue) * 100)
                  : 0;

              return (
                <button
                  key={item.instructor.id}
                  type="button"
                  onClick={() => handleSelectTarget(item.instructor.id)}
                  className={`text-left bg-white rounded-2xl p-5 border transition-all cursor-pointer shadow-2xs hover:shadow-md flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'border-red-700 ring-2 ring-red-700/20 bg-red-50/20'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.instructor.avatar}
                        alt={item.instructor.name}
                        className="w-12 h-12 rounded-xl object-cover border border-stone-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-black text-stone-900 truncate">
                          {item.instructor.name}
                        </p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {item.instructor.title || 'Bếp trưởng giảng dạy'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                        sharePercent > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-100 text-stone-500'
                      }`}
                    >
                      {sharePercent}%
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <p className="text-[11px] font-semibold text-stone-500">Tổng doanh thu</p>
                      <p className="text-2xl font-black text-emerald-700 tracking-tight">
                        {formatPrice(item.totalRevenue)}
                      </p>
                    </div>

                    {/* Progress bar tỷ trọng */}
                    <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                        style={{ width: `${sharePercent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-stone-600 pt-1">
                      <span>
                        <b>{item.orderCount}</b> lượt mua • <b>{item.distinctStudentCount}</b> học viên
                      </span>
                      <span className="font-extrabold text-red-700 inline-flex items-center gap-0.5">
                        {isSelected ? 'Đang xem' : 'Xem chi tiết'}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bảng Chi Tiết Doanh Thu (Hiển thị khi bấm vào Tổng doanh thu hoặc 1 Giảng viên) */}
      {selectedTarget !== null && (
        <div
          ref={detailSectionRef}
          className="bg-white rounded-3xl border border-stone-200 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          {/* Detail Header */}
          <div className="p-5 sm:p-6 border-b border-stone-200 bg-stone-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {selectedInstructorObj ? (
                <img
                  src={selectedInstructorObj.avatar}
                  alt={selectedInstructorObj.name}
                  className="w-11 h-11 rounded-xl object-cover border border-stone-200"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
                  <DollarSign className="w-5 h-5" />
                </div>
              )}
              <div>
                <h4 className="text-base font-black text-stone-900">
                  {selectedInstructorObj
                    ? `Chi Tiết Doanh Thu — ${selectedInstructorObj.name}`
                    : 'Chi Tiết Toàn Bộ Doanh Thu Hệ Thống'}
                </h4>
                <p className="text-xs text-stone-500">
                  Hiển thị <b>{filteredDetailRows.length}</b> giao dịch đã thanh toán • Tổng cộng:{' '}
                  <strong className="text-emerald-700">{formatPrice(filteredDetailTotal)}</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedTarget !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleSelectTarget('all')}
                  className="px-3 py-2 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 cursor-pointer transition-colors"
                >
                  Xem tất cả giảng viên
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTarget(null)}
                className="p-2 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-stone-500 hover:text-stone-800 cursor-pointer transition-colors"
                title="Đóng bảng chi tiết"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="p-4 border-b border-stone-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={detailSearch}
                onChange={(e) => setDetailSearch(e.target.value)}
                placeholder="Tìm theo tên học viên, SĐT, email hoặc tên khóa học..."
                className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-red-600 focus:bg-white"
              />
            </div>

            {availableCoursesInDetail.length > 1 && (
              <select
                value={detailCourseFilter}
                onChange={(e) => setDetailCourseFilter(e.target.value)}
                className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 focus:outline-none focus:border-red-600 cursor-pointer"
              >
                <option value="all">Tất cả khóa học ({availableCoursesInDetail.length})</option>
                {availableCoursesInDetail.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Detail Table */}
          {filteredDetailRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-stone-700">Chưa có giao dịch doanh thu nào</p>
              <p className="text-xs text-stone-500">
                {selectedInstructorObj
                  ? `Giảng viên "${selectedInstructorObj.name}" hiện chưa có học viên thanh toán khóa học nào khớp với bộ lọc.`
                  : 'Chưa có học viên nào thanh toán khóa học khớp với bộ lọc.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-black text-stone-600 uppercase tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">#</th>
                    <th className="py-3 px-4">Ngày / Giờ mua</th>
                    <th className="py-3 px-4">Khóa học</th>
                    <th className="py-3 px-4">Học viên mua</th>
                    {selectedTarget === 'all' && <th className="py-3 px-4">Giảng viên</th>}
                    <th className="py-3 px-4 text-right">Doanh thu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {filteredDetailRows.map((enr, idx) => {
                    const student = studentMap.get(enr.studentId);
                    const course = courseMap.get(enr.courseId);
                    const chef = course ? instructorMap.get(course.instructorId) : undefined;
                    const { dateStr, timeStr } = formatDateTime(enr.enrolledAt, enr.lastActiveAt);

                    return (
                      <tr
                        key={enr.id}
                        className="hover:bg-stone-50/80 transition-colors"
                      >
                        <td className="py-3.5 px-4 text-center font-bold text-stone-400">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-bold text-stone-900 inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-stone-400" />
                              {dateStr}
                            </span>
                            {timeStr && (
                              <span className="text-[11px] text-stone-500 inline-flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 text-stone-400" />
                                {timeStr}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5 max-w-xs">
                            <img
                              src={course?.thumbnail || enr.thumbnail}
                              alt={course?.title || enr.courseTitle}
                              className="w-10 h-10 rounded-lg object-cover border border-stone-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-stone-900 line-clamp-1">
                                {course?.title || enr.courseTitle}
                              </p>
                              <p className="text-[11px] text-stone-500 inline-flex items-center gap-1">
                                <BookOpen className="w-3 h-3 text-stone-400" />
                                {course?.category || 'Khóa học online'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={
                                student?.avatar ||
                                'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80'
                              }
                              alt={student?.name || 'Học viên'}
                              className="w-8 h-8 rounded-full object-cover border border-stone-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-stone-900">
                                {student?.name || 'Học viên'}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                {student?.phone || enr.studentPhone || '—'}
                                {(student?.email || enr.studentEmail) &&
                                  ` • ${student?.email || enr.studentEmail}`}
                              </p>
                            </div>
                          </div>
                        </td>
                        {selectedTarget === 'all' && (
                          <td className="py-3.5 px-4 whitespace-nowrap font-semibold text-stone-700">
                            {chef?.name || course?.instructorName || enr.instructorName || '—'}
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <span className="font-black text-emerald-700 text-sm">
                            {formatPrice(enr.pricePaid || 0)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-emerald-50/70 border-t-2 border-emerald-200">
                    <td
                      colSpan={selectedTarget === 'all' ? 5 : 4}
                      className="py-3.5 px-4 text-right text-xs font-black text-stone-800 uppercase"
                    >
                      Tổng doanh thu ({filteredDetailRows.length} giao dịch):
                    </td>
                    <td className="py-3.5 px-4 text-right text-base font-black text-emerald-700 whitespace-nowrap">
                      {formatPrice(filteredDetailTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
