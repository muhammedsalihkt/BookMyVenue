# BookMyVenue

A full-stack venue discovery, scheduling, and booking marketplace built with **Django REST Framework**, **React (Vite)**, **PostgreSQL**, **Redis**, **Razorpay**, and **Backblaze B2** private cloud storage.

Customers can search and filter approved event venues, inspect real-time availability across multiple booking modes (`FULL_DAY`, `HOURLY`, and `FIXED_SLOT`), place temporary slot holds backed by Redis, and pay booking advances through Razorpay. Verified venue owners manage spaces, pricing, operating hours, blocked periods, galleries, and reservations through a dedicated Owner Panel, while platform administrators oversee approvals, analytics, and refunds in **Django Unfold**.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [API Endpoints Overview](#api-endpoints-overview)
- [Local Development Setup](#local-development-setup)
- [Environment Variables](#environment-variables)
- [Running Tests & Quality Checks](#running-tests--quality-checks)
- [Deployment](#deployment)

---

## Features

### Customer Experience
- **Advanced Venue Discovery**: Filter venues by text search (`name`, `city`, `address`), city, categories, minimum rating, price range, minimum guest capacity, date availability (`available_date`), and geolocation radius (`lat`, `lng`, `radius` using bounding-box prefiltering and SQL Haversine distance).
- **Multi-Mode Real-Time Scheduling**:
  - **Full Day (`FULL_DAY`)**: 3-month availability calendar synced with operating hours, blocked periods, existing bookings, and active Redis holds.
  - **Hourly (`HOURLY`)**: 30-minute selectable time blocks supporting midnight (`00:00`) closing, min/max duration limits, and configurable buffer times.
  - **Fixed Slot (`FIXED_SLOT`)**: Predefined owner-configured slot cards filtered against daily operating hours.
- **Concurrency-Safe Checkout**:
  - 10-minute Redis booking holds (`BookingHoldService`) combined with PostgreSQL row-level locking (`SELECT ... FOR UPDATE` on `VenueUnit`) to prevent double bookings.
  - Automatic hold release on modal dismissal or payment failure (`POST /api/booking/release-hold/`).
  - Server-side `Decimal` pricing calculation, Razorpay order creation, HMAC signature verification, and idempotent payment confirmation.
- **Account & Reservation Management**: JWT authentication with refresh-token rotation & blacklisting, profile management with image uploads, and booking history with cancellation support.

### Venue Owner Panel
- **Owner Onboarding Flow**: Authenticated customers can apply via `/list-your-venue` (with business, tax, and verification document uploads), track review status, and edit/resubmit if rejected.
- **Multi-Unit Venue Management**: Create and edit venues with an interactive **Leaflet / OpenStreetMap** coordinate picker, custom amenities, venue rules, and multi-image galleries (with single cover-image enforcement).
- **Per-Space Configuration**: Independently configure each `VenueUnit` with capacity, pricing (`base_price`, `security_deposit`, `advance_payment_percentage`), booking mode & buffer policies, 7-day operating hours, fixed slots, and maintenance blocked periods.
- **Operations & Analytics**: Filter and manage bookings (`CONFIRMED`, `COMPLETED`, `CANCELLED`), inspect payment/status timelines, and view KPIs and 6-month revenue trends via **Recharts**.

### Platform Administration
- **Django Unfold Dashboard**: Styled admin console (`/admin/`) featuring a Chart.js 7-day booking trend widget and organized model tabs.
- **Moderation & Financial Controls**: Approve/reject owner applications and venue listings, manage categories and platform amenities, inspect bookings, and issue full or partial Razorpay refunds with atomic quota reservation.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.12.9, Django 6.0.11, Django REST Framework 3.18.3, SimpleJWT 5.5.1, `django-filter`, `django-cors-headers`, `django-unfold` |
| **Database & Cache** | PostgreSQL (`psycopg2-binary`, `dj-database-url`), Redis (`django-redis`) |
| **Payments & Storage** | Razorpay SDK (`razorpay`), Backblaze B2 / S3-compatible object storage (`django-storages[s3]`, `boto3`), WhiteNoise, Gunicorn |
| **Frontend** | React 19.2.6, Vite 8.0.12, Tailwind CSS v4, React Router 7, Axios, Leaflet / React-Leaflet, Swiper, Recharts, Lucide React, React Toastify |
| **Deployment** | Render (`render.yaml`), Railway (`backend/railway.json`, `backend/Procfile`), Vercel (`frontend/book-my-venue/vercel.json`) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend SPA (React 19 + Vite)"]
        UI["Customer & Owner UI"]
        Axios["Axios (JWT + Auto-Refresh)"]
        RzpModal["Razorpay Checkout"]
    end

    subgraph Backend["Django REST API"]
        Accounts["apps.accounts"]
        Venues["apps.venues"]
        Bookings["apps.bookings"]
        Admin["Unfold Admin Console"]
    end

    subgraph Infra["Data & External Services"]
        PG["PostgreSQL"]
        Redis["Redis (Booking Holds Cache)"]
        B2["Backblaze B2 (Private S3 Bucket)"]
        RzpAPI["Razorpay Orders & Refunds"]
    end

    UI --> Axios --> Accounts & Venues & Bookings
    UI --> RzpModal --> Bookings
    Accounts & Venues & Bookings & Admin --> PG
    Bookings --> Redis
    Bookings --> RzpAPI
    Accounts & Venues --> B2
```

---

## Project Structure

```text
BookMyVenue/
├── render.yaml                              # Render blueprint (Web API + Postgres + Redis)
├── backend/
│   ├── .python-version                      # 3.12.9
│   ├── requirements.txt                     # Python dependencies
│   ├── build.sh                             # Render build script (pip, collectstatic, migrate)
│   ├── Procfile                             # Gunicorn + release migrate command
│   ├── railway.json                         # Railway Nixpacks deployment config
│   └── src/bookmyvenue/
│       ├── manage.py
│       ├── .env.example                     # Backend environment template
│       ├── bookmyvenue/                     # Project settings, root URLs, WSGI/ASGI
│       ├── templates/admin/                 # Custom Unfold admin dashboard template
│       └── apps/
│           ├── accounts/                    # Custom User, profiles, owner onboarding, JWT URLs
│           ├── venues/                      # Venues, units, pricing, policies, hours, filters
│           └── bookings/                    # Availability, Redis holds, Razorpay, refunds, stats
└── frontend/
    └── book-my-venue/
        ├── package.json
        ├── vercel.json                      # SPA rewrite rules for Vercel
        ├── .env.example                     # Frontend environment template
        └── src/
            ├── App.jsx                      # Public, customer, and owner routes
            ├── components/                  # Navbar, Footer
            ├── features/                    # ProtectedRoute, VenueSearchList, VenueDetails
            ├── pages/
            │   ├── customer/                # Auth, Homepage, Profile, Owner Application, Bookings
            │   └── ownerpanel/              # Dashboard, Venues, Units, Gallery, Bookings, Settings
            ├── services/                    # Axios client with token refresh, auth helpers
            └── utils/                       # Media URL resolution
```

---

## API Endpoints Overview

| Group | Endpoint Prefix / Routes | Access |
| :--- | :--- | :--- |
| **Health** | `GET /health/` | Public |
| **Auth & JWT** | `POST /api/auth/register/`, `POST /api/auth/jwt/login/`, `POST /api/auth/jwt/refresh/`, `POST /api/auth/jwt/token/verify/`, `POST /api/auth/logout/`, `POST /api/auth/change-password/` | Public / Authenticated |
| **Profiles & Onboarding** | `GET/PATCH /api/auth/profile/`, `GET/POST /api/auth/owner/apply/`, `GET/PATCH /api/auth/owner/profile/` | Customer / Verified Owner |
| **Public Venues** | `GET /api/venue/`, `GET /api/venue/<uuid>/`, `GET /api/venue/categories/`, `GET /api/venue/amenities/` | Public |
| **Owner Venues & Units** | `/api/venue/owner/{venues,images,rules,amenity,units,pricing,booking-policies,operating-hours,blocked-periods,fixed-slots}/` | Verified Owner |
| **Calendars & Holds** | `GET /api/booking/calendar/`, `GET /api/booking/calendar/bulk/`, `POST /api/booking/check-availability/`, `POST /api/booking/create-hold/`, `POST /api/booking/release-hold/` | Public (calendars) / Authenticated |
| **Payments & Bookings** | `POST /api/booking/payment/create-order/`, `POST /api/booking/payment/verify/`, `GET /api/booking/my-bookings/`, `GET /api/booking/my-bookings/<uuid>/`, `POST /api/booking/my-bookings/<uuid>/cancel/`, `GET /api/booking/payments/<uuid>/` | Authenticated |
| **Owner Bookings & Stats** | `GET /api/booking/owner/bookings/`, `GET /api/booking/owner/bookings/<uuid>/`, `PATCH /api/booking/owner/bookings/<uuid>/status/`, `PATCH /api/booking/owner/bookings/<uuid>/reschedule/`, `GET /api/booking/owner/dashboard-stats/` | Verified Owner |
| **Admin APIs** | `/api/auth/admin/owner-applications/`, `/api/venue/<uuid>/approve/`, `/api/venue/category/`, `/api/booking/admin/bookings/`, `POST /api/booking/payments/refund/` | Staff (`IsAdmin`) |

---

## Local Development Setup

### Prerequisites
- **Python 3.12+**
- **Node.js 20+** and `npm`
- **PostgreSQL** (running locally or via Docker/cloud)
- **Redis** (running locally on `127.0.0.1:6379` or via `REDIS_URL`)
- **Razorpay Test Keys** (optional until testing checkout)
- **Backblaze B2 Bucket** (optional locally when `USE_CLOUD_STORAGE=False`)

### 1. Backend Setup

```bash
cd backend
python -m venv venv
```

Activate the virtual environment:
- **Windows (PowerShell)**: `.\venv\Scripts\Activate.ps1`
- **macOS / Linux**: `source venv/bin/activate`

Install dependencies and configure environment:

```bash
pip install -r requirements.txt
cd src/bookmyvenue
cp .env.example .env   # On Windows: copy .env.example .env
```

Edit `backend/src/bookmyvenue/.env` with your local `DATABASE_URL`, `REDIS_URL`, `DEBUG=True`, and keys, then run migrations and start the server:

```bash
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The API will be available at `http://127.0.0.1:8000` and the Django Unfold admin panel at `http://127.0.0.1:8000/admin/`.

### 2. Frontend Setup

Open a second terminal:

```bash
cd frontend/book-my-venue
npm install
cp .env.example .env   # On Windows: copy .env.example .env
npm run dev
```

The React app will be available at `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/src/bookmyvenue/.env`)

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `DEBUG` | Enable debug mode locally (`False` in production) | `True` (local) / `False` (prod) |
| `SECRET_KEY` | Django cryptographic secret (required when `DEBUG=False`) | `replace-with-50-char-secret` |
| `ALLOWED_HOSTS` | Comma-separated allowed hostnames | `127.0.0.1,localhost` |
| `DATABASE_URL` | PostgreSQL connection string (`DB_HOST`/`DB_NAME` used if omitted) | `postgresql://postgres:postgres@127.0.0.1:5432/bookmyvenue` |
| `DB_SSL_REQUIRE` | Require SSL for external PostgreSQL connections | `False` |
| `REDIS_URL` | Redis connection URL for Django cache & booking holds | `redis://127.0.0.1:6379/1` |
| `CORS_ALLOW_ALL_ORIGINS` | Allow all CORS origins (`False` recommended) | `False` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins | `http://localhost:5173` |
| `CSRF_TRUSTED_ORIGINS` | Comma-separated trusted HTTPS/HTTP origins | `http://localhost:5173` |
| `RAZORPAY_KEY_ID` | Razorpay API Key ID | `rzp_test_xxxxxxxxxxxxx` |
| `RAZORPAY_KEY_SECRET` | Razorpay API Key Secret | `xxxxxxxxxxxxxxxxxxxx` |
| `USE_CLOUD_STORAGE` | Use S3-compatible Backblaze B2 instead of local `media/` | `False` (local) / `True` (prod) |
| `STORAGE_BUCKET_NAME` | Backblaze B2 bucket name (required if `USE_CLOUD_STORAGE=True`) | `bookmyvenue-media` |
| `STORAGE_ACCESS_KEY` | Backblaze B2 Application `keyID` (~25 chars, not the 12-char Account ID) | `004xxxxxxxxxxxxxxxxxxxxxx` |
| `STORAGE_SECRET_KEY` | Backblaze B2 `applicationKey` | `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` |
| `STORAGE_ENDPOINT_URL` | Backblaze B2 S3 endpoint URL | `https://s3.us-west-004.backblazeb2.com` |
| `STORAGE_REGION_NAME` | Backblaze B2 region | `us-west-004` |
| `STORAGE_QUERYSTRING_AUTH` | Generate S3v4 presigned URLs (`True` for private buckets) | `True` |
| `STORAGE_QUERYSTRING_EXPIRE` | Presigned URL expiration in seconds | `3600` |
| `STORAGE_CUSTOM_DOMAIN` | Optional CDN domain (keep blank for private presigned URLs) | *(empty)* |

### Frontend (`frontend/book-my-venue/.env`)

| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Backend origin without trailing slash | `http://127.0.0.1:8000` |

---

## Running Tests & Quality Checks

### Backend
From `backend/src/bookmyvenue` (with `venv` activated and PostgreSQL accessible):

```bash
python manage.py test
python manage.py makemigrations --check --dry-run
```

### Frontend
From `frontend/book-my-venue`:

```bash
npm run lint
npm run build
```

---

## Deployment

### Free-Tier Deployment Guide (Render + Vercel + Backblaze B2)

1. **Backblaze B2 Private Bucket**:
   - Create a private bucket (`bookmyvenue-media`) and an Application Key (`Read and Write`) scoped to that bucket.
   - Save the 25-character **`keyID`** (`STORAGE_ACCESS_KEY`) and **`applicationKey`** (`STORAGE_SECRET_KEY`).
2. **Backend + PostgreSQL + Redis on Render**:
   - Push this repository to GitHub and create a **Render Blueprint** (`New + -> Blueprint`) pointing to [render.yaml](render.yaml) (uses [build.sh](backend/build.sh)).
   - Fill in `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `STORAGE_*` environment variables on `bookmyvenue-api`.
3. **Frontend on Vercel**:
   - Import the repo into **Vercel** with Root Directory `frontend/book-my-venue` (uses [vercel.json](frontend/book-my-venue/vercel.json) for SPA routing), Framework `Vite`, Build Command `npm run build`, Output Directory `dist`.
   - Set `VITE_API_BASE_URL` to your Render API URL (without a trailing slash).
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

### Alternative Backend Deployment (Railway)
- Configured via [railway.json](backend/railway.json) and [Procfile](backend/Procfile).
