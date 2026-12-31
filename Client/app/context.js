import { createContext, useContext } from "react";

/** The session, navigation and language, for every app screen. */
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
