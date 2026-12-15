import { useState, useEffect } from 'react';
import { 
  User, Lock, Camera, Save, ShieldCheck, AlertCircle 
} from 'lucide-react';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/media';
import { optimizeImageForUpload } from '../../utils/imageOptimizer';

const OwnerSettings = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // Profile State mapping exactly to your OwnerProfile model
  const [profileData, setProfileData] = useState({
    owner_name: '',
    business_email: '',
    business_phone: '',
    bio: '',
    profile_image: null,
  });
  const [imagePreview, setImagePreview] = useState(null);

  // Password State
  const [passwordData, setPasswordData] = useState({
    current_password: '',
    new_password: '',
    confirm_password: ''
  });

  useEffect(() => {
    let active = true;
    const loadOwnerProfile = async () => {
      try {
        const response = await api.get('auth/owner/profile/');
        if (!active) return;
        setProfileData(response.data);
        if (response.data.profile_image) {
          setImagePreview(getMediaUrl(response.data.profile_image));
        }
      } catch (err) {
        if (active) toast.error(err.response?.data?.detail || "Failed to load owner profile.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadOwnerProfile();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview && imagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const handleProfileChange = (e) => {
    setProfileData({ ...profileData, [e.target.name]: e.target.value });
  };

  const handlePasswordChange = (e) => {
    setPasswordData({ ...passwordData, [e.target.name]: e.target.value });
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (imagePreview && imagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreview);
      }
      setProfileData({ ...profileData, profile_image: file });
      setImagePreview(URL.createObjectURL(file)); // Show preview instantly
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setIsSavingProfile(true);
    
    // We use FormData because we are sending an image file
    const formData = new FormData();
    formData.append('owner_name', profileData.owner_name);
    formData.append('business_email', profileData.business_email);
    formData.append('business_phone', profileData.business_phone);
    formData.append('bio', profileData.bio || '');
    
    // Only append image if it's a new File object (not the existing URL string)
    if (profileData.profile_image instanceof File) {
      const optimizedAvatar = await optimizeImageForUpload(profileData.profile_image, {
        maxDimension: 800,
        quality: 0.85,
      });
      formData.append('profile_image', optimizedAvatar);
    }

    try {
      await api.patch('auth/owner/profile/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success("Profile updated successfully!");
    } catch (err) {
      const data = err.response?.data;
      const msg = data?.detail || (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) || "Failed to update profile.";
      toast.error(msg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (passwordData.new_password !== passwordData.confirm_password) {
      toast.error("New passwords do not match!");
      return;
    }

    setIsSavingPassword(true);
    try {
      await api.post('auth/change-password/', {
        old_password: passwordData.current_password,
        new_password: passwordData.new_password
      });
      toast.success("Password changed successfully!");
      setPasswordData({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      const data = err.response?.data;
      const msg =
        data?.detail ||
        data?.old_password?.[0] ||
        data?.new_password?.[0] ||
        (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
        "Failed to change password.";
      toast.error(msg);
    } finally {
      setIsSavingPassword(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12 font-sans">
      <ToastContainer position="top-right" autoClose={3000} />

      <div>
        <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Profile & Security</h1>
        <p className="text-sm text-gray-500 font-medium mt-1">Manage your account settings and preferences.</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-b-2 border-blue-600 rounded-full animate-spin"></div>
        </div>
      ) : (
        <div className="space-y-8">
          
          {/* --- SECTION 1: PUBLIC PROFILE --- */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100">
              <h2 className="text-lg font-extrabold text-gray-900">Owner Profile</h2>
              <p className="text-sm text-gray-500 mt-1">This information may be displayed publicly to customers on your venue pages.</p>
            </div>

            <form onSubmit={handleProfileSubmit} className="p-6 space-y-6">
              
              {/* Avatar Upload */}
              <div className="flex items-center gap-6">
                <div className="relative group">
                  <div className="w-24 h-24 rounded-full bg-gray-100 border-2 border-gray-200 overflow-hidden flex items-center justify-center">
                    {imagePreview ? (
                      <img src={imagePreview} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      <User size={40} className="text-gray-400" />
                    )}
                  </div>
                  <label className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity">
                    <Camera size={20} className="text-white" />
                    <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
                  </label>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Profile Image</h3>
                  <p className="text-xs text-gray-500 mt-1">JPG, GIF or PNG. 1MB max.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Owner Name</label>
                  <input 
                    type="text" name="owner_name" required
                    value={profileData.owner_name} onChange={handleProfileChange}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Business Email</label>
                  <input 
                    type="email" name="business_email" required
                    value={profileData.business_email} onChange={handleProfileChange}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Business Phone</label>
                <input 
                  type="tel" name="business_phone" required
                  value={profileData.business_phone} onChange={handleProfileChange}
                  className="w-full md:w-1/2 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Short Bio (Optional)</label>
                <textarea 
                  name="bio" rows="3"
                  placeholder="Tell customers a bit about yourself or your hospitality experience..."
                  value={profileData.bio} onChange={handleProfileChange}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                ></textarea>
              </div>

              <div className="flex justify-end pt-2">
                <button type="submit" disabled={isSavingProfile} className="flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-gray-900 rounded-xl hover:bg-black disabled:opacity-50 transition-colors shadow-sm">
                  {isSavingProfile ? 'Saving...' : <><Save size={16} /> Save Profile</>}
                </button>
              </div>
            </form>
          </div>

          {/* --- SECTION 2: SECURITY (PASSWORD) --- */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex items-center gap-2">
              <ShieldCheck size={20} className="text-green-600" />
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">Security</h2>
                <p className="text-sm text-gray-500 mt-1">Update your password to keep your account secure.</p>
              </div>
            </div>

            <form onSubmit={handlePasswordSubmit} className="p-6 space-y-6">
              
              <div className="space-y-1.5 max-w-md">
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Current Password</label>
                <input 
                  type="password" name="current_password" required
                  value={passwordData.current_password} onChange={handlePasswordChange}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">New Password</label>
                  <input 
                    type="password" name="new_password" required minLength="8"
                    value={passwordData.new_password} onChange={handlePasswordChange}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Confirm New Password</label>
                  <input 
                    type="password" name="confirm_password" required minLength="8"
                    value={passwordData.confirm_password} onChange={handlePasswordChange}
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl outline-none focus:ring-2 focus:bg-white font-medium transition-all
                      ${passwordData.confirm_password && passwordData.new_password !== passwordData.confirm_password 
                        ? 'border-red-300 focus:ring-red-500' 
                        : 'border-gray-200 focus:ring-blue-500'}`
                    }
                  />
                  {passwordData.confirm_password && passwordData.new_password !== passwordData.confirm_password && (
                    <p className="text-xs font-bold text-red-500 flex items-center gap-1 mt-1"><AlertCircle size={12}/> Passwords do not match</p>
                  )}
                </div>
              </div>

              <div className="flex justify-start pt-2">
                <button 
                  type="submit" 
                  disabled={isSavingPassword || !passwordData.current_password || !passwordData.new_password} 
                  className="flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {isSavingPassword ? 'Updating...' : <><Lock size={16} /> Update Password</>}
                </button>
              </div>
            </form>
          </div>

        </div>
      )}
    </div>
  );
};

export default OwnerSettings;