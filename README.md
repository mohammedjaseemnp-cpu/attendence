# 🚀 Techythrone Academy — Attendance Management System

A modern, responsive, user-friendly attendance website designed with **Purple / White / Black** aesthetics.

---

## 📁 Project Architecture & Files

```
attendence/
├── index.html                   ← Login page with role-based redirection
├── assets/
│   └── logo.png                 ← Techythrone Academy Official Logo
├── css/
│   └── style.css                ← Master stylesheet (responsive, cards, tables, badges, animations)
├── js/
│   ├── api.js                   ← Google Apps Script API integration layer
│   ├── auth.js                  ← Session management & role protection (checkAuth/checkAdmin)
│   ├── camera.js                ← WebRTC camera capture modal (selfie proof)
│   ├── location.js              ← HTML5 Geolocation & Nominatim address reverse-geocoding
│   ├── student.js               ← Student dashboard, attendance history, leave request logic
│   └── admin.js                 ← Admin dashboard, employee CRUD, logs, ratios, leave decisions
├── student/
│   ├── dashboard.html           ← Check-in / Check-out with Selfie + GPS, quick stats
│   ├── attendance.html          ← Monthly calendar view, summary metrics, attendance history
│   ├── leave.html               ← Apply for leave, review application history & admin remarks
│   └── profile.html             ← Personal info, employee ID, change password
├── admin/
│   ├── dashboard.html           ← Daily overview, today's attendance, late arrival alerts
│   ├── employees.html           ← Add/edit/deactivate students & employees
│   ├── attendance.html          ← Full attendance logs with selfie photos & Google Maps links
│   ├── ratios.html              ← Monthly attendance ratios (%) with color-coded progress bars
│   ├── leaves.html              ← Approve or reject leave requests with custom admin remarks
│   └── settings.html            ← Configure office hours, grace period threshold, company name
└── google-apps-script/
    └── Code.gs                  ← Backend Web App script for Google Sheets & Google Drive
```

---

## ⚙️ Step-by-Step Setup Guide

### Step 1: Create Your Google Sheet
1. Go to [Google Sheets](https://sheets.new) and create a new blank spreadsheet.
2. Name it **"Techythrone Academy Attendance"**.
3. Copy the **Spreadsheet ID** from the browser URL:
   `https://docs.google.com/spreadsheets/d/`**`<YOUR_SPREADSHEET_ID>`**`/edit`

---

### Step 2: Set up Google Apps Script Backend
1. Inside your Google Sheet, click **Extensions** > **Apps Script**.
2. Erase any code inside `Code.gs` and copy-paste the entire contents of `google-apps-script/Code.gs` from this project.
3. At the top of `Code.gs`, replace:
   ```javascript
   const SPREADSHEET_ID = 'YOUR_SPREADSHEET_ID';
   ```
   with your actual Google Spreadsheet ID from Step 1.
4. In the Apps Script toolbar, select the function dropdown, pick **`setupSheets`**, and click **Run**.
   - This automatically creates the 4 tabs: **Employees**, **Attendance**, **LeaveRequests**, and **Settings**.
   - It also generates the default Administrator account:
     - **Email:** `admin@techythrone.com`
     - **Password:** `admin123`

---

### Step 3: Deploy as a Web App
1. In Apps Script, click the blue **Deploy** button (top right) > **New deployment**.
2. Select type: **Web app** (gear icon).
3. Set the following options:
   - **Description:** `Techythrone Attendance API`
   - **Execute as:** `Me (your email)`
   - **Who has access:** `Anyone` *(Crucial so students can submit attendance)*
4. Click **Deploy**, authorize permissions when prompted, and copy the **Web App URL** (ends with `/exec`).

---

### Step 4: Link the Frontend to your Web App
1. Open `js/api.js` in your editor.
2. On line 12, replace:
   ```javascript
   const API_URL = 'YOUR_GOOGLE_APPS_SCRIPT_URL';
   ```
   with your copied Web App URL from Step 3.

---

### Step 5: Run / Host the Website
- **Locally:** Simply double click `index.html` or run a local server (e.g. `npx serve .` or VS Code Live Server).
- **Free Online Hosting:** You can host this whole repository for free on **GitHub Pages**, **Netlify**, or **Vercel**!

---

## 🔑 Default Login Credentials
- **Admin Email:** `admin@techythrone.com`
- **Admin Password:** `admin123`
*(Admins can create student and employee accounts directly from the Admin Panel under "Students / Employees")*
