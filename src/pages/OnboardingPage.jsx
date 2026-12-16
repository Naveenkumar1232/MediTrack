import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, HeartPulse, CheckCircle2, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { updateUserProfile, uploadProfilePicture } from '../services/userService';
import { inviteCaregiver } from '../services/caregiverService';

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

export default function OnboardingPage() {
  const { user, userProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState(
    TIMEZONES.includes(detectedTz) ? detectedTz : 'UTC'
  );
  const [inAppAlerts, setInAppAlerts] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [caregiverName, setCaregiverName] = useState('');
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [caregiverPhone, setCaregiverPhone] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName || user?.displayName || '');
      setAge(userProfile.age || '');
      setPhone(userProfile.phone || '');
      if (userProfile.timezone) setTimezone(userProfile.timezone);
      if (userProfile.photoURL) setPhotoPreview(userProfile.photoURL);
      if (userProfile.caregiverContact) {
        setCaregiverName(userProfile.caregiverContact.name || '');
        setCaregiverEmail(userProfile.caregiverContact.email || '');
        setCaregiverPhone(userProfile.caregiverContact.phone || '');
      }
    }
  }, [userProfile, user]);

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be smaller than 5 MB.');
      return;
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Full name is required.');
      return;
    }
    if (age && (Number(age) < 1 || Number(age) > 120)) {
      toast.error('Please enter a valid age between 1 and 120.');
      return;
    }

    setSaving(true);
    try {
      if (photoFile) {
        await uploadProfilePicture(user.uid, photoFile);
      }

      await updateUserProfile(user.uid, {
        fullName: fullName.trim(),
        age: age ? Number(age) : '',
        phone: phone.trim(),
        timezone,
        onboardingCompleted: true,
        'notificationPreferences.inAppAlerts': inAppAlerts,
        'notificationPreferences.soundEnabled': soundEnabled,
        caregiverContact: {
          name: caregiverName.trim(),
          email: caregiverEmail.trim().toLowerCase(),
          phone: caregiverPhone.trim(),
        },
      });

      if (caregiverEmail.trim()) {
        await inviteCaregiver({
          patientUserId: user.uid,
          patientName: fullName.trim(),
          patientEmail: user.email,
          caregiverEmail: caregiverEmail.trim(),
          caregiverName: caregiverName.trim(),
        });
      }

      toast.success('Profile setup complete!');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-teal-50 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl shadow-xl border border-slate-100 p-6 sm:p-10">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-sky-600 to-teal-500 text-white flex items-center justify-center">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Complete Your Health Profile</h1>
            <p className="text-sm text-slate-500">
              Personalize reminders, time zone, and optional caregiver support.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Avatar */}
          <div className="flex items-center gap-5">
            <div className="relative h-20 w-20 rounded-full bg-sky-50 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              {photoPreview ? (
                <img src={photoPreview} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                <UserCheck className="h-8 w-8 text-sky-600" />
              )}
            </div>
            <div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition">
                <Camera className="h-4 w-4 text-sky-600" />
                <span>Upload Photo (Optional)</span>
                <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
              </label>
              <p className="text-xs text-slate-400 mt-1.5">JPG, PNG or WebP up to 5 MB.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Age *</label>
              <input
                type="number"
                min="1"
                max="120"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="e.g. 34"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Phone Number (Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 010 2030"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Time Zone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
            >
              {!TIMEZONES.includes(timezone) && <option value={timezone}>{timezone}</option>}
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          {/* Notification preferences */}
          <div className="rounded-2xl bg-slate-50 p-4 border border-slate-100 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Notification Preferences</h2>
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Enable in-app dose due & low-stock alerts</span>
              <input
                type="checkbox"
                checked={inAppAlerts}
                onChange={(e) => setInAppAlerts(e.target.checked)}
                className="h-4 w-4 accent-sky-600 rounded"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Enable reminder sound cues</span>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="h-4 w-4 accent-sky-600 rounded"
              />
            </label>
          </div>

          {/* Optional caregiver */}
          <div className="rounded-2xl bg-teal-50/50 p-4 border border-teal-100 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Caregiver Details (Optional)
              </h2>
              <p className="text-xs text-slate-500">
                Invite a family member or caregiver to monitor your adherence.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={caregiverName}
                onChange={(e) => setCaregiverName(e.target.value)}
                placeholder="Caregiver name"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-teal-500"
              />
              <input
                type="email"
                value={caregiverEmail}
                onChange={(e) => setCaregiverEmail(e.target.value)}
                placeholder="Caregiver email"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-teal-500"
              />
              <input
                type="tel"
                value={caregiverPhone}
                onChange={(e) => setCaregiverPhone(e.target.value)}
                placeholder="Caregiver phone"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-teal-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60"
          >
            <CheckCircle2 className="h-4.5 w-4.5" />
            <span>{saving ? 'Saving Profile...' : 'Save & Continue to Dashboard'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
