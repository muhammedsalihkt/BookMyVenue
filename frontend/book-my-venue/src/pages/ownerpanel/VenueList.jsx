import { useEffect, useState } from 'react';
import { Plus, MapPin, Star, Edit, LayoutList, CalendarDays, Image as ImageIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/media';

const VenueList = () => {
  const [venues, setVenues] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const loadVenues = async () => {
      try {
        const response = await api.get('venue/owner/venues/');
        if (active) {
          setVenues(response.data);
          setError(null);
        }
      } catch (err) {
        console.error("Error fetching venues:", err);
        if (active) setError("Failed to load venues. Please try again.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadVenues();
    return () => {
      active = false;
    };
  }, []);

  // Helper function to extract the cover image
  const getCoverImage = (images) => {
    if (!images || images.length === 0) return null;
    const cover = images.find(img => img.is_cover);
    return cover ? cover.image : images[0].image;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-b-2 border-blue-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-red-700 bg-red-50 rounded-lg">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Venues</h1>
          <p className="text-sm text-gray-500">Manage your properties and spaces.</p>
        </div>
        <Link 
          to="/owner/venues/create" 
          className="flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus size={18} />
          Add New Venue
        </Link>
      </div>

      {/* Venues Grid */}
      {venues.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-white border border-gray-200 border-dashed rounded-xl">
          <ImageIcon size={48} className="text-gray-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-900">No venues yet</h3>
          <p className="text-gray-500 mb-4">Get started by creating your first venue.</p>
          <Link 
            to="/owner/venues/create" 
            className="text-blue-600 hover:underline font-medium"
          >
            Create Venue
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {venues.map((venue) => {
            const coverImg = getCoverImage(venue.images);
            
            return (
              <div key={venue.id} className="flex flex-col overflow-hidden bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                
                {/* Image Section */}
                <div className="relative h-48 bg-gray-100 cursor-pointer"
                onClick={()=>navigate(`/owner/venues/${venue.id}/images`)}
                >
                  {coverImg ? (
                    <img 
                      src={getMediaUrl(coverImg)} 
                      alt={venue.name} 
                      className="object-cover w-full h-full"
                      
                    />
                  ) : (
                    <div className="flex items-center justify-center w-full h-full text-gray-400">
                      <ImageIcon size={32} />
                    </div>
                  )}
                  {venue.status && (
                    <span className={`absolute top-3 left-3 px-2.5 py-1 text-xs font-bold rounded-full shadow-sm ${
                      venue.status === 'APPROVED'
                        ? 'bg-green-100 text-green-700'
                        : venue.status === 'REJECTED' || venue.status === 'SUSPENDED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {venue.status}
                    </span>
                  )}
                </div>

                {/* Content Section */}
                <div className="flex flex-col flex-1 p-5">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="text-lg font-bold text-gray-900 line-clamp-1">
                      {venue.name}
                    </h3>
                    <div className="flex items-center gap-1 text-sm font-medium text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded">
                      <Star size={14} className="fill-current" />
                      <span>{venue.average_rating}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-sm text-gray-500 mb-4">
                    <MapPin size={16} />
                    <span className="line-clamp-1">{venue.city}{venue.district ? `, ${venue.district}` : ''}</span>
                  </div>

                  <div className="text-sm text-gray-600 mb-4 bg-gray-50 p-2 rounded">
                    <span className="font-semibold text-gray-900">{venue.units?.length || 0}</span> Bookable Units inside
                  </div>

                  {venue.status === 'REJECTED' && venue.rejection_reason && (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-200 p-2 rounded mb-4">
                      <strong>Rejected:</strong> {venue.rejection_reason}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4 border-t border-gray-100">
                    <Link 
                      to={`/owner/venues/${venue.id}/edit`}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors"
                    >
                      <Edit size={16} />
                      Edit
                    </Link>
                    
                    <div className="flex gap-2">
                      <Link 
                        to={`/owner/venues/${venue.id}/images`}
                        title="Manage Gallery"
                        className="p-1.5 text-gray-500 hover:text-purple-600 hover:bg-purple-50 rounded transition-colors"
                      >
                        <ImageIcon size={20} />
                      </Link>
                      <Link 
                        to={`/owner/venues/${venue.id}/units`}
                        title="Manage Units"
                        className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                      >
                        <LayoutList size={20} />
                      </Link>
                      <Link 
                        to={`/owner/bookings?venue=${venue.id}`}
                        title="View Bookings"
                        className="p-1.5 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
                      >
                        <CalendarDays size={20} />
                      </Link>
                    </div>
                  </div>
                </div>
                
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default VenueList;