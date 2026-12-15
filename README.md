# BookMyVenue

A full-stack venue discovery, real-time availability, and slot booking platform built with **Django REST Framework**, **PostgreSQL**, **Redis**, **Razorpay**, **Backblaze B2 / S3**, and **React + Vite + Tailwind CSS**.

---

## Features

### Customer Experience
- **Venue Search & Filtering**: Filter approved venues by keyword, city, category, minimum capacity, minimum rating, price range, availability date, and geolocation radius (Haversine distance).
- **Flexible Booking Modes**: Supports **Full Day** (`FULL_DAY`), **Hourly** (`HOURLY` in 30-minute blocks with min/max duration and buffer enforcement), and **Fixed Slot** (`FIXED_SLOT`) calendars in each venue's configured timezone.
- **Concurrent Slot Locking**: Temporary 10-minute booking holds stored in Redis with PostgreSQL `SELECT ... FOR UPDATE` row locking to prevent double bookings.
- **Razorpay Checkout**: Server-side advance/deposit calculation, HMAC signature verification, idempotent payment confirmation, and customer booking cancellation.
- **Customer Profile & Owner Onboarding**: Manage personal profile/avatar and submit or re-submit a venue owner application with verification documents.

### Verified Owner Panel (`/owner/*`)
- **Venue Management**: Create and edit multi-unit venues with interactive **Leaflet / OpenStreetMap** location picking, categories, custom amenities, rules, and image galleries (with single cover-image enforcement).
- **Space (Unit) Configuration**: Configure capacity, pricing (`base_price`, `security_deposit`, `advance_payment_percentage`), booking policies, 7-day operating hours, fixed time slots, and blocked maintenance periods.
- **Booking & Revenue Analytics**: Filter bookings, inspect payment/status history timelines, update allowed booking statuses, reschedule bookings via API, and monitor monthly KPIs and 6-month revenue charts (**Recharts**).

### Admin Console (`/admin/`)
- Powered by **Django Unfold** with a 7-day booking trend chart (**Chart.js**), owner application approvals, venue moderation, category/amenity management, and full/partial Razorpay refund processing.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.12.9, Django 6.0.11, Django REST Framework 3.18.3, SimpleJWT 5.5.1 (rotation + blacklist), `django-filter` |
| **Admin UI** | `django-unfold`, Chart.js |
| **Database & Cache** | PostgreSQL (`psycopg2-binary`, `dj-database-url`), Redis (`django-redis`) |
| **Payments & Media** | Razorpay SDK 2.0.1, `django-storages[s3]`, `boto3` (Backblaze B2 private bucket presigned URLs), WhiteNoise |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, React Router 7, Axios, Leaflet / React-Leaflet, Swiper, Recharts, Lucide Icons, React Toastify |
| **Deployment** | Render (`render.yaml`), Railway (`backend/railway.json`), Vercel (`frontend/book-my-venue/vercel.json`) |

---

## Project Structure

```text
BookMyVenue/
├── render.yaml                             # Render Blueprint (API + PostgreSQL + Redis)
├── backend/
│   ├── .python-version                     # 3.12.9
│   ├── build.sh                            # Render build script (pip, collectstatic, migrate)
│   ├── Procfile                            # Gunicorn + release migrate command
│   ├── railway.json                        # Railway Nixpacks config
│   ├── requirements.txt                    # Python dependencies
│   └── src/bookmyvenue/
│       ├── manage.py
│       ├── .env.example                    # Backend environment template
│       ├── templates/admin/index.html      # Custom Unfold admin dashboard chart
│       ├── bookmyvenue/                    # Project settings, root URLs, WSGI/ASGI, tests
│       └── apps/
│           ├── accounts/                   # Custom User, profiles, owner applications, JWT auth
│           ├── venues/                     # Venues, categories, amenities, units, pricing, filters
│           └── bookings/                   # Availability, Redis holds, Razorpay payments, refunds, stats
└── frontend/book-my-venue/
    ├── package.json
    ├── vite.config.js
    ├── vercel.json                         # Vercel SPA rewrite rules
    ├── .env.example                        # Frontend environment template
    └── src/
        ├── App.jsx                         # Public, customer, and owner routes
        ├── services/                       # Axios JWT interceptor, token refresh & auth helpers
        ├── utils/media.js                  # Media URL resolver (handles local & S3 presigned URLs)
        ├── components/                     # Navbar, Footer
        ├── features/                       # ProtectedRoute, VenueSearchList, VenueDetails
        └── pages/
            ├── customer/                   # Auth, Home, Profile, ApplyVenuePage, MyBookings, BookingDetail
            └── ownerpanel/                 # DashboardHome, Venue CRUD, Units, Gallery, Bookings, Settings
```

