import type { CapacitorConfig } from '@capacitor/cli'

// The Android app wraps the same web build (`npm run build:android`): notifications, widget and the
// web part updating itself (src/ota).
const config: CapacitorConfig = {
  appId: 'io.github.nonegustavo.nonecash',
  appName: 'NoneCash',
  webDir: 'dist',
  plugins: {
    // Reminders of bills and invoices: the app's clipboard in the status bar, in its yellow.
    LocalNotifications: { smallIcon: 'ic_stat_nonecash', iconColor: '#e9d24c' },
  },
}

export default config
