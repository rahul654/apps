/** The apps at https://rahul654.github.io/apps/ (the "Apps I've built" sections). Keep in step with the root index.html. */
export const APPS: { name: string; what: string }[] = [
  { name: 'Admin Console', what: 'Edits content, media and this portfolio, live' },
  { name: 'Music Hooks', what: 'The most-replayed part of every song, by playlist' },
  { name: 'Files', what: 'Photo, video and note sharing from any device' },
  { name: 'Drop', what: 'Phone ⇄ laptop transfer, paired with a QR code' },
  { name: 'API Client', what: 'Requests, collections, environments and test runs' },
  { name: 'Dev Tools', what: 'JSON, JWT, regex, cron, diff and more' },
  { name: 'File Tools', what: 'PDF editing, OCR, image and QR tools' },
  { name: 'Photo and Video Editor', what: 'Collages, lyrics and ready-made videos on a timeline' },
  { name: 'Recorder', what: 'Screen and webcam recording, screenshot markup' },
  { name: 'Whiteboard', what: 'Boards, sketches and diagrams' },
  { name: 'Splitwise', what: 'Expense splitting for friends and groups' },
];

/** The apps home: this app is served at /apps/portfolio/; relative so it keeps working if the repo is renamed. */
export const APPS_URL = '../';