---

## Local Development Setup

### Prerequisites
- **Python 3.12+**
- **Node.js 20+** and **npm**
- **PostgreSQL** (running locally on port `5432`, or a remote `DATABASE_URL`)
- **Redis** (running locally on port `6379`)

### 1. Backend Setup

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/src/bookmyvenue/.env` from `backend/src/bookmyvenue/.env.example`:

```powershell
Copy-Item src\bookmyvenue\.env.example src\bookmyvenue\.env
```

Update `backend/src/bookmyvenue/.env` for local development (for local disk media, set `USE_CLOUD_STORAGE=False`; for local `DEBUG`, set `DEBUG=True`):

```env
DEBUG=True
SECRET_KEY=replace-with-a-long-random-secret-key
ALLOWED_HOSTS=localhost,127.0.0.1

DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/bookmyvenue
REDIS_URL=redis://127.0.0.1:6379/1

CORS_ALLOW_ALL_ORIGINS=False
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxx

USE_CLOUD_STORAGE=False
```

Run migrations, create an admin superuser, and start the backend server:

```powershell
cd src\bookmyvenue
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The API will be available at `http://127.0.0.1:8000` (health check: `GET /health/`, admin panel: `/admin/`).

### 2. Frontend Setup

In a separate terminal:

```powershell
cd frontend\book-my-venue
npm install
Copy-Item .env.example .env
npm run dev
```

`frontend/book-my-venue/.env` expects:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

The React app will run at `http://localhost:5173`.

---

## Environment Variables Reference

### Backend (`backend/src/bookmyvenue/.env`)

| Variable | Purpose |
| :--- | :--- |
| `DEBUG` | `True` for local dev, `False` in production (enables HTTPS security headers) |
| `SECRET_KEY` | Django cryptographic key (required when `DEBUG=False`) |
| `ALLOWED_HOSTS` | Comma-separated hostnames (`RENDER_EXTERNAL_HOSTNAME` / `RAILWAY_PUBLIC_DOMAIN` auto-added) |
| `DATABASE_URL` | PostgreSQL connection string (or use `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`) |
| `DB_SSL_REQUIRE` | `True` when connecting to external Postgres requiring SSL (e.g., Neon, Supabase, Render External URL) |
| `REDIS_URL` | Redis URL (`redis://...` or `rediss://...`) used for booking holds cache |
| `CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins allowed for CORS |
| `CSRF_TRUSTED_ORIGINS` | Comma-separated trusted HTTPS origins for Django CSRF |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay API credentials (`rzp_test_...` for test mode) |
| `USE_CLOUD_STORAGE` | `True` to store/sign media via S3-compatible storage (Backblaze B2) |
| `STORAGE_BUCKET_NAME` | Bucket name (e.g., `bookmyvenue-media`) |
| `STORAGE_ACCESS_KEY` | Backblaze B2 Application **`keyID`** (~25 chars, not the 12-char Account ID) |
| `STORAGE_SECRET_KEY` | Backblaze B2 **`applicationKey`** |
| `STORAGE_ENDPOINT_URL` | S3 endpoint (e.g., `https://s3.eu-central-003.backblazeb2.com`) |
| `STORAGE_REGION_NAME` | Region matching endpoint (e.g., `eu-central-003`) |
| `STORAGE_QUERYSTRING_AUTH` | `True` for **private buckets** (generates S3v4 presigned URLs) |
| `STORAGE_QUERYSTRING_EXPIRE` | Presigned URL lifetime in seconds (default `3600`) |
| `STORAGE_CUSTOM_DOMAIN` | Leave empty when using private bucket presigned URLs |

### Frontend (`frontend/book-my-venue/.env`)

| Variable | Purpose |
| :--- | :--- |
| `VITE_API_BASE_URL` | Backend base URL without trailing slash (e.g., `http://127.0.0.1:8000` or `https://bookmyvenue-api.onrender.com`) |

---

## Key API Endpoints

