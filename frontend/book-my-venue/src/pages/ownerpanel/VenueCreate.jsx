import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, MapPin, Info, CheckSquare, Tags, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import api from '../../services/api';
import AmenityIcon from '../../utils/amenityIcons';

// Fix for React-Leaflet default marker icons not loading correctly
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
let DefaultIcon = L.icon({
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

// Helper component to handle map clicks
const LocationPicker = ({ position, setPosition }) => {
  useMapEvents({
    click(e) {
      setPosition({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });

  return position ? <Marker position={position} /> : null;
};

const VenueCreate = () => {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Reference Data
  const [categories, setCategories] = useState([]);
  const [amenitiesList, setAmenitiesList] = useState([]);

  // Map state
  const [mapPosition, setMapPosition] = useState({ lat: 10.8505, lng: 76.2711 });

  // Main Form Data
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    address_line_1: '',
    address_line_2: '',
    landmark: '',
    city: '',
    district: '',
    postal_code: '',
    country: 'India',
  });

  // Many-to-Many States
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedAmenities, setSelectedAmenities] = useState([]);

  // Rules State (Local array until venue is created)
  const [rules, setRules] = useState([]);
  const [newRule, setNewRule] = useState({ title: '', description: '' });

  // Custom Amenity Creation State
  const [newAmenityName, setNewAmenityName] = useState('');
  const [isCreatingAmenity, setIsCreatingAmenity] = useState(false);

  useEffect(() => {
    const fetchReferenceData = async () => {
      try {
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
        setAmenitiesList(Array.from(mergedMap.values()));
      } catch {
        setError("Could not load categories or amenities.");
      }
    };
    fetchReferenceData();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleCategoryToggle = (categoryId) => {
    setSelectedCategories(prev => 
      prev.includes(categoryId) ? prev.filter(id => id !== categoryId) : [...prev, categoryId]
    );
  };

  const handleAmenityToggle = (amenityId) => {
    setSelectedAmenities(prev => 
      prev.includes(amenityId) ? prev.filter(id => id !== amenityId) : [...prev, amenityId]
    );
  };

  // Rule Handlers (Local State)
  const handleAddLocalRule = () => {
    if (!newRule.title.trim() || !newRule.description.trim()) return;
    setRules([...rules, { ...newRule }]);
    setNewRule({ title: '', description: '' }); // Reset inputs
  };

  const handleRemoveLocalRule = (indexToRemove) => {
    setRules(rules.filter((_, index) => index !== indexToRemove));
  };

  // Function to create a custom amenity
  const handleCreateAmenity = async () => {
    if (!newAmenityName.trim()) return;
    setIsCreatingAmenity(true);
    try {
      const res = await api.post('venue/owner/amenity/', { name: newAmenityName.trim() });
      setAmenitiesList([...amenitiesList, res.data]);
      setSelectedAmenities([...selectedAmenities, res.data.id]);
      setNewAmenityName('');
    } catch (err) {
      console.error("Error creating amenity:", err);
      alert("Failed to create custom amenity.");
    } finally {
      setIsCreatingAmenity(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (selectedCategories.length === 0) {
      setError("Please select at least one category.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const baseSlug = formData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      const slug = baseSlug || `venue-${Date.now()}`;
      
      const payload = {
        ...formData,
        slug: slug,
        latitude: mapPosition.lat.toFixed(6),
        longitude: mapPosition.lng.toFixed(6),
        amenities: selectedAmenities,
        categories: selectedCategories 
      };

      // 1. Create the Venue
      const response = await api.post('venue/owner/venues/', payload);
      const newVenueId = response.data.id;

      // 2. Create the Rules (if any were added)
      if (rules.length > 0) {
        try {
          await Promise.all(rules.map(rule => 
            api.post('venue/owner/rules/', {
              venue: newVenueId,
              title: rule.title,
              description: rule.description
            })
          ));
        } catch (ruleErr) {
          console.error("Failed to save some rules, but venue was created:", ruleErr);
          alert("Venue created, but some rules failed to save. You can add them from Edit Venue.");
        }
      }

      // 3. Navigate to Units page
      navigate(`/owner/venues/${newVenueId}/units`);
      
    } catch (err) {
      const data = err.response?.data;
      let msg = "Failed to create venue.";
      if (typeof data === 'string') {
        msg = data;
      } else if (data && typeof data === 'object') {
        const formatted = Object.entries(data)
          .map(([field, val]) => {
            const text = Array.isArray(val) ? val.join(' ') : String(val);
            return field === 'detail' || field === 'non_field_errors' ? text : `${field}: ${text}`;
          })
          .join(' | ');
        if (formatted) msg = formatted;
      }
      setError(msg);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex items-center gap-4">
        <Link to="/owner/venues" className="p-2 text-gray-500 bg-white border rounded-lg hover:bg-gray-50">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Add New Venue</h1>
          <p className="text-sm text-gray-500">Enter property details and pin the location.</p>
        </div>
      </div>

      {error && <div className="p-4 text-sm text-red-700 bg-red-50 rounded-lg">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Basic Info */}
        <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b">
            <Info size={20} className="text-blue-600" />
            <h2 className="text-lg font-semibold">Basic Information</h2>
          </div>
          
          <div className="space-y-1">
            <label className="text-sm font-medium">Venue Name *</label>
            <input required name="name" value={formData.name} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
          </div>

          <div className="space-y-1 mt-4">
            <label className="text-sm font-medium">Description *</label>
            <textarea required name="description" rows="4" value={formData.description} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500"></textarea>
          </div>
        </div>

        {/* Categories Section */}
        <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b">
            <Tags size={20} className="text-blue-600" />
            <h2 className="text-lg font-semibold">Categories *</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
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

        {/* Combined Location & Map Section */}
        <div className="p-6 bg-white border rounded-xl shadow-sm grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b">
              <MapPin size={20} className="text-blue-600" />
              <h2 className="text-lg font-semibold">Address Details</h2>
            </div>
            
            <div className="space-y-1">
              <label className="text-sm font-medium">Address Line 1 *</label>
              <input required name="address_line_1" value={formData.address_line_1} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Address Line 2</label>
              <input name="address_line_2" value={formData.address_line_2} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Landmark</label>
              <input name="landmark" value={formData.landmark} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">City *</label>
                <input required name="city" value={formData.city} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">District *</label>
                <input required name="district" value={formData.district} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Postal Code *</label>
                <input required name="postal_code" value={formData.postal_code} onChange={handleInputChange} className="w-full px-4 py-2 bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
          </div>

          {/* Map Area */}
          <div className="space-y-2 flex flex-col">
            <label className="text-sm font-medium text-gray-700">
              Pin Location on Map <span className="text-gray-400 font-normal">(Click map to move pin)</span>
            </label>
            <div className="flex-1 min-h-[300px] border border-gray-300 rounded-lg overflow-hidden relative z-0">
              <MapContainer 
                center={[10.8505, 76.2711]} 
                zoom={7} 
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                />
                <LocationPicker position={mapPosition} setPosition={setMapPosition} />
              </MapContainer>
            </div>
            <div className="flex justify-between text-xs text-gray-500 bg-gray-50 p-2 rounded">
              <span>Lat: {mapPosition.lat.toFixed(6)}</span>
              <span>Lng: {mapPosition.lng.toFixed(6)}</span>
            </div>
          </div>
        </div>

        {/* Venue Rules Section (Local State) */}
        <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b">
            <ShieldAlert size={20} className="text-red-600" />
            <h2 className="text-lg font-semibold">Venue Rules (Optional)</h2>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-gray-700">Added Rules</h3>
              {rules.length === 0 ? (
                <p className="text-sm text-gray-400 italic p-4 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                  No rules added yet. Add some on the right.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {rules.map((rule, idx) => (
                    <div key={idx} className="p-3 bg-gray-50 border rounded-lg flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-gray-900">{rule.title}</h4>
                        <p className="text-xs text-gray-600 mt-1">{rule.description}</p>
                      </div>
                      <button type="button" onClick={() => handleRemoveLocalRule(idx)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded shrink-0 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-6 lg:pt-0 lg:pl-6 lg:border-l border-gray-100">
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-700">Rule Title</label>
                <input 
                  type="text" 
                  placeholder="e.g., No Alcohol, Quiet Hours..." 
                  value={newRule.title} 
                  onChange={e => setNewRule({...newRule, title: e.target.value})} 
                  className="w-full px-3 py-2 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" 
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-700">Description</label>
                <textarea 
                  rows="2" 
                  placeholder="Explain the rule briefly..." 
                  value={newRule.description} 
                  onChange={e => setNewRule({...newRule, description: e.target.value})} 
                  className="w-full px-3 py-2 text-sm bg-gray-50 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                ></textarea>
              </div>
              <button 
                type="button" 
                onClick={handleAddLocalRule}
                disabled={!newRule.title.trim() || !newRule.description.trim()} 
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors"
              >
                <Plus size={16} /> Add to List
              </button>
            </div>
          </div>
        </div>

        {/* Amenities Section */}
        <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b">
            <CheckSquare size={20} className="text-blue-600" />
            <h2 className="text-lg font-semibold">Amenities</h2>
          </div>
          
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mb-4">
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

          {/* Custom Amenity Creation Input */}
          <div className="pt-4 border-t border-gray-100 flex items-center gap-3 max-w-md">
            <input 
              type="text" 
              placeholder="Add custom amenity..." 
              value={newAmenityName}
              onChange={(e) => setNewAmenityName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleCreateAmenity())}
              className="flex-1 px-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button 
              type="button" 
              onClick={handleCreateAmenity}
              disabled={isCreatingAmenity || !newAmenityName.trim()}
              className="flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 disabled:opacity-50 transition-colors"
            >
              <Plus size={16} /> Add
            </button>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => navigate('/owner/venues')} className="px-6 py-2.5 text-sm font-medium border rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={isSubmitting} className="flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm">
            {isSubmitting ? <div className="w-5 h-5 border-b-2 border-white rounded-full animate-spin"></div> : <Save size={18} />}
            Save & Add Spaces (Units)
          </button>
        </div>
      </form>
    </div>
  );
};

export default VenueCreate;