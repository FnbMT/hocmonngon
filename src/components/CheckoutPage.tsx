import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Phone,
  Copy,
  Check,
  Lock,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  Radio
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Course, Student, PaymentBankConfig, HomepageConfig } from '../types';
import { PaymentService } from '../services/paymentService';
import { FirebaseService } from '../services/firebase';
import { StorageService } from '../services/storage';

interface CheckoutPageProps {
  course: Course;
  cartCourses?: Course[];
  currentUser: Student | null;
  homepageConfig?: HomepageConfig;
  onPaymentSuccess: (studentData: { name: string; phone: string; email: string }, purchasedCourses?: Course[]) => void;
  onNavigate: (view: string) => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  course,
  cartCourses,
  currentUser,
  homepageConfig,
  onPaymentSuccess,
  onNavigate
}) => {
  const homeConfig = homepageConfig || StorageService.getHomepageConfig();
  const brandName = homeConfig.header.brandName || 'Học Món Ngon';
  const hotline = homeConfig.header.hotline || homeConfig.footer.hotline || '0988 409 798';
  const name = currentUser?.name || '';
  const phone = currentUser?.phone || '';
  const email = currentUser?.email || '';
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [coupon, setCoupon] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponApplied, setCouponApplied] = useState(false);
  const [couponMessage, setCouponMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<{ type: 'info' | 'warning' | 'error'; text: string } | null>(null);
  const [sepaySuccessBanner, setSepaySuccessBanner] = useState<string | null>(null);
  const [bankConfig, setBankConfig] = useState<PaymentBankConfig>(() => PaymentService.getBankConfig());

  const sessionStartedAtRef = useRef<number>(Date.now());
  const unlockedRef = useRef<boolean>(false);

  // Lắng nghe cập nhật tài khoản ngân hàng từ Admin
  useEffect(() => {
    const handleConfigChange = () => {
      setBankConfig(PaymentService.getBankConfig());
    };
    window.addEventListener('payment_config_updated', handleConfigChange);
    return () => window.removeEventListener('payment_config_updated', handleConfigChange);
  }, []);

  const orderItems = cartCourses && cartCourses.length > 0 ? cartCourses : [course];
  const primaryCourse = orderItems[0] || course;
  const orderCourseIds = orderItems.map((c) => c.id);
  const totalOriginalPrice = orderItems.reduce((sum, c) => sum + c.originalPrice, 0);
  const totalDiscountPrice = orderItems.reduce((sum, c) => sum + c.discountPrice, 0);

  const cleanPhoneDigits = phone.replace(/[^0-9]/g, '');
  const transferMemo = PaymentService.generateCourseTransferMemo(primaryCourse, cleanPhoneDigits || 'SDT');
  const finalPrice = Math.max(0, totalDiscountPrice - couponDiscount);

  const vietQrUrl = PaymentService.getVietQRImageUrl({
    bankBin: bankConfig.bankBin,
    accountNumber: bankConfig.accountNumber,
    accountName: bankConfig.accountHolderName,
    amount: finalPrice,
    memo: transferMemo,
    template: bankConfig.qrTemplate
  });

  const triggerAutoUnlock = (txInfo: { transferAmount: number; gateway?: string }) => {
    if (unlockedRef.current) return;
    unlockedRef.current = true;
    setPaymentNotice(null);
    setSepaySuccessBanner(
      `Đã xác nhận thanh toán tự động ${new Intl.NumberFormat('vi-VN').format(txInfo.transferAmount)}đ qua ${txInfo.gateway || 'SePay'}! Đang mở khóa học...`
    );
    confetti({
      particleCount: 150,
      spread: 90,
      origin: { y: 0.6 }
    });
    setTimeout(() => {
      onPaymentSuccess(
        {
          name: name.trim() || currentUser?.name || 'Học viên',
          phone: phone.trim(),
          email: email.trim()
        },
        orderItems
      );
    }, 1200);
  };

  // Lắng nghe thời gian thực giao dịch THẬT từ Firestore `transactions` (chỉ SePay Webhook trên Vercel mới được ghi)
  useEffect(() => {
    if (finalPrice <= 0 || cleanPhoneDigits.length < 9) return;

    const unsubscribe = FirebaseService.subscribeToCoursePayment({
      courseIds: orderCourseIds,
      studentPhone: cleanPhoneDigits,
      minAmount: finalPrice,
      startedAtMs: sessionStartedAtRef.current,
      onPaid: (tx) => {
        triggerAutoUnlock(tx);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanPhoneDigits, finalPrice, primaryCourse.id]);

  const handleCopy = (text: string, type: 'account' | 'memo' | 'amount') => {
    navigator.clipboard.writeText(text);
    if (type === 'account') {
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } else if (type === 'memo') {
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    } else {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    }
  };

  // Chỉ áp dụng mã giảm giá thực tế thuộc tài khoản học viên (nếu Admin đã cấp)
  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponMessage(null);
    const code = coupon.trim().toUpperCase();
    if (!code) return;

    const activeDiscounts = (currentUser?.discounts || []).filter((d) => d.status === 'active');
    const matched = activeDiscounts.find((d) => {
      const codeMatch = d.code.trim().toUpperCase() === code;
      const scopeMatch = !d.courseId || orderItems.some((c) => c.id === d.courseId);
      const notExpired = !d.expiresAt || new Date(d.expiresAt).getTime() >= Date.now();
      return codeMatch && scopeMatch && notExpired;
    });

    if (matched) {
      let discountAmt = 0;
      if (matched.type === 'free_course') {
        discountAmt = totalDiscountPrice;
      } else if (matched.type === 'percent') {
        discountAmt = Math.round((totalDiscountPrice * matched.value) / 100);
      } else {
        discountAmt = matched.value;
      }
      setCouponDiscount(Math.min(totalDiscountPrice, discountAmt));
      setCouponApplied(true);
      setCouponMessage(`Đã áp dụng mã ưu đãi "${matched.code}" thành công!`);
    } else {
      setCouponApplied(false);
      setCouponDiscount(0);
      setCouponMessage('Mã giảm giá không hợp lệ hoặc đã hết hạn.');
    }
  };

  // Kiểm tra giao dịch thật trên Firestore (hoặc kích hoạt ngay nếu khóa học 0đ)
  const handleVerifyPayment = async () => {
    setPaymentNotice(null);

    if (!name.trim() || cleanPhoneDigits.length < 9) {
      setPaymentNotice({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Họ và tên và Số điện thoại hợp lệ (ít nhất 9 chữ số) để hệ thống đối soát giao dịch.'
      });
      return;
    }

    // Nếu khóa học miễn phí 0đ (hoặc giảm 100% bằng voucher hợp lệ) -> kích hoạt ngay
    if (finalPrice === 0) {
      triggerAutoUnlock({ transferAmount: 0, gateway: 'Ưu đãi 0đ' });
      return;
    }

    setIsChecking(true);
    try {
      const matchedTx = await FirebaseService.checkCoursePaymentNow({
        courseIds: orderCourseIds,
        studentPhone: cleanPhoneDigits,
        minAmount: finalPrice,
        startedAtMs: sessionStartedAtRef.current
      });

      if (matchedTx) {
        triggerAutoUnlock(matchedTx);
      } else {
        setPaymentNotice({
          type: 'warning',
          text: `Hệ thống chưa ghi nhận giao dịch chuyển khoản hợp lệ cho SĐT ${phone.trim()}. Nếu bạn vừa chuyển khoản, vui lòng đợi 10–30 giây để ngân hàng xử lý — khóa học sẽ tự động mở ngay khi tiền về tài khoản.`
        });
      }
    } finally {
      setIsChecking(false);
    }
  };

  const formatPrice = (p: number) => new Intl.NumberFormat('vi-VN').format(p) + 'đ';

  return (
    <div className="min-h-screen bg-[#faf9f6] flex flex-col justify-between">
      {/* Top Header */}
      <header className="bg-white border-b border-stone-200 py-3.5 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 cursor-pointer font-serif-heading font-black text-xl text-red-700"
          >
            {homeConfig.header.logoUrl?.trim() ? (
              <img
                src={homeConfig.header.logoUrl}
                alt={brandName}
                className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-stone-200"
              />
            ) : (
              <span className="text-xl">🍴</span>
            )}
            <span>{brandName}</span>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{homeConfig.footer.securityBadge || 'Đăng ký & Kích hoạt tự động 24/7'}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1 text-xs font-semibold text-stone-600">
            <Phone className="w-3.5 h-3.5 text-red-600" />
            <span>
              Hotline: <strong className="text-stone-900">{hotline}</strong>
            </span>
          </div>
        </div>
      </header>

      {/* Main Checkout Body */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Form & VietQR Auto Payment */}
          <div className="lg:col-span-7 space-y-8">
            {/* Step 1: Confirmed Student Info (Read-Only from Logged-In Account) */}
            <div className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-7 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-red-700 text-white font-black text-xs flex items-center justify-center">
                    1
                  </span>
                  <h2 className="text-lg font-black text-stone-900">
                    Xác Nhận Thông Tin Học Viên
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  <Lock className="w-3 h-3" />
                  <span>Cố định theo tài khoản đã đăng nhập</span>
                </span>
              </div>

              <div className="bg-stone-50 rounded-2xl border border-stone-200 divide-y divide-stone-200/80 text-sm">
                <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-bold text-stone-500">Họ và tên học viên</span>
                  <span className="font-extrabold text-stone-900 select-none">
                    {name || '—'}
                  </span>
                </div>
                <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-bold text-stone-500">Số điện thoại kích hoạt</span>
                  <span className="font-mono font-extrabold text-stone-900 select-none">
                    {phone || 'Chưa cập nhật'}
                  </span>
                </div>
                <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-bold text-stone-500">Địa chỉ Email</span>
                  <span className="font-medium text-stone-800 select-none">
                    {email || 'Không cung cấp'}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Thông tin học viên được khóa cố định theo tài khoản đang đăng nhập để hệ thống đối soát chuyển khoản và kích hoạt khóa học chính xác 100%.
                </span>
              </p>
            </div>

            {/* Step 2: Real Automated VietQR Payment */}
            {finalPrice > 0 && (
              <div className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-7 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-red-700 text-white font-black text-xs flex items-center justify-center">
                      2
                    </span>
                    <div>
                      <h2 className="text-lg font-black text-stone-900">
                        Chuyển Khoản VietQR Tự Động
                      </h2>
                      <p className="text-[11px] text-stone-500">
                        Quét mã bằng mọi ứng dụng ngân hàng — hệ thống tự động kích hoạt khóa học ngay khi nhận được tiền
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                    Tự động 24/7
                  </span>
                </div>

                <div className="bg-stone-50/60 rounded-2xl border-2 border-red-700/80 p-4 sm:p-5 space-y-4">
                  {sepaySuccessBanner && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 font-bold text-xs flex items-center gap-2 animate-in fade-in">
                      <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{sepaySuccessBanner}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    {/* Live VietQR Code */}
                    <div className="sm:col-span-5 flex flex-col items-center justify-center p-3 bg-white rounded-xl border border-stone-200 text-center">
                      <img
                        src={vietQrUrl}
                        alt="VietQR Chuyển khoản tự động"
                        className="w-44 h-44 object-contain rounded-lg bg-white p-1"
                      />
                      <p className="text-[11px] font-bold text-stone-700 mt-2">
                        Quét mã trên App Ngân hàng
                      </p>
                      <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-bold mt-1">
                        Cú pháp khóa học: {PaymentService.getCourseTransferSyntax(primaryCourse)}
                      </span>
                    </div>

                    {/* Bank Info Table */}
                    <div className="sm:col-span-7 space-y-2 text-xs bg-white p-4 rounded-xl border border-stone-200">
                      <div className="flex justify-between py-1 border-b border-stone-100">
                        <span className="text-stone-500">Ngân hàng:</span>
                        <span className="font-bold text-stone-900 text-right">{bankConfig.bankName}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-stone-100">
                        <span className="text-stone-500">Chủ tài khoản:</span>
                        <span className="font-extrabold text-stone-900 text-right">{bankConfig.accountHolderName}</span>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-stone-100">
                        <span className="text-stone-500">Số tài khoản:</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-stone-900 text-sm tracking-wide">
                            {bankConfig.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(bankConfig.accountNumber, 'account')}
                            className="p-1 text-stone-400 hover:text-red-700 rounded transition-colors cursor-pointer"
                            title="Sao chép số tài khoản"
                          >
                            {copiedAccount ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-stone-100">
                        <span className="text-stone-500">Số tiền chính xác:</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-red-700 text-sm">{formatPrice(finalPrice)}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(finalPrice.toString(), 'amount')}
                            className="p-1 text-stone-400 hover:text-red-700 rounded transition-colors cursor-pointer"
                            title="Sao chép số tiền"
                          >
                            {copiedAmount ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between items-center py-1">
                        <span className="text-stone-500">Nội dung CK:</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold px-2 py-0.5 bg-red-100 text-red-800 rounded text-xs">
                            {transferMemo}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(transferMemo, 'memo')}
                            className="p-1 text-stone-400 hover:text-red-700 rounded transition-colors cursor-pointer"
                            title="Sao chép nội dung chuyển khoản"
                          >
                            {copiedMemo ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live real-time listener status bar (no simulation button) */}
                  <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                    <Radio className="w-4 h-4 text-emerald-600 animate-pulse shrink-0" />
                    <span>
                      <strong>Đang chờ xác nhận chuyển khoản tự động từ ngân hàng...</strong> Vui lòng giữ nguyên nội dung chuyển khoản{' '}
                      <code className="px-1.5 py-0.5 bg-white rounded border border-emerald-200 font-mono font-bold text-red-700">
                        {transferMemo}
                      </code>{' '}
                      để khóa học được kích hoạt tự động trong 10–30 giây.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Order Summary */}
          <div className="lg:col-span-5 sticky top-24 space-y-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-7 shadow-xl space-y-6">
              <h3 className="font-black text-stone-900 text-lg">
                Tóm Tắt Đơn Hàng
              </h3>

              {/* Course Item(s) */}
              <div className="space-y-3 pb-5 border-b border-stone-100 max-h-64 overflow-y-auto">
                {orderItems.map((item) => (
                  <div key={item.id} className="flex gap-3.5 items-center">
                    <img
                      src={item.thumbnail || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80'}
                      alt={item.title}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-stone-200"
                    />
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-stone-100 text-stone-800 uppercase tracking-wider truncate max-w-full">
                        {item.instructorName}
                      </span>
                      <h4 className="font-black text-stone-900 text-xs sm:text-sm line-clamp-2 leading-snug">
                        {item.title}
                      </h4>
                      {orderItems.length > 1 && (
                        <p className="text-xs font-bold text-red-700 tabular-nums">
                          {formatPrice(item.discountPrice)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Price Calculation */}
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Giá gốc ({orderItems.length} khóa học):</span>
                  <span className="line-through tabular-nums">{formatPrice(totalOriginalPrice)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Giảm giá ưu đãi:</span>
                  <span className="tabular-nums">-{formatPrice(Math.max(0, totalOriginalPrice - totalDiscountPrice))}</span>
                </div>
                {couponApplied && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Mã giảm giá ({coupon.toUpperCase()}):</span>
                    <span>-{formatPrice(couponDiscount)}</span>
                  </div>
                )}
              </div>

              {/* Coupon Form */}
              <div className="space-y-1.5">
                <form onSubmit={handleApplyCoupon} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Nhập mã giảm giá (nếu có)"
                    value={coupon}
                    onChange={(e) => setCoupon(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-red-600 uppercase"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    Áp dụng
                  </button>
                </form>
                {couponMessage && (
                  <p className={`text-[11px] font-semibold ${couponApplied ? 'text-emerald-700' : 'text-red-600'}`}>
                    {couponMessage}
                  </p>
                )}
              </div>

              {/* Total Row */}
              <div className="pt-4 border-t border-stone-200">
                <div className="flex items-baseline justify-between">
                  <span className="font-bold text-stone-900 text-sm">Tổng thanh toán:</span>
                  <span className="text-2xl font-black text-red-700">
                    {formatPrice(finalPrice)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mt-1">
                  Đã bao gồm VAT & quyền truy cập tài liệu trọn đời
                </p>
              </div>

              {/* Verification Notice */}
              {paymentNotice && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                    paymentNotice.type === 'error'
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{paymentNotice.text}</span>
                </div>
              )}

              {/* Real Verification Button */}
              <button
                type="button"
                disabled={isChecking || Boolean(sepaySuccessBanner)}
                onClick={handleVerifyPayment}
                className="w-full py-4 bg-red-700 hover:bg-red-800 disabled:bg-stone-400 text-white font-black text-sm rounded-xl shadow-lg shadow-red-700/25 hover:shadow-red-700/40 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isChecking ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Đang kiểm tra giao dịch ngân hàng...</span>
                  </>
                ) : finalPrice === 0 ? (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Kích Hoạt Khóa Học Miễn Phí (0đ)</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Tôi Đã Chuyển Khoản — Kiểm Tra Ngay</span>
                  </>
                )}
              </button>

              {/* Guarantee Bullet Points */}
              <ul className="space-y-2.5 text-xs text-stone-600 pt-2 border-t border-stone-100">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Tự động đối soát SePay & mở khóa bài học ngay khi chuyển khoản thành công.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Cam kết hoàn tiền 100% trong 7 ngày nếu không hài lòng với công thức.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Được tham gia nhóm hỗ trợ trực tiếp cùng giảng viên trọn đời.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-stone-100 border-t border-stone-200 py-6 text-xs text-stone-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>{homeConfig.footer.copyrightText || `© 2026 ${brandName}. Tất cả các quyền được bảo lưu.`}</p>
          <div className="flex items-center gap-6">
            {(homeConfig.footer.bottomLinks || [
              { label: 'Chính sách bảo mật', url: '#' },
              { label: 'Điều khoản dịch vụ', url: '#' },
              { label: 'Hỗ trợ học viên', url: '#' }
            ]).map((link, idx) => (
              <span key={idx} className="hover:underline cursor-default">{link.label}</span>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};
