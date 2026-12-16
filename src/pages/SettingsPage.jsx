import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Save,
  Lock,
  Bell,
  Download,
  Trash2,
  LogOut,
  Shield,
  Camera,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  updateUserProfile,
  uploadProfilePicture,
  deleteUserProfileDoc,
} from '../services/userService';
import {
  changeUserPassword,
  deleteCurrentAccount,
  logoutUser,
} from '../services/authService';
import { enableWebPushNotifications } from '../services/notificationService';
import ConfirmDialog from '../components/ConfirmDialog';
import AlarmSettingsPanel from '../components/AlarmSettingsPanel';
import { isDemoMode } from '../config/firebase';

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export default function SettingsPage() {
  const { user, userProfile } = useAuth();
  const { medicines, reminders, doseRecords, stockHistory } = useData();
  const toast = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState('UTC');

  const [inAppAlerts, setInAppAlerts] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('07:00');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName || '');
      setAge(userProfile.age || '');
      setPhone(userProfile.phone || '');
      setTimezone(userProfile.timezone || 'UTC');
      const prefs = userProfile.notificationPreferences || {};
      setInAppAlerts(prefs.inAppAlerts !== false);
      setSoundEnabled(prefs.soundEnabled !== false);
      setVibrationEnabled(prefs.vibrationEnabled !== false);
      setQuietHoursEnabled(Boolean(prefs.quietHoursEnabled));
      setQuietHoursStart(prefs.quietHoursStart || '22:00');
      setQuietHoursEnd(prefs.quietHoursEnd || '07:00');
    }
  }, [userProfile]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadProfilePicture(user.uid, file);
      toast.success('Profile picture updated.');
    } catch (err) {
      toast.error(err.message || 'Failed to upload profile picture.');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfile(user.uid, {
        fullName: fullName.trim(),
        age: age ? Number(age) : '',
        phone: phone.trim(),
        timezone,
        notificationPreferences: {
          inAppAlerts,
          pushEnabled: userProfile?.notificationPreferences?.pushEnabled || false,
          soundEnabled,
          vibrationEnabled,
          quietHoursEnabled,
          quietHoursStart,
          quietHoursEnd,
        },
      });
      toast.success('Settings saved.');
    } catch (err) {
      toast.error(err.message || 'Failed to save settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('New password must be at least 6 characters.');
      return;
    }
    setSavingPassword(true);
    try {
      await changeUserPassword({ currentPassword, newPassword });
      toast.success('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      toast.error(err.message || 'Could not update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: userProfile,
      medicines,
      reminders,
      doseRecords,
      stockHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meditrack-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Health data exported as JSON.');
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await deleteUserProfileDoc(user.uid);
      await deleteCurrentAccount(deletePassword || undefined);
      toast.success('Account deleted.');
      navigate('/login');
    } catch (err) {
      toast.error(err.message || 'Re-authentication required to delete account.');
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    navigate('/login');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings & Privacy</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, notification preferences, security, and data exports.
        </p>
      </div>

      {/* Profile & Preferences */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Profile & Notification Settings</h2>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Camera className="h-3.5 w-3.5 text-sky-600" />
            <span>Change Photo</span>
            <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Age</label>
            <input
              type="number"
              min="1"
              max="120"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Time Zone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {!TIMEZONES.includes(timezone) && <option value={timezone}>{timezone}</option>}
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Bell className="h-4 w-4 text-sky-600" /> Notification Preferences
            </span>
            {!isDemoMode && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await enableWebPushNotifications(user.uid);
                    if (res.configured) toast.success('Web Push enabled!');
                    else toast.warning(res.message);
                  } catch (err) {
                    toast.error(err.message);
                  }
                }}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                Configure Browser Push
              </button>
            )}
          </div>

          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>In-app dose &amp; stock alerts</span>
            <input
              type="checkbox"
              checked={inAppAlerts}
              onChange={(e) => setInAppAlerts(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>Sound cues</span>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>Vibration alerts (supported devices)</span>
            <input
              type="checkbox"
              checked={vibrationEnabled}
              onChange={(e) => setVibrationEnabled(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>Quiet hours</span>
            <input
              type="checkbox"
              checked={quietHoursEnabled}
              onChange={(e) => setQuietHoursEnabled(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>

          {quietHoursEnabled && (
            <div className="flex items-center gap-3 pl-2">
              <input
                type="time"
                value={quietHoursStart}
                onChange={(e) => setQuietHoursStart(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm"
              />
              <span className="text-xs text-slate-500">to</span>
              <input
                type="time"
                value={quietHoursEnd}
                onChange={(e) => setQuietHoursEnd(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{savingProfile ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form
        onSubmit={handlePasswordChange}
        className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Lock className="h-4 w-4 text-sky-600" /> Change Password
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            required
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 chars)"
            required
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={savingPassword}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition disabled:opacity-60"
        >
          {savingPassword ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      {/* Privacy, Data Export, Danger Zone */}
      <AlarmSettingsPanel />
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Privacy & Account Actions</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setShowPrivacyModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Shield className="h-4 w-4 text-teal-600" />
            <span>Privacy Policy</span>
          </button>
          <button
            type="button"
            onClick={handleExportData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-sky-600" />
            <span>Export My Data (JSON)</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4 text-slate-600" />
            <span>Logout</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-semibold ml-auto"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete Account</span>
          </button>
        </div>
      </div>

      {/* Privacy Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">MediTrack Privacy Policy</h3>
              <button
                onClick={() => setShowPrivacyModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isDemoMode
                ? 'In demo mode, medication schedules, dose records, and alarm settings stay in this browser’s local storage. Caregiver invitations are saved on this device; email drafts open in your mail app and do not provide remote access.'
                : 'Your medication schedules, dose records, and stock history are stored privately in your Firebase Cloud Firestore account. Access is restricted to your authenticated user ID, and only caregivers you authorize can view shared adherence summaries. Passwords are never stored in Firestore.'}
            </p>
          </div>
        </div>
      )}

      {/* Delete Account Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-rose-700">Delete Account Permanently</h3>
            <p className="text-sm text-slate-600">
              This will delete your MediTrack profile and authentication account. If you signed in
              with email/password, enter your password to confirm.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Current password (if applicable)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl text-sm bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
