import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Users, IndianRupee, Clock, ShieldCheck, X, Edit, CalendarOff, Trash2, List } from 'lucide-react';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css'; 
import api from '../../services/api';
import { SectionLoader } from '../../components/common/LoadingScreen';

const toLocalDatetimeInput = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).substring(0, 16);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hour}:${minute}`;
};

const toIsoWithLocalOffset = (localDatetimeStr) => {
  if (!localDatetimeStr) return localDatetimeStr;
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(localDatetimeStr)) return localDatetimeStr;
  const d = new Date(localDatetimeStr);
  if (Number.isNaN(d.getTime())) return localDatetimeStr;
  const offsetMins = -d.getTimezoneOffset();
  const sign = offsetMins >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMins);
  const hh = String(Math.floor(absMins / 60)).padStart(2, '0');
  const mm = String(absMins % 60).padStart(2, '0');
  const clean = localDatetimeStr.length === 16 ? `${localDatetimeStr}:00` : localDatetimeStr;
  return `${clean}${sign}${hh}:${mm}`;
};

const VenueUnitManagement = () => {
  const { id: venueId } = useParams();
  const [units, setUnits] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [showForm, setShowForm] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState(null); 

  const [unitData, setUnitData] = useState({ name: '', description: '', capacity: '', status: 'ACTIVE' });
  const [pricingData, setPricingData] = useState({ base_price: '', security_deposit: '0', advance_payment_percentage: '20' });
  
  const [policyData, setPolicyData] = useState({ 
    booking_mode: 'FULL_DAY', 
    minimum_duration_minutes: '0', 
    maximum_duration_minutes: '0', 
    buffer_minutes: '60', 
    advance_booking_days: '365' 
  });
  
  const defaultHours = Array.from({ length: 7 }, (_, i) => ({
    day_of_week: i, opening_time: '09:00:00', closing_time: '21:00:00', is_closed: false
  }));
  const [operatingHours, setOperatingHours] = useState(defaultHours);
  const [blockedPeriods, setBlockedPeriods] = useState([]);
  
  // NEW: Fixed Slots State
  const [fixedSlots, setFixedSlots] = useState([]);

  const daysOfWeek = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const fetchUnits = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.get('venue/owner/units/');
      const venueUnits = (res.data || []).filter(u => String(u.venue) === String(venueId));
      setUnits(venueUnits);
    } catch {
      toast.error("Failed to load spaces.");
    } finally {
      setIsLoading(false);
    }
  }, [venueId]);

  useEffect(() => {
    let active = true;
    const initUnits = async () => {
      try {
        const res = await api.get('venue/owner/units/');
        if (active) {
          setUnits((res.data || []).filter(u => String(u.venue) === String(venueId)));
        }
      } catch {
        if (active) toast.error("Failed to load spaces.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    initUnits();
    return () => {
      active = false;
    };
  }, [venueId]);

  const resetForm = () => {
    setUnitData({ name: '', description: '', capacity: '', status: 'ACTIVE' });
    setPricingData({ base_price: '', security_deposit: '0', advance_payment_percentage: '20' });
    setPolicyData({ booking_mode: 'FULL_DAY', minimum_duration_minutes: '0', maximum_duration_minutes: '0', buffer_minutes: '60', advance_booking_days: '365' });
    setOperatingHours(defaultHours.map(h => ({ ...h })));
    setBlockedPeriods([]);
    setFixedSlots([]);
    setEditingUnitId(null);
    setShowForm(false);
  };

  const handleBookingModeChange = (e) => {
    const mode = e.target.value;
    if (mode === 'FULL_DAY') {
      setPolicyData({ ...policyData, booking_mode: mode, minimum_duration_minutes: '0', maximum_duration_minutes: '0' });
    } else {
      setPolicyData({ ...policyData, booking_mode: mode, minimum_duration_minutes: '60', maximum_duration_minutes: '120' });
    }
  };

  const handleEditClick = async (unit) => {
    setEditingUnitId(unit.id);
    
    setUnitData({ name: unit.name, description: unit.description, capacity: unit.capacity, status: unit.status });
    if (unit.pricing) setPricingData(unit.pricing);
    if (unit.booking_policy) setPolicyData(unit.booking_policy);

    if (unit.operating_hours && unit.operating_hours.length > 0) {
      const newHours = defaultHours.map(h => ({ ...h }));
      unit.operating_hours.forEach(oh => {
        newHours[oh.day_of_week] = { ...oh };
      });
      setOperatingHours(newHours);
    } else {
      setOperatingHours(defaultHours.map(h => ({ ...h })));
    }

    try {
      // Fetch Blocked Periods
      const bpRes = await api.get('venue/owner/blocked-periods/');
      const unitBps = (bpRes.data || []).filter(bp => bp.venue_unit === unit.id);
      setBlockedPeriods(unitBps);

      // Fetch Fixed Slots if mode is FIXED_SLOT, otherwise clear stale slots
      if (unit.booking_policy?.booking_mode === 'FIXED_SLOT') {
        const fsRes = await api.get(`venue/owner/fixed-slots/?venue_unit=${unit.id}`);
        const unitFs = (fsRes.data || []).filter(fs => fs.venue_unit === unit.id);
        setFixedSlots(unitFs);
      } else {
        setFixedSlots([]);
      }
    } catch (err) {
      console.error("Failed to fetch nested data:", err);
    }

    setShowForm(true);
  };

  // --- Handlers for Blocks & Hours ---
  const handleHourChange = (index, field, value) => {
    setOperatingHours(prev => prev.map((hr, i) => (i === index ? { ...hr, [field]: value } : hr)));
  };

  const handleAddBlockedPeriod = () => setBlockedPeriods(prev => [...prev, { start_datetime: '', end_datetime: '', reason: '' }]);

  const handleRemoveBlockedPeriod = async (index, bpId) => {
    if (bpId) {
      if (!window.confirm("Remove this blocked period?")) return;
      try {
        await api.delete(`venue/owner/blocked-periods/${bpId}/`);
        toast.success("Blocked period removed!");
      } catch {
        toast.error("Failed to delete blocked period.");
        return;
      }
    }
    setBlockedPeriods(prev => prev.filter((_, i) => i !== index));
  };

  const handleBlockedPeriodChange = (index, field, value) => {
    setBlockedPeriods(prev => prev.map((bp, i) => (i === index ? { ...bp, [field]: value } : bp)));
  };

  // --- NEW: Handlers for Fixed Slots ---
  const handleAddFixedSlot = () => setFixedSlots(prev => [...prev, { start_time: '', end_time: '', is_active: true }]);

  const handleRemoveFixedSlot = async (index, slotId) => {
    if (slotId) {
      if (!window.confirm("Remove this fixed slot?")) return;
      try {
        await api.delete(`venue/owner/fixed-slots/${slotId}/`);
        toast.success("Fixed slot removed!");
      } catch {
        toast.error("Failed to delete fixed slot.");
        return;
      }
    }
    setFixedSlots(prev => prev.filter((_, i) => i !== index));
  };

  const handleFixedSlotChange = (index, field, value) => {
    setFixedSlots(prev => prev.map((fs, i) => (i === index ? { ...fs, [field]: value } : fs)));
  };

  // --- SUBMIT ---
  const handleSubmit = async (e) => {
    e.preventDefault();

    let sanitizedPolicy = { ...policyData };
    const minDur = parseInt(sanitizedPolicy.minimum_duration_minutes);
    const maxDur = parseInt(sanitizedPolicy.maximum_duration_minutes);

    // --- FRONTEND VALIDATION & SANITIZATION ---
    const capacityNum = parseInt(unitData.capacity, 10);
    if (!capacityNum || capacityNum < 1) {
      toast.error("Guest capacity must be at least 1.");
      return;
    }

    const basePriceNum = parseFloat(pricingData.base_price);
    const depositNum = parseFloat(pricingData.security_deposit || '0');
    const advancePctNum = parseInt(pricingData.advance_payment_percentage || '0', 10);
    if (Number.isNaN(basePriceNum) || basePriceNum <= 0) {
      toast.error("Base price must be greater than 0.");
      return;
    }
    if (Number.isNaN(depositNum) || depositNum < 0) {
      toast.error("Security deposit cannot be negative.");
      return;
    }
    if (Number.isNaN(advancePctNum) || advancePctNum < 0 || advancePctNum > 100) {
      toast.error("Advance payment percentage must be between 0 and 100.");
      return;
    }

    if (sanitizedPolicy.booking_mode === 'FULL_DAY' || sanitizedPolicy.booking_mode === 'FIXED_SLOT') {
      sanitizedPolicy.minimum_duration_minutes = (!minDur || minDur < 0) ? 0 : minDur;
      sanitizedPolicy.maximum_duration_minutes = (!maxDur || maxDur < 0) ? 0 : maxDur;
    } else {
      if (!minDur || minDur <= 0 || !maxDur || maxDur <= 0) {
        toast.error("Minimum and Maximum duration must be a valid number greater than 0.");
        return; 
      }
      if (minDur > maxDur) {
        toast.error("Minimum duration cannot be greater than Maximum duration.");
        return; 
      }
      sanitizedPolicy.minimum_duration_minutes = minDur;
      sanitizedPolicy.maximum_duration_minutes = maxDur;
    }

    // NEW: Validation for Fixed Slots
    if (sanitizedPolicy.booking_mode === 'FIXED_SLOT') {
      if (fixedSlots.length === 0) {
        toast.error("You must add at least one fixed slot for this booking mode.");
        return;
      }
      for (let i = 0; i < fixedSlots.length; i++) {
        if (!fixedSlots[i].start_time || !fixedSlots[i].end_time) {
          toast.error("All fixed slots must have a valid Start Time and End Time.");
          return;
        }
        if (fixedSlots[i].start_time >= fixedSlots[i].end_time) {
          toast.error("Each fixed slot's End Time must be after its Start Time.");
          return;
        }
      }
    }

    for (let i = 0; i < operatingHours.length; i++) {
      const hr = operatingHours[i];
      if (!hr.is_closed) {
        if (!hr.opening_time || !hr.closing_time) {
          toast.error(`Please provide opening and closing times for ${daysOfWeek[i]}.`);
          return;
        }
        const isMidnightClose = hr.closing_time === '00:00' || hr.closing_time === '00:00:00';
        if (!isMidnightClose && hr.opening_time >= hr.closing_time) {
          toast.error(`Closing time must be after opening time for ${daysOfWeek[i]}.`);
          return;
        }
      }
    }

    for (let i = 0; i < blockedPeriods.length; i++) {
      const bp = blockedPeriods[i];
      if (!bp.start_datetime || !bp.end_datetime || new Date(bp.start_datetime) >= new Date(bp.end_datetime)) {
        toast.error("Each blocked period's end datetime must be after its start datetime.");
        return;
      }
    }

    setIsSubmitting(true);

    try {
      let currentUnitId = editingUnitId;

      if (currentUnitId) {
        await api.patch(`venue/owner/units/${currentUnitId}/`, { ...unitData, capacity: capacityNum });
      } else {
        const unitRes = await api.post('venue/owner/units/', { venue: venueId, ...unitData, capacity: capacityNum });
        currentUnitId = unitRes.data.id;
        setEditingUnitId(currentUnitId);
      }

      if (pricingData.id) {
        await api.patch(`venue/owner/pricing/${pricingData.id}/`, pricingData);
      } else {
        const pricingRes = await api.post('venue/owner/pricing/', { venue_unit: currentUnitId, ...pricingData });
        setPricingData(pricingRes.data);
      }

      if (sanitizedPolicy.id) {
        await api.patch(`venue/owner/booking-policies/${sanitizedPolicy.id}/`, sanitizedPolicy);
      } else {
        const policyRes = await api.post('venue/owner/booking-policies/', { venue_unit: currentUnitId, ...sanitizedPolicy });
        setPolicyData(policyRes.data);
      }

      const hrPromises = operatingHours.map(hours =>
        hours.id
          ? api.patch(`venue/owner/operating-hours/${hours.id}/`, hours)
          : api.post('venue/owner/operating-hours/', { venue_unit: currentUnitId, ...hours })
      );

      const bpPromises = blockedPeriods.map(bp => {
        const bpPayload = {
          ...bp,
          start_datetime: toIsoWithLocalOffset(bp.start_datetime),
          end_datetime: toIsoWithLocalOffset(bp.end_datetime),
        };
        return bp.id
          ? api.patch(`venue/owner/blocked-periods/${bp.id}/`, bpPayload)
          : api.post('venue/owner/blocked-periods/', { venue_unit: currentUnitId, ...bpPayload });
      });

      const fsPromises =
        sanitizedPolicy.booking_mode === 'FIXED_SLOT'
          ? fixedSlots.map(fs =>
              fs.id
                ? api.patch(`venue/owner/fixed-slots/${fs.id}/`, fs)
                : api.post('venue/owner/fixed-slots/', { venue_unit: currentUnitId, ...fs })
            )
          : [];

      const [hrResults, bpResults, fsResults] = await Promise.all([
        Promise.allSettled(hrPromises),
        Promise.allSettled(bpPromises),
        Promise.allSettled(fsPromises),
      ]);

      setOperatingHours(prev =>
        prev.map((hr, idx) => (hrResults[idx]?.status === 'fulfilled' ? hrResults[idx].value.data : hr))
      );
      setBlockedPeriods(prev =>
        prev.map((bp, idx) => (bpResults[idx]?.status === 'fulfilled' ? bpResults[idx].value.data : bp))
      );
      if (sanitizedPolicy.booking_mode === 'FIXED_SLOT') {
        setFixedSlots(prev =>
          prev.map((fs, idx) => (fsResults[idx]?.status === 'fulfilled' ? fsResults[idx].value.data : fs))
        );
      }

      const firstRejected = [...hrResults, ...bpResults, ...fsResults].find(r => r.status === 'rejected');
      if (firstRejected) {
        throw firstRejected.reason;
      }

      toast.success(editingUnitId ? "Space updated successfully!" : "Space created successfully!");
      resetForm();
      fetchUnits();
      
    } catch (err) {
      const data = err.response?.data;
      const errorMsg =
        data?.detail ||
        (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
        "Failed to save complete unit details. Check inputs.";
      toast.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <SectionLoader variant="owner" message="Loading spaces..." className="py-24" />;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      
      <ToastContainer position="top-right" autoClose={3000} hideProgressBar={false} />

      <div className="flex items-center justify-between pb-4 border-b">
        <div className="flex items-center gap-4">
          <Link to="/owner/venues" className="p-2 text-gray-500 bg-white border rounded-lg hover:bg-gray-50">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Manage Spaces</h1>
            <p className="text-sm text-gray-500">Add or edit bookable spaces inside your venue.</p>
          </div>
        </div>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
            <Plus size={18} /> Add New Space
          </button>
        )}
      </div>

      {!showForm && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {units.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-white border border-dashed rounded-xl text-gray-500">
              No spaces added yet. Click "Add New Space" to get started.
            </div>
          ) : (
            units.map(unit => (
              <div key={unit.id} className="p-5 bg-white border rounded-xl shadow-sm relative group">
                <div className="flex justify-between items-start mb-3">
                  <h3 className="text-lg font-bold text-gray-900">{unit.name}</h3>
                  <span className={`px-2 py-1 text-xs font-semibold rounded ${unit.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {unit.status}
                  </span>
                </div>
                <p className="text-sm text-gray-500 mb-4 line-clamp-2">{unit.description}</p>
                <div className="space-y-2 text-sm text-gray-700">
                  <div className="flex items-center gap-2"><Users size={16} className="text-gray-400"/> Capacity: {unit.capacity}</div>
                  <div className="flex items-center gap-2"><IndianRupee size={16} className="text-gray-400"/> Base: ₹{unit?.pricing?.base_price || 'N/A'}</div>
                  <div className="flex items-center gap-2"><Clock size={16} className="text-gray-400"/> Mode: {unit?.booking_policy?.booking_mode || 'N/A'}</div>
                </div>
                
                <div className="absolute inset-0 bg-white/80 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl backdrop-blur-sm">
                  <button onClick={() => handleEditClick(unit)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg shadow-lg hover:bg-blue-700">
                    <Edit size={16} /> Edit Space
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="space-y-8 bg-white p-6 border rounded-xl shadow-sm">
          <div className="flex justify-between items-center border-b pb-4">
            <h2 className="text-xl font-bold">{editingUnitId ? 'Edit Space Details' : 'Create New Space'}</h2>
            <button type="button" onClick={resetForm} className="text-gray-400 hover:text-gray-600">
              <X size={24} />
            </button>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2"><Users size={20} className="text-blue-600"/> Basic Info</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Space Name *</label>
                <input required value={unitData.name} onChange={e => setUnitData({...unitData, name: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Guest Capacity *</label>
                <input type="number" min="1" required value={unitData.capacity} onChange={e => setUnitData({...unitData, capacity: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Status</label>
                <select value={unitData.status} onChange={e => setUnitData({...unitData, status: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg">
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive (Hidden)</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-sm font-medium mb-1">Description</label>
                <textarea value={unitData.description} onChange={e => setUnitData({...unitData, description: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg"></textarea>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2"><IndianRupee size={20} className="text-green-600"/> Pricing Rules</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  {policyData.booking_mode === 'HOURLY' ? 'Base Price per 30 mins (₹) *' : 'Base Price (₹) *'}
                </label>
                <input type="number" min="0.01" step="0.01" required value={pricingData.base_price} onChange={e => setPricingData({...pricingData, base_price: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Security Deposit (₹)</label>
                <input type="number" min="0" step="0.01" value={pricingData.security_deposit} onChange={e => setPricingData({...pricingData, security_deposit: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Advance Payment (%)</label>
                <input type="number" min="0" max="100" value={pricingData.advance_payment_percentage} onChange={e => setPricingData({...pricingData, advance_payment_percentage: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2"><ShieldCheck size={20} className="text-purple-600"/> Booking Policy</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Booking Mode</label>
                <select value={policyData.booking_mode} onChange={handleBookingModeChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg">
                  <option value="FULL_DAY">Full Day Only</option>
                  <option value="HOURLY">Hourly Booking</option>
                  <option value="FIXED_SLOT">Fixed Slot</option>
                </select>
              </div>
              
              {policyData.booking_mode === 'HOURLY' && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Min Duration (Minutes)</label>
                    <input 
                      type="number" 
                      min="30"
                      step="30"
                      value={policyData.minimum_duration_minutes} 
                      onChange={e => setPolicyData({...policyData, minimum_duration_minutes: e.target.value})} 
                      placeholder="e.g. 60"
                      className="w-full px-4 py-2 bg-gray-50 border rounded-lg" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Max Duration (Minutes)</label>
                    <input 
                      type="number" 
                      min="30"
                      step="30"
                      value={policyData.maximum_duration_minutes} 
                      onChange={e => setPolicyData({...policyData, maximum_duration_minutes: e.target.value})} 
                      placeholder="e.g. 240"
                      className="w-full px-4 py-2 bg-gray-50 border rounded-lg" 
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-sm font-medium mb-1">Buffer Time (Mins between bookings)</label>
                <input type="number" value={policyData.buffer_minutes} onChange={e => setPolicyData({...policyData, buffer_minutes: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Advance Booking Days</label>
                <input type="number" value={policyData.advance_booking_days} onChange={e => setPolicyData({...policyData, advance_booking_days: e.target.value})} className="w-full px-4 py-2 bg-gray-50 border rounded-lg" />
              </div>
            </div>
          </div>

          {/* NEW: Fixed Slots (Only visible if mode is FIXED_SLOT) */}
          {policyData.booking_mode === 'FIXED_SLOT' && (
            <div className="space-y-4 p-4 bg-indigo-50 border border-indigo-100 rounded-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold flex items-center gap-2"><List size={20} className="text-indigo-600"/> Fixed Time Slots</h3>
                <button type="button" onClick={handleAddFixedSlot} className="text-sm font-medium text-indigo-700 bg-white px-3 py-1 rounded shadow-sm hover:bg-indigo-100 border border-indigo-200">
                  + Add Slot
                </button>
              </div>
              
              {fixedSlots.length === 0 ? (
                <p className="text-sm text-indigo-600 italic">Please add at least one fixed time slot.</p>
              ) : (
                <div className="space-y-3">
                  {fixedSlots.map((slot, idx) => (
                    <div key={idx} className="flex items-center gap-3 p-3 bg-white border border-indigo-200 rounded-lg shadow-sm">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Start Time</label>
                          <input type="time" required value={slot.start_time} onChange={e => handleFixedSlotChange(idx, 'start_time', e.target.value)} className="w-full px-2 py-1 text-sm border rounded outline-none focus:ring-1 focus:ring-indigo-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">End Time</label>
                          <input type="time" required value={slot.end_time} onChange={e => handleFixedSlotChange(idx, 'end_time', e.target.value)} className="w-full px-2 py-1 text-sm border rounded outline-none focus:ring-1 focus:ring-indigo-500" />
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-4 mt-5">
                        <label className="flex items-center gap-2 text-sm cursor-pointer">
                          <input type="checkbox" checked={slot.is_active} onChange={e => handleFixedSlotChange(idx, 'is_active', e.target.checked)} className="rounded text-indigo-600" />
                          Active
                        </label>
                        <button type="button" onClick={() => handleRemoveFixedSlot(idx, slot.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded" title="Remove slot">
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2"><Clock size={20} className="text-orange-600"/> Operating Hours</h3>
            <div className="space-y-2 border rounded-lg overflow-hidden">
              {operatingHours.map((hours, idx) => (
                <div key={idx} className="flex items-center gap-4 p-3 bg-gray-50 border-b last:border-0">
                  <div className="w-32 font-medium text-sm">{daysOfWeek[idx]}</div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={hours.is_closed} onChange={e => handleHourChange(idx, 'is_closed', e.target.checked)} className="rounded text-blue-600" />
                    Closed
                  </label>
                  {!hours.is_closed && (
                    <div className="flex items-center gap-2 text-sm">
                      <input type="time" step="1" value={hours.opening_time} onChange={e => handleHourChange(idx, 'opening_time', e.target.value)} className="px-2 py-1 border rounded" />
                      <span>to</span>
                      <input type="time" step="1" value={hours.closing_time} onChange={e => handleHourChange(idx, 'closing_time', e.target.value)} className="px-2 py-1 border rounded" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold flex items-center gap-2"><CalendarOff size={20} className="text-red-600"/> Blocked Periods</h3>
              <button type="button" onClick={handleAddBlockedPeriod} className="text-sm font-medium text-blue-600 hover:underline">
                + Add Blocked Date
              </button>
            </div>
            
            {blockedPeriods.length === 0 ? (
              <p className="text-sm text-gray-500 italic">No dates blocked. This space is open according to operating hours.</p>
            ) : (
              <div className="space-y-3">
                {blockedPeriods.map((bp, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-3 bg-red-50 border border-red-100 rounded-lg">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 flex-1">
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Start Date & Time</label>
                        <input type="datetime-local" required value={toLocalDatetimeInput(bp.start_datetime)} onChange={e => handleBlockedPeriodChange(idx, 'start_datetime', e.target.value)} className="w-full px-2 py-1 text-sm border rounded" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">End Date & Time</label>
                        <input type="datetime-local" required value={toLocalDatetimeInput(bp.end_datetime)} onChange={e => handleBlockedPeriodChange(idx, 'end_datetime', e.target.value)} className="w-full px-2 py-1 text-sm border rounded" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Reason (Optional)</label>
                        <input type="text" placeholder="e.g., Maintenance" value={bp.reason} onChange={e => handleBlockedPeriodChange(idx, 'reason', e.target.value)} className="w-full px-2 py-1 text-sm border rounded" />
                      </div>
                    </div>
                    <button type="button" onClick={() => handleRemoveBlockedPeriod(idx, bp.id)} className="p-2 text-red-500 hover:bg-red-100 rounded mt-5" title="Remove block">
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <button type="button" onClick={resetForm} className="px-6 py-2 text-sm font-medium border rounded-lg">Cancel</button>
            <button type="submit" disabled={isSubmitting} className="flex items-center gap-2 px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
              {isSubmitting ? "Saving..." : <><Save size={18} /> Save Complete Space</>}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default VenueUnitManagement;