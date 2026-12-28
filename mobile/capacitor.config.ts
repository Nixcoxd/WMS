import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cl.ranchillo.wms',
  appName: 'WMS Ranchillo',
  webDir: 'www',
  server: {
    url: 'https://wms-ranchillo.vercel.app',
    cleartext: false,
    allowNavigation: ['wms-ranchillo.vercel.app']
  },
  android: {
    allowMixedContent: false
  },
  ios: {
    contentInset: 'automatic'
  }
};

export default config;
