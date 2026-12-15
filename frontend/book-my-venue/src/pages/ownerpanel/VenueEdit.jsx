import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, MapPin, Info, ShieldAlert, Plus, Trash2, CheckSquare, Layers } from 'lucide-react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import api from '../../services/api';
import { SectionLoader } from '../../components/common/LoadingScreen';
import AmenityIcon from '../../utils/amenityIcons';

// Fix for React-Leaflet default marker icons
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
let DefaultIcon = L.icon({
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

// Helper component for map clicks
const LocationPicker = ({ position, setPosition }) => {
  useMapEvents({
    click(e) {
      setPosition({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return position ? <Marker position={position} /> : null;
};

const VenueEdit = () => {
  const { id: venueId } = useParams();
  const navigate = useNavigate();
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);

  // Reference Data
  const [categories, setCategories] = useState([]);
  const [amenitiesList, setAmenitiesList] = useState([]);
  
  // Multi-Select States
  const [selectedAmenities, setSelectedAmenities] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]); // NEW: State for multiple categories

  // Form States (Removed 'category' since it's now handled by selectedCategories)
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    address_line_1: '',
    address_line_2: '',
    landmark: '',
    city: '',
    district: '',
    postal_code: '',
    is_active: true,
  });

  const [mapPosition, setMapPosition] = useState({ lat: 10.8505, lng: 76.2711 });
  const [mapLoaded, setMapLoaded] = useState(false);

  // Rules State
  const [rules, setRules] = useState([]);
  const [newRule, setNewRule] = useState({ title: '', description: '' });
  const [isAddingRule, setIsAddingRule] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setIsLoading(true);
        // Fetch Categories and Amenities in parallel
        const [catRes, platformAmenRes, ownerAmenRes] = await Promise.all([
          api.get('venue/categories/'),
          api.get('venue/amenities/'),
          api.get('venue/owner/amenity/')
        ]);
        setCategories(catRes.data);
        const mergedMap = new Map();
        [...(platformAmenRes.data || []), ...(ownerAmenRes.data || [])].forEach(item => {
          mergedMap.set(item.id, item);
        });
        const mergedAmenities = Array.from(mergedMap.values());
        setAmenitiesList(mergedAmenities);

        // Fetch existing venue details
        const response = await api.get(`venue/owner/venues/${venueId}/`);
        const venue = response.data;
        
        // Populate main form
        setFormData({
          name: venue.name || '',
          description: venue.description || '',
          address_line_1: venue.address_line_1 || '',
          address_line_2: venue.address_line_2 || '',
          landmark: venue.landmark || '',
          city: venue.city || '',
          district: venue.district || '',
          postal_code: venue.postal_code || '',
          is_active: Boolean(venue.is_active),
        });

        // Set Map Position
        if (venue.latitude && venue.longitude) {
          setMapPosition({ 
            lat: parseFloat(venue.latitude), 
            lng: parseFloat(venue.longitude) 
          });
        }
        setMapLoaded(true);

        // NEW: Map existing categories to selectedCategories array
        // Handles both old (single category) and new (array of categories) backend responses gracefully
        let activeCatIds = [];
        if (Array.isArray(venue.categories)) {
           // If backend returns an array of IDs or objects
           activeCatIds = venue.categories.map(c => typeof c === 'object' ? c.id : c);
        } else if (venue.category) {
           // Fallback if backend still returns a single object temporarily
           activeCatIds = [venue.category?.id || venue.category];
        }
        setSelectedCategories(activeCatIds);

        // Prefer matching by amenity ID (safe when custom amenities share names); fallback to name
        if (Array.isArray(venue.amenity_details) && venue.amenity_details.length > 0) {
          setSelectedAmenities(venue.amenity_details.map(a => a.id));
        } else if (venue.amenities && venue.amenities.length > 0) {
          const activeIds = mergedAmenities
            .filter(a => venue.amenities.includes(a.name))
            .map(a => a.id);
          setSelectedAmenities(activeIds);
        }

        // Populate rules
        setRules(venue.rules || []);
      } catch (err) {
        console.error("Error fetching data:", err);
        setError("Failed to load venue data.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [venueId]);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAmenityToggle = (amenityId) => {
    setSelectedAmenities(prev => 
      prev.includes(amenityId) ? prev.filter(id => id !== amenityId) : [...prev, amenityId]
    );
  };

  // NEW: Toggle handler for Categories
  const handleCategoryToggle = (categoryId) => {
    setSelectedCategories(prev => 
      prev.includes(categoryId) ? prev.filter(id => id !== categoryId) : [...prev, categoryId]
    );
  };

  const handleVenueUpdate = async (e) => {
    e.preventDefault();
    
    if (selectedCategories.length === 0) {
      alert("Please select at least one category.");
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        latitude: mapPosition.lat.toFixed(6),
        longitude: mapPosition.lng.toFixed(6),
        amenities: selectedAmenities,
        categories: selectedCategories // Sending array of category IDs
      };

      await api.patch(`venue/owner/venues/${venueId}/`, payload);
      alert("Venue details updated successfully!");
      navigate('/owner/venues');
    } catch (err) {
      console.error("Update failed:", err);
      setError("Failed to update venue details. Please check your inputs.");
    } finally {
      setIsSaving(false);
    }
  };

  // Rule additions/deletions remain unchanged
  const handleAddRule = async (e) => {
    e.preventDefault();
    if (!newRule.title || !newRule.description) return;
    
    setIsAddingRule(true);
    try {
      const response = await api.post('venue/owner/rules/', {
        venue: venueId,
        title: newRule.title,
        description: newRule.description
      });
      setRules([...rules, response.data]);
      setNewRule({ title: '', description: '' }); 
    } catch {
      alert("Failed to add rule.");
    } finally {
      setIsAddingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId) => {
    if (!window.confirm("Delete this rule?")) return;
    try {
      await api.delete(`venue/owner/rules/${ruleId}/`);
      setRules(rules.filter(rule => rule.id !== ruleId));
    } catch {
      alert("Failed to delete rule.");
    }
  };

  if (isLoading) return <SectionLoader variant="owner" message="Loading venue details..." className="py-24" />;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      
      <div className="flex items-center gap-4">
        <Link to="/owner/venues" className="p-2 text-gray-500 bg-white border rounded-lg hover:bg-gray-50">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Edit Venue</h1>
          <p className="text-sm text-gray-500">Update details for <span className="font-semibold">{formData.name}</span></p>
        </div>
      </div>

      {error && <div className="p-4 text-sm text-red-700 bg-red-50 rounded-lg">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        <div className="lg:col-span-2 space-y-6">
          <form onSubmit={handleVenueUpdate} className="space-y-6">
            
            {/* Basic Info */}
            <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b">
                <Info size={20} className="text-blue-600" />
                <h2 className="text-lg font-semibold">Basic Information</h2>
              </div>
              
              <div className="space-y-1">
                <label className="text-sm font-medium">Venue Name</label>
                <input required name="name" value={formData.name} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>

              {/* NEW: CATEGORY CHECKBOX GRID */}
              <div className="space-y-2 mt-4 pt-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Layers size={16} className="text-gray-500" />
                  Categories *
                </label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-gray-50 p-4 border rounded-lg">
                  {categories.map(cat => (
                    <label key={cat.id} className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={selectedCategories.includes(cat.id)} 
                        onChange={() => handleCategoryToggle(cat.id)} 
                        className="w-4 h-4 text-blue-600 rounded" 
                      />
                      <span className="text-sm text-gray-700">{cat.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1 mt-4">
                <label className="text-sm font-medium">Description</label>
                <textarea required name="description" rows="5" value={formData.description} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500"></textarea>
              </div>
              <div className="space-y-1 mt-4">
                <label className="text-sm font-medium">Is Active</label>
                <input type="checkbox" name="is_active"
                      checked={Boolean(formData.is_active)}
                      onChange={(e) =>
                        setFormData({ ...formData, is_active: e.target.checked })
                      } 
                      className="flex cursor-pointer"/>
              </div>
            </div>

            {/* Amenities Section */}
            <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b">
                <CheckSquare size={20} className="text-blue-600" />
                <h2 className="text-lg font-semibold">Amenities</h2>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {amenitiesList.map(amenity => (
                  <label key={amenity.id} className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={selectedAmenities.includes(amenity.id)} 
                      onChange={() => handleAmenityToggle(amenity.id)} 
                      className="w-4 h-4 text-blue-600 rounded" 
                    />
                    <AmenityIcon amenity={amenity} size={15} className="text-blue-600/80 shrink-0" />
                    <span className="text-sm text-gray-700">{amenity.name}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Location & Map */}
            <div className="p-6 bg-white border rounded-xl shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b">
                  <MapPin size={20} className="text-blue-600" />
                  <h2 className="text-lg font-semibold">Address Details</h2>
                </div>
                
                <div className="space-y-1">
                  <label className="text-sm font-medium">Address Line 1</label>
                  <input required name="address_line_1" value={formData.address_line_1} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                
                <div className="space-y-1">
                  <label className="text-sm font-medium">Address Line 2 (Optional)</label>
                  <input name="address_line_2" value={formData.address_line_2} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Landmark (Optional)</label>
                  <input name="landmark" value={formData.landmark} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium">City</label>
                    <input required name="city" value={formData.city} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">District</label>
                    <input required name="district" value={formData.district} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Postal Code</label>
                    <input required name="postal_code" value={formData.postal_code} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                </div>
              </div>

              {/* Map View */}
              <div className="flex flex-col space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Refine Pin Location <span className="text-gray-400 font-normal">(Click map to move)</span>
                </label>
                <div className="flex-1 min-h-[300px] border border-gray-300 rounded-lg overflow-hidden relative z-0">
                  {mapLoaded && (
                    <MapContainer center={[mapPosition.lat, mapPosition.lng]} zoom={13} style={{ height: '100%', width: '100%' }}>
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap' />
                      <LocationPicker position={mapPosition} setPosition={setMapPosition} />
                    </MapContainer>
                  )}
                </div>
                <div className="flex justify-between text-xs text-gray-500 bg-gray-50 p-2 rounded">
                  <span>Lat: {mapPosition.lat.toFixed(6)}</span>
                  <span>Lng: {mapPosition.lng.toFixed(6)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button type="submit" disabled={isSaving} className="flex items-center gap-2 px-6 py-2.5 font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {isSaving ? "Saving..." : <><Save size={18} /> Save All Changes</>}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Rules Management */}
        <div className="lg:col-span-1 space-y-6">
          <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b">
              <ShieldAlert size={20} className="text-red-600" />
              <h2 className="text-lg font-semibold">Venue Rules</h2>
            </div>
            
            <div className="space-y-3">
              {rules.length === 0 ? (
                <p className="text-sm text-gray-500 italic">No rules added yet.</p>
              ) : (
                rules.map(rule => (
                  <div key={rule.id} className="p-3 bg-gray-50 border rounded-lg flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">{rule.title}</h4>
                      <p className="text-xs text-gray-600 mt-1">{rule.description}</p>
                    </div>
                    <button onClick={() => handleDeleteRule(rule.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded shrink-0">
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddRule} className="pt-4 border-t space-y-3">
              <h3 className="text-sm font-semibold text-gray-700">Add New Rule</h3>
              <input required placeholder="Rule Title (e.g., No Alcohol)" value={newRule.title} onChange={e => setNewRule({...newRule, title: e.target.value})} className="w-full px-3 py-2 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              <textarea required placeholder="Rule Description" rows="2" value={newRule.description} onChange={e => setNewRule({...newRule, description: e.target.value})} className="w-full px-3 py-2 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500"></textarea>
              <button type="submit" disabled={isAddingRule || !newRule.title} className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">
                <Plus size={16} /> Add Rule
              </button>
            </form>
          </div>
        </div>

      </div>
    </div>
  );
};

export default VenueEdit;