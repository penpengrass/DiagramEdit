import { Drawer } from 'expo-router/drawer';

import { AppSettingsProvider } from '@/context/app-settings-context';
import { OudDataProvider } from '@/context/oud-data-context';

export default function RootLayout() {
  return (
    <OudDataProvider>
      <AppSettingsProvider>
        <Drawer>
          <Drawer.Screen
            name="index"
            options={{
              title: 'OUD2ファイル',
              drawerLabel: 'OUD2ファイル閲覧',
            }}
          />
          <Drawer.Screen
            name="station-timetable"
            options={{
              title: '駅時刻表',
              drawerLabel: '駅時刻表',
            }}
          />
          <Drawer.Screen
            name="station-list"
            options={{
              title: '駅一覧',
              drawerLabel: '駅一覧',
            }}
          />
          <Drawer.Screen
            name="train-preview"
            options={{
              title: '時刻表',
              drawerLabel: '時刻表',
            }}
          />
          <Drawer.Screen
            name="diagram"
            options={{
              title: 'ダイヤグラム',
              drawerLabel: 'ダイヤグラム',
            }}
          />
          <Drawer.Screen
            name="running-position"
            options={{
              title: '走行位置',
              drawerLabel: '走行位置',
            }}
          />
          <Drawer.Screen
            name="settings"
            options={{
              title: '設定',
              drawerLabel: '設定',
            }}
          />
        </Drawer>
      </AppSettingsProvider>
    </OudDataProvider>
  );
}