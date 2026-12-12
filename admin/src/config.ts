// The admin backend: the Google Apps Script web app URL (ends in /exec), deployed from
// apps-script/Code.gs (see apps-script/PROTOCOL.md). Filled in after deployment; fine to be public:
// the script never returns the password, and every change needs a login token. Empty means "not
// set up": the page says "Not connected yet". VITE_ADMIN_URL overrides it for local testing.
export const ADMIN_URL = 'https://script.google.com/macros/s/AKfycbyprj1JMU1h2pSJSs7MO6sx9M8yu45yypcHMqKoYzTR9l2SUBOCvQi_YX8cvSwqJyGX/exec';
