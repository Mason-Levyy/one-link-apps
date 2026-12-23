# Google sign-in

Google tells the server who someone is, so an invite works for one person only. It
takes one free Google Cloud project, owned by whoever runs the app.

1. [Create a project](https://console.cloud.google.com/projectcreate).
2. Fill in the [consent screen](https://console.cloud.google.com/auth/overview).
   Choose **External**, and give it your app's name, because people see it when they
   sign in. The homepage is your address, and the privacy policy is `/privacy` on
   it, if Google asks.
3. On [Data Access](https://console.cloud.google.com/auth/scopes), add `openid` and
   `https://www.googleapis.com/auth/userinfo.email`. If your app has Google services,
   add each one's `googleScopes` too, and turn on its API.

   Fit Coach needs the
   [Google Health API](https://console.cloud.google.com/apis/library/health.googleapis.com)
   turned on, and these three:

   ```
   https://www.googleapis.com/auth/googlehealth.sleep.readonly
   https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly
   https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly
   ```

4. [Create a client](https://console.cloud.google.com/auth/clients/create) of type
   **Web application**, with this redirect URI, exactly:

   ```
   https://<name>.<account>.workers.dev/google/callback
   ```

   Copy its ID and secret. They are the `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` secrets.

5. On [Audience](https://console.cloud.google.com/auth/audience), press **Publish
   app**. An app that only asks who someone is works without this. With Google
   services, only listed testers get in until you publish, and their access ends
   after 7 days.

An app that asks for sensitive or restricted scopes shows a warning that it isn't
verified, and works for up to 100 people. They choose **Advanced**, then **Go to**
the app.
