# Putting Stoke on Google Play, one step at a time

Do one step, then come back for the next. Steps marked 💬 are good moments to ask Claude for help.

## Before you pay

1. **Decide about your name.** Google shows your legal name and country on the store page, with a contact email. It may show your address too. If you don't want that, stop here and keep sharing Stoke through GitHub.
2. **Make a new email address** just for Stoke. It will be public. 💬 Tell Claude the address, so that reported AI answers can be emailed to it. It goes into the app, not onto GitHub.
3. **Find your testers.** You need 12 people with an Android phone and a Google account. Ask 15 or more, because some will drop out.

## Open your account

4. Go to https://play.google.com/console/signup and choose **Yourself**.
5. Pay the US$25 fee. You pay once.
6. Follow the steps to prove who you are. Your name must match your ID. This can take several days.

## Add Stoke

7. Choose **Create app**. Name: **Stoke: Flashcards & Streaks**. Choose **App** and **Free**.
8. Work through the list under **Set up your app**. The answers are in `forms.md`.
9. Open **Main store listing**. The words are in `listing.md`, and the pictures are in this folder.

## Start the test

10. Open **Test and release > Testing > Closed testing** and create a release.
11. 💬 **Stop at "App signing".** Choose to use **your own key**, not one made by Google. Then people who already have Stoke can update without losing their cards. Never send your key or its password to anyone, and never put them on GitHub.
12. Upload the file that ends in `.aab`.
13. Add your testers' Google email addresses, then send the release for review.
14. Once it's approved, send your testers the link. They must open it, join and install Stoke.
15. Wait 14 days. At least 12 people have to stay in the whole time. Ask them to study a few cards every day and tell you what goes wrong.

## Go public

16. On the **Dashboard**, choose **Apply for production**. Answer the questions about your test.
17. Google usually answers within a week. If it says no, 💬 show Claude the message.
18. When it says yes, create a **Production** release and choose your countries.

## Updates later

Each update needs a new `.aab` file with a higher version number. Claude makes that for you. Upload it under **Production > Create new release**.
