import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
} from '@shared/types/appSettings';
import { parseAppSettings } from '@shared/utils/appSettings';

const SETTINGS_FILE_NAME = 'app-settings.json';
const SETTINGS_STORAGE_KEY = 'app-settings';

type AppSettingsContextValue = {
  settings: AppSettings;
  isLoading: boolean;
  error: string | null;
  setShowTrackInStationTimetable: (show: boolean) => Promise<void>;
  setShowTerminalTrainsInStationTimetable: (show: boolean) => Promise<void>;
  setShowPassingTrainsInStationTimetable: (show: boolean) => Promise<void>;
};

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null);

async function loadSavedSettings(): Promise<AppSettings | null> {
  if (Platform.OS === 'web') {
    const savedSettings = globalThis.localStorage.getItem(SETTINGS_STORAGE_KEY);
    return savedSettings === null
      ? null
      : parseAppSettings(JSON.parse(savedSettings));
  }

  const settingsFile = new File(Paths.document, SETTINGS_FILE_NAME);
  if (!settingsFile.exists) {
    return null;
  }

  return parseAppSettings(JSON.parse(await settingsFile.text()));
}

async function saveSettings(settings: AppSettings): Promise<void> {
  const serializedSettings = JSON.stringify(settings);

  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(SETTINGS_STORAGE_KEY, serializedSettings);
    return;
  }

  const settingsFile = new File(Paths.document, SETTINGS_FILE_NAME);
  if (!settingsFile.exists) {
    settingsFile.create({ intermediates: true });
  }
  await settingsFile.write(serializedSettings);
}

export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULT_APP_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadSettings = async () => {
      try {
        const savedSettings = await loadSavedSettings();
        if (savedSettings && isMounted) {
          setSettings(savedSettings);
        }
      } catch (loadError) {
        console.error('App settings load failed:', loadError);
        if (isMounted) {
          setError('設定を読み込めませんでした。既定の設定を使用しています。');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  const updateSettings = async (nextSettings: AppSettings) => {
    try {
      await saveSettings(nextSettings);
      setSettings(nextSettings);
      setError(null);
    } catch (saveError) {
      console.error('App settings save failed:', saveError);
      setError('設定を保存できませんでした。');
    }
  };

  const setShowTrackInStationTimetable = async (show: boolean) => {
    const nextSettings = {
      ...settings,
      showTrackInStationTimetable: show,
    };

    await updateSettings(nextSettings);
  };

  const setShowTerminalTrainsInStationTimetable = async (show: boolean) => {
    const nextSettings = {
      ...settings,
      showTerminalTrainsInStationTimetable: show,
    };

    await updateSettings(nextSettings);
  };

  const setShowPassingTrainsInStationTimetable = async (show: boolean) => {
    const nextSettings = {
      ...settings,
      showPassingTrainsInStationTimetable: show,
    };

    await updateSettings(nextSettings);
  };

  return (
    <AppSettingsContext.Provider
      value={{
        settings,
        isLoading,
        error,
        setShowTrackInStationTimetable,
        setShowTerminalTrainsInStationTimetable,
        setShowPassingTrainsInStationTimetable,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings(): AppSettingsContextValue {
  const context = useContext(AppSettingsContext);
  if (!context) {
    throw new Error('useAppSettings must be used inside AppSettingsProvider');
  }
  return context;
}
