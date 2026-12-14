import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import bannerImage from '../../../assets/venue-banner.png';
import api from '../../../services/api';

import Navbar from '../../../components/navbar/Navbar'; 
import Footer from '../../../components/footer/Footer';

const HomePage = () => {
  const navigate = useNavigate();

  const [searchLocation, setSearchLocation] = useState('');
  const [searchDate, setSearchDate] = useState('');
  const [selectedCategories, setSelectedCategories] = useState([]); 
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState('');

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const response = await api.get('venue/categories/');
        setCategories(response.data);
        setCategoriesError('');
      } catch {
        setCategoriesError('Could not load event categories right now.');
      }
    };
    fetchCategories();
  }, []);

  const handleCategoryToggle = (categoryId) => {
    setSelectedCategories(prev => {
      if (prev.includes(categoryId)) {
        return prev.filter(id => id !== categoryId);
      } else {
        return [...prev, categoryId];
      }
    });
  };

  const handleSearch = () => {
    const params = new URLSearchParams();
    if (searchLocation) params.append('city', searchLocation);
    if (searchDate) params.append('available_date', searchDate);
    selectedCategories.forEach(catId => {
      params.append('categories', catId);
    });
    navigate(`/venue?${params.toString()}`);
  };

  return (
    <div className="font-['Poppins',_sans-serif] bg-slate-50 dark:bg-[#080716] text-slate-900 dark:text-white transition-colors duration-300 min-h-screen flex flex-col">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Caveat:wght@600&display=swap');
      `}</style>

      {/* 1. STICKY NAVBAR */}
      <Navbar />

      {/* Main Content Area */}
      <div className="px-5 md:px-10 lg:px-20 relative overflow-x-hidden flex-grow [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        
        {/* Background Glows */}
        <div className="absolute top-[10%] -right-[10%] w-[500px] h-[500px] bg-[radial-gradient(circle,_#DB2777_0%,_transparent_70%)] dark:bg-[radial-gradient(circle,_#EA327A_0%,_transparent_70%)] opacity-5 dark:opacity-15 z-0 pointer-events-none"></div>
        <div className="absolute bottom-[10%] -left-[10%] w-[600px] h-[600px] bg-[radial-gradient(circle,_#6C3FFF_0%,_transparent_70%)] opacity-5 dark:opacity-15 z-0 pointer-events-none"></div>

        {/* HERO SECTION */}
        <main className="flex flex-col md:flex-row items-center min-h-[80vh] gap-14 md:gap-10 relative z-10 py-10 md:py-0 text-center md:text-left">
          
          {/* Left Column */}
          <div className="flex-[1.2] z-10 w-full">
            <span className="text-pink-600 dark:text-[#EA327A] font-semibold text-lg">Discover. Compare. Book.</span>
            <h1 className="text-4xl md:text-6xl leading-[1.1] my-5 font-bold">
              Book the Perfect <span className="text-pink-600 dark:text-[#EA327A]">Venue</span> for Every Occasion
            </h1>
            <p className="text-slate-500 dark:text-[#a0a0c0] text-lg max-w-[480px] mx-auto md:mx-0 mb-10">
              From intimate gatherings to grand celebrations, 
              find the perfect venue that brings your event to life.
            </p>

            {/* Search Box */}
            <div className="bg-white/90 dark:bg-[#191830]/80 backdrop-blur-xl border border-slate-200 dark:border-white/10 p-5 md:px-8 md:py-5 rounded-2xl flex flex-col md:flex-row items-stretch md:items-center gap-4 md:gap-6 w-full md:w-fit shadow-xl mx-auto md:mx-0">
              <div className="flex flex-col flex-1 items-start text-left">
                <label className="text-xs text-slate-500 dark:text-[#a0a0c0] mb-1"><span className="mr-1">📍</span> Location</label>
                <input 
                  type="text" 
                  className="bg-transparent border-none text-slate-900 dark:text-white outline-none text-base w-full placeholder:text-slate-400"
                  placeholder="Search location" 
                  value={searchLocation}
                  onChange={(e) => setSearchLocation(e.target.value)}
                />
              </div>
              
              <div className="h-[1px] md:h-10 w-full md:w-[1px] bg-slate-200 dark:border-white/10"></div>
              
              <div className="flex flex-col flex-1 items-start text-left">
                <label className="text-xs text-slate-500 dark:text-[#a0a0c0] mb-1"><span className="mr-1">📅</span> Date</label>
                <input 
                  type="text" 
                  className="bg-transparent border-none text-slate-900 dark:text-white outline-none text-base w-full placeholder:text-slate-400"
                  placeholder="Select date" 
                  min={new Date().toLocaleDateString('en-CA')}
                  onFocus={(e) => e.target.type = 'date'} 
                  onBlur={(e) => { if (!e.target.value) e.target.type = 'text'; }}
                  value={searchDate}
                  onChange={(e) => setSearchDate(e.target.value)}
                />
              </div>
              
              <button className="bg-pink-600 dark:bg-[#EA327A] text-white px-8 py-4 rounded-xl font-semibold whitespace-nowrap transition-colors hover:opacity-90 w-full md:w-auto" onClick={handleSearch}>
                Search Venues
              </button>
            </div>

            {/* Categories Scroll */}
            <div className="mt-8 w-full max-w-full">
              <p className="text-sm font-semibold opacity-80 mb-3 text-left">Popular Event Types</p>
              {categoriesError ? (
                <p className="text-xs text-red-500 text-left">{categoriesError}</p>
              ) : (
                <div className="flex gap-3 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      className={`px-4 py-2 rounded-full border text-sm whitespace-nowrap transition-all 
                        ${selectedCategories.includes(cat.id) 
                          ? 'bg-pink-600 dark:bg-[#EA327A] text-white border-pink-600 dark:border-[#EA327A]' 
                          : 'bg-transparent border-slate-200 dark:border-white/10 hover:border-pink-600 dark:hover:border-[#EA327A]'
                        }`}
                      onClick={() => handleCategoryToggle(cat.id)}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column (Visual) */}
          <div className="flex-1 flex justify-center md:justify-end items-center w-full relative">
            <div className="relative w-full max-w-[400px] md:max-w-[550px] aspect-[11/12] h-auto">
              <svg className="absolute top-0 left-0 w-full h-full z-10 pointer-events-none drop-shadow-[0_0_8px_rgba(234,50,122,0.5)]" viewBox="0 0 500 600" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M480 20C300 30 100 150 80 300C60 450 250 550 480 580" stroke="currentColor" className="text-pink-600 dark:text-[#EA327A]" strokeWidth="6" strokeLinecap="round" />
              </svg>

              <div className="w-full h-full drop-shadow-[-20px_0_30px_rgba(234,50,122,0.2)]">
                <div className="w-full h-full [clip-path:polygon(15%_0%,_100%_0%,_100%_100%,_25%_100%,_10%_50%)] [-webkit-mask-image:linear-gradient(to_left,black_80%,transparent_100%)] [mask-image:linear-gradient(to_left,black_80%,transparent_100%)]">
                  <img src={bannerImage} alt="Venue" className="w-full h-full object-cover" />
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      <div className="relative z-10 w-full px-5 md:px-10 lg:px-20 bg-slate-50 dark:bg-[#080716] text-slate-900 dark:text-white transition-colors duration-300">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8 border-t border-slate-200 dark:border-white/10 py-10">
        
        <div className="flex gap-4 items-center">
          <span className="text-2xl text-pink-600 dark:text-[#EA327A] border border-dashed border-pink-600 dark:border-[#EA327A] w-12 h-12 flex items-center justify-center rounded-full shrink-0">🏛️</span> 
          <div className="text-left">
            <h4 className="text-sm font-semibold m-0">Wide Range of Venues</h4>
            <p className="text-xs text-slate-500 dark:text-[#a0a0c0] m-0">From budget to luxury</p>
          </div>
        </div>

        <div className="flex gap-4 items-center">
          <span className="text-2xl text-pink-600 dark:text-[#EA327A] border border-dashed border-pink-600 dark:border-[#EA327A] w-12 h-12 flex items-center justify-center rounded-full shrink-0">💰</span> 
          <div className="text-left">
            <h4 className="text-sm font-semibold m-0">Best Price Guarantee</h4>
            <p className="text-xs text-slate-500 dark:text-[#a0a0c0] m-0">Get the best deals</p>
          </div>
        </div>

        <div className="flex gap-4 items-center">
          <span className="text-2xl text-pink-600 dark:text-[#EA327A] border border-dashed border-pink-600 dark:border-[#EA327A] w-12 h-12 flex items-center justify-center rounded-full shrink-0">🔒</span> 
          <div className="text-left">
            <h4 className="text-sm font-semibold m-0">Secure Booking</h4>
            <p className="text-xs text-slate-500 dark:text-[#a0a0c0] m-0">100% safe & hassle-free</p>
          </div>
        </div>

        <div className="flex gap-4 items-center">
          <span className="text-2xl text-pink-600 dark:text-[#EA327A] border border-dashed border-pink-600 dark:border-[#EA327A] w-12 h-12 flex items-center justify-center rounded-full shrink-0">📞</span> 
          <div className="text-left">
            <h4 className="text-sm font-semibold m-0">24/7 Support</h4>
            <p className="text-xs text-slate-500 dark:text-[#a0a0c0] m-0">We're here to help</p>
          </div>
        </div>

      </div>
      
      <div className="font-['Caveat',_cursive] text-4xl md:text-[2.8rem] text-center text-pink-600 dark:text-[#EA327A] pb-12">
        Book More. Worry Less. Celebrate Best.
      </div>
    </div>
      
      {/* 3. GLOBAL FOOTER */}
      <Footer/>
    </div>
  );
};

export default HomePage;