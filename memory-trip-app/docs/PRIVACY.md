# Your data

For the two people who use this book. It says what is stored, who can see it, how long it stays, and how you get it out or delete it. Checked in January 2027.

## In short

- Trips, plans, bookings, places, wishes, memories and photos belong to **both of you**. Both can see, change and delete them.
- Your **side** of a memory that your partner wrote (your heart and your own words) is seen by both, but only you can change it. It goes with you if you leave.
- A **heart** on a photo is seen by both, and only the one who gave it can take it back. It goes with that person too.
- Your chat with the bot, and what you allow the bot to use, belong to **you alone**. The app never shows them to your partner.
- A **letter** to your partner opens on the day you choose, and not before. Until your partner opens it, the app shows its words to you alone.
- You can download everything, and you can leave at any time without asking.
- The whole book is deleted only if both of you agree, or when the last person leaves.
- A trip, a booking, a memory or a photo that one of you deletes lies in the **bin** for 30 days. Both of you can bring it back, or delete it for good. Everything else is gone at once.

## What is stored, and where

| What | Where |
|---|---|
| Your name in the app and, if you sign in with LINE, your LINE user ID ([what that is](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/)) | Database at [Neon](https://neon.com/security) |
| Name and LINE user ID of somebody who has entered your invite code and waits for your "yes". Deleted with a "no" or a new code; after 7 days the request no longer counts and goes with the next invite | Database at Neon |
| Trips, places, tags, memories and who wrote them, and what the other one adds to a memory | Database |
| Which of you has put a heart on which photo | Database |
| Plans for your trips: what to do on which day, the packing list and who takes what, the budget, who of you paid for what, and money that one of you gave back | Database |
| Your bookings: what it is, when, the booking number, the address and a note | Database |
| Your wish list: the places, who wrote them down, and who of you wants to go there | Database |
| The bin: trips, bookings, memories and photos that one of you has deleted in the last 30 days, with everything that was in them. Not who deleted them | Database, and the pictures in the file storage |
| Your letters: the words, from whom and to whom, the day you wrote it, the day it opens, and when it was opened | Database |
| Your chat, and which memories the bot may use | Database |
| When you were told that messages go to an AI company, and for each message whether you knew it | Database |
| A person who has entered your invite code: LINE user ID and name, until you say yes or no, 7 days at most | Database |
| Photos, and the pictures of your tickets: one large and one small copy of each | File storage at [Cloudflare R2](https://developers.cloudflare.com/r2/reference/data-security/) |
| A short log of important events (see below) | Database |
| How often you uploaded, chatted or downloaded in the last hour, to stop abuse | Database |
| A cookie that keeps you signed in for 7 days, your language, and the name of your time zone (such as "Asia/Bangkok"), so that "today" is right | Your browser |

Every picture is made new before it is stored. The hidden data in it, such as the place where the photo was taken and the type of the phone ([EXIF](https://en.wikipedia.org/wiki/Exif)), is left out. From a photo your browser reads one thing before that: **the day and time at which it was taken**. It is sent with the photo, so that photos stand on the right day. The place is never read and never sent.

"Our year" and its book are put together from your trips, memories and photos each time you open them. Nothing about them is stored, and they do not say which of you wrote or photographed more.

What you search for is not stored by the app. But the words are part of the address of the page, so they stay in the history of your browser, and [Vercel](https://vercel.com/legal/privacy-notice), the company that runs the site, sees them like every address you open. The search looks in trips, places, wishes, memories and tags, never in a booking, a chat or a letter.

There are no ads, and the app has no tracking or statistics about you.

## Who can see what

**Your partner** sees everything that belongs to both of you, also the booking numbers, the tickets, and what you put into the bin. Your partner does not see your chat or what you allow the bot to use, and the app does not show anyone the log. Of a letter that waits, your partner sees your name and the day, and nothing else.

**Whoever runs the app** (the person with the passwords for the database and the file storage) could read everything, including both chats, the tickets, and the letters that nobody has opened yet. The app cannot prevent that. The data is encrypted on the disks of [Neon](https://neon.com/docs/security/compliance) and [Cloudflare](https://developers.cloudflare.com/r2/reference/data-security/), but that protects against a stolen disk, not against someone who has the password. If one of you runs the app, talk about it.

**The companies behind the app** each handle a part:

| Company | What it gets |
|---|---|
| [Vercel](https://vercel.com/legal/privacy-notice) | Runs the app, so everything you open or send passes through it. It also sees your IP address (your address on the internet). |
| [Neon](https://neon.com/security) | Keeps the database. |
| [Cloudflare](https://developers.cloudflare.com/r2/reference/data-security/) | Keeps the photos and the pictures of tickets. |
| LINE | Knows that you use this app when you sign in with LINE. If you talk to the bot inside LINE, those messages are also in LINE. |
| An AI company, only if the real chatbot is switched on | Gets what you write to the bot, your name in the app, and the memories you allow it to use, without what either of you added as your side. Never a letter or a booking. [CHATBOT.md](CHATBOT.md) explains this part. |

## How long it stays

| What | How long |
|---|---|
| Plans, places, wishes, letters, chat | Until you delete them |
| Trips, bookings, memories, photos | Until you delete them, and then 30 days in the bin, unless one of you deletes them for good there |
| The log | One year |
| An invite code, and who has entered it | Until it is used or cancelled, about 7 days at most |
| Error messages of the app at Vercel. They are written so that they hold no names, texts or photos | [One hour](https://vercel.com/docs/logs/runtime) on the free plan |
| Photos you have looked at, in your own browser | Up to one day, or until you log out. It is told to keep no picture of a ticket at all |
| A trip you have saved on your phone | Until you remove it or log out, 30 days at most |

## The log

It answers "who deleted this trip, and when?". It holds the time, the person, the kind of event, and the internal number of the thing. It never holds a title, a text, a file name or an IP address.

These events are in it: signing in, making an invite, joining, leaving, deleting a trip, place, memory or photo (one line for each photo, also when you delete many at once), bringing something back from the bin or deleting it for good there, downloading everything, asking to delete the book, and ending that request. Changes to a plan, a packing list, a budget or the wish list are not in it, and neither are hearts, what you write as your side, or anything about a booking or a letter.

Two things are **left out on purpose**: clearing your chat, and changing what the bot may use. Nobody should have to explain a line like "chat cleared, 22:31". For the same reason no page of the app shows the log. The app only looks up in it what concerns you both, to tell you that your partner wants to keep the book or has left it. Everything else can only be read by someone with the password for the database.

## The bin

*Settings → Your data → Bin.* After a wrong "yes" nothing is lost: the page that opens next has the button "Bring back", and the bin has it for 30 days.

- **In it:** a trip with everything in it, a booking with the pictures of its tickets, a memory with the words and hearts of both (its photos stay in the trip), and photos with the hearts on them. What was deleted together comes back together.
- **Not in it:** a place, a wish, a line of the plan, the packing list or the budget, a single picture of a ticket, your chat, and letters. They are gone at once. Chat and letters belong to one of you alone, and nobody should find them in a bin.
- **It comes back just as it was**, at the same address. Only one thing does not: what the chatbot may use. Everybody allows that again for themselves.
- Both of you see the same bin, and both can bring things back or delete them for good. It does not say who deleted something.
- While something is in the bin, no other page shows it: not the search, the chatbot, the trip book, a trip you save on your phone or the download.
- **After 30 days it is gone for good**, by the clock of the server. "Delete for good" and "Empty the bin" do that at once, and nobody can undo it.

## Bookings and tickets

*Trip page → Bookings.* Flights, trains, hotels and entrance tickets, with the booking number and up to 3 pictures of each ticket.

- **No passport and no card numbers, please.** The app does not ask for them, but it cannot notice if you write one into a note or if it is on a picture.
- **A booking number is a key.** With it and your last name, a stranger may see, change or cancel a flight, and the code on a boarding pass holds both ([how](https://www.techlicious.com/blog/boarding-pass-barcode-qr-code-reveals-personal-data)). So never post a picture of a ticket.
- **Few places know them:** the page with the bookings, your download, and in a few words, without the number, the plan of the trip and the bin. Not the search, the chatbot, the gallery, the trip book or the log.
- **The pictures are for the two of you.** Whoever opens the address of one has to be signed in, every time, and the browser is told to keep no copy.
- **They go onto a phone only if you want that.** When you save a trip to read it without internet, you choose whether the bookings go along.
- It is a second copy. Keep the real ticket or the app of the airline as well.

## Letters for later

*Home page → Letters.* You write to your partner today, and the letter opens on the day you choose, from tomorrow to ten years ahead.

- **Before that day** your partner sees that a letter from you waits, and for which day. The app does not send the words to your partner's phone, so nobody can find them there.
- **The day begins** at midnight where you were when you chose it. The clock of the server decides. Changing the clock of a phone does not help.
- **Until your partner opens it, it is yours.** You can read it, change it or take it back. Your partner may have seen that something was waiting.
- **Once it is opened, it belongs to your partner.** Nobody can change it any more. Both of you can read it. Only your partner can delete it, and then it is gone for you too.
- If a letter sounds as if somebody is in danger, the app shows its writer phone numbers where people help, as in the chat. It keeps the letter and tells nobody.
- Nothing else in the app reads letters: not the search, the chatbot, the trip book or the trip saved on a phone.

## A trip saved on your phone

*Trip page → Read without internet.* Only if you tap "Save on this phone", your browser keeps **one trip**: plan, packing list, places, memories with both sides, and small photos. If you tick the box for it, also the bookings with their numbers and the pictures of the tickets. No budget, no chat, and no other page of the app.

- **It has no password of its own.** Whoever can unlock your phone can read it, also in flight mode. If that worries you, do not save a trip, or save it without the bookings. And remove it after the journey.
- **It is wiped** when you tap "Remove from this phone", log out, leave the book, when the book is deleted, when somebody else signs in on this browser, and after 30 days. If you log out on another device, or your partner deletes the book, your phone wipes its copy the next time it opens the app with internet.
- After 7 days the app asks you to sign in again. The copy stays, so that you can go on reading on a journey.
- **It does not change by itself.** What one of you deletes later is still in the copy until you save again.
- A phone that is lost and never gets internet again keeps the copy. After the 30 days the app no longer shows it, but it is not gone from the phone until the app is opened. A good [screen lock](https://support.google.com/android/answer/9079129) is what protects it.
- Your browser may delete it earlier. Safari does so after [7 days of use without a visit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/), but [not for an app on the home screen](https://webkit.org/tracking-prevention/).

## Download everything

*Settings → Your data → Download.* You get a ZIP file ([how to open one](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files)) with:

- `photos`: all photos as the app keeps them, one folder for each trip. A name begins with the date and time at which the photo was added ([UTC](https://en.wikipedia.org/wiki/Coordinated_Universal_Time)). The app makes large photos smaller when you add them (at most 2048 pixels on the long side), so keep your originals too
- `tickets`, if there are any: the pictures of your tickets, one folder for each trip
- `memories.txt`: trips, plans, places, memories, the wish list, and who of you loves which photo, to read
- `bookings.txt`, if there are any: your bookings with their numbers. They are not in `memories.txt`, so you can give that one and the photos to somebody else
- `letters.txt`, if there are any: the letters you wrote, and those you have opened
- `data.json`: the same for computer programs, and **your own** chat and bot settings
- `README.txt`: how it is arranged, and which photos could not be found, if any

What lies in the bin is not in it: bring it back first if you want it. Your partner's chat is not in it, and neither is a letter to you that you have not opened yet. Your own chat, your letters and your booking numbers are. So before you give the folder to anyone, delete `data.json`, `letters.txt`, `bookings.txt` and the folder `tickets`.

- A book with more than 500 photos comes in parts. Download all of them and unpack them into the same folder. If one of you changes something in between, a photo can be in there twice, but none is missing.
- You can download everything five times an hour.
- If the connection breaks, the browser shows that the download failed. Start it again.
- The browser inside LINE cannot always save files. Open the site in Safari or Chrome.

## Leave the book

*Settings → Your data → Leave or delete the book.* You do not need anyone's permission.

- **Deleted at once:** your account, the link to your LINE account, your chat, what the bot may use, open invites to the book, your side of the memories your partner wrote, your hearts on photos and on the wish list, the letters you have opened, those you wrote that your partner has not opened yet, and in the budgets who paid for what and the money given back. So nobody who joins the book later owes anything for a trip they were not on. All of this is taken out of the bin too.
- **Stays with your partner:** all trips, plans, bookings, places, wishes, memories and photos, and the bin for the rest of its days. The memories and wishes you wrote then have no name, and the packing list no longer says what was yours to take. The lines of the budgets stay, without names, and so do the letters of yours that your partner has opened. A letter to you that you have not opened stays with the one who wrote it. It never opens, also not for somebody who joins the book later. If you want, the photos and the pictures of tickets that you added are deleted too: at once and for good, also those in the bin.
- If you are the only person in the book, the **whole book** is deleted.

The log then still says that someone left, and when, but no longer who. LINE keeps its own list of the apps you have signed in to. You can remove this app there: [how to do it](https://help.line.me/line/smartphone/?contentId=200001131). Messages with the bot inside LINE stay in LINE until you delete them there.

## Delete the whole book

This needs both of you.

1. One of you asks: *Settings → Your data → Leave or delete the book*.
2. The other one sees the question on the home page and can keep the book or agree. There is no time limit, and no answer means that nothing is deleted.
3. Until then, the one who asked can take it back. If the other one keeps the book, *Settings* says so for seven days.
4. If the other one agrees, everything is deleted at once: trips, plans, bookings, places, wishes, memories, photos, letters, the bin, the log, both chats and both accounts. None of it goes into the bin.

## What can remain for a while after a deletion

This is about what is gone for good: deleted in the bin, 30 days old, or never in a bin at all.

- **Photo files**, and those of tickets, are deleted right after the entry in the database. If the file storage does not answer at that moment, the app remembers the files. It tries again after the next deletion and once a day, also when nobody is left in the book. The daily run also deletes what has been in the bin for 30 days. The person who runs the app has to switch the daily run on ([`CRON_SECRET`](DEPLOY.md#3-vercel-project)), and can also start it by hand: `npm run files:cleanup -- --env-file <file with the settings>`. Once deleted, a file [cannot be brought back](https://developers.cloudflare.com/r2/reference/consistency/).
- **The database** at Neon can be set back to an earlier moment for up to [6 hours](https://neon.com/docs/postgres/backup-restore/history-window) on the free plan (longer on a paid plan). After that, deleted entries are gone there too.
- **Your browser** can keep photos you have looked at for up to a day. Logging out tells it to throw them away ([how](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data)); clearing the browser data does so in any case.
- **A trip saved on a phone** is a copy, see [above](#a-trip-saved-on-your-phone).
- **Copies made by hand:** whoever runs the app may keep [backups](DEPLOY.md#7-backups) of the database and the photos. The app does not know about them and cannot delete them. Ask that person, and agree on how long they are kept.
- **ZIP files** that one of you has downloaded stay wherever they were saved. So do the **books of a trip or a year**, as a PDF file or on paper. Your browser makes them; the app does not know about them.
