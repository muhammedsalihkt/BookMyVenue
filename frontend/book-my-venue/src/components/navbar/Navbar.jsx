import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Search, Moon, Sun, Menu as MenuIcon, X as XIcon } from 'lucide-react';
import { authAPI } from '../../services/auth.api';
import api from '../../services/api';
import { isAuthenticated } from '../../services/isAuthenticated';
import { getMediaUrl } from '../../utils/media';
import noProfileImage from '../../assets/no_profile.jpg';

// Accept searchValue and onSearchChange as optional props
const Navbar = ({ searchValue, onSearchChange }) => {
  const [isLoggedIn, setIsLoggedIn] = useState(() => isAuthenticated());
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [profileImage, setProfileImage] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    const fetchProfile = async () => {
      try {
        const response = await api.get('auth/profile/');
        if (active && response) setProfileImage(response.data.profile_image);
      } catch {
        // Ignore profile thumbnail load error in navbar
      }
    };
    fetchProfile();
    return () => {
      active = false;
    };
  }, [isLoggedIn]);

  const handleLogout = async () => {
    try {
      const refreshToken = sessionStorage.getItem('refreshToken');
      if (refreshToken) await authAPI.logout(refreshToken);
      setIsLoggedIn(false);
    } catch (error) {
      console.error("Error during backend logout", error);
    } finally {
      sessionStorage.removeItem("accessToken");
      sessionStorage.removeItem("refreshToken");
      navigate('/login');
    }
  };

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  return (
    <nav className="sticky top-0 z-[100] bg-slate-50/80 dark:bg-slate-950/80 backdrop-blur-lg border-b border-slate-200/50 dark:border-white/10 px-5 md:px-10 lg:px-20 py-4 flex justify-between items-center transition-colors duration-300">
      
      {/* Logo */}
      <div className="flex items-center gap-2.5">
        <h1 className="text-2xl font-bold tracking-tight cursor-pointer text-slate-900 dark:text-white" onClick={() => navigate('/')}>
          BookMy<span className="text-[#DB2777]">Venue</span>
        </h1>
      </div>

      {/* --- CONDITIONALLY RENDERED SEARCH BAR --- */}
      {/* It will ONLY show if you pass the onSearchChange prop from the parent component */}
      {onSearchChange && (
        <div className="hidden lg:flex items-center rounded-full border px-4 py-2 w-[400px] bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-white/10 transition-colors">
          <Search size={18} className="text-slate-500 dark:text-slate-400" />
          <input 
            type="text" 
            name="search"
            value={searchValue}
            onChange={onSearchChange}
            placeholder="Search Kochi, Trivandrum, or Venue Name..." 
            className="bg-transparent border-none outline-none text-sm ml-3 w-full text-slate-900 placeholder-slate-500 dark:text-white dark:placeholder-slate-400"
          />
        </div>
      )}

      {/* Desktop Links (Hidden on mobile) */}
      <div className={`${isMobileMenuOpen ? 'flex absolute top-[70px] left-5 right-5 bg-white dark:bg-[#191830] flex-col p-5 rounded-xl border border-slate-200 dark:border-white/10 shadow-2xl gap-5' : 'hidden'} lg:flex lg:static lg:flex-row lg:gap-6 lg:bg-transparent lg:border-none lg:shadow-none lg:p-0 items-center`}>
        {isLoggedIn ? (
          <>
            <Link to="/" onClick={() => setIsMobileMenuOpen(false)} className="text-slate-500 dark:text-[#a0a0c0] font-medium hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors">Home</Link>
            <Link to="/venue" onClick={() => setIsMobileMenuOpen(false)} className="text-slate-500 dark:text-[#a0a0c0] font-medium hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors">Venues</Link>
            <Link to="/my-bookings" onClick={() => setIsMobileMenuOpen(false)} className="text-slate-500 dark:text-[#a0a0c0] font-medium hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors">Bookings</Link>
          </>
        ) : (
          <>
            <Link to="/" onClick={() => setIsMobileMenuOpen(false)} className="text-slate-500 dark:text-[#a0a0c0] font-medium hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors">Home</Link>
            <Link to="/venue" onClick={() => setIsMobileMenuOpen(false)} className="text-slate-500 dark:text-[#a0a0c0] font-medium hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors">Venues</Link>
          </>
        )}
        
        {/* Mobile Auth Actions (Inside Hamburger) */}
        <div className="flex flex-col gap-4 w-full border-t border-slate-200 dark:border-white/10 pt-5 items-center lg:hidden">
          {isLoggedIn ? (
            <>
              <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-slate-200 dark:border-white/10 cursor-pointer bg-slate-100 dark:bg-[#080716] flex items-center justify-center" onClick={() => { navigate('/customer-profile'); setIsMobileMenuOpen(false); }}>
                {profileImage ? <img src={getMediaUrl(profileImage)} alt="Profile" 
                              className="w-full h-full object-cover bg-white"/> : <span className="text-lg opacity-70">👤</span>}
              </div>
              <button className="w-full bg-pink-600 dark:bg-[#EA327A] text-white py-2.5 rounded-lg font-medium" onClick={handleLogout}>Logout</button>
            </>
          ) : (
            <>
              <button className="w-full bg-transparent border border-slate-200 dark:border-white/20 text-slate-900 dark:text-white py-2.5 rounded-lg font-medium" onClick={() => { navigate('/login'); setIsMobileMenuOpen(false); }}>Log In</button>
              <button className="w-full bg-pink-600 dark:bg-[#EA327A] text-white py-2.5 rounded-lg font-medium" onClick={() => { navigate('/register'); setIsMobileMenuOpen(false); }}>Sign Up</button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button className="flex items-center justify-center w-10 h-10 rounded-full border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white hover:border-pink-600 dark:hover:border-[#EA327A] hover:text-pink-600 dark:hover:text-[#EA327A] transition-colors" onClick={toggleTheme} aria-label="Toggle Theme">
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        {/* Desktop Auth Actions */}
        <div className="hidden lg:flex items-center gap-4">
          {isLoggedIn ? (
            <>
              <div className="w-[42px] h-[42px] rounded-full overflow-hidden border-2 border-slate-200 dark:border-white/10 cursor-pointer transition-transform hover:scale-105 hover:border-pink-600 dark:hover:border-[#EA327A] shrink-0" onClick={() => navigate('/customer-profile')}>
                <img src={getMediaUrl(profileImage, noProfileImage)} alt="Profile" className="w-full h-full object-cover bg-white" />
              </div>
              <button className="bg-pink-600 dark:bg-[#EA327A] text-white px-6 py-2.5 rounded-lg font-medium transition-colors hover:opacity-90" onClick={handleLogout}>Logout</button>
            </>
          ) : (
            <>
              <button className="bg-transparent border border-slate-200 dark:border-white/20 text-slate-900 dark:text-white px-6 py-2.5 rounded-lg font-medium transition-colors hover:bg-slate-100 dark:hover:bg-white/5" onClick={() => navigate('/login')}>Log In</button>
              <button className="bg-pink-600 dark:bg-[#EA327A] text-white px-6 py-2.5 rounded-lg font-medium transition-colors hover:opacity-90" onClick={() => navigate('/register')}>Sign Up</button>
            </>
          )}
        </div>

        <button className="lg:hidden flex items-center justify-center text-slate-900 dark:text-white" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}>
          {isMobileMenuOpen ? <XIcon size={24} /> : <MenuIcon size={24} />}
        </button>
      </div>
    </nav>
  );
};

export default Navbar;