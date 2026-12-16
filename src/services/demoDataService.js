import { getScopedStorageKey, readStoredData, writeStoredData } from './localStorageService';

export const DEMO_DATA_EVENT = 'meditrack-local-data-changed';
export const ALARM_SETTINGS_KEY = 'alarmSettings';

export const DEFAULT_ALARM_SETTINGS = {
  alarmsEnabled: true,
  soundEnabled: true,
  volume: 0.7,
  ringtone: 'classic',
  snoozeDuration: 5,
  notificationEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  activeAlarm: null,
  snoozes: [],
  firedAlarms: [],
};

const initialDemoData = {
  medicines: [
    {
      id: 'demo-med-1',
      medicineId: 'demo-med-1',
      userId: 'demo-user',
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      dosageAmount: '500',
      dosageUnit: 'mg',
      category: 'Tablet',
      frequency: 'Once daily',
      reminderTimes: ['08:00'],
      repeatDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      foodTiming: 'After food',
      stockQuantity: 18,
      lowStockThreshold: 5,
      status: 'active',
    },
    {
      id: 'demo-med-2',
      medicineId: 'demo-med-2',
      userId: 'demo-user',
      medicineName: 'Vitamin D',
      dosage: '1000 IU',
      dosageAmount: '1000',
      dosageUnit: 'IU',
      category: 'Capsule',
      frequency: 'Once daily',
      reminderTimes: ['20:00'],
      repeatDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      foodTiming: 'After food',
      stockQuantity: 4,
      lowStockThreshold: 6,
      status: 'active',
    },
  ],
  reminders: [
    {
      id: 'demo-rem-1',
      medicineId: 'demo-med-1',
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      reminderTime: '08:00',
      repeatDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      isActive: true,
    },
    {
      id: 'demo-rem-2',
      medicineId: 'demo-med-2',
      medicineName: 'Vitamin D',
      dosage: '1000 IU',
      reminderTime: '20:00',
      repeatDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      isActive: true,
    },
  ],
  doseRecords: [],
  notifications: [],
  stockHistory: [],
  alarmSettings: DEFAULT_ALARM_SETTINGS,
};

export function getDemoData() {
  const activeUid = window.localStorage.getItem('meditrack_active_uid');
  const isDefaultDemoUser = !activeUid || activeUid === 'demo-user';
  const legacy = isDefaultDemoUser ? readStoredData('meditrack_demo_data', null) : null;
  const emptyUserData = {
    medicines: [],
    reminders: [],
    doseRecords: [],
    notifications: [],
    stockHistory: [],
    alarmSettings: DEFAULT_ALARM_SETTINGS,
  };
  const defaults = isDefaultDemoUser ? initialDemoData : emptyUserData;
  const data = Object.fromEntries(
    Object.keys(initialDemoData).map((key) => [
      key,
      readStoredData(key, legacy?.[key] ?? defaults[key]),
    ])
  );
  if (
    Object.keys(initialDemoData).some(
      (key) => window.localStorage.getItem(getScopedStorageKey(key)) === null
    )
  ) {
    saveDemoData(data);
  }
  return data;
}

export function saveDemoData(data) {
  for (const key of Object.keys(initialDemoData)) {
    if (data[key] !== undefined) {
      window.localStorage.setItem(getScopedStorageKey(key), JSON.stringify(data[key]));
    }
  }
  window.dispatchEvent(new Event(DEMO_DATA_EVENT));
  return data;
}

export function saveAlarmSettings(settings) {
  return writeStoredData(ALARM_SETTINGS_KEY, settings);
}
