import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  MapPin, Calendar, Clock, 
  CreditCard, AlertCircle, CheckCircle2, 
  XCircle, Loader2, FileText 
} from 'lucide-react';
import api from '../../../services/api';
import Navbar from '../../../components/navbar/Navbar';
import { getMediaUrl } from '../../../utils/media';

const BookingDetail = () => {
  const { id } = useParams(); 
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(null);
  const [fetchError, setFetchError] = useState('');
  const [actionFeedback, setActionFeedback] = useState({ type: '', text: '' });
  
  // --- Modal States ---
  const [isCancelling, setIsCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    const fetchBookingDetails = async () => {
      try {
        const response = await api.get(`booking/my-bookings/${id}/`);
        setBooking(response.data);
      } catch (error) {
        if (error.response && error.response.status === 404) {
          navigate('/my-bookings');
        } else {
          setFetchError('Failed to load booking details. Please try again.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchBookingDetails();
  }, [id, navigate]);

  const handleCancelBooking = async () => {
    if (!cancelReason.trim()) return;

    setIsCancelling(true);
    setActionFeedback({ type: '', text: '' });
    try {
      const response = await api.post(`booking/my-bookings/${id}/cancel/`, {
        cancellation_reason: cancelReason
      });

      setActionFeedback({
        type: 'success',
        text: response.data.message || 'Booking cancelled successfully.',
      });
      setShowCancelModal(false);
      setCancelReason('');
      setBooking(prev => ({ ...prev, status: response.data.status || 'CANCELLED' }));
    } catch (error) {
      setActionFeedback({
        type: 'error',
        text: error.response?.data?.detail || error.response?.data?.message || 'Failed to cancel booking. Please contact support.',
      });
      setShowCancelModal(false);
    } finally {
      setIsCancelling(false);
    }
  };

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'CONFIRMED':
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-green-50 text-green-600 border-green-200 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/20 transition-colors">
            <CheckCircle2 size={16} /> Confirmed
          </div>
        );
      case 'COMPLETED':
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20 transition-colors">
            <CheckCircle2 size={16} /> Completed
          </div>
        );
      case 'PENDING_PAYMENT':
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-yellow-50 text-yellow-600 border-yellow-200 dark:bg-yellow-500/10 dark:text-yellow-400 dark:border-yellow-500/20 transition-colors">
            <AlertCircle size={16} /> Payment Pending
          </div>
        );
      case 'REFUNDED':
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20 transition-colors">
            <CheckCircle2 size={16} /> Refunded
          </div>
        );
      case 'CANCELLED':
      case 'FAILED':
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-red-50 text-red-600 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20 transition-colors">
            <XCircle size={16} /> {status === 'FAILED' ? 'Failed' : 'Cancelled'}
          </div>
        );
      default:
        return (
          <div className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm border bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-white/10">
            {status}
          </div>
        );
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center font-['Inter',_sans-serif] bg-slate-50 dark:bg-slate-950 transition-colors duration-300">
        <Loader2 className="animate-spin text-pink-600" size={48} />
      </div>
    );
  }

  if (fetchError || !booking) {
    return (
      <div className="min-h-screen font-['Inter',_sans-serif] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
        <Navbar />
        <div className="max-w-xl mx-auto p-6 mt-16 text-center rounded-3xl border bg-white border-slate-200 dark:bg-slate-900 dark:border-white/10">
          <AlertCircle size={40} className="mx-auto text-red-500 mb-3" />
          <h2 className="text-xl font-bold mb-2">Unable to Load Booking</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-6">{fetchError || 'Booking not found.'}</p>
          <button
            onClick={() => navigate('/my-bookings')}
            className="px-6 py-2.5 bg-pink-600 text-white rounded-xl font-semibold hover:opacity-90"
          >
            Back to My Bookings
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-['Inter',_sans-serif] transition-colors duration-300 pb-20 relative bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
      
      {/* BRAND NAVBAR WITH THEME TOGGLE */}
      <Navbar />

      <main className="max-w-5xl mx-auto p-4 md:p-8 mt-4">
        {actionFeedback.text && (
          <div className={`mb-6 p-4 rounded-2xl border text-sm font-medium ${
            actionFeedback.type === 'success'
              ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/20'
              : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20'
          }`}>
            {actionFeedback.text}
          </div>
        )}
        
        {/* HEADER SECTION */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h2 className="text-3xl font-bold mb-2">#{booking.booking_number}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Placed on {new Date(booking.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
          {renderStatusBadge(booking.status)}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* LEFT COLUMN: Venue & Schedule Info */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Venue Card */}
            <div className="rounded-3xl border overflow-hidden bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-colors duration-300">
              <div className="h-48 overflow-hidden bg-slate-200 dark:bg-slate-800">
                {booking.cover_image && (
                  <img 
                    src={getMediaUrl(booking.cover_image)} 
                    alt={booking.venue.name} 
                    className="w-full h-full object-cover" 
                  />
                )}
              </div>
              <div className="p-6">
                <h3 className="text-2xl font-bold mb-2">{booking.venue.name}</h3>
                <div className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-400">
                  <MapPin size={18} className="shrink-0 mt-0.5 text-pink-600" />
                  <p>{booking.venue.address_line_1}, {booking.venue.city}</p>
                </div>
              </div>
            </div>

            {/* Schedule Details */}
            <div className="p-6 rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-colors duration-300">
              <h4 className="font-bold text-lg mb-6 border-b pb-4 border-slate-200 dark:border-white/10">Booked Units & Schedule</h4>
              
              <div className="space-y-6">
                {booking.booking_units.map((unit, idx) => (
                  <div key={unit.id || idx} className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-slate-100 dark:border-white/5 last:border-0 last:pb-0">
                    <div className="sm:col-span-2">
                      <p className="text-sm font-bold uppercase tracking-wider text-pink-600">{unit.venue_unit_name || unit.venue_unit?.name || 'Venue Unit'}</p>
                    </div>

                    <div className="flex gap-4 items-center">
                      <div className="w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-300 bg-slate-100 dark:bg-slate-800">
                        <Calendar size={20} className="text-pink-600" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">Date</p>
                        <p className="font-semibold">{booking.booking_date}</p>
                      </div>
                    </div>

                    <div className="flex gap-4 items-center">
                      <div className="w-12 h-12 rounded-full flex items-center justify-center transition-colors duration-300 bg-slate-100 dark:bg-slate-800">
                        <Clock size={20} className="text-pink-600" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">Time Slot</p>
                        <p className="font-semibold">
                          {unit.start_datetime && unit.end_datetime
                            ? `${new Date(unit.start_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${new Date(unit.end_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                            : unit.start_datetime
                              ? new Date(unit.start_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : 'As per policy'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Special Request */}
            {booking.special_request && (
              <div className="p-6 rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-colors duration-300">
                <h4 className="font-bold text-lg mb-3 flex items-center gap-2">
                  <FileText size={20} className="text-pink-600" /> Special Request
                </h4>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {booking.special_request}
                </p>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Payment & Actions */}
          <div className="space-y-6">
            
            {/* Payment Summary */}
            <div className="p-6 rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-colors duration-300">
              <h4 className="font-bold text-lg mb-6 flex items-center gap-2">
                <CreditCard size={20} className="text-pink-600" /> Payment Summary
              </h4>

              <div className="flex justify-between items-center mb-6">
                <span className="font-bold text-lg">Total Amount</span>
                <span className="font-bold text-xl text-pink-600">₹{Number(booking.total_amount).toLocaleString('en-IN')}</span>
              </div>

              <div className="p-4 rounded-xl space-y-3 transition-colors duration-300 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500 dark:text-slate-400">Advance Paid</span>
                  <span className="font-bold text-green-600 dark:text-green-500">₹{Number(booking.advance_amount).toLocaleString('en-IN')}</span>
                </div>
                <hr className="my-2 border-slate-200 dark:border-white/10" />
                <div className="flex justify-between text-sm font-bold">
                  <span>Balance Due at Venue</span>
                  <span>₹{Number(booking.remaining_amount).toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3">
              {['CONFIRMED', 'PENDING_PAYMENT'].includes(booking.status) && (
                <button 
                  onClick={() => setShowCancelModal(true)}
                  className="w-full py-4 rounded-xl font-bold border transition-colors bg-white border-slate-200 text-slate-600 hover:border-red-500 hover:text-red-600 hover:bg-red-50 dark:bg-transparent dark:border-white/10 dark:text-slate-400 dark:hover:border-red-500 dark:hover:text-red-500 dark:hover:bg-red-500/10"
                >
                  Cancel Booking
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* --- CANCELLATION MODAL OVERLAY --- */}
      {showCancelModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-lg p-6 md:p-8 rounded-3xl shadow-2xl transition-transform bg-white border-slate-200 dark:bg-slate-900 dark:border-white/10">
            
            <h3 className="text-xl font-bold mb-2 flex items-center gap-2 text-red-600 dark:text-red-500">
              <AlertCircle size={22} /> Cancel Booking
            </h3>
            
            <p className="text-sm mb-6 text-slate-600 dark:text-slate-400">
              Please let us know why you are cancelling this booking. This action cannot be undone.
            </p>

            <textarea 
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g., Event date changed, Found another venue..."
              className="w-full p-4 rounded-xl border outline-none min-h-[120px] resize-none mb-6 transition-colors bg-slate-50 border-slate-200 text-slate-900 focus:border-red-500 focus:ring-1 focus:ring-red-500 dark:bg-slate-800 dark:border-white/10 dark:text-white dark:focus:border-red-500 dark:focus:ring-red-500 placeholder:text-slate-400"
            ></textarea>

            <div className="flex gap-4 justify-end">
              <button 
                onClick={() => {
                  setShowCancelModal(false);
                  setCancelReason('');
                }}
                disabled={isCancelling}
                className="px-5 py-2.5 rounded-xl font-bold transition-colors bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                Go Back
              </button>
              
              <button 
                onClick={handleCancelBooking}
                disabled={isCancelling || !cancelReason.trim()}
                className="px-5 py-2.5 rounded-xl font-bold bg-red-600 text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isCancelling && <Loader2 className="animate-spin" size={16} />}
                {isCancelling ? 'Processing...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default BookingDetail;