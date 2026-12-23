# Google sign-in

Google tells the server who someone is, so an invite works for one person only. It
takes one free Google Cloud project, owned by whoever runs the app.

1. [Create a project](https://console.cloud.google.com/projectcreate).
2. Press **Get started** on the
   [consent screen](https://console.cloud.google.com/auth/overview). Give it your app's
   name, and choose **External**. Until Google verifies the app, its sign-in screen can
   show your address in place of the name, so tell the people you invite to expect that.
3. On [Data Access](https://console.cloud.google.com/auth/scopes), press **Add or remove
   scopes**, tick `openid` and `.../auth/userinfo.email`, press **Update**, then **Save**
   at the bottom of the page. If your app has Google services, turn on each one's API
   and add its `googleScopes` too. Any that aren't in the list go in the box under it.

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
   https://<your address>/google/callback
   ```

   Copy the ID and secret before you close the window, because Google shows the full
   secret only once. If you lose it, open the client and add a new one. They are the
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` secrets.

   The box about an AI-powered agent is a statement to Google. Leave it empty if your
   app only asks who someone is. If Claude reads Google data through your app, read
   [what it means](https://support.google.com/cloud/answer/15549257) and decide.

5. If your app has Google services, publish it. Until you do, only listed testers get
   in, and their access ends after 7 days. An app that only asks who someone is works
   without this.

   Google wants the [Branding](https://console.cloud.google.com/auth/branding) page filled
   in first. The home page is your address, and the privacy policy is `/privacy` on it.
   Under **Authorized domains**, add the domain that Google says is missing. Save, then
   press **Publish app** on [Audience](https://console.cloud.google.com/auth/audience).

An app that asks for sensitive or restricted scopes shows a warning that it isn't
verified, and works for up to 100 people. They choose **Advanced**, then **Go to**
the app.
