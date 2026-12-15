import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Navigation, Pagination } from 'swiper/modules';
import {
  MapPin, Star, ChevronRight, Loader2, Users, AlertCircle, X
} from 'lucide-react';

import 'swiper/css';
import 'swiper/css/navigation';
import 'swiper/css/pagination';

import api from '../../services/api';
import { isAuthenticated } from '../../services/isAuthenticated';
import { getMediaUrl } from '../../utils/media';
import AmenityIcon from '../../utils/amenityIcons';
import noImage from '../../assets/no_image.jpg';
import Navbar from '../../components/navbar/Navbar';
import Footer from '../../components/footer/Footer';
import LoadingScreen from '../../components/common/LoadingScreen';
import BookingSuccessModal from '../../components/bookings/BookingSuccessModal';

// Helper to format "14:00" into "02:00 PM"
const formatTime = (timeStr) => {
  if (!timeStr) return '';
  const [hours, minutes] = timeStr.split(':');
  const d = new Date();
  d.setHours(hours, minutes);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
};

const formatDateInTimeZone = (date, timeZone = 'Asia/Kolkata') => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

const addDaysToDateStr = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().split('T')[0];
};

const getCurrentTimeInTimeZone = (timeZone = 'Asia/Kolkata') => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = parts.find(p => p.type === 'hour')?.value || '00';
  const minute = parts.find(p => p.type === 'minute')?.value || '00';
  return `${hour}:${minute}`;
};

const getWeekdayIndex = (dateStr) => {
  // Monday=0 .. Sunday=6 (matches backend VenueOperatingHour.day_of_week)
  const [y, m, d] = dateStr.split('-').map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (jsDay + 6) % 7;
};

