export default function Footer() {
  return (
    <footer className="bg-[#0A091A] border-t border-white/5 pt-20 pb-8 relative overflow-hidden font-sans text-sm text-[#8888a0] leading-relaxed">
      
      {/* --- Background Glow Effects --- */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[200px] bg-[#EA327A] opacity-[0.03] blur-[120px] rounded-full pointer-events-none"></div>
      <div className="absolute bottom-0 right-0 w-[400px] h-[400px] bg-[#6C3FFF] opacity-[0.03] blur-[150px] rounded-full pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-8 relative z-10">
        
        {/* --- Main Footer Grid --- */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[4fr_2fr_2fr_4fr] gap-12 lg:gap-8 mb-16">
          
          {/* Column 1: Brand & Description */}
          <div>
            <div className="flex items-center gap-2 mb-6 cursor-pointer">
              <span className="text-[#EA327A] border-2 border-[#EA327A] rounded-md px-1.5 py-0.5 font-bold text-sm">✓</span>
              <h2 className="text-xl font-bold text-white tracking-wide m-0">BookMyVenue</h2>
            </div>
            <p className="mb-8 pr-4">
              Discover, compare, and book the perfect venue for your next unforgettable event. From intimate gatherings to grand celebrations, we make booking seamless and secure.
            </p>
            
            {/* Social Icons */}
            <div className="flex items-center gap-4">
              {['Facebook', 'Twitter', 'Instagram', 'LinkedIn'].map((social, idx) => (
                <a 
                  key={idx} 
                  href={`#${social.toLowerCase()}`} 
                  className="w-10 h-10 rounded-full bg-white/5 border border-white/5 flex items-center justify-center text-[#8888a0] transition-all duration-300 hover:bg-[#EA327A] hover:text-white hover:border-transparent group"
                  aria-label={social}
                >
                  <svg className="w-4 h-4 fill-current transition-colors" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    {idx === 0 && <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />}
                    {idx === 1 && <path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z" />}
                    {idx === 2 && <path d="M12 2c2.717 0 3.056.01 4.122.06 1.065.05 1.79.217 2.428.465.66.254 1.216.598 1.772 1.153.509.5.902 1.105 1.153 1.772.247.637.415 1.363.465 2.428.047 1.066.06 1.405.06 4.122 0 2.717-.01 3.056-.06 4.122-.05 1.065-.218 1.79-.465 2.428a4.883 4.883 0 0 1-1.153 1.772 c-.5.508-1.105.902-1.772 1.153-.637.247-1.363.415-2.428.465-1.066.047-1.405.06-4.122.06-2.717 0-3.056-.01-4.122-.06-1.065-.05-1.79-.218-2.428-.465a4.89 4.89 0 0 1-1.772-1.153 4.904 4.904 0 0 1-1.153-1.772c-.248-.637-.415-1.363-.465-2.428C2.013 15.056 2 14.717 2 12c0-2.717.01-3.056.06-4.122.05-1.066.217-1.79.465-2.428a4.88 4.88 0 0 1 1.153-1.772A4.897 4.897 0 0 1 5.45 2.525c.638-.248 1.362-.415 2.428-.465C8.944 2.013 9.283 2 12 2zm0 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm6.5-.25a1.25 1.25 0 1 0-2.5 0 1.25 1.25 0 0 0 2.5 0zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z" />}
                    {idx === 3 && <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2zM4 2a2 2 0 1 1-2 2 2 2 0 0 1 2-2z" />}
                  </svg>
                </a>
              ))}
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div>
            <h4 className="text-white font-semibold text-lg mb-6 relative inline-block">
              Company
              <span className="absolute -bottom-2 left-0 w-1/2 h-0.5 bg-[#EA327A] rounded-full"></span>
            </h4>
            <ul className="flex flex-col gap-4 m-0 p-0 list-none">
              {['About Us', 'How It Works', 'Pricing Plans', 'Testimonials', 'Careers'].map((link) => (
                <li key={link}>
                  <a href={`#${link.replace(/\s+/g, '-').toLowerCase()}`} className="text-[#8888a0] hover:text-[#EA327A] hover:translate-x-1 transition-all duration-300 inline-block">
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Event Types */}
          <div>
            <h4 className="text-white font-semibold text-lg mb-6 relative inline-block">
              Event Types
              <span className="absolute -bottom-2 left-0 w-1/2 h-0.5 bg-[#EA327A] rounded-full"></span>
            </h4>
            <ul className="flex flex-col gap-4 m-0 p-0 list-none">
              {['Weddings', 'Corporate Events', 'Birthday Parties', 'Exhibitions', 'Private Gatherings'].map((link) => (
                <li key={link}>
                  <a href={`#${link.replace(/\s+/g, '-').toLowerCase()}`} className="text-[#8888a0] hover:text-[#EA327A] hover:translate-x-1 transition-all duration-300 inline-block">
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Newsletter & Contact */}
          <div>
            <h4 className="text-white font-semibold text-lg mb-6 relative inline-block">
              Stay Updated
              <span className="absolute -bottom-2 left-0 w-1/2 h-0.5 bg-[#EA327A] rounded-full"></span>
            </h4>
            <p className="mb-4">
              Subscribe to our newsletter for the latest venues, exclusive offers, and event planning tips.
            </p>
            
            {/* Newsletter Input */}
            <div className="flex bg-[#131225] border border-white/10 rounded-xl overflow-hidden mb-8 transition-all duration-300 focus-within:border-[#EA327A]/50 focus-within:ring-1 focus-within:ring-[#EA327A]/50">
              <input 
                type="email" 
                placeholder="Enter your email" 
                className="bg-transparent text-white px-4 py-3 w-full border-none outline-none text-sm placeholder:text-[#666680]" 
              />
              <button className="bg-[#EA327A] hover:bg-[#d62668] text-white px-6 py-3 font-semibold transition-colors duration-300 whitespace-nowrap">
                Subscribe
              </button>
            </div>

            {/* Contact Details */}
            <div>
              <p className="flex items-center gap-3 mb-3">
                <span className="text-[#EA327A]">✉</span> support@bookmyvenue.com
              </p>
              <p className="flex items-center gap-3 mb-3">
                <span className="text-[#EA327A]">📞</span> +1 (800) 123-4567
              </p>
            </div>
          </div>

        </div>

        {/* --- Bottom Copyright Bar --- */}
        <div className="border-t border-white/10 pt-8 mt-12 flex flex-col md:flex-row justify-between items-center gap-4 text-[#666680] text-xs">
          <p>&copy; {new Date().getFullYear()} BookMyVenue. All rights reserved.</p>
          <div className="flex gap-6">
            <a href="#privacy" className="text-[#666680] hover:text-white transition-colors duration-300">Privacy Policy</a>
            <a href="#terms" className="text-[#666680] hover:text-white transition-colors duration-300">Terms of Service</a>
            <a href="#cookies" className="text-[#666680] hover:text-white transition-colors duration-300">Cookie Settings</a>
          </div>
        </div>

      </div>
    </footer>
  );
}