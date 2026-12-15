import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  CalendarDays, CheckCircle, XCircle, Clock, User, IndianRupee, MapPin, 
  Eye, X, Phone, Mail, Search, CalendarRange, 
  CreditCard, History, MessageSquare, Settings
} from 'lucide-react';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/media';
import { SectionLoader } from '../../components/common/LoadingScreen';

const BookingManagement = () => {
  const [searchParams] = useSearchParams();
  const venueFilter = searchParams.get('venue');
  const statusQueryParam = searchParams.get('status');

  // Main Table & Filter States
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(() => statusQueryParam || 'ALL');
  
  // Advanced Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isUpdating, setIsUpdating] = useState(null);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [updateStatusValue, setUpdateStatusValue] = useState('');

  const tabs = [
    { id: 'ALL', label: 'All Bookings' },
    { id: 'CONFIRMED', label: 'Confirmed' },
    { id: 'PENDING_PAYMENT', label: 'Pending Payment' },
    { id: 'COMPLETED', label: 'Completed' },
    { id: 'CANCELLED', label: 'Cancelled' },
    { id: 'REFUNDED', label: 'Refunded' },
  ];

  const requestBookings = useCallback(async ({ search = '', start = '', end = '' } = {}) => {
    let endpoint = 'booking/owner/bookings/';
    const params = new URLSearchParams();

    if (venueFilter) params.append('venue', venueFilter);
    if (search) params.append('search', search);
    if (start) params.append('start_date', start);
    if (end) params.append('end_date', end);

    if (params.toString()) {
      endpoint += `?${params.toString()}`;
    }

    const response = await api.get(endpoint);
    return response.data;
  }, [venueFilter]);

  const fetchBookings = useCallback(async (overrides = {}) => {
    const queryVal = overrides.search !== undefined ? overrides.search : searchQuery;
    const startVal = overrides.start !== undefined ? overrides.start : startDate;
    const endVal = overrides.end !== undefined ? overrides.end : endDate;

    try {
      setIsLoading(true);
      const data = await requestBookings({ search: queryVal, start: startVal, end: endVal });
      setBookings(data);
    } catch {
      toast.error("Failed to load bookings.");
    } finally {
      setIsLoading(false);
    }
  }, [requestBookings, searchQuery, startDate, endDate]);

  useEffect(() => {
    let active = true;
    const initBookings = async () => {
      try {
        const data = await requestBookings();
        if (active) setBookings(data);
      } catch {
        if (active) toast.error("Failed to load bookings.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    initBookings();
    return () => {
      active = false;
    };
  }, [requestBookings]);

  const handleApplyFilters = (e) => {
    e.preventDefault();
    fetchBookings();
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
    fetchBookings({ search: '', start: '', end: '' });
  };

  // Improved Universal Status Updater
  const handleUpdateStatus = async (bookingId, newStatus) => {
    if (!window.confirm(`Are you sure you want to change the status to ${newStatus}?`)) return;

    setIsUpdating(bookingId);
    try {
      await api.patch(`booking/owner/bookings/${bookingId}/status/`, { status: newStatus });
      toast.success(`Booking status updated to ${newStatus}!`);
      
      // Update the main table state
      setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: newStatus } : b));
      
      // If modal is open, refetch to instantly update the Status History Timeline
      if (selectedBooking && selectedBooking.id === bookingId) {
        handleViewDetails(bookingId); 
      }
    } catch (err) {
      const data = err.response?.data;
      const msg =
        data?.detail ||
        (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
        "Failed to update booking status.";
      toast.error(msg);
    } finally {
      setIsUpdating(null);
    }
  };

  const handleViewDetails = async (bookingId) => {
    setIsModalOpen(true);
    setIsDetailsLoading(true);
    setSelectedBooking(null);
    
    try {
      const response = await api.get(`booking/owner/bookings/${bookingId}/`);
      setSelectedBooking(response.data);
      setUpdateStatusValue(response.data.status); // Pre-fill the dropdown with current status
    } catch {
      toast.error("Failed to load booking details.");
      setIsModalOpen(false);
    } finally {
      setIsDetailsLoading(false);
    }
  };

  // --- Helpers ---
  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const formatEndRange = (startString, endString) => {
    if (!endString) return 'N/A';
    const endDateObj = new Date(endString);
    if (startString) {
      const startDateObj = new Date(startString);
      if (startDateObj.toDateString() === endDateObj.toDateString()) {
        return endDateObj.toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        });
      }
    }
    return formatDate(endString);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'CONFIRMED': return <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-green-700 bg-green-100 rounded-full"><CheckCircle size={14}/> Confirmed</span>;
      case 'COMPLETED': return <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-blue-700 bg-blue-100 rounded-full"><CheckCircle size={14}/> Completed</span>;
      case 'PENDING_PAYMENT': return <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-orange-700 bg-orange-100 rounded-full"><Clock size={14}/> Pending Payment</span>;
      case 'REFUNDED': return <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-purple-700 bg-purple-100 rounded-full"><CheckCircle size={14}/> Refunded</span>;
      case 'CANCELLED':
      case 'FAILED': return <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-red-700 bg-red-100 rounded-full"><XCircle size={14}/> {status}</span>;
      default: return <span className="inline-flex items-center px-2.5 py-1 text-xs font-bold text-gray-700 bg-gray-100 rounded-full">{status}</span>;
    }
  };

  const filteredBookings = bookings.filter(booking => {
    if (statusFilter === 'ALL') return true;
    return booking.status === statusFilter;
  });

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12 relative">
      <ToastContainer position="top-right" autoClose={3000} />

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Booking Management</h1>
        <p className="text-sm text-gray-500">Review, filter, and manage customer reservation requests.</p>
      </div>

      {/* Advanced Filter Bar */}
      <div className="p-4 bg-white border rounded-xl shadow-sm">
        <form onSubmit={handleApplyFilters} className="flex flex-col md:flex-row items-end gap-4">
          <div className="flex-1 w-full space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Search Customer or ID</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input 
                type="text" 
                placeholder="e.g., Muhammed Salih, BMV2026..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>
          </div>
          
          <div className="w-full md:w-auto space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">From Date</label>
            <div className="relative">
              <CalendarRange className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full pl-9 pr-4 py-2.5 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 font-medium" />
            </div>
          </div>

          <div className="w-full md:w-auto space-y-1">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">To Date</label>
            <div className="relative">
              <CalendarRange className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full pl-9 pr-4 py-2.5 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 font-medium" />
            </div>
          </div>

          <div className="flex gap-2 w-full md:w-auto">
            <button type="submit" className="flex-1 md:flex-none px-6 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-sm">Filter</button>
            {(searchQuery || startDate || endDate) && (
              <button type="button" onClick={handleClearFilters} className="px-4 py-2.5 text-sm font-bold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">Clear</button>
            )}
          </div>
        </form>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-1 bg-gray-200/50 p-1.5 rounded-xl w-max max-w-full">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setStatusFilter(tab.id)}
            className={`px-5 py-2 text-sm font-bold rounded-lg transition-colors ${
              statusFilter === tab.id ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Table */}
      <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <SectionLoader variant="owner" message="Loading bookings..." className="py-16" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
                  <th className="p-4 font-bold">Customer & ID</th>
                  <th className="p-4 font-bold">Venue / Space</th>
                  <th className="p-4 font-bold">Date & Time</th>
                  <th className="p-4 font-bold">Amount</th>
                  <th className="p-4 font-bold">Status</th>
                  <th className="p-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-12 text-center text-gray-500">
                      <CalendarDays size={48} className="mx-auto mb-4 text-gray-300" />
                      <p className="text-lg font-medium text-gray-700">No {statusFilter !== 'ALL' ? statusFilter.toLowerCase() : ''} bookings found.</p>
                      <p className="text-sm">Try adjusting your filters or date range.</p>
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map(booking => {
                    const primaryUnit = booking.booking_units?.[0]; // Get first booked unit
                    return (
                      <tr key={booking.id} className="hover:bg-blue-50/30 transition-colors">
                        <td className="p-4">
                          <div className="flex items-start gap-3">
                            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-full shrink-0"><User size={18} /></div>
                            <div>
                              <p className="text-sm font-bold text-gray-900">{booking.customer_name}</p>
                              <p className="text-xs text-gray-500 font-medium mt-0.5">{booking.booking_number}</p>
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="text-sm">
                            <p className="font-bold text-gray-900 flex items-center gap-1"><MapPin size={14} className="text-blue-500" /> {booking.venue?.name}</p>
                            <p className="text-gray-500 ml-4 mt-0.5 font-medium">{primaryUnit?.venue_unit_name}</p>
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="text-sm text-gray-600 space-y-1">
                            <p><span className="font-bold text-gray-900">In:</span> {formatDate(primaryUnit?.start_datetime)}</p>
                            <p><span className="font-bold text-gray-900">Out:</span> {formatDate(primaryUnit?.end_datetime)}</p>
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="text-sm">
                            <p className="font-bold text-gray-900 flex items-center gap-1"><IndianRupee size={14} /> {booking.total_amount}</p>
                            <p className="text-xs text-orange-600 font-bold mt-0.5 bg-orange-50 inline-block px-2 py-0.5 rounded">Due: ₹{booking.remaining_amount}</p>
                          </div>
                        </td>
                        <td className="p-4">{getStatusBadge(booking.status)}</td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Quick Actions for Pending */}
                            {booking.status === 'PENDING_PAYMENT' && (
                              <>
                                <button onClick={() => handleUpdateStatus(booking.id, 'CONFIRMED')} disabled={isUpdating === booking.id} className="p-2 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg transition-colors disabled:opacity-50" title="Confirm"><CheckCircle size={18} /></button>
                                <button onClick={() => handleUpdateStatus(booking.id, 'CANCELLED')} disabled={isUpdating === booking.id} className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors disabled:opacity-50" title="Cancel"><XCircle size={18} /></button>
                              </>
                            )}
                            {booking.status === 'CONFIRMED' && (
                              <>
                                <button onClick={() => handleUpdateStatus(booking.id, 'COMPLETED')} disabled={isUpdating === booking.id} className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors disabled:opacity-50" title="Mark Completed"><CheckCircle size={18} /></button>
                                <button onClick={() => handleUpdateStatus(booking.id, 'CANCELLED')} disabled={isUpdating === booking.id} className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors disabled:opacity-50" title="Cancel"><XCircle size={18} /></button>
                              </>
                            )}
                            <button onClick={() => handleViewDetails(booking.id)} className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors font-medium flex items-center gap-2" title="View Details">
                              <Eye size={18} /> <span className="text-xs hidden md:inline">Manage</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* --- PREMIUM SLIDE-OVER MODAL --- */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end bg-black/60 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-lg bg-gray-50 h-full shadow-2xl flex flex-col animate-in slide-in-from-right overflow-y-auto">
            
            {/* Image Header */}
            {selectedBooking?.venue?.cover_image ? (
              <div className="h-48 w-full relative shrink-0">
                <img src={getMediaUrl(selectedBooking.venue.cover_image)} alt="Venue Cover" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"></div>
                <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 p-2 bg-black/30 hover:bg-black/50 text-white rounded-full backdrop-blur-md transition-colors"><X size={20} /></button>
                <div className="absolute bottom-4 left-5 text-white">
                  <span className="bg-blue-600 text-xs font-bold px-3 py-1 rounded-md mb-2 inline-block shadow-sm tracking-wide">{selectedBooking.booking_number}</span>
                  <h2 className="text-2xl font-bold tracking-tight">{selectedBooking.venue.name}</h2>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between p-6 border-b bg-white shrink-0">
                <h2 className="text-xl font-bold text-gray-900">{selectedBooking?.booking_number}</h2>
                <button onClick={() => setIsModalOpen(false)} className="p-2 text-gray-500 hover:bg-gray-200 rounded-full transition-colors"><X size={20} /></button>
              </div>
            )}

            <div className="p-6 flex-1 space-y-6">
              {isDetailsLoading ? (
                <div className="flex justify-center py-12"><div className="w-8 h-8 border-b-2 border-blue-600 rounded-full animate-spin"></div></div>
              ) : selectedBooking ? (
                <>
                  <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                    <span className="text-sm font-bold text-gray-500">Booked on: {formatDate(selectedBooking.created_at)}</span>
                    {getStatusBadge(selectedBooking.status)}
                  </div>

                  {/* Universal Status Manager Box */}
                  <div className="p-5 bg-white border border-blue-100 rounded-xl shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                    <h3 className="font-bold text-gray-900 flex items-center gap-2 mb-4">
                      <Settings size={18} className="text-blue-600"/> Manage Booking Status
                    </h3>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <select 
                        value={updateStatusValue} 
                        onChange={(e) => setUpdateStatusValue(e.target.value)}
                        className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 font-bold text-gray-700 w-full"
                      >
                        <option value="CONFIRMED">Confirmed (Approved)</option>
                        <option value="COMPLETED">Completed (Event Finished)</option>
                        <option value="CANCELLED">Cancelled (By Customer/Owner)</option>
                      </select>
                      <button 
                        onClick={() => handleUpdateStatus(selectedBooking.id, updateStatusValue)}
                        disabled={isUpdating === selectedBooking.id || updateStatusValue === selectedBooking.status}
                        className="w-full sm:w-auto px-6 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                      >
                        {isUpdating === selectedBooking.id ? 'Updating...' : 'Update Status'}
                      </button>
                    </div>
                  </div>

                  {/* Customer Info Box */}
                  <div className="p-5 bg-white border border-gray-200 rounded-xl shadow-sm">
                    <h3 className="font-bold text-gray-900 flex items-center gap-2 mb-4"><User size={18} className="text-gray-400"/> Customer Details</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-gray-600">
                      <div>
                        <p className="font-bold text-gray-900 mb-1">{selectedBooking.customer_name}</p>
                        <p className="flex items-center gap-2 mt-1.5"><Phone size={14} className="text-gray-400"/> {selectedBooking.customer_phone}</p>
                        <p className="flex items-center gap-2 mt-1.5"><Mail size={14} className="text-gray-400"/> {selectedBooking.customer_email}</p>
                      </div>
                      {selectedBooking.special_request && (
                        <div>
                          <p className="font-bold text-gray-900 mb-1 flex items-center gap-1"><MessageSquare size={14}/> Note</p>
                          <p className="italic text-gray-600 bg-yellow-50 border border-yellow-100 p-3 rounded-lg">{selectedBooking.special_request}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Venue & Time Box */}
                  <div className="p-5 bg-white border border-gray-200 rounded-xl shadow-sm">
                    <h3 className="font-bold text-gray-900 flex items-center gap-2 mb-4"><MapPin size={18} className="text-gray-400"/> Scheduled Spaces</h3>
                    <div className="space-y-4">
                      {selectedBooking.booking_units.map((unit, idx) => (
                        <div key={idx} className="flex justify-between items-center pb-4 border-b last:border-0 last:pb-0">
                          <div>
                            <p className="font-bold text-gray-900 text-base">{unit.venue_unit_name}</p>
                            <p className="text-xs font-medium text-gray-500 bg-gray-100 inline-block px-2 py-1 rounded mt-1">{unit.duration_minutes} minutes</p>
                          </div>
                          <div className="text-right text-sm">
                            <p className="text-gray-900 font-bold">{formatDate(unit.start_datetime)}</p>
                            <p className="text-gray-500 font-medium mt-0.5">to {formatEndRange(unit.start_datetime, unit.end_datetime)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Financial Breakdown */}
                  <div className="p-5 bg-white border border-gray-200 rounded-xl shadow-sm space-y-4">
                    <h3 className="font-bold text-gray-900 flex items-center gap-2"><CreditCard size={18} className="text-gray-400"/> Financial Summary</h3>
                    
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between text-gray-600 font-medium"><span>Total Amount</span><span>₹{selectedBooking.total_amount}</span></div>
                      <div className="flex justify-between text-green-600 font-bold"><span>Advance Paid</span><span>₹{selectedBooking.advance_amount}</span></div>
                      <div className="flex justify-between text-gray-900 font-black pt-3 border-t border-gray-200 mt-2 text-base">
                        <span>Balance Due</span>
                        <span className="text-orange-600 bg-orange-50 px-2 py-1 rounded">₹{selectedBooking.remaining_amount}</span>
                      </div>
                    </div>

                    {/* Payment History Sub-section */}
                    {selectedBooking.payments?.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-gray-200">
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Transaction History</p>
                        {selectedBooking.payments.map(payment => (
                          <div key={payment.id} className="flex justify-between items-center text-xs bg-gray-50 border border-gray-100 p-3 rounded-lg mb-2">
                            <div>
                              <p className="font-bold text-gray-900 mb-0.5">{payment.razorpay_payment_id || payment.razorpay_order_id}</p>
                              <p className="text-gray-500 font-medium">
                                {payment.status} {payment.paid_at ? `• ${formatDate(payment.paid_at)}` : ''}
                              </p>
                            </div>
                            <span className={`font-black text-sm ${payment.status === 'SUCCESS' ? 'text-green-600' : 'text-gray-700'}`}>₹{payment.amount}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Status Timeline */}
                  {selectedBooking.status_history?.length > 0 && (
                    <div className="p-5 bg-white border border-gray-200 rounded-xl shadow-sm">
                      <h3 className="font-bold text-gray-900 flex items-center gap-2 mb-6"><History size={18} className="text-gray-400"/> Status History</h3>
                      <div className="space-y-6 relative before:absolute before:inset-0 before:ml-2 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-gray-200 before:via-gray-200 before:to-transparent">
                        {selectedBooking.status_history.map((history) => (
                          <div key={history.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                            <div className="flex items-center justify-center w-4 h-4 rounded-full border-[3px] border-white bg-blue-500 shadow-sm shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10"></div>
                            <div className="w-[calc(100%-2.5rem)] md:w-[calc(50%-1.5rem)] bg-white p-3.5 rounded-lg border border-gray-200 shadow-sm">
                              <div className="flex items-center justify-between space-x-2 mb-1.5">
                                <span className="font-bold text-gray-900 text-xs tracking-wide uppercase">{history.new_status}</span>
                                <time className="text-[10px] font-bold text-gray-400">{formatDate(history.created_at)}</time>
                              </div>
                              <p className="text-xs text-gray-600 font-medium">{history.remarks || `Status changed from ${history.old_status}`}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </>
              ) : (
                <p className="text-center text-gray-500 font-medium">No details found.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingManagement;