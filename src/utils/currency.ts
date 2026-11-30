/**
 * Định dạng số tiền VNĐ có dấu chấm phân cách hàng nghìn (vd: 1000000 -> "1.000.000")
 * Dùng cho các ô nhập liệu giá tiền để tránh nhầm lẫn số 0 khi nhập.
 */
export function formatVndInput(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === '') return '';
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return '';
  const num = Number(digits);
  if (!Number.isFinite(num) || num === 0) return '';
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Chuyển chuỗi tiền đã định dạng dấu chấm (vd: "1.000.000") về số nguyên (1000000).
 */
export function parseVndInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? num : 0;
}
