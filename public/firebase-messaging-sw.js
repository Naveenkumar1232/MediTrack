/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'INIT_FIREBASE' && event.data.config) {
    if (!firebase.apps.length) {
      firebase.initializeApp(event.data.config);
      const messaging = firebase.messaging();
      messaging.onBackgroundMessage((payload) => {
        const title = payload.notification?.title || 'MediTrack Reminder';
        const options = {
          body: payload.notification?.body || 'You have a scheduled medication dose.',
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          data: payload.data || {},
        };
        self.registration.showNotification(title, options);
      });
    }
  }
});
