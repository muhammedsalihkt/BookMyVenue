import { useState, useEffect, useRef } from 'react';
import api from '../../../services/api';
import { useNavigate } from 'react-router-dom';
import { getMediaUrl } from '../../../utils/media';
import { optimizeImageForUpload } from '../../../utils/imageOptimizer';
import noProfileImage from '../../../assets/no_profile.jpg';
import Navbar from '../../../components/navbar/Navbar';
import LoadingScreen from '../../../components/common/LoadingScreen';

// --- SVG Icons (Updated to accept Tailwind classes) ---
const UserIcon = (props) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>;
const MailIcon = (props) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>;
const MapPinIcon = (props) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>;
const CalendarIcon = (props) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>;
const EditIcon = (props) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>;
const PlusCircleIcon = (props) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>;
const CheckIcon = (props) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><polyline points="20 6 9 17 4 12"></polyline></svg>;
const XIcon = (props) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>;
const CameraIcon = (props) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>;

export default function ProfilePage() {
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  
  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({});
  const [imageFile, setImageFile] = useState(null);
  const [previewImage, setPreviewImage] = useState("");
  const fileInputRef = useRef(null);
  const [checkIsApproved, setcheckIsApproved] = useState(false);

  const navigate = useNavigate();

  // Fetch Profile Data
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await api.get('auth/profile/');
        const data = response.data;
        setProfileData(data);
        setFormData(data);
        setPreviewImage(data.profile_image || '');
        if (data.application_status === "APPROVED") {
          setcheckIsApproved(true);
        }
      } catch {
        setLoadError('Failed to load profile. Please refresh and try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  useEffect(() => {
    return () => {
      if (previewImage && previewImage.startsWith('blob:')) {
        URL.revokeObjectURL(previewImage);
      }
    };
  }, [previewImage]);

  // Handle standard text/date inputs
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Handle Image Selection
  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (previewImage && previewImage.startsWith('blob:')) {
        URL.revokeObjectURL(previewImage);
      }
      setImageFile(file);
      setPreviewImage(URL.createObjectURL(file));
    }
  };

  // Toggle Edit Mode
  const handleEditClick = () => {
    setSaveError('');
    setFormData(profileData || {});
    setPreviewImage(profileData?.profile_image || '');
    setImageFile(null);
    setIsEditing(true);
  };

  const handleCancelClick = () => {
    if (previewImage && previewImage.startsWith('blob:')) {
      URL.revokeObjectURL(previewImage);
    }
    setSaveError('');
    setIsEditing(false);
    setFormData(profileData || {});
    setPreviewImage(profileData?.profile_image || '');
    setImageFile(null);
  };

  // Handle Save (PATCH Request)
  const handleSave = async () => {
    setSaveError('');
    const payload = new FormData();
    payload.append('first_name', formData.first_name || '');
    payload.append('last_name', formData.last_name || '');
    payload.append('date_of_birth', formData.date_of_birth || '');
    payload.append('gender', formData.gender || '');
    payload.append('default_city', formData.default_city || '');
    payload.append('default_district', formData.default_district || '');
    
    if (imageFile) {
      const optimizedAvatar = await optimizeImageForUpload(imageFile, {
        maxDimension: 800,
        quality: 0.85,
      });
      payload.append('profile_image', optimizedAvatar);
    }

    try {
      const response = await api.patch('auth/profile/', payload);
      const updatedData = response.data;
      setProfileData(updatedData);
      setFormData(updatedData);
      setPreviewImage(updatedData.profile_image || '');
      setIsEditing(false);
      setImageFile(null);
    } catch (error) {
      const data = error.response?.data;
      const msg =
        typeof data === 'string'
          ? data
          : data?.detail ||
            (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
            'Failed to update profile. Please verify your inputs.';
      setSaveError(msg);
    }
  };

  if (loading) {
    return <LoadingScreen message="Loading your profile..." />;
  }

  if (loadError || !profileData) {
    return (
      <div className="min-h-screen font-['Inter',_sans-serif] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
        <Navbar />
        <div className="max-w-lg mx-auto mt-16 p-8 text-center rounded-3xl border bg-white border-slate-200 dark:bg-slate-900 dark:border-white/10">
          <h2 className="text-xl font-bold mb-2">Unable to Load Profile</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{loadError || 'Profile unavailable.'}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-2.5 bg-pink-600 text-white rounded-xl font-semibold hover:opacity-90"
          >
            Go Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-['Inter',_sans-serif] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white transition-colors duration-300">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
      `}</style>
      
      {/* COMMON NAVBAR */}
      <Navbar/>

      {/* DASHBOARD LAYOUT */}
      <div className="max-w-7xl mx-auto px-5 py-10 md:px-10 lg:px-20 flex flex-col md:flex-row gap-8 lg:gap-12">
        
        {/* SIDEBAR */}
        <aside className="w-full md:w-64 flex-shrink-0 flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <button className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm transition-colors bg-pink-50 text-pink-600 font-semibold border-l-4 border-pink-600 dark:bg-pink-600/10 dark:text-pink-500">
              <UserIcon /> My Profile
            </button>
            <button 
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800" 
              onClick={() => navigate('/my-bookings')}
            >
              <CalendarIcon /> My Bookings
            </button>
          </div>
          
          {checkIsApproved ? (
            <button 
              className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-pink-600 to-pink-500 hover:opacity-90 transition-opacity" 
              onClick={() => navigate('/owner/dashboard')}
            >
              <PlusCircleIcon /> Go to Owner Dashboard
            </button>
          ) : (
            <div className="relative overflow-hidden p-6 rounded-2xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 text-center">
              <div className="absolute -inset-1/2 bg-[radial-gradient(circle_at_center,_rgba(219,39,119,0.15)_0%,_transparent_60%)] pointer-events-none"></div>
              <h3 className="relative z-10 m-0 mb-2 text-lg font-bold">Own a venue?</h3>
              <p className="relative z-10 text-slate-500 dark:text-slate-400 text-sm leading-relaxed mb-5">List your property on BookMyVenue and start earning today.</p>
              <button 
                className="relative z-10 w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-pink-600 to-pink-500 hover:opacity-90 transition-opacity" 
                onClick={() => navigate('/list-your-venue')}
              >
                <PlusCircleIcon /> List your venue
              </button>
            </div>
          )}
        </aside>

        {/* MAIN CONTENT */}
        <main className="flex-1 space-y-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold mb-2">Personal Information</h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm md:text-base">Manage your personal details and preferences.</p>
          </div>

          {saveError && (
            <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400">
              {saveError}
            </div>
          )}

          {/* PROFILE HEADER CARD */}
          <div className="p-6 md:p-8 rounded-3xl border bg-white border-slate-200 shadow-md dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 dark:shadow-[0_10px_25px_-5px_rgba(0,0,0,0.5)] flex flex-col sm:flex-row items-center sm:items-start gap-6 transition-all">
            
            <div className="relative shrink-0">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-slate-50 dark:border-slate-800 shadow-md bg-slate-200 dark:bg-slate-700">
                <img 
                  src={isEditing ? getMediaUrl(previewImage, noProfileImage) : getMediaUrl(profileData.profile_image, noProfileImage)} 
                  alt="Profile" 
                  className="w-full h-full object-cover"
                />
              </div>
              {isEditing && (
                <>
                  <button 
                    className="absolute bottom-0 right-0 bg-pink-600 border-2 border-white dark:border-slate-900 text-white w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:scale-110 transition-transform shadow-md" 
                    onClick={() => fileInputRef.current.click()}
                    title="Change Picture"
                  >
                    <CameraIcon className="w-4 h-4" />
                  </button>
                  <input 
                    type="file" 
                    accept="image/*" 
                    ref={fileInputRef} 
                    onChange={handleImageChange} 
                    className="hidden" 
                  />
                </>
              )}
            </div>
            
            <div className="flex-1 text-center sm:text-left min-w-[200px]">
              {isEditing ? (
                <div className="flex flex-col sm:flex-row gap-3 mb-3">
                  <input 
                    type="text" 
                    name="first_name" 
                    className="w-full px-4 py-2.5 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all" 
                    value={formData.first_name} 
                    onChange={handleInputChange} 
                    placeholder="First Name" 
                  />
                  <input 
                    type="text" 
                    name="last_name" 
                    className="w-full px-4 py-2.5 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all" 
                    value={formData.last_name} 
                    onChange={handleInputChange} 
                    placeholder="Last Name" 
                  />
                </div>
              ) : (
                <h2 className="text-2xl font-bold mb-2">{profileData.first_name} {profileData.last_name}</h2>
              )}
              
              <div className="flex items-center justify-center sm:justify-start gap-2 text-slate-500 dark:text-slate-400 text-sm mt-2">
                <MailIcon className="text-pink-600" /> {profileData.email} 
                <span className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-[10px] px-2 py-0.5 rounded ml-2 uppercase font-semibold">Read-only</span>
              </div>
            </div>

            <div className="flex gap-3 w-full sm:w-auto justify-center mt-4 sm:mt-0">
              {isEditing ? (
                <>
                  <button className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold border border-pink-600 text-pink-600 hover:bg-pink-50 dark:hover:bg-pink-600/10 transition-colors" onClick={handleCancelClick}>
                    <XIcon /> Cancel
                  </button>
                  <button className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-white bg-gradient-to-r from-pink-600 to-pink-500 hover:opacity-90 transition-opacity shadow-lg shadow-pink-600/20" onClick={handleSave}>
                    <CheckIcon /> Save
                  </button>
                </>
              ) : (
                <button className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-medium border bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400 dark:bg-slate-800 dark:border-white/10 dark:text-slate-200 dark:hover:border-slate-500 transition-colors" onClick={handleEditClick}>
                  <EditIcon /> Edit Profile
                </button>
              )}
            </div>
          </div>

          {/* PROFILE DETAILS GRID */}
          <div className="p-6 md:p-8 rounded-3xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/60 dark:backdrop-blur-xl dark:border-white/10 transition-all">
            
            <div className="mb-6">
              <h3 className="text-lg font-semibold">Basic Details</h3>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
              <div className="flex flex-col gap-2">
                <label className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">Gender</label>
                {isEditing ? (
                  <select 
                    name="gender" 
                    className="w-full px-4 py-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all appearance-none cursor-pointer" 
                    value={formData.gender || ''} 
                    onChange={handleInputChange}
                  >
                    <option value="">Select gender</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                    <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                  </select>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 min-h-[50px] rounded-xl bg-slate-50 border border-transparent dark:bg-slate-800/50 dark:border-white/5 font-medium text-slate-900 dark:text-white capitalize">
                    <UserIcon className="text-pink-600 shrink-0" /> {profileData.gender ? profileData.gender.toLowerCase().replace(/_/g, ' ') : 'Not specified'}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">Date of Birth</label>
                {isEditing ? (
                  <input 
                    type="date" 
                    name="date_of_birth" 
                    className="w-full px-4 py-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all" 
                    value={formData.date_of_birth || ''} 
                    onChange={handleInputChange} 
                  />
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 min-h-[50px] rounded-xl bg-slate-50 border border-transparent dark:bg-slate-800/50 dark:border-white/5 font-medium text-slate-900 dark:text-white">
                    <CalendarIcon className="text-pink-600 shrink-0" /> {profileData.date_of_birth || 'Not specified'}
                  </div>
                )}
              </div>
            </div>

            <div className="h-px bg-slate-200 dark:bg-white/10 my-8"></div>
            
            <div className="mb-6">
              <h3 className="text-lg font-semibold">Location Details</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
              <div className="flex flex-col gap-2">
                <label className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">Default City</label>
                {isEditing ? (
                  <input 
                    type="text" 
                    name="default_city" 
                    className="w-full px-4 py-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all" 
                    value={formData.default_city} 
                    onChange={handleInputChange} 
                  />
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 min-h-[50px] rounded-xl bg-slate-50 border border-transparent dark:bg-slate-800/50 dark:border-white/5 font-medium text-slate-900 dark:text-white capitalize">
                    <MapPinIcon className="text-pink-600 shrink-0" /> {profileData.default_city || 'Not specified'}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">Default District</label>
                {isEditing ? (
                  <input 
                    type="text" 
                    name="default_district" 
                    className="w-full px-4 py-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-pink-600/50 focus:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-all" 
                    value={formData.default_district} 
                    onChange={handleInputChange} 
                  />
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 min-h-[50px] rounded-xl bg-slate-50 border border-transparent dark:bg-slate-800/50 dark:border-white/5 font-medium text-slate-900 dark:text-white capitalize">
                    <MapPinIcon className="text-pink-600 shrink-0" /> {profileData.default_district || 'Not specified'}
                  </div>
                )}
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
}