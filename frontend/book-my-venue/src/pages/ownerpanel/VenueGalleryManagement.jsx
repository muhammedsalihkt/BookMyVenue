import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Image as ImageIcon, Upload, Trash2, Star, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/media';
import { SectionLoader } from '../../components/common/LoadingScreen';
import { optimizeImageForUpload } from '../../utils/imageOptimizer';

const VenueGalleryManagement = () => {
  const { id: venueId } = useParams();
  const fileInputRef = useRef(null);
  
  const [venue, setVenue] = useState(null);
  const [images, setImages] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Upload State
  const [isUploading, setIsUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [uploadData, setUploadData] = useState({
    caption: '',
    is_cover: false
  });

  const [uploadError, setUploadError] = useState('');

  const loadVenueImages = useCallback(async () => {
    const response = await api.get(`venue/owner/venues/${venueId}/`);
    setVenue(response.data);
    setImages(response.data.images || []);
  }, [venueId]);

  const fetchVenueAndImages = useCallback(async () => {
    try {
      setIsLoading(true);
      await loadVenueImages();
    } catch {
      setUploadError('Failed to load venue images.');
    } finally {
      setIsLoading(false);
    }
  }, [loadVenueImages]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const response = await api.get(`venue/owner/venues/${venueId}/`);
        if (active) {
          setVenue(response.data);
          setImages(response.data.images || []);
        }
      } catch {
        if (active) setUploadError('Failed to load venue images.');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [venueId]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      setUploadError('');
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      if (images.length === 0) {
        setUploadData(prev => ({ ...prev, is_cover: true }));
      }
    }
  };

  const clearSelection = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setUploadData({ caption: '', is_cover: false });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;

    setIsUploading(true);
    try {
      const optimizedImage = await optimizeImageForUpload(selectedFile, {
        maxDimension: 1920,
        quality: 0.85,
      });

      // 1. Prepare FormData for multipart/form-data submission
      const formData = new FormData();
      formData.append('venue', venueId);
      formData.append('image', optimizedImage);
      formData.append('caption', uploadData.caption);
      formData.append('is_cover', uploadData.is_cover);

      // 2. Upload the image
      await api.post('venue/owner/images/', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      // 3. Refresh gallery and clear form
      await fetchVenueAndImages();
      clearSelection();
    } catch (error) {
      console.error("Upload failed:", error);
      alert("Failed to upload image. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (imageId) => {
    if (!window.confirm("Are you sure you want to delete this image?")) return;
    
    try {
      await api.delete(`venue/owner/images/${imageId}/`);
      setImages(images.filter(img => img.id !== imageId));
    } catch (error) {
      console.error("Delete failed:", error);
      alert("Failed to delete image.");
    }
  };

  const handleSetCover = async (imageId) => {
    try {
      await api.patch(`venue/owner/images/${imageId}/`, { is_cover: true });

      fetchVenueAndImages();
    } catch {
      setUploadError("Failed to set cover image.");
    }
  };

  if (isLoading) return <SectionLoader variant="owner" message="Loading gallery..." className="py-24" />;

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      
      {/* Header */}
      <div className="flex items-center gap-4 pb-4 border-b">
        <Link to="/owner/venues" className="p-2 text-gray-500 bg-white border rounded-lg hover:bg-gray-50">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Venue Gallery</h1>
          <p className="text-sm text-gray-500">Manage photos for <span className="font-semibold">{venue?.name}</span></p>
        </div>
      </div>

      {uploadError && (
        <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Upload Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="p-6 bg-white border rounded-xl shadow-sm">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Upload size={20} className="text-blue-600" />
              Upload New Image
            </h2>
            
            <form onSubmit={handleUpload} className="space-y-4">
              
              {/* File Drop/Select Area */}
              <div 
                className={`relative border-2 border-dashed rounded-xl p-6 text-center hover:bg-gray-50 transition-colors cursor-pointer ${previewUrl ? 'border-blue-500 bg-blue-50' : 'border-gray-300'}`}
                onClick={() => !previewUrl && fileInputRef.current?.click()}
              >
                {previewUrl ? (
                  <div className="relative">
                    <img src={previewUrl} alt="Preview" className="w-full h-40 object-cover rounded-lg" />
                    <button 
                      type="button" 
                      onClick={(e) => { e.stopPropagation(); clearSelection(); }}
                      className="absolute top-2 right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600 shadow"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-4">
                    <ImageIcon size={32} className="text-gray-400 mb-2" />
                    <p className="text-sm font-medium text-gray-700">Click to browse</p>
                    <p className="text-xs text-gray-500 mt-1">JPG, PNG, WebP (auto-optimized to WebP)</p>
                  </div>
                )}
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileSelect} 
                  accept="image/jpeg, image/png, image/webp" 
                  className="hidden" 
                />
              </div>

              {/* Upload Details (Only show if a file is selected) */}
              {selectedFile && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Caption (Optional)</label>
                    <input 
                      type="text" 
                      value={uploadData.caption} 
                      onChange={(e) => setUploadData({...uploadData, caption: e.target.value})}
                      placeholder="e.g., Main Entrance, Dining Hall"
                      className="w-full px-4 py-2 bg-gray-50 border rounded-lg text-sm"
                    />
                  </div>
                  
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={uploadData.is_cover}
                      onChange={(e) => setUploadData({...uploadData, is_cover: e.target.checked})}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                    <span className="text-sm text-gray-700">Set as Cover Image</span>
                  </label>

                  <button 
                    type="submit" 
                    disabled={isUploading}
                    className="w-full py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isUploading ? "Uploading..." : <><Upload size={18} /> Upload Image</>}
                  </button>
                </div>
              )}
            </form>
          </div>

          <div className="p-4 bg-blue-50 text-blue-800 text-sm rounded-xl flex items-start gap-3">
            <AlertCircle size={20} className="shrink-0 mt-0.5" />
            <p>The cover image will be used as the primary thumbnail across the platform. High-quality landscape images work best.</p>
          </div>
        </div>

        {/* Right Column: Existing Gallery Grid */}
        <div className="lg:col-span-2">
          {images.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] bg-white border border-dashed rounded-xl text-gray-500 p-8 text-center">
              <ImageIcon size={48} className="text-gray-300 mb-4" />
              <p>No images uploaded yet.</p>
              <p className="text-sm mt-1">Upload your first image using the panel on the left.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {images.map((img) => (
                <div key={img.id} className="group relative bg-white border rounded-xl overflow-hidden shadow-sm">
                  
                  {/* Image wrapper with relative positioning */}
                <div className="relative">
                {/* Image Label & Cover Badge moved inside wrapper so it stays above overlay */}
                {img.is_cover && (
                    <div className="absolute top-3 left-3 z-20 flex items-center gap-1 px-2 py-1 text-xs font-bold text-yellow-800 bg-yellow-100 rounded shadow-sm">
                    <Star size={12} className="fill-current" /> Cover Image
                    </div>
                )}

                <img 
                    src={getMediaUrl(img.image)} 
                    alt={img.caption || 'Venue Image'} 
                    className="w-full h-48 object-cover"
                />

                {/* Hover Overlay Actions now only cover the image area */}
                {!img.is_cover && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button 
                        onClick={() => handleSetCover(img.id)}
                        className="px-4 py-2 text-sm font-medium text-gray-900 bg-white rounded-lg shadow-lg hover:bg-gray-100 flex items-center gap-2 cursor-pointer"
                    >
                        <Star size={16} /> Make Cover
                    </button>
                    </div>
                )}
                </div>

                {/* Caption area stays outside the image wrapper */}
                <div className="p-3 border-t bg-gray-50 flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700 truncate pr-2">
                    {img.caption || 'No caption'}
                </span>
                <button 
                    onClick={() => handleDelete(img.id)}
                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                    title="Delete Image"
                >
                    <Trash2 size={18} />
                </button>
                </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};

export default VenueGalleryManagement;