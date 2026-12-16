# MediTrack – Medicine Reminder with Smart Tracking

A full-stack healthcare web application built with **React + Vite**, **Tailwind CSS**, **Recharts**, **Lucide React**, and **Firebase** (Authentication, Cloud Firestore, Cloud Storage, Cloud Functions, and Cloud Messaging).

---

## 1. Installing Dependencies

```bash
npm install
```

If you also plan to deploy the scheduled Cloud Functions for background push notifications:

```bash
cd functions
npm install
cd ..
```

---

## 2. Configuring Firebase

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project (e.g., `meditrack-app`).
2. In **Authentication → Sign-in method**, enable:
   - **Email/Password**
   - **Google**
3. In **Project Settings → Your Apps**, register a **Web App** and copy the Firebase config values.
4. *(Optional for profile picture uploads)* Enable **Firebase Storage** in the Firebase Console.
5. *(Optional for background push notifications)* In **Project Settings → Cloud Messaging → Web Push certificates**, generate a **Key pair (VAPID key)**.

---

## 3. Creating the Firestore Database

1. In the Firebase Console, open **Build → Firestore Database** and click **Create database**.
2. Choose your region and start in **Production mode** (we will deploy `firestore.rules` next).
3. Collections used automatically by MediTrack:
   - `users`
   - `medicines`
   - `doseRecords`
   - `reminders`
   - `notifications`
   - `caregivers`
   - `stockHistory`

---

## 4. Setting Firebase Environment Variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Fill in your Firebase credentials in `.env`:

```env
VITE_FIREBASE_API_KEY=your_api_key_here
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_VAPID_KEY=your_web_push_vapid_key_here
```

> **Note:** Never commit `.env` or Firebase Admin service account credentials to version control.

---

## 5. Deploying Firestore Security Rules & Indexes

Install the Firebase CLI if you haven't already:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
```

Deploy Firestore security rules, composite indexes, and Storage rules:

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

*(Optional – Blaze plan required)* Deploy the scheduled reminder processor Cloud Function:

```bash
firebase deploy --only functions
```

---

## 6. Running the Application Locally

```bash
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`).

### Local medicine alarms and caregiver invitations

When `VITE_DEMO_MODE=true`, medicines, reminders, dose records, notifications, and alarm settings are stored in browser `localStorage`; these alarm features do not require Firebase. Keep the app open for scheduled alarms to run. Browser audio may require clicking **Enable alarm sound**, and browser notifications require permission in Settings.

Caregiver invitations in demo mode are saved on this device. To send invitation emails automatically, add a Gmail address and a Gmail App Password to `SMTP_USER` and `SMTP_PASS` in `.env`, then start the local mail API in a second terminal:

```bash
npm run dev:mail
```

Create a Gmail App Password with 2-Step Verification enabled; do not use or share your normal account password. The mail API binds to localhost and sends only the invitation email. If SMTP is unavailable, the page reports the error and offers an email-app draft as a fallback. Local demo invitations still cannot grant remote caregiver access to health records; that requires a secure shared backend.

---

## 7. Deploying the Application

Build the production bundle and deploy to Firebase Hosting:

```bash
npm run build
firebase deploy --only hosting
```
