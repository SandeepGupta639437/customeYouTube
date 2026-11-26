# Sideplay

Sideplay is a YouTube playlist manager built with React, Firebase Authentication, and Cloud Firestore. Each account owns a private playlist collection. A playlist can be shared with a public, read-only link and sharing can be revoked by its owner.

## Firebase setup

1. Create a Firebase project on the Spark plan and register a Web app.
2. In Authentication, enable the Email/Password provider.
3. Create a Cloud Firestore database.
4. Copy `.env.example` to `.env.local` and fill in the Web app values from Firebase project settings. These are client configuration values, not server credentials.
5. Install the Firebase CLI if needed, sign in, and deploy the included Firestore rules:

```sh
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules
```

Do not use open/test Firestore rules. `firestore.rules` restricts private playlists to their owner. Shared playlist documents can only be read by link, cannot be listed, and can only be created, updated, or deleted by their owner.

## Run locally

```sh
npm install
npm run dev
```

The first account to sign in can claim existing browser/local-file playlists once. Other accounts start with their own empty library. Authenticated playlists are stored under `users/{uid}/playlists/{playlistId}`. Public link snapshots live under `sharedPlaylists/{shareId}`; anyone with a link can view them, and the owner can revoke access from the Share dialog.

The local API is retained only to import the existing `data/playlists.json` library during first sign-in. That file and `.env.local` are excluded from Git.

## Checks

```sh
npm run build
npm run lint
npm audit --omit=dev
```