- **Health & Admin**: `GET /health/`, `/admin/`
- **Auth & Accounts** (`/api/auth/`):
  - `POST /api/auth/register/`, `POST /api/auth/logout/`, `POST /api/auth/change-password/`
  - `POST /api/auth/jwt/login/`, `POST /api/auth/jwt/refresh/`, `POST /api/auth/jwt/token/verify/`
  - `GET,PATCH /api/auth/profile/`, `GET,POST /api/auth/owner/apply/`, `GET,PATCH /api/auth/owner/profile/`
  - Admin: `/api/auth/admin/owner-applications/`, `.../approve/`, `.../reject/`
- **Venues** (`/api/venue/`):
  - Public: `GET /api/venue/`, `GET /api/venue/<uuid:pk>/`, `GET /api/venue/categories/`, `GET /api/venue/amenities/`
  - Owner CRUD: `/api/venue/owner/{venues,images,rules,amenity,units,pricing,booking-policies,operating-hours,blocked-periods,fixed-slots}/`
  - Admin: `PATCH /api/venue/<uuid:pk>/approve/`, `/api/venue/category/`
- **Bookings & Payments** (`/api/booking/`):
  - Availability & Holds: `GET /api/booking/calendar/`, `GET /api/booking/calendar/bulk/`, `POST /api/booking/check-availability/`, `POST /api/booking/create-hold/`, `POST /api/booking/release-hold/`
  - Payments & Refunds: `POST /api/booking/payment/create-order/`, `POST /api/booking/payment/verify/`, `GET /api/booking/payments/<uuid:id>/`, `POST /api/booking/payments/refund/` (Admin)
  - Customer: `GET /api/booking/my-bookings/`, `GET /api/booking/my-bookings/<uuid:id>/`, `POST /api/booking/my-bookings/<uuid:pk>/cancel/`
  - Owner: `GET /api/booking/owner/bookings/`, `GET /api/booking/owner/bookings/<uuid:id>/`, `PATCH /api/booking/owner/bookings/<uuid:pk>/status/`, `PATCH /api/booking/owner/bookings/<uuid:pk>/reschedule/`, `GET /api/booking/owner/dashboard-stats/`
  - Admin: `GET /api/booking/admin/bookings/`, `GET /api/booking/admin/bookings/<uuid:id>/`

---

## Testing & Verification

### Backend
```powershell
cd backend\src\bookmyvenue
..\..\venv\Scripts\python.exe manage.py test
..\..\venv\Scripts\python.exe manage.py makemigrations --check --dry-run
```

### Frontend
```powershell
cd frontend\book-my-venue
npm run lint
npm run build
```

---

## Free-Tier Deployment Guide (Render + Vercel + Backblaze B2)

1. **Backblaze B2 Private Bucket**: Create a private bucket and an Application Key (`Read and Write`) scoped to that bucket. Save the 25-character `keyID` (`STORAGE_ACCESS_KEY`) and `applicationKey` (`STORAGE_SECRET_KEY`).
2. **Backend + Postgres + Redis on Render**:
   - Push this repository to GitHub and create a **Render Blueprint** (`New + -> Blueprint`) pointing to `render.yaml`.
   - Fill in `RAZORPAY_*` and `STORAGE_*` environment variables on `bookmyvenue-api`.
3. **Frontend on Vercel**:
   - Import the repo into **Vercel** with Root Directory `frontend/book-my-venue`, Framework `Vite`, Build Command `npm run build`, Output Directory `dist`.
   - Set `VITE_API_BASE_URL` to your Render API URL (no trailing slash).
4. **Update CORS & CSRF on Render**:
   - Set `CORS_ALLOWED_ORIGINS=https://<your-app>.vercel.app` and `CSRF_TRUSTED_ORIGINS=https://<your-api>.onrender.com,https://<your-app>.vercel.app` on `bookmyvenue-api`.
5. **Create Admin Superuser**:
   - Because Render free web services do not provide an interactive dashboard shell, run `createsuperuser` once from your local terminal using Render's **External Database URL**:
     ```powershell
     $env:DATABASE_URL="postgresql://<render-external-db-url>"
     $env:DB_SSL_REQUIRE="True"
     ..\..\venv\Scripts\python.exe manage.py createsuperuser
     ```
   - Log into `/admin/` to create initial **Venue Categories** and **Amenities**.

> **Free-tier notes**: Render Free Web Services sleep after ~15 minutes of inactivity (30–50s cold start), and Render Free PostgreSQL databases expire after 30 days (you can point `DATABASE_URL` with `DB_SSL_REQUIRE=True` to a free Neon or Supabase PostgreSQL database for longer-lived persistence).
