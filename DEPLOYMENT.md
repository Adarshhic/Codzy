# 🚀 Codzy - Production Deployment Guide

This guide provides comprehensive, step-by-step instructions to deploy both the **Backend API** (Node.js + Express + Prisma + PostgreSQL) and **Frontend Client** (React + Vite) of the Codzy platform.

---

## 📋 Table of Contents
1. [Prerequisites & External Services](#1-prerequisites--external-services)
2. [Database Setup & Migration (PostgreSQL)](#2-database-setup--migration)
3. [Backend Deployment (Render / Railway / Docker)](#3-backend-deployment)
4. [Frontend Deployment (Vercel / Netlify)](#4-frontend-deployment)
5. [Environment Variables Reference](#5-environment-variables-reference)
6. [Verification & Health Check](#6-verification--health-check)
7. [Troubleshooting & FAQs](#7-troubleshooting--faqs)

---

## 1. Prerequisites & External Services

Before deploying, ensure you have credentials for the following services:

| Service | Purpose | Setup Link / Steps |
|---|---|---|
| **PostgreSQL Database** | Primary Database | Provision a free PostgreSQL database on [Neon](https://neon.tech), [Supabase](https://supabase.com), [Railway](https://railway.app), or [AWS RDS], and get your `postgresql://...` connection string. |
| **Stream.io** | Video Calls & Live Chat | Create an app on [Stream.io](https://getstream.io/) and get your `STREAM_API_KEY` and `STREAM_API_SECRET`. |
| **Google Gemini AI** | AI Problem Solving / Hints | Generate an API key from [Google AI Studio](https://aistudio.google.com/). |
| **Cloudinary** | Video / Media Storage | Get your `Cloud Name`, `API Key`, and `API Secret` from [Cloudinary Console](https://cloudinary.com/). |

---

## 2. Database Setup & Migration

1. In your local or CI environment, ensure your `DATABASE_URL` is set in `Day02/.env`.
2. Push your Prisma schema to PostgreSQL:
   ```bash
   cd Day02
   npx prisma migrate deploy
   ```
   *(Or for initial development creation: `npx prisma db push` or `npx prisma migrate dev --name init`)*
3. **Optional (Migrate Data from MongoDB):**
   If you have existing MongoDB Atlas data to migrate into PostgreSQL:
   ```bash
   npm run migrate:data
   ```

---

## 3. Backend Deployment

### Option A: Deploy on [Render](https://render.com) (Recommended)

1. Sign in to **Render** and click **New +** -> **Web Service**.
2. Connect your GitHub repository.
3. Configure the service:
   - **Name**: `codzy-backend`
   - **Root Directory**: `Day02`
   - **Environment**: `Node`
   - **Build Command**: `npm install && npx prisma generate`
   - **Start Command**: `npm start`
4. Under **Environment Variables**, add:
   ```env
   NODE_ENV=production
   PORT=10000
   CLIENT_URL=https://your-frontend.vercel.app
   DATABASE_URL=postgresql://<user>:<password>@<host>:<port>/<database>?sslmode=require
   JWT_KEY=your_secure_jwt_secret_min_32_characters
   GEMINI_KEY=your_gemini_api_key
   CASHFREE_APP_ID=your_cashfree_app_id
   CASHFREE_SECRET_KEY=your_cashfree_secret_key
   CASHFREE_ENV=sandbox
   CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
   CLOUDINARY_API_KEY=your_cloudinary_api_key
   CLOUDINARY_API_SECRET=your_cloudinary_api_secret
   STREAM_API_KEY=your_stream_api_key
   STREAM_API_SECRET=your_stream_api_secret
   ```
5. Click **Create Web Service**.
6. Once deployed, copy your backend URL (e.g., `https://codzy-backend.onrender.com`).

---

### Option B: Deploy with Docker (AWS / DigitalOcean / Fly.io / VPS)

1. Build the Docker image from the `Day02` directory:
   ```bash
   cd Day02
   docker build -t codzy-backend .
   ```
2. Run the container with your environment variables:
   ```bash
   docker run -d \
     -p 5000:5000 \
     --env-file .env \
     --name codzy-backend \
     codzy-backend
   ```

---

## 4. Frontend Deployment

### Deploy on [Vercel](https://vercel.com) (Recommended)

1. Sign in to **Vercel** and click **Add New...** -> **Project**.
2. Import your GitHub repository.
3. Configure the project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: Select `frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Under **Environment Variables**, add:
   ```env
   VITE_API_URL=https://codzy-backend.onrender.com
   VITE_SOCKET_URL=https://codzy-backend.onrender.com
   VITE_STREAM_API_KEY=your_stream_api_key
   ```
5. Click **Deploy**.
6. After deployment, copy your Vercel URL (e.g. `https://codzy.vercel.app`).
7. **Important**: Go back to your backend (Render/Railway) environment settings and update `CLIENT_URL` to include your new Vercel URL!

---

## 5. Environment Variables Reference

### Backend (`Day02/.env`)

| Variable | Required | Description | Example |
|---|---|---|---|
| `NODE_ENV` | Yes | App environment (`production` enables secure cookies & strict CORS) | `production` |
| `PORT` | Optional | Port for Express server (Defaults to `5000`) | `5000` |
| `CLIENT_URL` | Yes | Allowed frontend origin(s) (comma-separated if multiple) | `https://codzy.vercel.app` |
| `DATABASE_URL` | Yes | PostgreSQL connection string | `postgresql://user:pass@host:5432/db?sslmode=require` |
| `JWT_KEY` | Yes | Secret key used for JWT signing & verification | `secret_key_123` |
| `GEMINI_KEY` | Yes | Google Gemini AI API key | `AIza...` |
| `CASHFREE_APP_ID` | For payments | Cashfree Payment Gateway App ID (Developers > API Keys) | `TEST1234...` |
| `CASHFREE_SECRET_KEY` | For payments | Cashfree secret key (server only; also used to verify webhooks) | `cfsk_ma_...` |
| `CASHFREE_ENV` | For payments | `sandbox` with test keys, `production` with live keys | `sandbox` |

> Add a webhook in Cashfree (Developers > Webhooks) pointing at `https://<backend>/payment/webhook` for payment success, failed and user-dropped events.
| `CLOUDINARY_CLOUD_NAME` | Yes | Cloudinary account name | `mycloud` |
| `CLOUDINARY_API_KEY` | Yes | Cloudinary API key | `123456789` |
| `CLOUDINARY_API_SECRET` | Yes | Cloudinary API secret | `abc123...` |
| `STREAM_API_KEY` | Yes | Stream.io public API key | `m4wjtwgvjtg4` |
| `STREAM_API_SECRET` | Yes | Stream.io private secret | `88cm...` |

### Frontend (`frontend/.env`)

| Variable | Required | Description | Example |
|---|---|---|---|
| `VITE_API_URL` | Yes | Base URL of deployed backend | `https://codzy-backend.onrender.com` |
| `VITE_SOCKET_URL` | Yes | URL for WebSocket connection | `https://codzy-backend.onrender.com` |
| `VITE_STREAM_API_KEY` | Yes | Stream.io public API key | `m4wjtwgvjtg4` |

---

## 6. Verification & Health Check

After both frontend and backend are deployed:

1. **Backend Health Check**:
   Visit `https://your-backend-api.onrender.com/health` in your browser. You should receive:
   ```json
   {
     "status": "ok",
     "uptime": 12.34,
     "timestamp": "2026-09-13T..."
   }
   ```

2. **Frontend & Authentication Check**:
   - Open your frontend URL (e.g. `https://your-app.vercel.app`).
   - Register a new user account or log in.
   - Verify that cookies and authentication tokens are properly stored.
   - Navigate to `/interview/dashboard` or `/study-groups` to verify React Router SPA routing.
   - Refresh the page on an inner route to ensure `vercel.json` rewrites are working without 404s.

---

## 7. Troubleshooting & FAQs

- **Cookies not saved on frontend**:
  Ensure `NODE_ENV=production` is set in the backend environment. In production mode, cookies use `SameSite=None` and `Secure=true`, which is required for cross-domain communication between Vercel (`.vercel.app`) and Render (`.onrender.com`).
- **CORS error in browser console**:
  Ensure your exact frontend URL (without trailing slash) is added to `CLIENT_URL` in the backend environment variables.
- **WebSocket connection failed**:
  Ensure `VITE_SOCKET_URL` is set to `https://your-backend-api.onrender.com` (using `https://` or `wss://`). Render and Railway automatically support WebSockets on HTTPS.
