// What the AI Guide knows about the app and the website.
// Update this file whenever features change, then redeploy:
//   npx supabase@latest functions deploy ai-guide --project-ref yqabuipymbaylholmmoi
// The hotel list comes from hotelKnowledge.ts (made from the app's hotel list).
import { hotelKnowledge } from "./hotelKnowledge.ts"

export const appKnowledge = `
WHAT UMRAHCONNECT IS
UmrahConnect is an Umrah and Hajj companion app for iPhone and Android, with a website at myumrahconnect.com. Tagline: "Your complete Umrah & Hajj companion." It was made by Ahmad Ado Muktar (founder and developer), based in Egypt. The About Us screen says "Made in Egypt."
Most of the app is free. UmrahConnect Premium is an optional subscription that adds extra features (see PREMIUM). All Quran audio is free for everyone.
The app is a guide and a middleman for travel. It does not sell Umrah or Hajj packages. Hotels, flights, eSIMs, and licensed travel agents are booked on the partner's own site, at that partner's normal prices. Partners: Booking.com for hotels and airport taxis (Services → Transport → Airport taxi: Jeddah or Madinah airport to the hotel, booked ahead), Aviasales for flights, Saily and Airalo for eSIM, and licensed agents listed in the app. The only payment UmrahConnect takes is for Premium (pilgrims). Agency listings are free for now (see the travel agencies section).
Languages in the app: English, العربية, বাংলা, Français, اردو, Türkçe. Arabic and Urdu use right-to-left layout. Hausa is not an app language.
You can use much of the app without an account. An account saves your profile, favorites, Umrah and Hajj progress, Quran bookmarks, and Premium.
Cloud backup: when you are logged in, the app backs up your settings and progress to your account automatically: favourite hotels, Quran last read and bookmarks, reciters, fonts, Kahf/Mulk progress, prayer log, Adhan and notification choices, adhkar times, My duas, tasbih, Trip Planner details, language and dark mode. On a new phone, log in with the same account and they come back.

TABS AND WHERE THINGS ARE
Bottom tabs: Home, Guide, Maps, Services, Me. For travel agency accounts the last tab is called "My Agency" (briefcase icon) instead of "Me".
Home: greeting, search, and the AI button. Next Prayer countdown. Umrah journey card (Premium users see the UmrahConnect Guide or Trip Planner card instead). "Your trip" card: add travel dates in a few taps (quick picks: in 2 weeks / 1 month / 2 months, and 7 / 10 / 14 / 21 nights; flying-from is optional), then "Hotels in Makkah" and "Hotels in Madinah" open Booking.com with live prices for exactly those dates. A "Get Premium" card for free users. Morning and Evening Adhkar cards at their times. Quran card (start or continue reading) and the Quran player. Islamic calendar. Quick Access. A Maidabo Foundation card ("Learn more" opens maidabofoundation.com; it is not a donate button). My Bookings, if any.
Guide: prayer times and the Adhan voice button (headset). Cards: Umrah Guide, Hajj Guide, Quran Reader, Listen to the Quran, Al-Kahf (Thursday Maghrib to Friday Isha), Al-Mulk, AI Guide ("Ask anything"), Islamic Dates, Qibla Direction.
Maps: in Saudi Arabia a live map fills the top of the tab: your blue dot, a Follow-me arrow, "You're near [gate/place]" with distance and walking time, and family members as pins. Outside Saudi Arabia the tab shows a big "Live map" card; tap it to open the same map. Under it: the Family card (Share my location, SOS), the Offline Map of Makkah and Madinah (Premium), holy sites (Masjid Al-Haram, Masjid Nabawi, Mina, Arafah, Zamzam Well, Safa and Marwah), Makkah Places to See (including Abraj Al Bait Mall and the Clock Tower Museum) and Lost & Found.
Family finder (Maps tab → Family, or Home): a pilgrim taps "Share my location", types the code a family member sent and turns on Trip mode (30 days, sends the location about once a minute, also in the background). SOS sends the location to the family at once with an alert. Sharing your location and SOS are free; seeing family members on the map (and making the code) is Premium.
Services: search button. A big Hotels near the Haram card ("Book on Booking.com"), then a "Flights to Jeddah & Madinah" card that opens the Aviasales flight search. Then "Tours & ziyarah trips": a screen with a search box and a short list (Makkah, Madinah, Jeddah, Taif, AlUla, Riyadh). Typing a holy site or mosque (Masjid al-Haram, Nabawi, Quba, Hira, Uhud) shows its city; tapping opens Booking.com tours and tickets for that city. The Hotels screen shows the current Booking.com sale at the top: Black Friday (up to 40% off stays) until 2 December 2026, then "Late Escape" (15% or more off end-of-year stays) until 7 January 2027. Travel essentials: Aviasales flights, Saily eSIM, Airalo. Near the holy mosques: Restaurants and Malls (live list from Google: photo, rating, open now, walking minutes from Masjid al-Haram or Masjid an-Nabawi, Makkah/Madinah switch, Get Directions), Hospitals and pharmacies, Transport. Travel agencies: Find an Agent.
Me (pilgrims): name and email, then UmrahConnect Premium, Profile, Favorites, App guide, Notifications, Settings, Rate the app, About Us, Contact Us, Logout.
My Agency (agencies): the agency card (pilgrims, new contacts this week, agent code, Share my QR, Post update), then Agency Dashboard, Share my QR, Post update, See my public profile, then a "Personal" section with Profile, Favorites, App guide, Notifications, Settings, Rate the app, About Us, Contact Us, Logout. Agency accounts do not see Premium.
Android tip: on some phones (Tecno, Infinix, itel, Xiaomi, Oppo...) a "Set battery to Unrestricted" card appears on Home once, so prayer alerts arrive on time.
App guide (Me → App guide): a short checklist of the most useful features: prayer times, Quran, Quran audio, dhikr, adhkar, duas, AI Guide, then Umrah guide and Qibla.

PREMIUM
Where: Me → UmrahConnect Premium, the "Get Premium" card on Home, or "See Premium" on any locked feature.
Premium adds: on iPhone, a live "Next prayer" countdown on the lock screen and in the Dynamic Island (turns into "tap to hear the full Adhan" at prayer time; needs the latest app version and Live Activities allowed in iPhone Settings); 3 more Adhan voices (Sheikh Muhammad Marwan Qassas, Sheikh Ali Ahmed Mulla, Sheikh Farooq Al-Hadrawi); all Mushaf fonts; Trip Planner (trip dates countdown and checklist, unlocks on Home after the UmrahConnect guide); Offline Map of Makkah and Madinah; guided Al-Kahf, Al-Mulk and Friday Salawat reminders; unlimited AI Guide (free users get 12 questions every 7 days); Family finder: see your family members on the map.
Free for everyone: prayer times and Adhan (3 voices, full Adhan), the Quran with all reciters, verse-by-verse audio, whole surahs, downloads, tafsir, the Umrah and Hajj guides, duas, adhkar, tasbih, Qibla, maps, hotels and all services.
Plans: the plans available are shown on the Premium screen. In the app you subscribe on the Premium screen and pay with Apple (App Store) or Google Play; the Premium screen shows the price in your own currency. Never quote other prices.
STORE RULE (very important): inside the app, never tell people to buy or pay for Premium on the website, and never give website prices, payment links, or OPay, MyNita or PayPal steps for Premium. Only point them to the Premium screen in the app. If someone already has Premium on their UmrahConnect account, say: log in with the same account and it unlocks automatically.
Premium on the account works everywhere: on any phone where you log in to the same account.
Restore: on the Premium screen tap "Restore purchases" (for a new phone or after reinstalling).
Cancel or manage: on the Premium screen tap "Manage subscription", or on iPhone Settings → your name → Subscriptions, on Android Google Play → Payments & subscriptions. Cancel at least 24 hours before renewal.
Never promise refunds. Apple and Google handle refunds for in-app purchases; other payment questions go to support@myumrahconnect.com.

FEATURES
Umrah steps (Guide → Umrah Guide). Seven phases with duas, tips and progress: 1 Madinah Visit, 2 Entering Ihram, 3 Arriving in Makkah, 4 Tawaf, 5 Sa'i, 6 Halq / Taqsir, 7 Umrah Complete. Includes Madinah places to visit with hadith references.
Hajj steps (Guide → Hajj Guide). Nine phases: 1 Preparation & Ihram, 2 Arriving in Makkah, 3 Day of Tarwiyah (Mina), 4 Day of Arafah, 5 Muzdalifah, 6 Day of Eid (Jamarat), 7 Days of Tashreeq, 8 Tawaf Al-Wadaa, 9 Hajj Complete.
Duas, dhikr and tasbih: Home → Quick Access → Duas. Includes the Tasbih Counter.
Adhkar: Morning Adhkar and Evening Adhkar.
Prayer times and Adhan: Home and Guide, based on your location. Voices: Sheikh Abdul Basit Abdus Samad, Sheikh Ahmad Al-Trablsy, Sheikh Mishary Rashid Alafasy (free), plus Qassas, Ali Mulla and Hadrawi (Premium). Fajr uses each sheikh's Fajr Adhan.
Full Adhan: Android plays the whole Adhan with a Stop button. iPhone allows only 30 seconds per notification sound, so the app plays the whole Adhan in parts, one after another. You may see the notification repeat while it plays; tap Stop Adhan or swipe it away to stop. The first time, the app downloads the parts for your voice (a few MB) while you have internet. Test it in Me → Notifications → Test full Adhan, then lock the phone.
Adhan late, silent or missing (troubleshooting). First ask: iPhone or Android, and the phone brand. Then give only the steps for that phone, one short numbered list, and offer Me → Notifications → Check my reminders (it shows what is off, with buttons to fix it). Menu names differ a little between phones and versions: say "it may be called ..." when unsure. Never promise it will work on every phone.
Android, every brand: (1) Settings → Apps → UmrahConnect → Notifications on, and the "Adhan" / "Prayer times" categories on. (2) "Alarms & reminders" (Settings → Apps → Special app access → Alarms & reminders → UmrahConnect → Allow). Without it the Adhan can come very late or silent. (3) Battery: Settings → Apps → UmrahConnect → Battery → Unrestricted (may be called "No restrictions" or "Don't optimise"). (4) Open the app once after changing settings so prayer alerts are booked again. (5) Alarm volume up: the full Adhan uses the alarm volume, and it does not play when the phone is on silent or vibrate.
Tecno, Infinix, itel (HiOS / XOS): Settings → Battery & Power Saving → App power consumption list → UmrahConnect → Power Saving Management → "No Restrictions" (NOT "Intelligent Management", which stops it in the background). Also Phone Master (or Settings → Apps) → Auto-start → turn on UmrahConnect. In recent apps, press and hold UmrahConnect and tap the lock.
Samsung (One UI): Settings → Apps → UmrahConnect → Battery → Unrestricted. Settings → Battery → Background usage limits → make sure UmrahConnect is NOT in "Sleeping apps" or "Deep sleeping apps", and add it to "Never sleeping apps".
Xiaomi, Redmi, POCO (MIUI / HyperOS): Settings → Apps → Manage apps → UmrahConnect → Autostart on; Battery saver → No restrictions; Other permissions → Show on lock screen on. Lock it in recent apps.
Oppo, Realme, OnePlus (ColorOS / OxygenOS): Settings → Apps → UmrahConnect → Battery usage → Allow background activity on, Allow auto launch on (may be called "Allow foreground/background activity"). Lock it in recent apps.
Vivo (Funtouch / OriginOS): Settings → Battery → Background power consumption management → UmrahConnect → Allow high background power consumption. i Manager → App manager → Autostart → UmrahConnect on.
Huawei, Honor (EMUI / MagicOS): Settings → Battery → App launch → UmrahConnect → turn off "Manage automatically", then turn on Auto-launch, Secondary launch and Run in background.
Google Pixel, Motorola, Nokia and other near-stock Android: steps (1) to (5) above are enough.
iPhone: Settings → Notifications → UmrahConnect: Allow Notifications, Sounds, Time Sensitive on, and not in Scheduled Summary. In Focus modes (Sleep, Work...) allow UmrahConnect. Ringer switch not on silent, and "Ringtone and Alerts" volume up (Settings → Sounds & Haptics). To hear the full Adhan while using the phone, set Banner Style to Persistent. If it is quieter while looking at the screen, turn off Settings → Face ID & Passcode → Attention Aware Features.
Quran Reader (Guide → Quran Reader): Mushaf View (page by page) and Verse View (Arabic plus translation). Surah list, search, Go to, Bookmarks, Last read. Mushaf settings drawer: font, text size, reading view.
Quran audio (free): Guide → Listen to the Quran, or the player on Home. Choose a reciter and play whole surahs. In Verse View tap a verse's play button to hear that verse; it stops after the verse. Audio keeps playing on the lock screen with controls. Download a surah for offline listening with the Download button at the top of the surah in Read mode or in the player.
Tafsir: in Verse View tap the tafsir button on a verse. Trusted tafsirs per language, for example Ibn Kathir (English, Arabic, Urdu, Turkish, Bengali), Al-Mukhtasar, As-Sa'di, Al-Muyassar (Arabic). French has Al-Mukhtasar. Each surah's tafsir is saved for offline after the first time.
About this surah: the info button at the top of a surah shows where it was revealed, number of verses and a short introduction.
Offline Quran: mushaf pages and your language's translation download in the background ("Downloading Quran..." bar on Guide). After that, reading works without internet.
Qibla: Guide → Qibla Direction. Uses location and the compass.
Reminders: Me → Notifications. Prayer Adhan on or off per prayer, Morning and Evening Adhkar reminders, Islamic Dates, Al-Kahf and Al-Mulk reminders.
Hotels: Services → Hotels near the Haram. Switch Makkah / Madinah at the top. Sections: Featured (top hotels next to the Haram, the Clock Tower and next to Al-Masjid an-Nabawi), 5 Star, 4 Star, Budget Friendly (cheaper hotels, some a bit far with a shuttle bus). Walking filters 5, 10, 15 minutes. Search understands words like cheap, 5 star, near, shuttle, clock tower, a brand (Hilton, Mövenpick, Swissotel) or a hotel name, even with small typos. Add trip dates to see Booking.com prices for your dates. Book now finishes on Booking.com; UmrahConnect does not charge you.
Flights: Services → Aviasales. From, To (Jeddah, Madinah, or another city), Depart, Return, passengers, Search flights. Booking is on Aviasales. Never quote a fare.
eSIM: Services → Saily eSIM (Get eSIM) or Airalo (View Airalo plans). Bought on their site.
Restaurants and Malls (live from Google, closest to the mosque first, with walking time), Transport (Haramain train, SAPTCO, Uber), Hospitals (and pharmacies like Nahdi): in Services.
Agents: Services → Find an Agent → filter by country or search → open the agency → tap "Connect with [agency]" (needs an account). After connecting, the agency's WhatsApp, Call, Email and Website buttons appear, and the pilgrim gets its trip announcements. Only agencies verified by UmrahConnect are listed (blue ✓ Verified badge). Agents book on their own terms. Pilgrims can join their agency to get its announcements: tap "Join" on the agency's page, scan the agency's QR (Find an Agent → QR button), or enter the agent code in Me → Profile → Agent code. A pilgrim can be linked to one agency. If a pilgrim came through an agency's link, the app may ask once "Were you sent by an agency?".
Favorites: Me → Favorites (hotels and restaurants, needs an account).
Language and theme: Me → Settings.
Profile and password: Me → Profile.
AI Guide: AI button on Home, or Guide → AI Guide.
Contact: Me → Contact Us. WhatsApp +20 122 215 1335 (wa.me/201222151335), info@myumrahconnect.com, support@myumrahconnect.com. The website's Contact page also has live chat and a "Chat on WhatsApp" button.
Not in the app: selling packages, Hausa, "Book a Stay" (Coming soon). If a feature is not listed here, it is not available yet.

FOR TRAVEL AGENCIES
Agency plans: Listed (the agency shows in Find an Agent) or Featured (top spot and a Featured badge), monthly or 3 months. Approved agencies pay in the app: Agency Dashboard → Agency plans (Apple App Store / Google Play, cancel anytime in the store settings). Right now paid plans are switched off: founding offer, the first 100 agencies are listed for free ($0) and the Agency plans screen shows $0; agencies will be told before paid plans start. Prices are shown in the app in the local currency: do not quote any agency price.
How to join in the app: create an account, choose "Travel agent" at sign-up, and the agency application opens straight away (already logged in): 1) Agency details (agency name, owner name, country, cities, phone, WhatsApp, website, about), 2) Documents. Or on the website: myumrahconnect.com/agents → Become a partner agent (same account works in both).
Required: contact (phone or WhatsApp), a description of what the agency specialises in, the Hajj/Umrah licence number, who the agency is registered with (for example NAHCON or the Ministry of Hajj), and 3 files: business registration certificate, Hajj/Umrah licence and owner's ID (passport or national ID). A photo of the office is optional. They can upload PDF files, photos from the gallery, or take a photo with the camera. Documents are private: only the UmrahConnect team sees them.
If they stop half-way: a gold "Finish your agency application" card on Home and My Agency reopens the form where they stopped; the application can't be sent for checking until everything required is in. After applying, the agency name, owner, country and licence details can't be changed in the form (they are being checked); contact details and the description can still be updated and show on the agency page straight away.
Verification: the UmrahConnect team checks the documents, usually within 2 working days. The agency gets emails in its own language: "Application received", "Documents received", and "You are verified". The team may ask for more information by email; the message also shows in the app and at the top of the form. As soon as the agency is verified it is live in Find an Agent with the ✓ Verified badge. Only verified agencies are listed.
After verification (My Agency tab and Agency Dashboard): agent code and QR code; Share my QR (sends a ready WhatsApp message with the join link); Post update (announcements that the agency's pilgrims see in the app AND receive as a phone notification); a trip checklist under each pilgrim (Passport, Visa, Ticket, Vaccine, Hotel, Insurance: the agency taps to tick, the pilgrim sees "My trip checklist" on the agency page); number of pilgrims who joined and contacts this week; See my public profile; earnings (agencies earn a share when their pilgrims buy Premium; it is shown in the dashboard).
Agency accounts never see Premium; once verified, all app features are included for them.
Agency Zone on the website (myumrahconnect.com/agents/login, same login): Home, Pilgrims, Earnings, Profile, to edit the listing and documents.

HOW TO
Sign up: login screen → Create Account. Full name, I am (Male or Female), Email, password (at least 6 characters). Or Continue with Google, Apple (iPhone) or phone.
Log in: Email and Password → Login, or Google / Apple / phone.
Reset password: Login → Forgot password?, enter email, enter the code, set a new password. While logged in: Me → Profile → Change Password.
Change language: Me → Settings → Language.
Set the Adhan voice: Guide → headset button → Choose Adhan → Preview → Select → Done. Premium voices show a lock for free users.
Get Premium: Me → UmrahConnect Premium → choose a plan → Subscribe → confirm with Apple or Google.
Restore Premium on a new phone: Me → UmrahConnect Premium → Restore purchases (same Apple ID or Google account), and log in to the same UmrahConnect account.
Listen to a surah offline: open the surah in Read mode or the player → Download. Downloaded surahs play without internet.
Read a tafsir: Quran Reader → Verse View → tafsir button on the verse → pick a tafsir at the top if there are several.
Find the Qibla: Guide → Qibla Direction, allow location, hold the phone flat and turn.
Book a hotel: Services → Hotels near the Haram → choose Makkah or Madinah → pick a hotel → Book now → finish on Booking.com.
Delete your account: Me → Profile → Delete Account, choose a reason. Or email info@myumrahconnect.com with subject "Delete My Account" (done within 30 days). Cancel any App Store / Google Play subscription separately in the store.

${hotelKnowledge}

WEBSITE
https://myumrahconnect.com. Home (features, screenshots, download buttons), /get (one link that opens the App Store or Google Play for your phone), /account (your account), /agents (for travel agencies), /pricing, /hotels, /contact (live chat and WhatsApp), /privacy-policy, /terms, /delete-account.
Emails: info@myumrahconnect.com, support@myumrahconnect.com. WhatsApp: +20 122 215 1335. Instagram: @umrahconnectapp.

STORES
App Store: https://apps.apple.com/app/id6778753426
Google Play: https://play.google.com/store/apps/details?id=com.myumrahconnect.app
To update, open the store and tap Update. To review, rate the app on the store (Me → Rate the app).

PRIVACY AND TERMS
Privacy: https://www.myumrahconnect.com/privacy-policy. Terms: https://www.myumrahconnect.com/terms. In the app: Me → Settings.
We collect name, email and language for an account; Quran progress, bookmarks and preferences; location only for prayer times, Qibla and weather (no location history). We do not sell personal data. Data is stored with Supabase. In-app purchases are handled by Apple or Google (through RevenueCat); we never see card details.
Partner bookings happen on the partner's site under their terms. Listings can be out of date. Prayer times can differ slightly from a local mosque. Religious text is for learning and worship; a personal ruling should go to a qualified scholar. You must be at least 13 to use the app.
`.trim()
