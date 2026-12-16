import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { isDemoMode } from '../config/firebase';
import { DEMO_DATA_EVENT, getDemoData } from '../services/demoDataService';
import { subscribeToMedicines } from '../services/medicineService';
import { subscribeToReminders } from '../services/reminderService';
import { subscribeToDoseRecords } from '../services/doseService';
import {
  subscribeToNotifications,
  createNotificationIfNotExists,
} from '../services/notificationService';
import { subscribeToStockHistory } from '../services/stockService';
import {
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
  timeToMinutes,
} from '../utils/dateUtils';

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const { user, userProfile } = useAuth();
  const [medicines, setMedicines] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [doseRecords, setDoseRecords] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [stockHistory, setStockHistory] = useState([]);
  const [alarmSettings, setAlarmSettings] = useState(null);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (isDemoMode) {
      const refreshDemoData = () => {
        const data = getDemoData();
        setMedicines(data.medicines);
        setReminders(data.reminders);
        setDoseRecords(data.doseRecords);
        setNotifications(data.notifications);
        setStockHistory(data.stockHistory);
        setAlarmSettings(data.alarmSettings);
        setDataLoading(false);
      };
      refreshDemoData();
      window.addEventListener(DEMO_DATA_EVENT, refreshDemoData);
      window.addEventListener('storage', refreshDemoData);
      return () => {
        window.removeEventListener(DEMO_DATA_EVENT, refreshDemoData);
        window.removeEventListener('storage', refreshDemoData);
      };
    }

    if (!user) {
      setMedicines([]);
      setReminders([]);
      setDoseRecords([]);
      setNotifications([]);
      setStockHistory([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let loaded = { meds: false, rems: false, doses: false };
    const markLoaded = (key) => {
      loaded[key] = true;
      if (loaded.meds && loaded.rems && loaded.doses) {
        setDataLoading(false);
      }
    };

    const unsubMeds = subscribeToMedicines(user.uid, (data) => {
      setMedicines(data);
      markLoaded('meds');
    });
    const unsubRems = subscribeToReminders(user.uid, (data) => {
      setReminders(data);
      markLoaded('rems');
    });
    const unsubDoses = subscribeToDoseRecords(user.uid, (data) => {
      setDoseRecords(data);
      markLoaded('doses');
    });
    const unsubNotifs = subscribeToNotifications(user.uid, (data) => {
      setNotifications(data);
    });
    const unsubStock = subscribeToStockHistory(user.uid, (data) => {
      setStockHistory(data);
    });

    return () => {
      unsubMeds();
      unsubRems();
      unsubDoses();
      unsubNotifs();
      unsubStock();
    };
  }, [user]);

  // Real-time in-app smart notification generator (while web app is active)
  useEffect(() => {
    if (!user || dataLoading || medicines.length === 0 || reminders.length === 0) return;

    const tz = userProfile?.timezone;
    const checkDueReminders = async () => {
      if (userProfile?.notificationPreferences?.inAppAlerts === false) return;

      const todayStr = getLocalDateString(new Date(), tz);
      const nowTimeStr = getLocalTimeString(new Date(), tz);
      const nowMins = timeToMinutes(nowTimeStr);

      const slots = getScheduledDosesForDate({
        dateStr: todayStr,
        medicines,
        reminders,
        doseRecords,
        todayStr,
        nowTimeStr,
      });

      const existingIds = new Set(notifications.map((n) => n.id));

      for (const slot of slots) {
        if (slot.status === 'taken' || slot.status === 'skipped') continue;
        const schedMins = timeToMinutes(slot.scheduledTime);
        const diff = nowMins - schedMins;

        // Upcoming alert: within 15 minutes before scheduled time
        if (diff >= -15 && diff < 0) {
          const id = `upcoming_${user.uid}_${slot.medicineId}_${todayStr}_${slot.scheduledTime.replace(':', '')}`;
          if (!existingIds.has(id)) {
            await createNotificationIfNotExists(id, {
              userId: user.uid,
              medicineId: slot.medicineId,
              medicineName: slot.medicineName,
              dosage: slot.dosage,
              scheduledTime: slot.scheduledTime,
              doseDate: todayStr,
              title: `Upcoming dose: ${slot.medicineName}`,
              message: `${slot.dosage} is scheduled at ${slot.scheduledTime}.`,
              type: 'upcoming_dose',
            });
          }
        }

        // Due alert: 0 to 30 minutes after scheduled time
        if (diff >= 0 && diff <= 30) {
          const id = `due_${user.uid}_${slot.medicineId}_${todayStr}_${slot.scheduledTime.replace(':', '')}`;
          if (!existingIds.has(id)) {
            await createNotificationIfNotExists(id, {
              userId: user.uid,
              medicineId: slot.medicineId,
              medicineName: slot.medicineName,
              dosage: slot.dosage,
              scheduledTime: slot.scheduledTime,
              doseDate: todayStr,
              title: `Time to take ${slot.medicineName}`,
              message: `Scheduled at ${slot.scheduledTime} (${slot.dosage}).`,
              type: 'dose_due',
            });
          }
        }
      }
    };

    checkDueReminders();
    const interval = setInterval(checkDueReminders, 60000);
    return () => clearInterval(interval);
  }, [user, userProfile, dataLoading, medicines, reminders, doseRecords, notifications]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <DataContext.Provider
      value={{
        medicines,
        reminders,
        doseRecords,
        notifications,
        stockHistory,
        alarmSettings,
        unreadCount,
        dataLoading,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
