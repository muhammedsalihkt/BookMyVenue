import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../../components/navbar/Navbar'; // Make sure this path is correct

import { 
  Search, MapPin, Star, Loader2, CheckCircle2,
  Filter, ChevronLeft, ChevronRight
} from 'lucide-react';
import api from '../../services/api'; 
import { getMediaUrl } from '../../utils/media';
import noImage from '../../assets/no_image.jpg';
import Footer from '../../components/footer/Footer';
import { VenueCardSkeletonGrid } from '../../components/common/LoadingScreen';

const VenueSearchList = () => {
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [availableCategories, setAvailableCategories] = useState([]);

  const navigate = useNavigate();

  // --- Pagination State ---
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [isLocating, setIsLocating] = useState(false);
  
  // --- Master State for Advanced Filters ---
  const [searchParams, setSearchParams] = useSearchParams();

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    city: searchParams.get('city') || '',
    categories: searchParams.getAll('categories') || [], // This holds UUID strings
    min_price: searchParams.get('min_price') || '',
    max_price: searchParams.get('max_price') || '',
    min_capacity: searchParams.get('min_capacity') || '',
    min_rating: searchParams.get('min_rating') || '',
    available_date: searchParams.get('available_date') || '',
    lat: searchParams.get('lat') || '',
    lng: searchParams.get('lng') || '',
    radius: searchParams.get('radius') || 15,
  });

  useEffect(() => {
    const availableCategoriesFetch = async () => {
      try {
        const res = await api.get('venue/categories/');
        setAvailableCategories(res.data);
      } catch (error) {
        console.error(error);
      }
    };
    availableCategoriesFetch();
  }, []);

  useEffect(() => {
    let active = true;
    const fetchFilteredVenues = async () => {
      setLoading(true);
      setFetchError('');
      try {
        const params = new URLSearchParams();
        params.append('page', currentPage);
        
        if (filters.search) params.append('search', filters.search);
        if (filters.city) params.append('city', filters.city);
        if (filters.min_capacity) params.append('min_capacity', filters.min_capacity);
        if (filters.min_rating) params.append('min_rating', filters.min_rating);
        if (filters.available_date) params.append('available_date', filters.available_date);
        if (filters.lat && filters.lng) {
          params.append('lat', filters.lat);
          params.append('lng', filters.lng);
          params.append('radius', filters.radius);
        }
        if (filters.min_price) params.append('min_price', filters.min_price);
        if (filters.max_price) params.append('max_price', filters.max_price);
        
        filters.categories.forEach(catId => {
          params.append('categories', catId);
        });

        const response = await api.get(`venue/?${params.toString()}`);
        if (!active) return;
        const list = response.data.results || response.data;
        setVenues(list);
        
        if (response.data.count !== undefined) {
          setTotalItems(response.data.count);
          setTotalPages(Math.max(1, Math.ceil(response.data.count / 12)));
        } else {
          setTotalItems(list.length);
          setTotalPages(1);
        }
      } catch (error) {
        if (active) {
          console.error("Error fetching venues:", error);
          setFetchError('Unable to load venues right now. Please try again.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const delayDebounceFn = setTimeout(() => {
      fetchFilteredVenues();
    }, 350);

    return () => {
      active = false;
      clearTimeout(delayDebounceFn);
    };
  }, [filters, currentPage, retryNonce]); 

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setCurrentPage(1);
    setFilters(prev => {
      if (name === 'city') {
        return { ...prev, city: value, lat: '', lng: '' };
      }
      return { ...prev, [name]: value };
    });
  };

  const handleCategoryToggle = (categoryId) => {
    setCurrentPage(1);
    setFilters(prev => {
      const currentCats = prev.categories;
      // Since it's a UUID string, standard .includes() works perfectly
      if (currentCats.includes(categoryId)) {
        return { ...prev, categories: currentCats.filter(id => id !== categoryId) };
      } else {
        return { ...prev, categories: [...currentCats, categoryId] };
      }
    });
  };

  const clearFilters = () => {
    setCurrentPage(1);
    setFilters({
      search: '', city: '', categories: [], min_price: '', max_price: '',
      min_capacity: '', min_rating: '', available_date: '', lat: '', lng: '', radius: 15
    });
    setSearchParams({});
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrentPage(1);
        setFilters(prev => ({
          ...prev,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          radius: prev.radius || 15,
          city: '' 
        }));
        setIsLocating(false);
      },
      (error) => {
        console.error(error);
        alert("Unable to retrieve your location.");
        setIsLocating(false);
      }
    );
  };

  return (
    <div className="min-h-screen font-['Inter',_sans-serif] transition-colors duration-300 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
      
      {/* 
        COMMON NAVBAR IMPORTED HERE 
        Passing searchValue and onSearchChange triggers the Search bar inside the Nav
      */}
      <Navbar 
        searchValue={filters.search} 
        onSearchChange={handleFilterChange} 
      />

      <main className="max-w-7xl mx-auto p-4 md:p-8 flex flex-col lg:flex-row gap-8">
        
        {/* Mobile Filter Toggle & Search */}
        <div className="lg:hidden flex flex-col gap-4">
          <div className="flex items-center rounded-xl border px-4 py-3 w-full bg-white border-slate-200 dark:bg-slate-800 dark:border-white/10">
            <Search size={18} className="text-slate-500 dark:text-slate-400" />
            <input 
              type="text" 
              name="search"
              value={filters.search}
              onChange={handleFilterChange}
              placeholder="Search Venues..." 
              className="bg-transparent border-none outline-none text-sm ml-3 w-full text-slate-900 placeholder-slate-500 dark:text-white dark:placeholder-slate-400"
            />
          </div>
          <button 
            onClick={() => setShowMobileFilters(!showMobileFilters)}
            className="flex items-center justify-center gap-2 p-3 rounded-xl border font-bold bg-white border-slate-200 text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white transition-colors"
          >
            <Filter size={18} /> {showMobileFilters ? 'Hide Filters' : 'Show Filters'}
          </button>
        </div>

        {/* --- ADVANCED FILTER SIDEBAR --- */}
        <aside className={`${showMobileFilters ? 'block' : 'hidden'} lg:block w-full lg:w-[280px] shrink-0 space-y-8 lg:sticky lg:top-[90px] h-fit lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] pb-10`}>
          
          <div className="flex justify-between items-center">
            <h3 className="text-xl font-bold">Filters</h3>
            <button onClick={clearFilters} className="text-pink-600 text-sm font-semibold hover:underline">Clear all</button>
          </div>

          {/* Location / Nearby Filter */}
          <div className="pb-6 border-b border-slate-200 dark:border-white/5">
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 text-slate-500 dark:text-slate-400">Location</h4>
            <input
              type="text"
              name="city"
              value={filters.city}
              onChange={handleFilterChange}
              placeholder="Filter by city..."
              className="w-full p-3 mb-3 rounded-xl border outline-none focus:border-pink-600 transition-colors bg-slate-100 border-slate-200 text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white"
            />
            <button 
              onClick={handleGetLocation}
              disabled={isLocating}
              className={`w-full flex items-center justify-center gap-2 p-3 rounded-xl border font-bold cursor-pointer transition-all mb-4 ${
                filters.lat 
                  ? 'bg-green-500/10 border-green-500 text-green-600 dark:text-green-400' 
                  : 'bg-slate-100 border-slate-200 text-slate-900 hover:border-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-white dark:hover:border-pink-600'
              }`}
            >
              {isLocating ? <Loader2 className="animate-spin" size={18} /> : <MapPin size={18} />}
              {filters.lat ? 'Location Captured ✓' : 'Use My Current Location'}
            </button>

            {filters.lat && (
              <div className="animate-fade-in transition-opacity duration-300 space-y-2">
                <div className="flex justify-between text-xs font-bold mb-2">
                  <span className="text-slate-500 dark:text-slate-400">Search Radius</span>
                  <span className="text-pink-600">{filters.radius} km</span>
                </div>
                <input 
                  type="range" 
                  name="radius"
                  min="5" max="100" step="5"
                  value={filters.radius}
                  onChange={handleFilterChange}
                  className="w-full accent-pink-600 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(1);
                    setFilters(prev => ({ ...prev, lat: '', lng: '' }));
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-pink-600"
                >
                  Clear current location
                </button>
              </div>
            )}
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 text-slate-500 dark:text-slate-400">Availability Date</h4>
            <input 
              type="date" 
              name="available_date"
              min={new Date().toLocaleDateString('en-CA')}
              value={filters.available_date}
              onChange={handleFilterChange}
              className="w-full p-3 rounded-xl border cursor-pointer outline-none focus:border-pink-600 transition-colors bg-slate-100 border-slate-200 text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white"
            />
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 text-slate-500 dark:text-slate-400">Venue Type</h4>
            <div className="space-y-3">
              {availableCategories.map(cat => (
                <label key={cat.id} className="flex items-center gap-3 cursor-pointer group">
                  <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${
                    filters.categories.includes(cat.id)
                      ? 'bg-pink-600 border-pink-600' 
                      : 'bg-white border-slate-200 dark:bg-slate-800 dark:border-white/10'
                  }`}>
                    {filters.categories.includes(cat.id) && <CheckCircle2 size={14} className="text-white" />}
                  </div>
                  
                  {/* FIX: Restored the hidden input so the label is clickable! */}
                  <input 
                    type="checkbox" 
                    className="hidden" 
                    checked={filters.categories.includes(cat.id)}
                    onChange={() => handleCategoryToggle(cat.id)}
                  />
                  
                  <span className="text-sm font-medium text-slate-500 group-hover:text-slate-900 dark:text-slate-400 dark:group-hover:text-white transition-colors">{cat.name}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Max Price ({filters.max_price ? `₹${filters.max_price}` : 'Any'})
              </h4>
              {filters.max_price && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(1);
                    setFilters(prev => ({ ...prev, max_price: '' }));
                  }}
                  className="text-xs font-semibold text-pink-600 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <input 
              type="range" 
              name="max_price"
              min="500" max="200000" step="500"
              value={filters.max_price || 200000}
              onChange={handleFilterChange}
              className="w-full accent-pink-600 cursor-pointer"
            />
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 text-slate-500 dark:text-slate-400">Minimum Capacity</h4>
            <div className="grid grid-cols-2 gap-2">
              {['50', '200', '500', '1000'].map(cap => (
                <button 
                  key={cap}
                  onClick={() => {
                    setCurrentPage(1);
                    setFilters(prev => ({ ...prev, min_capacity: prev.min_capacity === cap ? '' : cap }));
                  }}
                  className={`py-2 rounded-lg border text-sm font-medium transition-colors ${
                    filters.min_capacity === cap 
                      ? 'bg-pink-600/10 border-pink-600 text-pink-600' 
                      : 'border-slate-200 text-slate-500 hover:border-slate-400 dark:border-white/10 dark:text-slate-400 dark:hover:border-slate-300'
                  }`}
                >
                  {cap}+ Guests
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Rating</h4>
              {filters.min_rating && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(1);
                    setFilters(prev => ({ ...prev, min_rating: '' }));
                  }}
                  className="text-xs font-semibold text-pink-600 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="space-y-3">
              {[4.5, 4.0, 3.0].map(rating => (
                <label key={rating} className="flex items-center gap-3 cursor-pointer group">
                  <div className={`w-4 h-4 rounded-full flex items-center justify-center border transition-colors ${
                    Number(filters.min_rating) === rating 
                      ? 'border-pink-600' 
                      : 'border-slate-300 dark:border-white/20'
                  }`}>
                    {Number(filters.min_rating) === rating && <div className="w-2 h-2 rounded-full bg-pink-600" />}
                  </div>
                  
                  {/* FIX: Restored the hidden input so the label is clickable! */}
                  <input 
                    type="radio" 
                    name="min_rating"
                    value={rating}
                    checked={Number(filters.min_rating) === rating}
                    onChange={handleFilterChange}
                    className="hidden" 
                  />
                  
                  <span className="text-sm font-medium text-slate-500 group-hover:text-slate-900 dark:text-slate-400 dark:group-hover:text-white transition-colors">{rating}+ ⭐</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* --- RESULTS SECTION --- */}
        <section className="flex-1">
          <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 gap-4">
            <div>
              <h1 className="text-3xl font-bold mb-1">
                {loading ? 'Finding Venues...' : `${totalItems} Venues Found`}
              </h1>
              <p className="text-slate-500 dark:text-slate-400">Based on your selected filters</p>
            </div>
          </header>

          {loading ? (
            <VenueCardSkeletonGrid count={6} />
          ) : fetchError ? (
            <div className="text-center py-16 px-6 bg-white border border-red-200 rounded-2xl dark:bg-slate-900 dark:border-red-500/30">
              <h3 className="text-xl font-bold text-red-600 dark:text-red-400 mb-2">Unable to Load Venues</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">{fetchError}</p>
              <button
                type="button"
                onClick={() => setRetryNonce(prev => prev + 1)}
                className="px-5 py-2.5 bg-pink-600 text-white rounded-xl text-sm font-semibold hover:bg-pink-500 transition-colors cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : venues.length === 0 ? (
            <div className="text-center py-20 bg-white border border-slate-200 rounded-2xl dark:bg-slate-900 dark:border-white/10">
              <h3 className="text-xl font-bold text-slate-500 dark:text-slate-400">No venues found matching your criteria.</h3>
              <button onClick={clearFilters} className="mt-4 text-pink-600 font-semibold hover:underline">Clear all filters</button>
            </div>
          ) : (
            <>
              {/* Venues Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {venues.map((venue) => (
                  <article 
                    key={venue.id} 
                    className="flex flex-col rounded-2xl border transition-all duration-300 hover:-translate-y-1 overflow-hidden
                      bg-white border-slate-200 shadow-md hover:shadow-xl hover:shadow-pink-600/10 
                      dark:bg-slate-900/50 dark:backdrop-blur-md dark:border-white/10 dark:shadow-[0_10px_25px_-5px_rgba(0,0,0,0.5)] dark:hover:shadow-pink-600/20"
                  >
                    <div className="relative h-48 bg-slate-200 dark:bg-slate-800">
                      <img src={getMediaUrl(venue?.cover_image, noImage)} alt={venue.name} className="w-full h-full object-cover" />
                      {venue.is_featured && (
                        <span className="absolute top-3 left-3 bg-black/70 backdrop-blur-md text-white text-xs font-bold px-3 py-1 rounded-md">
                          Featured
                        </span>
                      )}
                    </div>
                    
                    <div className="p-5 flex flex-col flex-1">
                      <div className="flex justify-between items-start mb-2">
                        <h3 className="font-bold text-lg leading-tight line-clamp-1">{venue.name}</h3>
                        <div className="flex items-center gap-1 text-sm font-bold text-yellow-500 bg-yellow-500/10 px-2 py-0.5 rounded">
                          <Star size={12} className="fill-yellow-500" /> {venue.average_rating}
                        </div>
                      </div>
                      
                      <p className="text-sm flex items-center gap-1.5 mb-4 text-slate-500 dark:text-slate-400">
                        <MapPin size={14} className="text-pink-600" /> {venue.city}{venue.district ? `, ${venue.district}` : ''}
                      </p>
                      
                      <div className="mt-auto flex justify-between items-end pt-4 border-t border-slate-100 dark:border-white/5">
                        <div>
                          <span className="text-xs block mb-1 text-slate-500 dark:text-slate-400">Starting from</span>
                          <div className="text-xl font-bold text-pink-600">₹{venue.starting_price || '---'}</div>
                        </div>
                        <button 
                          className="px-4 py-2 bg-gradient-to-r from-pink-600 to-pink-500 text-white text-sm font-bold cursor-pointer rounded-lg hover:opacity-90 transition-opacity shadow-lg shadow-pink-600/20" 
                          onClick={() => navigate(`/venue-details/${venue.id}`)}
                        >
                          View Details
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              {/* DYNAMIC PAGINATION CONTROLS */}
              {totalPages > 1 && (
                <div className="flex justify-center items-center gap-2 mt-12">
                  <button 
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-all ${
                      currentPage === 1 
                        ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-800 dark:border-white/10 dark:text-slate-600' 
                        : 'bg-white border-slate-200 text-slate-700 hover:border-pink-600 hover:text-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-slate-300 dark:hover:border-pink-600'
                    }`}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  
                  {[...Array(totalPages)].map((_, i) => {
                    const pageNum = i + 1;
                    return (
                      <button 
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-10 h-10 flex items-center justify-center rounded-xl font-bold transition-all border ${
                          currentPage === pageNum 
                            ? 'bg-pink-600 text-white border-pink-600 shadow-md shadow-pink-600/30' 
                            : 'bg-white border-slate-200 text-slate-700 hover:border-pink-600 hover:text-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-slate-300 dark:hover:border-pink-600'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  <button 
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-all ${
                      currentPage === totalPages 
                        ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-800 dark:border-white/10 dark:text-slate-600' 
                        : 'bg-white border-slate-200 text-slate-700 hover:border-pink-600 hover:text-pink-600 dark:bg-slate-800 dark:border-white/10 dark:text-slate-300 dark:hover:border-pink-600'
                    }`}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}
            </>
          )}
        </section>

      </main>
      <Footer/>
    </div>
  );
};

export default VenueSearchList;