const getTimeZoneOffsetString = (timeZone = 'Asia/Kolkata', referenceDateStr = null) => {
  try {
    const refDate = referenceDateStr ? new Date(`${referenceDateStr}T12:00:00Z`) : new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(refDate);
    const tzName = parts.find(p => p.type === 'timeZoneName')?.value || 'GMT+05:30';
    if (tzName === 'GMT' || tzName === 'UTC') return '+00:00';
    const match = tzName.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (!match) return '+05:30';
    const [, sign, h, m = '00'] = match;
    return `${sign}${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  } catch {
    return '+05:30';
  }
};

const buildVenueIsoDatetime = (dateStr, timeStr, timeZone = 'Asia/Kolkata', isEnd = false) => {
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  const targetDate = isEnd && cleanTime === '00:00:00' ? addDaysToDateStr(dateStr, 1) : dateStr;
  const offset = getTimeZoneOffsetString(timeZone, targetDate);
  return `${targetDate}T${cleanTime}${offset}`;
};

const timeToMinutes = (timeStr, isEnd = false) => {
  const [h, m] = timeStr.split(':').map(Number);
  const mins = h * 60 + m;
  return isEnd && mins === 0 ? 1440 : mins;
};

// Helper to calculate duration between two "HH:MM" strings
const calculateDuration = (startStr, endStr) => {
  if (!startStr || !endStr) return '';
  const diffMins = timeToMinutes(endStr, true) - timeToMinutes(startStr, false);
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return `${hours > 0 ? `${hours} hr ` : ''}${mins > 0 ? `${mins} min` : ''}`.trim();
};

// Helper to load Razorpay SDK dynamically
const loadRazorpay = () => {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const VenueDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [venue, setVenue] = useState(null);
  const [venueActiveUnit, setVenueActiveUnit] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedUnit, setSelectedUnit] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => formatDateInTimeZone(new Date(), 'Asia/Kolkata'));
  const [availableSlots, setAvailableSlots] = useState([]);
  const [bookingMode, setBookingMode] = useState('');
  const [isFullDayAvailable, setIsFullDayAvailable] = useState(false);
  
  // FIXED_SLOT specific
  const [selectedSlot, setSelectedSlot] = useState(null); 
  
  // HOURLY specific
  const [selectedStartTime, setSelectedStartTime] = useState(null);
  const [selectedEndTime, setSelectedEndTime] = useState(null);
  
  // Cache statuses of dates for the Full Day calendar color logic
  const [dateStatuses, setDateStatuses] = useState({});
  
  const [isCheckingSlots, setIsCheckingSlots] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [checkoutAlert, setCheckoutAlert] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  // --- REFRESH AND AUTO-SEEK TRIGGERS ---
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const autoSeekRef = useRef(true);
  const seekAttemptsRef = useRef(0);

  const venueTimeZone = venue?.timezone || 'Asia/Kolkata';

  const { openingTime: fullDayUnitOpeningTime, closingTime: fullDayUnitClosingTime } = useMemo(() => {
    const targetDay = getWeekdayIndex(selectedDate);
    const opHour = selectedUnit?.operating_hours?.find((h) => h.day_of_week === targetDay);
    if (selectedUnit?.booking_policy?.booking_mode === 'FULL_DAY' && opHour) {
      return {
        openingTime: opHour.opening_time || '09:00:00',
        closingTime: opHour.closing_time || '16:00:00',
      };
    }
    return { openingTime: '09:00:00', closingTime: '16:00:00' };
  }, [selectedUnit, selectedDate]);

  useEffect(() => {
    const fetchVenue = async () => {
      setFetchError('');
      try {
        const response = await api.get(`venue/${id}/`);
        setVenue(response.data);
        const tz = response.data.timezone || 'Asia/Kolkata';
        setSelectedDate(formatDateInTimeZone(new Date(), tz));
        if (response.data.units?.length > 0) {
          const activeUnit = response.data.units.filter((unit) => unit.status === 'ACTIVE');
          setVenueActiveUnit(activeUnit);
          if (activeUnit.length > 0) {
            setSelectedUnit(activeUnit[0]);
          }
        }
      } catch (error) {
        console.error('Error fetching venue:', error);
        if (error.response?.status === 404) {
          setFetchError('This venue could not be found or is no longer available.');
        } else {
          setFetchError('Unable to load venue details right now. Please try again.');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchVenue();
  }, [id]);

  // Main exact-day availability fetcher & Auto-Seeker
  useEffect(() => {
    if (!selectedUnit || !selectedDate) return;
    let active = true;

    const fetchAvailability = async () => {
      setIsCheckingSlots(true);
      try {
        const response = await api.get(`booking/calendar/?venue_unit=${selectedUnit.id}&date=${selectedDate}`);
        if (!active) return;
        const data = response.data;
        
        setBookingMode(data.mode);
        setSelectedSlot(null); 
        setSelectedStartTime(null);
        setSelectedEndTime(null);

        let isDayFullyBooked = false;

        if (data.mode === 'FULL_DAY') {
          setIsFullDayAvailable(data.available);
          setDateStatuses(prev => ({
            ...prev,
            [selectedDate]: data.available ? 'available' : 'booked'
          }));
          
          isDayFullyBooked = !data.available;
        } else {
          const todayStr = formatDateInTimeZone(new Date(), venueTimeZone);
          const isToday = selectedDate === todayStr;
          const currentTimeStr = getCurrentTimeInTimeZone(venueTimeZone);

          const adjustedSlots = (data.slots || []).map(slot => ({
            ...slot,
            available: slot.available && !(isToday && slot.start <= currentTimeStr)
          }));
          
          setAvailableSlots(adjustedSlots);
          isDayFullyBooked = adjustedSlots.length === 0 || adjustedSlots.every(slot => !slot.available);
        }

        // --- AUTO-ADVANCE LOGIC ---
        if (autoSeekRef.current && isDayFullyBooked && seekAttemptsRef.current < 14) {
          const nextDateStr = addDaysToDateStr(selectedDate, 1);
          seekAttemptsRef.current += 1;
          setSelectedDate(nextDateStr);
        } else {
          autoSeekRef.current = false;
          seekAttemptsRef.current = 0;
        }

      } catch (error) {
        if (active) console.error('Error fetching calendar:', error);
      } finally {
        if (active) setIsCheckingSlots(false);
      }
    };

    fetchAvailability();
    return () => {
      active = false;
    };
  }, [selectedUnit, selectedDate, refreshTrigger, venueTimeZone]);

  // Bulk fetcher for 90 days (Full Day UI)
  useEffect(() => {
    if (bookingMode === 'FULL_DAY' && selectedUnit) {
      let active = true;
      const fetchBulkStatuses = async () => {
        const startStr = formatDateInTimeZone(new Date(), venueTimeZone);
        const endStr = addDaysToDateStr(startStr, 90);

        try {
          const response = await api.get(
            `booking/calendar/bulk/?venue_unit=${selectedUnit.id}&start_date=${startStr}&end_date=${endStr}`
          );
          if (active) setDateStatuses(response.data.statuses);
        } catch (error) {
          if (active) console.error('Error fetching bulk calendar:', error);
        }
      };

      fetchBulkStatuses();
      return () => {
        active = false;
      };
    }
  }, [bookingMode, selectedUnit, refreshTrigger, venueTimeZone]);


  const handleBlockClick = (slot) => {
    setCheckoutAlert(null);
    if (!selectedStartTime || (selectedStartTime && selectedEndTime)) {
      setSelectedStartTime(slot.start);
      setSelectedEndTime(null);
    } else {
      const proposedStart = selectedStartTime;
      const proposedEnd = slot.end;

      const startMins = timeToMinutes(proposedStart, false);
      const endMins = timeToMinutes(proposedEnd, true);

      if (endMins <= startMins) {
        setSelectedStartTime(slot.start);
        setSelectedEndTime(null);
        return;
      }

      const isRangeValid = availableSlots.every(s => {
        const sStartMins = timeToMinutes(s.start, false);
        const sEndMins = timeToMinutes(s.end, true);
        if (sStartMins >= startMins && sEndMins <= endMins) {
          return s.available;
        }
        return true;
      });

      if (isRangeValid) {
        setSelectedEndTime(proposedEnd);
      } else {
        setSelectedStartTime(slot.start);
        setSelectedEndTime(null);
      }
    }
  };

  const getPricingDetails = () => {
    const p = selectedUnit?.pricing;
    if (!selectedUnit || !p) {
      return {
        base: 0,
        deposit: 0,
        advance: 0,
        total: 0,
        isValid: false,
        durationError: selectedUnit && !p ? 'Pricing is not configured for this unit.' : '',
      };
    }

    let calculatedBase = Number(p.base_price);
    let isValid = false;
    let durationError = '';

    if (bookingMode === 'FULL_DAY') {
      isValid = isFullDayAvailable;
    } else if (bookingMode === 'FIXED_SLOT') {
      isValid = selectedSlot !== null;
    } else if (bookingMode === 'HOURLY') {
      if (selectedStartTime && selectedEndTime) {
        const startIndex = availableSlots.findIndex(s => s.start === selectedStartTime);
        const endIndex = availableSlots.findIndex(s => s.end === selectedEndTime);

        if (startIndex !== -1 && endIndex !== -1) {
          const blocks = (endIndex - startIndex) + 1;
          calculatedBase = calculatedBase * blocks;

          const durationMins = timeToMinutes(selectedEndTime, true) - timeToMinutes(selectedStartTime, false);
          const minDur = selectedUnit.booking_policy?.minimum_duration_minutes;
          const maxDur = selectedUnit.booking_policy?.maximum_duration_minutes;

          if (minDur && durationMins < minDur) {
            durationError = `Minimum booking duration is ${minDur} minutes.`;
            isValid = false;
          } else if (maxDur && durationMins > maxDur) {
            durationError = `Maximum booking duration is ${maxDur} minutes.`;
            isValid = false;
          } else {
            isValid = true;
          }
        } else {
          calculatedBase = 0;
        }
      } else {
        calculatedBase = 0;
      }
    }

    const deposit = Number(p.security_deposit);
    const total = calculatedBase + deposit;
    const advance = total * (Number(p.advance_payment_percentage) / 100);

    return { base: calculatedBase, deposit, advance, total, isValid, durationError };
  };

  const pricingDetails = getPricingDetails();

  const handleCheckout = async () => {
    if (!isAuthenticated()) {
      navigate('/login');
      return;
    }

    setCheckoutAlert(null);

    if (!pricingDetails.isValid) {
      setCheckoutAlert({
        type: 'warning',
        title: 'Select a valid slot',
        message: 'Please choose an available date or time slot before continuing.',
      });
      return;
    }

    setBookingLoading(true);

    try {
      let startDatetime, endDatetime;
      
      if (bookingMode === 'FULL_DAY') {
        startDatetime = buildVenueIsoDatetime(selectedDate, fullDayUnitOpeningTime, venueTimeZone, false);
        endDatetime = buildVenueIsoDatetime(selectedDate, fullDayUnitClosingTime, venueTimeZone, true);
      } else if (bookingMode === 'HOURLY') {
        startDatetime = buildVenueIsoDatetime(selectedDate, selectedStartTime, venueTimeZone, false);
        endDatetime = buildVenueIsoDatetime(selectedDate, selectedEndTime, venueTimeZone, true);
      } else {
        startDatetime = buildVenueIsoDatetime(selectedDate, selectedSlot.start, venueTimeZone, false);
        endDatetime = buildVenueIsoDatetime(selectedDate, selectedSlot.end, venueTimeZone, true);
      }

      const holdResponse = await api.post('booking/create-hold/', {
        venue_unit: selectedUnit.id,
        start_datetime: startDatetime,
        end_datetime: endDatetime,
      });
      const bookingHoldId = holdResponse.data.booking_hold_id;

      const orderResponse = await api.post('booking/payment/create-order/', {
        booking_hold_id: bookingHoldId,
      });
      const orderData = orderResponse.data;

      const releaseAbandonedHold = () =>
        api.post('booking/release-hold/', { booking_hold_id: bookingHoldId }).catch(() => {});

      const isRazorpayLoaded = await loadRazorpay();
      if (!isRazorpayLoaded) {
        await releaseAbandonedHold();
        setCheckoutAlert({
          type: 'error',
          title: 'Payment Gateway Unavailable',
          message: 'Razorpay checkout failed to load. Check your internet connection and try again.',
        });
        setBookingLoading(false);
        return;
      }

      const options = {
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'BookMyVenue',
        description: `Advance Payment for ${selectedUnit.name}`,
        order_id: orderData.razorpay_order_id,
        handler: async function (response) {
          try {
            const verifyResponse = await api.post('booking/payment/verify/', {
              payment_id: orderData.payment_id,
              booking_hold_id: bookingHoldId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            
            setCheckoutAlert(null);
            setConfirmedBooking(verifyResponse.data);
            
            autoSeekRef.current = true;
            seekAttemptsRef.current = 0;
            setRefreshTrigger(prev => prev + 1);
            setSelectedSlot(null);
            setSelectedStartTime(null);
            setSelectedEndTime(null);
            
          } catch (verificationError) {
            console.error('Verification Error:', verificationError);
            setCheckoutAlert({
              type: 'error',
              title: 'Payment Verification Failed',
              message: 'We could not verify your payment automatically. Please contact support with your payment reference if money was deducted.',
            });
          } finally {
            setBookingLoading(false);
          }
        },
        modal: {
          ondismiss: async () => {
            await releaseAbandonedHold();
            setBookingLoading(false);
            setRefreshTrigger(prev => prev + 1);
          },
        },
        theme: {
          color: '#DB2777',
        },
      };

      const paymentObject = new window.Razorpay(options);
      
      paymentObject.on('payment.failed', async function (response) {
        await releaseAbandonedHold();
        setCheckoutAlert({
          type: 'error',
          title: 'Payment Failed',
          message: response.error?.description || 'Your payment did not go through. Please try again.',
        });
        autoSeekRef.current = true;
        seekAttemptsRef.current = 0;
        setBookingLoading(false);
        setRefreshTrigger(prev => prev + 1); 
      });
      
      paymentObject.open();

    } catch (error) {
      console.error('Checkout Error:', error);
      const data = error.response?.data;
      const errMsg =
        data?.detail ||
        data?.message ||
        (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
        'An error occurred during checkout. Please try again.';
      setCheckoutAlert({
        type: 'error',
        title: 'Unable to Proceed',
        message: errMsg,
      });
      setBookingLoading(false);
    }
  };

  const renderCalendarMonth = (offsetMonths) => {
    const todayStr = formatDateInTimeZone(new Date(), venueTimeZone);
    const [baseYear, baseMonth] = todayStr.split('-').map(Number);

    const targetMonth = new Date(baseYear, baseMonth - 1 + offsetMonths, 1);
    const month = targetMonth.getMonth();
    const year = targetMonth.getFullYear();
    const monthName = targetMonth.toLocaleString('en-US', { month: 'long' });

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const daysOfWeek = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

    return (
      <div key={monthName} className="mb-6">
        <h4 className="text-sm font-bold mb-3 text-center uppercase tracking-wider text-slate-900 dark:text-white">
          {monthName} {year}
        </h4>
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {daysOfWeek.map(day => (
            <div key={day} className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: firstDay }).map((_, i) => (
            <div key={`blank-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const dateNum = i + 1;
            const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dateNum).padStart(2, '0')}`;
            const isPast = dStr < todayStr;
            const isSelected = selectedDate === dStr;
            
            const status = dateStatuses[dStr];

            let buttonStyles = "aspect-square flex items-center justify-center rounded-lg text-sm font-semibold transition-all duration-300 border ";

            if (isPast) {
              buttonStyles += "opacity-30 cursor-not-allowed border-transparent text-slate-500 dark:text-slate-400";
            } else if (isSelected) {
              buttonStyles += "bg-pink-600 text-white shadow-md shadow-pink-600/30 ring-2 ring-pink-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 border-transparent";
            } else if (status === 'available') {
              buttonStyles += "border-green-500/50 bg-green-500/10 hover:bg-green-500/20 text-green-700 dark:text-green-400";
            } else if (status === 'booked' || status === 'blocked') {
              buttonStyles += "opacity-50 line-through cursor-not-allowed bg-slate-200 text-slate-400 dark:bg-slate-800 dark:text-slate-500 border-transparent";
            } else {
              buttonStyles += "border-transparent hover:border-pink-600 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800";
            }

            return (
              <button
                key={dStr}
                disabled={isPast || status === 'booked' || status === 'blocked'}
                onClick={() => {
                  autoSeekRef.current = false;
                  seekAttemptsRef.current = 0;
                  setCheckoutAlert(null);
                  setSelectedDate(dStr);
                }}
                className={buttonStyles}
              >
                {dateNum}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  if (loading) return <LoadingScreen message="Loading venue details..." />;

  if (fetchError || !venue) {
    return (
      <div className="min-h-screen font-['Inter',_sans-serif] transition-colors duration-300 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col">
        <Navbar />
        <main className="flex-grow flex items-center justify-center p-6">
          <div className="max-w-md w-full p-8 text-center rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900 dark:border-white/10">
            <AlertCircle size={40} className="mx-auto text-pink-600 mb-3" />
            <h2 className="text-xl font-bold mb-2">Unable to Load Venue</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              {fetchError || 'This venue could not be found.'}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/venue')}
                className="px-5 py-2.5 bg-pink-600 text-white rounded-xl font-semibold hover:bg-pink-500 transition-colors cursor-pointer"
              >
                Browse Venues
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 border border-slate-200 dark:border-white/10 rounded-xl font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Go Home
              </button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const amenityItems = venue.amenity_details?.length
    ? venue.amenity_details
    : (venue.amenities || []).map((name) => ({ name }));

  return (
    <div className="min-h-screen font-['Inter',_sans-serif] transition-colors duration-300 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
      `}</style>

      <Navbar />

      <main className="flex-grow max-w-7xl mx-auto w-full p-4 md:p-8 pt-8">
        
        {/* IMAGE GRID */}
        <section className="mb-10 rounded-2xl overflow-hidden shadow-2xl relative h-[400px] md:h-[500px] bg-slate-200 dark:bg-slate-800">
          {venue.images?.length >= 3 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 grid-rows-[230px_1fr] md:grid-rows-1 gap-3 md:gap-4 h-full">
              <div className="h-full min-h-0 overflow-hidden md:rounded-l-2xl">
                <img src={getMediaUrl(venue.images[0].image, noImage)} alt={venue.images[0].caption || `${venue.name} main`} className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300" />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-1 md:grid-rows-2 gap-3 md:gap-4 h-full min-h-0">
                <div className="h-full min-h-0 overflow-hidden md:rounded-tr-2xl">
                  <img src={getMediaUrl(venue.images[1].image, noImage)} alt={venue.images[1].caption || `${venue.name} photo 2`} className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300" />
                </div>
                <div className="relative h-full min-h-0 overflow-hidden md:rounded-br-2xl">
                  <img src={getMediaUrl(venue.images[2].image, noImage)} alt={venue.images[2].caption || `${venue.name} photo 3`} className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300" />
                  <button type="button" onClick={() => setShowGalleryModal(true)} className="absolute bottom-3 right-3 md:bottom-4 md:right-4 bg-slate-900/80 dark:bg-slate-950/80 backdrop-blur-sm px-3.5 py-2 rounded-lg text-xs md:text-sm font-medium text-white border border-white/10 hover:bg-slate-900 transition-colors cursor-pointer">
                    Show all photos ({venue.images.length})
                  </button>
                </div>
              </div>
            </div>
          ) : venue.images?.length > 0 ? (
            <Swiper modules={[Navigation, Pagination]} navigation pagination={{ clickable: true }} className="h-full">
              {venue.images.map(img => (
                <SwiperSlide key={img.id}>
                  <img src={getMediaUrl(img.image, noImage)} alt={img.caption || venue.name} className="w-full h-full object-cover" />
                </SwiperSlide>
              ))}
            </Swiper>
          ) : (
            <img src={noImage} alt={venue.name} className="w-full h-full object-cover" />
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          
          {/* --- LEFT COLUMN: VENUE DETAILS --- */}
          <div className="lg:col-span-8 space-y-12">
            
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <span className="px-3 py-1 rounded-full border border-slate-200 dark:border-white/10 text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                  PREMIUM VENUE
                </span>
                <div className="flex items-center gap-1 text-pink-600 text-sm font-bold">
                  <Star size={16} className="fill-pink-600" /> {venue.average_rating} ({venue.total_reviews} Reviews)
                </div>
              </div>
              
              <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight">
                {venue.name}
              </h1>
              
              <p className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <MapPin size={18} className="text-pink-600 shrink-0" /> 
                {[venue.address_line_1, venue.city, venue.district, venue.country, venue.postal_code].filter(Boolean).join(', ')}
              </p>
            </div>

            <section>
              <h2 className="text-2xl font-bold mb-6">Premium Amenities</h2>
              {amenityItems.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {amenityItems.map((item, idx) => (
                    <div key={item.id || idx} className="flex items-center gap-4 p-4 rounded-xl border transition-colors bg-white border-slate-200 dark:bg-slate-900 dark:border-white/10">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-pink-50 text-pink-600 dark:bg-pink-500/10 dark:text-pink-400">
                        <AmenityIcon amenity={item} size={20} />
                      </div>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{item.name}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">No amenities listed for this venue.</p>
              )}
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">About the Venue</h2>
              <div className="leading-relaxed space-y-4 text-[15px] text-slate-600 dark:text-slate-400">
                <p className="whitespace-pre-line">{venue.description}</p>
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-10">
              <div>
                <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
                  <Users className="text-pink-600" size={24} /> Capacity
                </h2>
                <div className="space-y-3">
                  {venue.units.map(unit => (
                    <div key={unit.id} className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 dark:text-slate-400">{unit.name}:</span>
                      <span className="font-bold">{unit.capacity} Guests</span>
                    </div>
                  ))}
                </div>
              </div>
              
              <div>
                <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
                  <AlertCircle className="text-pink-600" size={24} /> Venue Rules
                </h2>
                {venue.rules?.length > 0 ? (
                  <ul className="space-y-3">
                    {venue.rules.map(rule => (
                      <li key={rule.id} className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-400">
                        <div className="mt-1 w-1.5 h-1.5 rounded-full bg-pink-600 shrink-0"></div>
                        <span><strong className="text-slate-900 dark:text-white">{rule.title}</strong>: {rule.description}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No special venue rules listed.</p>
                )}
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-6">Location</h2>
              {venue.latitude != null && venue.longitude != null ? (
                <div className="h-80 w-full rounded-2xl overflow-hidden relative border border-slate-200 dark:border-white/10">
                  <iframe
                    title={`${venue.name} location map`}
                    width="100%"
                    height="100%"
                    className="absolute inset-0 dark:[filter:invert(90%)_hue-rotate(180deg)_brightness(80%)_contrast(120%)]"
                    loading="lazy"
                    allowFullScreen
                    src={`https://maps.google.com/maps?q=${venue.latitude},${venue.longitude}&z=15&output=embed`}
                  ></iframe>
                </div>
              ) : (
                <div className="p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-sm text-slate-500 dark:text-slate-400">
                  Map coordinates are not available for this venue. Address: {[venue.address_line_1, venue.city, venue.district, venue.country].filter(Boolean).join(', ')}
                </div>
              )}
            </section>

          </div>

          {/* --- RIGHT COLUMN: BOOKING WIDGET --- */}
          {venueActiveUnit.length > 0 ? (
            <div className="lg:col-span-4">
            <aside className="sticky top-24 p-6 rounded-3xl border shadow-2xl bg-white border-slate-200 dark:bg-slate-900 dark:border-white/10 transition-colors">
              
              <h3 className="text-2xl font-bold mb-6 text-center">Book Your Slot</h3>
              
              <div className="mb-6">
                <label className="block text-sm font-bold mb-2 uppercase tracking-wider text-slate-500 dark:text-slate-400">1. Select Unit</label>
                <select 
                  className="w-full border rounded-xl p-3 cursor-pointer outline-none focus:ring-2 focus:ring-pink-600 transition-colors bg-slate-50 border-slate-200 text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white"
                  value={selectedUnit?.id || ''}
                  onChange={(e) => {
                    autoSeekRef.current = true;
                    seekAttemptsRef.current = 0;
                    setCheckoutAlert(null);
                    setSelectedDate(formatDateInTimeZone(new Date(), venueTimeZone));
                    setSelectedUnit(venueActiveUnit.find(u => u.id === e.target.value));
                  }}
                >
                  {venueActiveUnit.map(unit => (
                    <option key={unit.id} value={unit.id}>{unit.name} (Max: {unit.capacity} pax)</option>
                  ))}
                </select>
              </div>

              {/* 2. Select Date (CALENDAR VIEW OR SCROLLER) */}
              <div className="mb-6">
                <label className="block text-sm font-bold mb-2 uppercase tracking-wider text-slate-500 dark:text-slate-400">2. Select Date</label>
                
                {bookingMode === 'FULL_DAY' ? (
                  /* --- 3-MONTH CALENDAR FOR FULL_DAY --- */
                  <>
                    <div className="flex justify-center gap-4 text-[11px] font-bold mb-4 p-2 rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 transition-colors">
                      <div className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-sm border border-green-500 bg-green-500/10"></span> Available
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-sm bg-pink-600"></span> Selected
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-sm bg-slate-200 dark:bg-slate-950 border dark:border-white/10"></span> Booked
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border max-h-[420px] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] bg-white border-slate-200 dark:bg-slate-950/50 dark:border-white/5 transition-colors">
                      {renderCalendarMonth(0)}
                      {renderCalendarMonth(1)}
                      {renderCalendarMonth(2)}
                    </div>
                  </>
                ) : (
                  /* --- ORIGINAL SCROLLER FOR HOURLY/FIXED_SLOT --- */
                  <div className="flex gap-3 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] snap-x">
                    {[...Array(14)].map((_, i) => {
                      const baseTodayStr = formatDateInTimeZone(new Date(), venueTimeZone);
                      const dStr = addDaysToDateStr(baseTodayStr, i);
                      const [y, m, dayVal] = dStr.split('-').map(Number);
                      const utcDate = new Date(Date.UTC(y, m - 1, dayVal));
                      const dayName = utcDate.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
                      const dateNum = dayVal;
                      
                      const isSelected = selectedDate === dStr;

                      return (
                        <button 
                          key={dStr} 
                          onClick={() => {
                            autoSeekRef.current = false;
                            seekAttemptsRef.current = 0;
                            setCheckoutAlert(null);
                            setSelectedDate(dStr);
                          }} 
                          className={`min-w-[70px] snap-center flex flex-col items-center justify-center p-3 rounded-2xl border transition-all ${
                            isSelected 
                              ? 'bg-pink-600 border-pink-600 text-white shadow-lg shadow-pink-500/30' 
                              : 'bg-white border-slate-200 hover:border-pink-600 dark:bg-slate-900 dark:border-white/10 dark:hover:border-pink-600'
                          }`}
                        >
                          <span className={`text-xs font-bold uppercase ${isSelected ? 'text-pink-200' : 'text-slate-500 dark:text-slate-400'}`}>{dayName}</span>
                          <span className="text-2xl font-black">{dateNum}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Slot Picker (HIDDEN ENTIRELY IF FULL DAY) */}
              {bookingMode !== 'FULL_DAY' && (
                <div className="mb-8 min-h-[120px]">
                  <label className="block text-sm font-bold mb-2 uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    3. Select Time {bookingMode ? `(${bookingMode.replace('_', ' ')})` : ''}
                  </label>
                  
                  {/* --- UNIFIED VISUAL LEGEND (For Hourly & Fixed Slot) --- */}
                  <div className="flex justify-center gap-4 text-xs font-semibold mb-4 p-2 rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-sm border border-green-500 bg-green-500/10"></span> Available
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-sm bg-pink-600"></span> Selected
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-sm bg-slate-200 dark:bg-slate-950 border dark:border-white/10"></span> Booked
                    </div>
                  </div>

                  {isCheckingSlots ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="animate-spin text-pink-600 w-8 h-8" />
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <p className="text-center text-sm py-4 text-slate-500 dark:text-slate-400">Venue is closed on this date.</p>
                  ) : (
                    <>
                      {/* --- HOURLY MODE: SEGMENTED BLOCKS UI --- */}
                      {bookingMode === 'HOURLY' && (
                        <div className="space-y-4">
                          <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1 px-1">
                             <span>{formatTime(availableSlots[0]?.start)}</span>
                             <span>{formatTime(availableSlots[availableSlots.length - 1]?.end)}</span>
                          </div>

                          <div className="flex h-14 w-full rounded-xl border border-slate-200 dark:border-white/10 transition-colors">
                            {availableSlots.map((slot, idx) => {
                              const slotStartMins = timeToMinutes(slot.start, false);
                              const slotEndMins = timeToMinutes(slot.end, true);
                              const isSelected =
                                selectedStartTime &&
                                selectedEndTime &&
                                slotStartMins >= timeToMinutes(selectedStartTime, false) &&
                                slotEndMins <= timeToMinutes(selectedEndTime, true);
                              const isStartPoint = selectedStartTime === slot.start && !selectedEndTime;

                              let bgClass = "bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800";
                              if (!slot.available) bgClass = "bg-slate-200 dark:bg-slate-800 cursor-not-allowed opacity-60";
                              if (isSelected) bgClass = "bg-pink-600 text-white";
                              if (isStartPoint) bgClass = "bg-pink-600/40 animate-pulse";

                              return (
                                <div 
                                  key={idx} 
                                  onClick={() => slot.available && handleBlockClick(slot)}
                                  className={`flex-1 border-r last:border-0 first:rounded-l-xl last:rounded-r-xl cursor-pointer transition-colors relative group ${bgClass} border-slate-100 dark:border-white/5`}
                                >
                                  {/* Hover Tooltip Popup */}
                                  <div className="absolute -top-12 left-1/2 transform -translate-x-1/2 bg-slate-900 text-white text-xs font-bold tracking-wide px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-all duration-200 whitespace-nowrap pointer-events-none z-50 shadow-xl border border-white/10">
                                    {formatTime(slot.start)} - {formatTime(slot.end)}
                                    <div className="absolute -bottom-1 left-1/2 transform -translate-x-1/2 w-2.5 h-2.5 bg-slate-900 rotate-45 border-r border-b border-white/10"></div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          
                          {/* --- DYNAMIC HOURLY SUMMARY CARD --- */}
                          {selectedStartTime && selectedEndTime && (
                             <div className="mt-4 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in slide-in-from-top-2 duration-300 bg-slate-50 border-slate-200 dark:bg-slate-800/50 dark:border-white/10">
                               <div>
                                 <p className="text-[10px] uppercase tracking-wider font-bold mb-1 text-slate-500 dark:text-slate-400">Selected Range</p>
                                 <p className="font-bold text-pink-600">
                                   {formatTime(selectedStartTime)} <span className="text-xs font-medium mx-1 text-slate-400">to</span> {formatTime(selectedEndTime)}
                                 </p>
                               </div>
                               
                               <div className="flex items-center gap-6">
                                 <div className="sm:text-right">
                                   <p className="text-[10px] uppercase tracking-wider font-bold mb-1 text-slate-500 dark:text-slate-400">Duration</p>
                                   <p className="font-bold">
                                     {calculateDuration(selectedStartTime, selectedEndTime)}
                                   </p>
                                 </div>
                                 <button 
                                   onClick={() => { setSelectedStartTime(null); setSelectedEndTime(null); }}
                                   className="text-xs font-bold text-red-500 hover:text-red-600 hover:underline transition bg-red-500/10 px-3 py-2 rounded-lg"
                                 >
                                   Reset
                                 </button>
                               </div>
                             </div>
                          )}
                        </div>
                      )}

                      {/* --- FIXED SLOT MODE: GRID BUTTONS UI --- */}
                      {bookingMode === 'FIXED_SLOT' && (
                        <div className="grid grid-cols-2 gap-3">
                          {availableSlots.map((slot, idx) => {
                            const isSelected = selectedSlot?.start === slot.start;
                            return (
                              <button 
                                key={idx} 
                                disabled={!slot.available}
                                onClick={() => {
                                  setCheckoutAlert(null);
                                  setSelectedSlot(slot);
                                }}
                                className={`flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                                  !slot.available 
                                    ? 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-slate-800 dark:border-white/10 dark:text-slate-400 opacity-60 cursor-not-allowed' 
                                    : isSelected
                                      ? 'bg-pink-600 border-pink-600 text-white shadow-md shadow-pink-600/20 scale-[0.98]'
                                      : 'bg-green-50 border-green-500/50 text-green-700 hover:border-green-500 hover:scale-[1.02] dark:bg-green-500/10 dark:text-green-400'
                                }`}
                              >
                                <span className={`text-sm font-bold ${!slot.available && 'line-through'}`}>
                                  {formatTime(slot.start)}
                                </span>
                                <span className="text-[11px] opacity-80 font-medium">
                                  to {formatTime(slot.end)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Dynamic Price Breakdown */}
              {pricingDetails.durationError && (
                <div className="p-3 rounded-xl mb-4 text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
                  {pricingDetails.durationError}
                </div>
              )}

              {selectedUnit?.pricing && pricingDetails.base > 0 && (
                <div className="p-4 rounded-2xl mb-6 space-y-2 text-sm border animate-in fade-in duration-300 bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-white/10 transition-colors">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      {bookingMode === 'HOURLY' ? 'Calculated Rate' : 'Base Price'}
                    </span>
                    <span className="font-semibold">₹{pricingDetails.base.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Security Deposit</span>
                    <span className="font-semibold">₹{pricingDetails.deposit.toLocaleString('en-IN')}</span>
                  </div>
                  <hr className="my-2 border-slate-200 dark:border-white/10" />
                  <div className="flex justify-between text-pink-600 font-black text-lg">
                    <span>Advance ({selectedUnit.pricing.advance_payment_percentage}%)</span>
                    <span>₹{pricingDetails.advance.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              )}

              {/* Checkout Status Alert */}
              {checkoutAlert && (
                <div
                  role="alert"
                  className={`mb-4 flex items-start gap-3 rounded-2xl border p-3.5 text-xs ${
                    checkoutAlert.type === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                  }`}
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <div className="flex-1 space-y-0.5">
                    {checkoutAlert.title && <p className="font-bold">{checkoutAlert.title}</p>}
                    <p className="leading-relaxed opacity-90">{checkoutAlert.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCheckoutAlert(null)}
                    aria-label="Dismiss alert"
                    className="rounded-lg p-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Checkout Button */}
              <button 
                onClick={handleCheckout}
                disabled={bookingLoading || isCheckingSlots || !pricingDetails.isValid}
                className="w-full flex justify-center items-center py-4 cursor-pointer bg-pink-600 hover:bg-pink-500 text-white rounded-2xl font-black text-lg shadow-lg shadow-pink-600/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {bookingLoading ? (
                  <><Loader2 className="animate-spin mr-2" size={20} /> Processing...</>
                ) : (
                  <>Proceed to Payment <ChevronRight className="inline ml-1" size={20} /></>
                )}
              </button>
            </aside>
          </div>
          ) : (
            <div className="lg:col-span-4">
              <aside className="sticky top-24 p-8 rounded-3xl border shadow-xl transition-all duration-300 bg-gradient-to-br from-white via-slate-50 to-white border-slate-200 text-slate-700 dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 dark:border-white/10 dark:text-slate-200">
                <div className="flex flex-col items-center text-center space-y-4">
                  <h3 className="text-2xl font-bold leading-snug">
                    Bookings are temporarily closed
                  </h3>
                  <p className="text-sm sm:text-base font-medium max-w-md">
                    Our booking system is taking a short break. Don’t worry we’ll be back
                    soon to help you plan your perfect event!
                  </p>
                </div>
              </aside>
            </div>
          )}
        </div>
      </main>

      {/* COMMON FOOTER IMPORTED HERE */}
      <Footer />

      {showGalleryModal && (
        <div className="fixed inset-0 z-[150] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4">
          <button
            type="button"
            onClick={() => setShowGalleryModal(false)}
            className="absolute top-6 right-6 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer z-10"
            aria-label="Close gallery"
          >
            <X size={24} />
          </button>
          <div className="w-full max-w-4xl h-[70vh]">
            <Swiper modules={[Navigation, Pagination]} navigation pagination={{ clickable: true }} className="h-full rounded-2xl overflow-hidden">
              {venue.images.map(img => (
                <SwiperSlide key={img.id}>
                  <img src={getMediaUrl(img.image, noImage)} alt={img.caption || venue.name} className="w-full h-full object-contain bg-black" />
                </SwiperSlide>
              ))}
            </Swiper>
          </div>
        </div>
      )}

      <BookingSuccessModal
        booking={confirmedBooking}
        venueName={venue.name}
        timeZone={venueTimeZone}
        onClose={() => setConfirmedBooking(null)}
        onViewBooking={() => {
          const bookingId = confirmedBooking?.id;
          setConfirmedBooking(null);
          navigate(bookingId ? `/my-bookings/${bookingId}` : '/my-bookings');
        }}
        onViewAllBookings={() => {
          setConfirmedBooking(null);
          navigate('/my-bookings');
        }}
      />

    </div>
  );
};

export default VenueDetail;