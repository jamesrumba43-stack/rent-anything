import React, { createContext, useContext } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';

interface MapsContextValue {
  hasApiKey: boolean;
  quotaExceeded: boolean;
  canRenderMaps: boolean;
}

const MapsAvailabilityContext = createContext<MapsContextValue>({
  hasApiKey: false,
  quotaExceeded: false,
  canRenderMaps: false,
});

export function useMapsAvailability(): MapsContextValue {
  return useContext(MapsAvailabilityContext);
}

interface MapsProviderProps {
  quotaExceeded: boolean;
  children: React.ReactNode;
}

export const MapsProvider: React.FC<MapsProviderProps> = ({
  quotaExceeded,
  children,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const hasApiKey = Boolean(apiKey);
  const canRenderMaps = hasApiKey && !quotaExceeded;

  const content = (
    <MapsAvailabilityContext.Provider
      value={{
        hasApiKey,
        quotaExceeded,
        canRenderMaps,
      }}
    >
      {children}
    </MapsAvailabilityContext.Provider>
  );

  if (!hasApiKey) {
    return content;
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['marker']}
      language="en"
      region="NP"
    >
      {content}
    </APIProvider>
  );
};
