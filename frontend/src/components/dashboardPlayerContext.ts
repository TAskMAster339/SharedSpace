import { createContext } from 'react';
export const DashboardPlayerContext = createContext<(visible: boolean) => void>(() => {});
