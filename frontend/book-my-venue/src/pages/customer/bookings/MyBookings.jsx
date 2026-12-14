import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, CheckCircle2, AlertCircle, XCircle, Loader2, ArrowRight } from 'lucide-react';
import api from '../../../services/api';
import Navbar from '../../../components/navbar/Navbar';
import noImage from '../../../assets/no_image.jpg';
import { getMediaUrl } from '../../../utils/media';

const MyBookings = () => {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const fetchBookings = async () => {
      try {
        const response = await api.get('booking/my-bookings/');
        setBookings(response.data.results || response.data);
      } catch {
        setFetchError('Failed to load your bookings. Please try again later.');
      } finally {
        setLoading(false);
      }
    };
    fetchBookings();
  }, []);

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'CONFIRMED':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-green-50 text-green-600 border-green-200 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/20">
            <CheckCircle2 size={14} /> Confirmed
          </span>
        );
      case 'PENDING_PAYMENT':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-yellow-50 text-yellow-600 border-yellow-200 dark:bg-yellow-500/10 dark:text-yellow-400 dark:border-yellow-500/20">
            <AlertCircle size={14} /> Pending
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20">
            <CheckCircle2 size={14} /> Completed
          </span>
        );
      case 'REFUNDED':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20">
            <CheckCircle2 size={14} /> Refunded
          </span>
        );
      case 'CANCELLED':
      case 'FAILED':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-red-50 text-red-600 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20">
            <XCircle size={14} /> {status === 'FAILED' ? 'Failed' : 'Cancelled'}
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-white/10">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen font-['Inter',_sans-serif] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white transition-colors duration-300 pb-20">
      
      {/* BRAND NAVBAR */}
      <Navbar />

      {/* MAIN CONTENT AREA */}
      <main className="max-w-5xl mx-auto p-4 md:p-8 pt-8">
        
        <header className="mb-10">
          <h1 className="text-3xl font-bold mb-2">My Bookings</h1>
          <p className="text-slate-500 dark:text-slate-400">Manage your upcoming events and past reservations.</p>
        </header>

        {loading ? (
          <div className="flex justify-center items-center py-20 text-pink-600">
            <Loader2 className="animate-spin" size={40} />
          </div>
        ) : fetchError ? (
          <div className="text-center py-16 px-6 rounded-3xl border bg-white border-red-200 shadow-sm dark:bg-slate-900/60 dark:border-red-500/30">
            <h3 className="text-xl font-bold text-red-600 dark:text-red-400 mb-2">Unable to Load Bookings</h3>
            <p className="text-slate-500 dark:text-slate-400">{fetchError}</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="text-center py-20 rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-colors">
            <h3 className="text-xl font-bold mb-2">No bookings yet</h3>
            <p className="text-slate-500 dark:text-slate-400">When you book a venue, it will appear here.</p>
            <button 
              onClick={() => navigate('/')} 
              className="mt-6 px-6 py-2.5 bg-gradient-to-r from-pink-600 to-pink-500 text-white font-semibold rounded-xl hover:opacity-90 transition-opacity shadow-lg shadow-pink-600/20"
            >
              Explore Venues
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {bookings.map((booking) => (
              <article 
                key={booking.id} 
                className="flex flex-col sm:flex-row rounded-2xl border overflow-hidden transition-all duration-300 bg-white border-slate-200 shadow-sm hover:shadow-md dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 dark:hover:shadow-[0_10px_25px_-5px_rgba(0,0,0,0.5)] group"
              >
                {/* Image Section */}
                <div className="w-full sm:w-40 h-48 sm:h-auto shrink-0 bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <img 
                    src={getMediaUrl(booking.cover_image, noImage)}
                    alt={booking.venue_name} 
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                  />
                </div>
                
                {/* Details Section */}
                <div className="p-5 flex flex-col flex-1 justify-between">
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        #{booking.booking_number}
                      </span>
                      {renderStatusBadge(booking.status)}
                    </div>
                    
                    <h3 className="font-bold text-lg leading-tight mb-3 line-clamp-2">
                      {booking.venue_name}
                    </h3>
                    
                    <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      <p className="flex items-center gap-2">
                        <Calendar size={16} className="text-pink-600 shrink-0" /> 
                        {booking.booking_date}
                      </p>
                    </div>
                  </div>
                  
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/5 flex justify-between items-center transition-colors">
                    <span className="font-bold text-xl text-slate-900 dark:text-white">
                      ₹{Number(booking.total_amount).toLocaleString('en-IN')}
                    </span>
                    <button 
                      onClick={() => navigate(`/my-bookings/${booking.id}`)}
                      className="text-pink-600 hover:text-pink-500 text-sm font-bold flex items-center gap-1.5 transition-colors group/btn"
                    >
                      View Details <ArrowRight size={16} className="group-hover/btn:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default MyBookings;