import { useState, useEffect, useRef } from 'react';
import api from '../../../services/api'
import { useNavigate } from 'react-router-dom';
import LoadingScreen from '../../../components/common/LoadingScreen';
import { optimizeImageForUpload } from '../../../utils/imageOptimizer';

// --- SVG Icons ---
const MoonIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>;
const SunIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>;
const UploadIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>;
const CheckCircleIcon = () => <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>;
const XCircleIcon = () => <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>;
const ClockIcon = () => <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>;

export default function ApplyVenuePage() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');
  const [loading, setLoading] = useState(true);
  const [applicationData, setApplicationData] = useState(null);

  const navigate = useNavigate()
  
  // Form State
  const [formData, setFormData] = useState({
    business_name: '', owner_name: '', business_email: '', business_phone: '',
    gst_number: '', pan_number: '', business_type: '', description: '',
    address_line_1: '', address_line_2: '', city: '', state: '', postal_code: '', country: 'India'
  });
  const [file, setFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isReapplying, setIsReapplying] = useState(false);
  const fileInputRef = useRef(null);

  // Check if user already has an application
  useEffect(() => {
    const fetchApplicationStatus = async () => {
      try {
        // We assume a GET to the same endpoint or a profile endpoint returns the application status.
        // If your Django view doesn't support GET on this URL yet, you will need to add a RetrieveAPIView for it.
        const response = await api.get('auth/owner/apply/');
        if (response) {
          const data = await response.data
          // If the API returns a list, check if it has length. If it returns a single object, check for ID.
          if (data && data.id) {
            setApplicationData(data);
          }
        }
      } catch {
        // Keep applicationData null to render the application form
      } finally {
        setLoading(false);
      }
    };
    fetchApplicationStatus();
  }, []);

  const toggleTheme = () => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (submitError) setSubmitError('');
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e) => {
    if (e.target.files[0]) setFile(e.target.files[0]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    const payload = new FormData();
    Object.keys(formData).forEach(key => payload.append(key, formData[key]));
    if (file) {
      const optimizedDoc = await optimizeImageForUpload(file, {
        maxDimension: 2000,
        quality: 0.88,
      });
      payload.append('verification_document', optimizedDoc);
    }

    try {
      const response = await api.post('auth/owner/apply/', 
        payload
      );

      if (response) {
        const result = await response.data
        setApplicationData(result); // Switch to status view
        setIsReapplying(false);
      } else {
        setSubmitError("Submission failed. Please check your details and try again.");
      }
    } catch (error) {
      const data = error.response?.data;
      const msg =
        typeof data === 'string'
          ? data
          : data?.detail || data?.message || (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : null) ||
            "Could not submit your application. Please check your inputs and try again.";
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingScreen message="Checking application status..." />;
  }

  const handleStartReapply = () => {
    if (!applicationData) return;
    setFormData({
      business_name: applicationData.business_name || '',
      owner_name: applicationData.owner_name || '',
      business_email: applicationData.business_email || '',
      business_phone: applicationData.business_phone || '',
      gst_number: applicationData.gst_number || '',
      pan_number: applicationData.pan_number || '',
      business_type: applicationData.business_type || '',
      description: applicationData.description || '',
      address_line_1: applicationData.address_line_1 || '',
      address_line_2: applicationData.address_line_2 || '',
      city: applicationData.city || '',
      state: applicationData.state || '',
      postal_code: applicationData.postal_code || '',
      country: applicationData.country || 'India',
    });
    setFile(null);
    setSubmitError('');
    setIsReapplying(true);
  };

  // --- SUB-COMPONENT: STATUS VIEW ---
  if (applicationData && !isReapplying) {
    const status = applicationData.application_status;
    let Icon = ClockIcon;
    let title = "Application Pending";
    let message = "We have received your application and our team is currently reviewing your details.";
    
    if (status === "UNDER_REVIEW") {
      title = "Application Under Review";
      message = "Your application is currently being verified by our onboarding team.";
    } else if (status === "APPROVED") {
      Icon = CheckCircleIcon;
      title = "Application Approved!";
      message = "Congratulations! Your venue is now approved to be listed on BookMyVenue.";
    } else if (status === "REJECTED") {
      Icon = XCircleIcon;
      title = "Application Rejected";
      message = "Unfortunately, we could not approve your application at this time.";
    }

    return (
      <>
        <style>{cssStyles}</style>
        <div className={`bmv-app ${theme === 'dark' ? 'bmv-theme-dark' : 'bmv-theme-light'}`}>
          <nav className="bmv-navbar">
            <div className="bmv-nav-left" style={{ cursor: 'pointer' }} onClick={() => navigate('/')}><span className="bmv-logo-icon">✓</span><h2 className="bmv-logo-text">BookMyVenue</h2></div>
            <div className="bmv-nav-right" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button type="button" className="bmv-icon-btn" style={{ width: 'auto', padding: '0 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }} onClick={() => navigate('/customer-profile')}>Profile</button>
              <button className="bmv-icon-btn" onClick={toggleTheme}>{theme === 'dark' ? <SunIcon /> : <MoonIcon />}</button>
            </div>
          </nav>

          <main className="bmv-container bmv-status-container">
            <div className="bmv-card bmv-status-card">
              <div className="bmv-status-icon-wrap"><Icon /></div>
              <h1 className="bmv-status-title">{title}</h1>
              <p className="bmv-status-msg">{message}</p>
              
              {status === "REJECTED" && applicationData.rejection_reason && (
                <div className="bmv-rejection-box">
                  <strong>Reason for Rejection:</strong>
                  <p>{applicationData.rejection_reason}</p>
                </div>
              )}

              {status === "APPROVED" && (
                <button className="bmv-btn-primary bmv-w-full" style={{marginTop: '24px'}} onClick={()=>navigate('/owner/dashboard')}>Go to Owner Dashboard</button>
              )}

              {status === "REJECTED" && (
                <button className="bmv-btn-primary bmv-w-full" style={{marginTop: '24px'}} onClick={handleStartReapply}>Edit & Reapply</button>
              )}
              
              <div className="bmv-status-details">
                <p><strong>Application ID:</strong> {applicationData.id}</p>
                <p><strong>Business:</strong> {applicationData.business_name}</p>
                <p><strong>Submitted:</strong> {applicationData.submitted_at ? new Date(applicationData.submitted_at).toLocaleDateString() : 'Submitted'}</p>
              </div>
            </div>
          </main>
        </div>
      </>
    );
  }

  // --- MAIN COMPONENT: APPLICATION FORM ---
  return (
    <>
      <style>{cssStyles}</style>
      <div className={`bmv-app ${theme === 'dark' ? 'bmv-theme-dark' : 'bmv-theme-light'}`}>
        
        <nav className="bmv-navbar">
          <div className="bmv-nav-left" style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>
            <span className="bmv-logo-icon">✓</span>
            <h2 className="bmv-logo-text">BookMyVenue</h2>
          </div>
          <div className="bmv-nav-right" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button type="button" className="bmv-icon-btn" style={{ width: 'auto', padding: '0 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }} onClick={() => navigate('/customer-profile')}>Profile</button>
            <button className="bmv-icon-btn" onClick={toggleTheme}>
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </nav>

        <main className="bmv-container">
          <div className="bmv-page-header">
            <h1 className="bmv-page-title">List Your Venue</h1>
            <p className="bmv-page-subtitle">Partner with us to host unforgettable events. Fill out the application below to get started.</p>
          </div>

          <form onSubmit={handleSubmit} className="bmv-card bmv-form-card">
            {submitError && (
              <div style={{ padding: '12px 16px', marginBottom: '20px', borderRadius: '10px', backgroundColor: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#ef4444', fontSize: '14px' }}>
                {submitError}
              </div>
            )}
            
            {/* Section 1: Business Details */}
            <div className="bmv-form-section">
              <h3 className="bmv-section-title">Business Details</h3>
              <div className="bmv-form-grid">
                <div className="bmv-input-group">
                  <label>Business Name *</label>
                  <input type="text" name="business_name" className="bmv-input" value={formData.business_name} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Owner Name *</label>
                  <input type="text" name="owner_name" className="bmv-input" value={formData.owner_name} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Business Email *</label>
                  <input type="email" name="business_email" className="bmv-input" value={formData.business_email} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Business Phone *</label>
                  <input type="tel" name="business_phone" className="bmv-input" value={formData.business_phone} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Business Type</label>
                  <input type="text" name="business_type" className="bmv-input" placeholder="e.g., Banquet Hall, Resort" value={formData.business_type} onChange={handleInputChange} />
                </div>
              </div>
              <div className="bmv-input-group bmv-mt-4">
                <label>Description</label>
                <textarea name="description" className="bmv-input bmv-textarea" rows="4" placeholder="Briefly describe your venue..." value={formData.description} onChange={handleInputChange}></textarea>
              </div>
            </div>

            <div className="bmv-divider"></div>

            {/* Section 2: Legal & Documents */}
            <div className="bmv-form-section">
              <h3 className="bmv-section-title">Legal & Verification</h3>
              <div className="bmv-form-grid">
                <div className="bmv-input-group">
                  <label>GST Number</label>
                  <input type="text" name="gst_number" className="bmv-input" value={formData.gst_number} onChange={handleInputChange} />
                </div>
                <div className="bmv-input-group">
                  <label>PAN Number</label>
                  <input type="text" name="pan_number" className="bmv-input" value={formData.pan_number} onChange={handleInputChange} />
                </div>
              </div>
              
              <div className="bmv-input-group bmv-mt-4">
                <label>Verification Document (PDF/Image)</label>
                <div className="bmv-file-dropzone" onClick={() => fileInputRef.current.click()}>
                  <UploadIcon />
                  <p>{file ? file.name : "Click to upload business registration or ID"}</p>
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} style={{display: 'none'}} accept=".pdf,image/*" />
                </div>
              </div>
            </div>

            <div className="bmv-divider"></div>

            {/* Section 3: Location */}
            <div className="bmv-form-section">
              <h3 className="bmv-section-title">Venue Location</h3>
              <div className="bmv-form-grid">
                <div className="bmv-input-group bmv-col-span-2">
                  <label>Address Line 1 *</label>
                  <input type="text" name="address_line_1" className="bmv-input" value={formData.address_line_1} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group bmv-col-span-2">
                  <label>Address Line 2</label>
                  <input type="text" name="address_line_2" className="bmv-input" value={formData.address_line_2} onChange={handleInputChange} />
                </div>
                <div className="bmv-input-group">
                  <label>City *</label>
                  <input type="text" name="city" className="bmv-input" value={formData.city} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>State *</label>
                  <input type="text" name="state" className="bmv-input" value={formData.state} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Postal Code *</label>
                  <input type="text" name="postal_code" className="bmv-input" value={formData.postal_code} onChange={handleInputChange} required />
                </div>
                <div className="bmv-input-group">
                  <label>Country</label>
                  <input type="text" name="country" className="bmv-input bmv-readonly" value={formData.country} readOnly />
                </div>
              </div>
            </div>

            <div className="bmv-form-actions" style={{ gap: '12px' }}>
              {isReapplying && (
                <button type="button" className="bmv-icon-btn" style={{ width: 'auto', padding: '14px 24px', borderRadius: '8px', height: 'auto', fontSize: '15px', fontWeight: 600 }} onClick={() => setIsReapplying(false)}>
                  Cancel
                </button>
              )}
              <button type="submit" className="bmv-btn-primary" disabled={isSubmitting}>
                {isSubmitting ? 'Submitting Application...' : isReapplying ? 'Resubmit Application' : 'Submit Application'}
              </button>
            </div>

          </form>
        </main>
      </div>
    </>
  );
}

// --- CSS STYLES ---
const cssStyles = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

/* --- THEME VARIABLES --- */
.bmv-theme-dark {
  --bg: #020617;
  --surface-nav: #0F172A;
  --surface-card: rgba(15, 23, 42, 0.6);
  --surface-input: #1E293B;
  --surface-input-focus: #334155;
  --border-color: rgba(255, 255, 255, 0.1);
  --border-focus: #DB2777;
  --text-primary: #FFFFFF;
  --text-secondary: #94A3B8;
  --accent-pink: #DB2777;
  --accent-gradient: linear-gradient(135deg, #DB2777, #F472B6);
  --shadow-card: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
  --backdrop: blur(16px);
  --danger-bg: rgba(239, 68, 68, 0.1);
  --danger-text: #FCA5A5;
}

.bmv-theme-light {
  --bg: #F8FAFC;
  --surface-nav: #FFFFFF;
  --surface-card: #FFFFFF;
  --surface-input: #F1F5F9;
  --surface-input-focus: #FFFFFF;
  --border-color: #E2E8F0;
  --border-focus: #DB2777;
  --text-primary: #0F172A;
  --text-secondary: #64748B;
  --accent-pink: #DB2777;
  --accent-gradient: linear-gradient(135deg, #DB2777, #F472B6);
  --shadow-card: 0 4px 6px -1px rgba(79, 70, 229, 0.08);
  --backdrop: none;
  --danger-bg: #FEE2E2;
  --danger-text: #991B1B;
}

/* --- BASE STYLES --- */
.bmv-app {
  background-color: var(--bg);
  color: var(--text-primary);
  font-family: 'Inter', sans-serif;
  min-height: 100vh;
  transition: all 0.3s ease;
}

.bmv-container { max-width: 900px; margin: 0 auto; padding: 40px 32px; }
.bmv-w-full { width: 100%; }
.bmv-mt-4 { margin-top: 16px; }
.bmv-loading { display: flex; align-items: center; justify-content: center; font-size: 1.2rem; font-weight: 500; color: var(--accent-pink); }

/* --- NAVBAR --- */
.bmv-navbar { display: flex; align-items: center; justify-content: space-between; padding: 16px 32px; background-color: var(--surface-nav); border-bottom: 1px solid var(--border-color); position: sticky; top: 0; z-index: 50; }
.bmv-nav-left { display: flex; align-items: center; gap: 8px; }
.bmv-logo-icon { color: var(--accent-pink); border: 2px solid var(--accent-pink); border-radius: 6px; padding: 0 6px; font-weight: bold; }
.bmv-logo-text { font-size: 20px; font-weight: 700; margin: 0; }
.bmv-icon-btn { background: var(--surface-input); border: 1px solid var(--border-color); color: var(--text-primary); width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: 0.2s; }
.bmv-icon-btn:hover { border-color: var(--text-secondary); }

/* --- BUTTONS & INPUTS --- */
.bmv-btn-primary { background: var(--accent-gradient); border: none; color: white; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px; cursor: pointer; transition: opacity 0.2s; }
.bmv-btn-primary:hover { opacity: 0.9; }
.bmv-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

.bmv-input { background: var(--surface-input); border: 1px solid var(--border-color); color: var(--text-primary); padding: 12px 16px; border-radius: 8px; font-size: 15px; font-family: inherit; width: 100%; box-sizing: border-box; transition: all 0.2s; outline: none; }
.bmv-input:focus { background: var(--surface-input-focus); border-color: var(--border-focus); box-shadow: 0 0 0 3px rgba(219, 39, 119, 0.1); }
.bmv-textarea { resize: vertical; min-height: 100px; }
.bmv-readonly { opacity: 0.7; cursor: not-allowed; }

/* --- FORM LAYOUT --- */
.bmv-page-header { margin-bottom: 32px; text-align: center;}
.bmv-page-title { font-size: 36px; font-weight: 700; margin: 0 0 12px 0; }
.bmv-page-subtitle { color: var(--text-secondary); margin: 0; font-size: 16px; max-width: 600px; margin: 0 auto; line-height: 1.5;}

.bmv-card { background: var(--surface-card); backdrop-filter: var(--backdrop); border: 1px solid var(--border-color); border-radius: 16px; box-shadow: var(--shadow-card); }
.bmv-form-card { padding: 40px; }

.bmv-form-section { margin-bottom: 32px; }
.bmv-section-title { font-size: 20px; font-weight: 600; margin: 0 0 24px 0; color: var(--text-primary); }

.bmv-form-grid { display: grid; grid-template-columns: 1fr; gap: 20px; }
@media (min-width: 768px) {
  .bmv-form-grid { grid-template-columns: 1fr 1fr; }
  .bmv-col-span-2 { grid-column: span 2; }
}

.bmv-input-group { display: flex; flex-direction: column; gap: 8px; }
.bmv-input-group label { color: var(--text-secondary); font-size: 13px; font-weight: 500; }

.bmv-divider { height: 1px; background: var(--border-color); margin: 40px 0; }

.bmv-file-dropzone { border: 2px dashed var(--border-color); border-radius: 12px; padding: 32px; text-align: center; cursor: pointer; transition: all 0.2s; background: rgba(255,255,255,0.02); }
.bmv-file-dropzone:hover { border-color: var(--accent-pink); background: rgba(219, 39, 119, 0.05); }
.bmv-file-dropzone svg { color: var(--text-secondary); margin-bottom: 12px; }
.bmv-file-dropzone p { margin: 0; color: var(--text-primary); font-size: 14px; font-weight: 500;}

.bmv-form-actions { display: flex; justify-content: flex-end; margin-top: 40px; }

/* --- STATUS VIEW --- */
.bmv-status-container { display: flex; align-items: center; justify-content: center; min-height: 80vh; }
.bmv-status-card { max-width: 500px; padding: 48px 32px; text-align: center; width: 100%; position: relative; overflow: hidden;}
.bmv-status-icon-wrap { margin-bottom: 24px; display: flex; justify-content: center; }
.bmv-status-title { font-size: 28px; font-weight: 700; margin: 0 0 12px 0; }
.bmv-status-msg { color: var(--text-secondary); font-size: 15px; line-height: 1.6; margin: 0 0 32px 0; }

.bmv-rejection-box { background: var(--danger-bg); border: 1px solid rgba(239, 68, 68, 0.2); padding: 16px; border-radius: 8px; text-align: left; margin-bottom: 32px; }
.bmv-rejection-box strong { color: #EF4444; display: block; margin-bottom: 8px; font-size: 14px; }
.bmv-rejection-box p { margin: 0; color: var(--danger-text); font-size: 14px; line-height: 1.5; }

.bmv-status-details { margin-top: 32px; padding-top: 24px; border-top: 1px solid var(--border-color); text-align: left; font-size: 14px; color: var(--text-secondary); }
.bmv-status-details p { margin: 0 0 8px 0; }
.bmv-status-details strong { color: var(--text-primary); }
`;