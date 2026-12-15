import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  MapPin,
  X,
} from 'lucide-react';

const formatSlotDate = (dateStr, timeZone = 'Asia/Kolkata') => {
  if (!dateStr) return 'Scheduled';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString('en-IN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const formatSlotTimeRange = (startIso, endIso, timeZone = 'Asia/Kolkata') => {
  if (!startIso) return 'Full Day';
  const fmt = (iso) =>
    new Date(iso).toLocaleTimeString('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
    });
  if (endIso) {
    return `${fmt(startIso)} – ${fmt(endIso)}`;
  }
  return fmt(startIso);
};

export default function BookingSuccessModal({
  booking,
  venueName,
  timeZone = 'Asia/Kolkata',
  onClose,
  onViewBooking,
  onViewAllBookings,
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!booking) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [booking, onClose]);

  if (!booking) return null;

  const primaryUnit = booking.booking_units?.[0];
  const displayVenue = booking.venue?.name || venueName || 'Your Venue';
  const bookingNumber = booking.booking_number || '';
  const advanceAmount = Number(booking.advance_amount || 0);
  const remainingAmount = Number(booking.remaining_amount || 0);

  const handleCopyBookingNumber = async () => {
    if (!bookingNumber || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(bookingNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write unavailable in non-secure contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-confirmed-title"
    >
      <div
        className="bmv-modal-enter relative w-full max-w-md overflow-hidden rounded-3xl border bg-white text-slate-900 shadow-2xl border-slate-200 dark:bg-slate-900 dark:border-white/10 dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top confirmation bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-pink-600" />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close confirmation dialog"
          className="absolute right-4 top-5 flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-600"
        >
          <X size={18} />
        </button>

        <div className="p-6 sm:p-7">
          {/* Header emblem + copy */}
          <div className="flex flex-col items-center text-center">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 shadow-sm">
              <CheckCircle2 size={32} />
            </div>

            <h3 id="booking-confirmed-title" className="mt-4 text-2xl font-bold tracking-tight">
              Booking Confirmed
            </h3>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Your reservation at <span className="font-semibold text-slate-800 dark:text-slate-200">{displayVenue}</span> is secured.
            </p>

            {bookingNumber && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-bold tracking-wider uppercase text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200">
                <span>Ref #{bookingNumber}</span>
                <button
                  type="button"
                  onClick={handleCopyBookingNumber}
                  aria-label="Copy booking reference"
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold text-pink-600 hover:bg-pink-50 dark:text-pink-400 dark:hover:bg-pink-500/10 transition-colors cursor-pointer"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>

          {/* Summary card */}
          <div className="mt-6 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-4 space-y-3 text-sm dark:border-white/10 dark:bg-slate-800/60">
            {primaryUnit?.venue_unit_name && (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <MapPin size={15} className="text-pink-600 shrink-0" /> Space
                </span>
                <span className="font-semibold text-right truncate">
                  {primaryUnit.venue_unit_name}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Calendar size={15} className="text-pink-600 shrink-0" /> Date
              </span>
              <span className="font-semibold text-right">
                {formatSlotDate(booking.booking_date, timeZone)}
              </span>
            </div>

            {primaryUnit?.start_datetime && (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <Clock size={15} className="text-pink-600 shrink-0" /> Time
                </span>
                <span className="font-semibold text-right">
                  {formatSlotTimeRange(primaryUnit.start_datetime, primaryUnit.end_datetime, timeZone)}
                </span>
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <CreditCard size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> Advance Paid
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  ₹{advanceAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Balance Due at Venue</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  ₹{remainingAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Primary & secondary CTAs */}
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              autoFocus
              onClick={onViewBooking}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-pink-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-pink-600/25 hover:bg-pink-500 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-600 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
            >
              View Booking Details <ArrowRight size={16} />
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onViewAllBookings}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                My Bookings
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Stay on Venue Page
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
