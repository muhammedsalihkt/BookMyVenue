import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { 
  Users, TrendingUp, XOctagon, ArrowUpRight, CalendarDays
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer 
} from 'recharts';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const DashboardHome = () => {
  const [data, setData] = useState({
    kpis: {
      total_venues: 0,
      today_arrivals: 0,
      total_revenue_month: 0,
      cancelled_this_month: 0
    },
    recent_cancellations: [],
    revenue_chart_data: []
  });
  
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const response = await api.get('booking/owner/dashboard-stats/');
        if (active) setData(response.data);
      } catch {
        if (active) toast.error("Failed to load dashboard statistics.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency: 'INR', maximumFractionDigits: 0
    }).format(amount);
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-IN', { 
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-10 h-10 border-b-2 border-indigo-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12 font-sans">
      <ToastContainer position="top-right" autoClose={3000} />

      {/* --- HEADER --- */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 bg-gradient-to-r from-white to-gray-50 p-6 rounded-3xl border border-gray-100 shadow-sm">
        <div>
          <h1 className="text-3xl font-black text-gray-900 tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-gray-900 to-gray-600">
            Overview
          </h1>
          <p className="text-sm text-gray-500 font-medium mt-1.5">Track your venue performance, revenue, and recent activity.</p>
        </div>
        <Link to="/owner/bookings" className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-gray-900 rounded-xl hover:bg-gray-800 transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5">
          View All Bookings <ArrowUpRight size={16} />
        </Link>
      </div>
      
      {/* --- TOP ROW: KPI CARDS --- */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        
        {/* KPI 1: Revenue */}
        <div className="p-6 bg-white rounded-3xl shadow-sm border border-gray-100 hover:shadow-md transition-all duration-300 hover:-translate-y-1 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
            <TrendingUp size={80} />
          </div>
          <div className="flex items-center gap-4 mb-4 relative z-10">
            <div className="p-3 bg-gradient-to-br from-indigo-50 to-indigo-100 text-indigo-600 rounded-2xl shadow-inner"><TrendingUp size={20} /></div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Month's Revenue</p>
          </div>
          <p className="text-4xl font-black text-gray-900 tracking-tight relative z-10">{formatCurrency(data.kpis.total_revenue_month)}</p>
        </div>

        {/* KPI 2: Today's Arrivals */}
        <div className="p-6 bg-white rounded-3xl shadow-sm border border-gray-100 hover:shadow-md transition-all duration-300 hover:-translate-y-1 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
            <Users size={80} />
          </div>
          <div className="flex items-center gap-4 mb-4 relative z-10">
            <div className="p-3 bg-gradient-to-br from-emerald-50 to-emerald-100 text-emerald-600 rounded-2xl shadow-inner"><Users size={20} /></div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Today's Arrivals</p>
          </div>
          <p className="text-4xl font-black text-gray-900 tracking-tight relative z-10">{data.kpis.today_arrivals}</p>
        </div>

        {/* KPI 3: Cancellations */}
        <div className="p-6 bg-white rounded-3xl shadow-sm border border-gray-100 hover:shadow-md transition-all duration-300 hover:-translate-y-1 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
            <XOctagon size={80} />
          </div>
          <div className="flex items-center gap-4 mb-4 relative z-10">
            <div className="p-3 bg-gradient-to-br from-rose-50 to-rose-100 text-rose-600 rounded-2xl shadow-inner"><XOctagon size={20} /></div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Cancelled (Month)</p>
          </div>
          <p className="text-4xl font-black text-gray-900 tracking-tight relative z-10">{data.kpis.cancelled_this_month}</p>
        </div>

      </div>

      {/* --- MIDDLE ROW: CHART & CANCELLATIONS --- */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Left Column: Revenue Chart */}
        {/* ADDED: lg:h-[320px] to strictly limit the height of the card on desktop */}
        <div className="xl:col-span-2 p-6 bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col hover:shadow-md transition-shadow lg:h-[520px]">
          <div className="mb-2 flex justify-between items-end shrink-0">
            <div>
              <h2 className="text-xl font-extrabold text-gray-900">Revenue Trend</h2>
              <p className="text-sm text-gray-500 font-medium mt-1">Gross earnings over the last 6 months.</p>
            </div>
          </div>
          
          {/* CHANGED: Replaced explicit height with flex-1 min-h-0 so the graph fills exactly the remaining space */}
          <div className="flex-1 w-full min-h-0 mt-2">
            {data.revenue_chart_data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.revenue_chart_data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b', fontWeight: 600 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b', fontWeight: 600 }} tickFormatter={(value) => `₹${value / 1000}k`} />
                  <Tooltip 
                    cursor={{ stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4' }}
                    contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold' }}
                    formatter={(value) => [`₹${value}`, 'Revenue']}
                  />
                  <Area type="monotone" dataKey="total" stroke="#4f46e5" strokeWidth={4} fillOpacity={1} fill="url(#colorRevenue)" activeDot={{ r: 6, strokeWidth: 0, fill: '#4f46e5' }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm font-medium text-gray-400 bg-gray-50/50 rounded-2xl border-2 border-dashed border-gray-100">
                Not enough data yet to display a trend.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Recent Cancellations */}
        {/* ADDED: lg:h-[320px] to make it match the chart exactly */}
        <div className="p-6 bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col hover:shadow-md transition-shadow lg:h-[520px]">
          <div className="mb-4 shrink-0">
            <h2 className="text-xl font-extrabold text-gray-900">Recent Cancellations</h2>
            <p className="text-sm text-gray-500 font-medium mt-1">Latest dropped bookings.</p>
          </div>

          <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar min-h-0">
            {data.recent_cancellations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center space-y-4 py-4">
                <div className="p-5 bg-gray-50 rounded-full text-gray-300">
                  <CalendarDays size={36} />
                </div>
                <div>
                  <p className="font-bold text-gray-900">No Cancellations</p>
                  <p className="text-sm text-gray-500 mt-1">Everything is running smoothly.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {data.recent_cancellations.map(booking => (
                  <div key={booking.id} className="p-4 bg-white border border-gray-100 hover:border-gray-200 shadow-sm hover:shadow transition-all rounded-2xl relative overflow-hidden group">
                    <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-rose-500 opacity-80 group-hover:opacity-100 transition-opacity"></div>
                    
                    <div className="flex justify-between items-start mb-2 ml-2">
                      <div>
                        <p className="font-bold text-gray-900 text-sm truncate max-w-[150px]">{booking.customer_name}</p>
                        <p className="text-xs font-semibold text-indigo-600 mt-0.5 truncate max-w-[150px]">{booking.venue_name}</p>
                      </div>
                    </div>
                    
                    <div className="flex justify-between items-end mt-2 ml-2 pt-2 border-t border-gray-50">
                      <div>
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Cancelled On</p>
                        <p className="text-xs font-bold text-gray-700">{formatDate(booking.cancelled_at)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Amount Lost</p>
                        <p className="text-sm font-black text-gray-900">₹{booking.refund_amount}</p>
                      </div>
                    </div>
                  </div>
                ))}
                
                <Link to="/owner/bookings?status=CANCELLED" className="block text-center text-sm font-bold text-indigo-600 hover:text-indigo-800 pt-2 pb-2 transition-colors">
                  View All Cancellations
                </Link>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};

export default DashboardHome;