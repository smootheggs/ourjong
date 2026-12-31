# SlothLynx for Android

A small native shell around the web game in `apps/client`, which it carries inside the APK: the
games themselves need no network, and the hand in progress survives turning the tablet. Two
permissions: INTERNET, for Play Together (online rooms, hosting a table on the Wi-Fi and joining
one), and POST_NOTIFICATIONS, asked for only when a game goes into a bubble.

GitHub Actions builds it (`.github/workflows/android.yml`): the web game is built in one job
without any secrets, the APK is built unsigned in another (Gradle never sees the key), and a
third job that runs no build tools signs it. Each signed build of `main` is published as a
release (`ourjong-v…`) for Obtainium.

Building by hand:

```
npm ci
OURJONG_APK=1 npm run build -w client
mkdir -p android/app/src/main/assets/www
cp -r apps/client/dist/* android/app/src/main/assets/www/
cd android && gradle :app:assembleDebug
```

`OURJONG_APK=1` leaves out the PWA's service worker, which the APK doesn't need.
