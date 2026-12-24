import { ADMIN_URL } from '../config';

/** The script URL this build talks to: VITE_ADMIN_URL (local testing against the mock) beats config.ts. */
export const SCRIPT_URL: string = (import.meta.env.VITE_ADMIN_URL as string | undefined) || ADMIN_URL;
