// One-time script: run the Gmail OAuth consent flow for hello@drinknooly.com
// and print a refresh token you can drop into your app's env.
//
//   node get-refresh-token.js
//
// Prereqs:
//   • GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set in .env
//   • The OAuth client in Google Cloud must list
//     http://localhost:3000/oauth2callback as an authorized redirect URI
//
// Sensitive values are read from process.env and never printed.

import 'dotenv/config';
import http from 'node:http';
import { exec } from 'node:child_process';
import { google } from 'googleapis';

const REDIRECT_URI = 'http://localhost:3000/oauth2callback';
const PORT = 3000;
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
];

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error('Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET. Fill them in .env and re-run.');
  process.exit(1);
}

const oauth2 = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2.generateAuthUrl({
  access_type: 'offline',        // required for a refresh token
  prompt: 'consent',             // force consent so refresh_token is (re)issued
  scope: SCOPES,
  include_granted_scopes: true,
});

console.log('\nOpen this URL in your browser and sign in as hello@drinknooly.com:\n');
console.log(authUrl + '\n');

// Best-effort auto-open on macOS; harmless if it fails.
exec(`open "${authUrl}"`, () => {});

const server = http.createServer(async (req, res) => {
  if (!req.url?.startsWith('/oauth2callback')) {
    res.writeHead(404); res.end('Not found'); return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const code = url.searchParams.get('code');
  const err  = url.searchParams.get('error');

  if (err) {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end(`OAuth error: ${err}`);
    console.error(`OAuth error: ${err}`);
    shutdown(1);
    return;
  }
  if (!code) {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end('Missing "code" query parameter.');
    shutdown(1);
    return;
  }

  try {
    const { tokens } = await oauth2.getToken(code);
    oauth2.setCredentials(tokens);

    if (!tokens.refresh_token) {
      const msg =
        'No refresh_token returned. This usually means Google already granted this client ' +
        'consent without prompt=consent. Revoke access at ' +
        'https://myaccount.google.com/permissions and try again.';
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(msg);
      console.error('\n' + msg);
      shutdown(1);
      return;
    }

    // Verify the connection before you walk away.
    const gmail = google.gmail({ version: 'v1', auth: oauth2 });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    const unread  = await gmail.users.threads.list({
      userId: 'me',
      q: 'is:unread',
      maxResults: 10,
    });

    console.log('\n──────────────────────────────────────────────────');
    console.log('REFRESH TOKEN — copy this into your app\'s env:\n');
    console.log(tokens.refresh_token);
    console.log('──────────────────────────────────────────────────\n');

    console.log('Signed in as:      ', profile.data.emailAddress);
    console.log('Mailbox size:      ', profile.data.messagesTotal, 'messages');
    console.log('Threads total:     ', profile.data.threadsTotal);
    console.log('Unread threads:    ', unread.data.resultSizeEstimate ?? unread.data.threads?.length ?? 0);

    const threads = unread.data.threads ?? [];
    if (threads.length) {
      console.log('\nMost recent unread threads:');
      for (const t of threads.slice(0, 5)) {
        const meta = await gmail.users.threads.get({
          userId: 'me',
          id: t.id,
          format: 'metadata',
          metadataHeaders: ['Subject', 'From'],
        });
        const headers = meta.data.messages?.[0]?.payload?.headers ?? [];
        const subject = headers.find(h => h.name === 'Subject')?.value ?? '(no subject)';
        const from    = headers.find(h => h.name === 'From')?.value    ?? '(unknown sender)';
        console.log(`  · ${subject}  —  ${from}`);
      }
    }

    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('Refresh token issued. You can close this tab and return to the terminal.');
    shutdown(0);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('Token exchange failed. Check the terminal.');
    // Log the message but not any request body / credentials.
    console.error('\nToken exchange failed:', e.message);
    shutdown(1);
  }
});

server.listen(PORT, () => {
  console.log(`Listening on ${REDIRECT_URI} — waiting for the OAuth redirect...`);
});

function shutdown(code) {
  server.close(() => process.exit(code));
  // Fallback in case a connection is hung.
  setTimeout(() => process.exit(code), 1500).unref();
}
