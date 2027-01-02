/**
 * The privacy policy, the terms and how to delete an account (founder, 28 Dec 2026), in plain English, from what the app
 * really does. One text for the app's own pages and the public web pages (/privacy, /terms, /delete-account), which are
 * written from it when the website is built (legalHtml.ts).
 *
 * DRAFT. The business name and contact email are not known yet and stay as visible blanks. Never fill them with a guess.
 * When the app starts to store or send something new, change the text here too.
 */
export type LegalId = 'privacy' | 'terms' | 'delete-account';
/** A line of text, or a list. */
export type LegalPart = { heading?: string; text?: string[]; list?: string[] };
export type LegalDoc = { title: string; about: string; updated: string; parts: LegalPart[] };

export const BUSINESS_NAME = '[business name]';
export const CONTACT_EMAIL = '[contact email]';
export const DRAFT_NOTE = 'This is a draft. It still needs our business name and contact email, and a check by someone who knows the law.';
const UPDATED = '2 January 2027';

export const LEGAL: Record<LegalId, LegalDoc> = {
  privacy: {
    title: 'Privacy policy', updated: UPDATED,
    about: 'What The Unsaved keeps about you, why, who else handles it, and how to have it removed.',
    parts: [
      { heading: 'Who we are', text: [`The Unsaved is run by ${BUSINESS_NAME}. For anything about your privacy, write to ${CONTACT_EMAIL}.`] },
      { heading: 'What we keep', list: [
        'Your account: email address, display name, username, and a password if you use one (stored scrambled, so nobody can read it). If you sign in with Google or Facebook, we get your name and email from them.',
        'What you add: your picture, a line about you, your top 3 places, places you save with your notes and ratings, collections, plans, answers to invitations, albums, photos and videos, reviews, comments, likes, friends, food needs, and birthdays you choose to add, with a photo if you like.',
        'How you set up the app: your Home, colours, reminders, notifications and what friends may see.',
        'Links and screenshots you give to AI Save, what it found, and whether you said it was right. This helps us fix mistakes.',
        'What you hide or say is wrong about a place, so we stop showing it.',
        'If you allow notifications: the address your phone or browser gives us to send them to.',
        'If you pay: which plan you have and when it renews. Card numbers go straight to Stripe. We never see or store them.',
      ] },
      { heading: 'Your location', text: ['We only use your location if you allow it. It is used to show places near you. A search near you sends that position to our server and to Google. Your phone keeps your last area so the app can open faster. We do not follow where you go, and nothing is read while the app is closed. You can always type a suburb instead.'] },
      { heading: 'What other people can see', list: [
        'Friends you accepted can see places you save and visit and ratings you share, unless you turn this off in Settings. They always see the line about you and your top 3 places, and albums and posts you share with them.',
        'Anyone with an event’s link can see that event and who is coming, unless you make it private.',
        'Reviews are public and show your first name. A photo in a review is only shown after our team has checked it.',
        'Your private notes, email address, food needs, and the notes and photos you put on birthdays are never shown to other people.',
        'Discover never says who saved a place. It only shows a number, and only from three people up.',
        'Your profile picture and an event’s cover photo are kept at long, hard-to-guess web addresses. Anyone who has that exact address can open the picture without signing in.',
      ] },
      { heading: 'Companies that help us run the app', text: ['Each gets only what it needs for its job.'], list: [
        'Supabase: our database, sign-in and photo storage. The live app’s database is in Tokyo, Japan.',
        'Google Maps and Places: looks up places, addresses, photos and travel times. It gets the place or area being searched, not your name.',
        'OpenRouter, and the AI companies it passes requests to: reads the text of a post or the screenshots you give to AI Save to find the place in them. It does not get your name or email from us. Do not share screenshots with private things in them.',
        'Stripe: takes payments.',
        'Firebase (Google) and your browser’s maker: deliver notifications.',
        'Vercel: hosts the website.',
        'Sentry: gets a technical report when the app crashes, if we have switched it on. It has your account number but not your name or email.',
        'TikTok, Instagram, Facebook and other sites: when you share a link, our server or your phone opens that public page to read it. Search TikTok, in Discover, opens TikTok with the words you searched for, only when you tap it.',
      ] },
      { heading: 'What we do not do', text: ['We do not sell your information. We do not show ads from ad networks or follow you on other websites. A venue that pays to be shown always says “Sponsored”, and it is told how many people saw or visited it, never who.'] },
      { heading: 'How long we keep it', text: ['Until you delete it, or delete your account. Copies in our database’s safety backups go when those backups expire. Payment records are kept by Stripe for as long as the law asks.'] },
      { heading: 'Your choices', list: [
        'Change your details, what friends see and your notifications in Settings.',
        'Delete a place, plan, photo, review or comment yourself at any time.',
        'Delete your account in Settings, under Login and security.',
        `Ask us for a copy of what we have about you, or to correct it: ${CONTACT_EMAIL}.`,
        'If you live in Australia and are not happy with our answer, you can complain to the Office of the Australian Information Commissioner (oaic.gov.au).',
      ] },
      { heading: 'On your phone', text: ['The app keeps a copy of your own screens on your phone so it opens quickly and works with a weak signal. Signing out empties that copy. A plan you had not finished stays on the phone until you finish or delete it. We use this storage only to run the app, not to track you.'] },
      { heading: 'Children', text: ['The Unsaved is for people aged 16 and over.'] },
      { heading: 'Changes', text: ['If we change something important here, we will tell you in the app before it starts.'] },
    ],
  },
  terms: {
    title: 'Terms of use', updated: UPDATED,
    about: 'The rules for using The Unsaved. By making an account you agree to them.',
    parts: [
      { heading: 'Who you are agreeing with', text: [`These terms are between you and ${BUSINESS_NAME}, which runs The Unsaved. Contact: ${CONTACT_EMAIL}.`] },
      { heading: 'Your account', list: ['You must be 16 or over.', 'Use your own details, and keep your password to yourself.', 'You are responsible for what is done with your account. Tell us if you think someone else is using it.'] },
      { heading: 'What you add stays yours', text: ['Your photos, reviews and words belong to you. You let us store them and show them to the people you chose, so the app can work. For a public review, that is everyone, and we may use its photo as the picture of that place. Delete it and we stop.', 'Only add what you have the right to share. Ask people before you post photos of them.'] },
      { heading: 'Please don’t', list: ['Post anything illegal, hateful, threatening, sexual, or meant to hurt or embarrass someone.', 'Pretend to be someone else, or write reviews of places you have not been to or were paid to praise.', 'Try to get into other people’s accounts or plans, or overload or copy the service.'], text: ['We can remove content, or close an account, that breaks these rules. You can report a review, a post or a comment in the app.'] },
      { heading: 'Places and AI can be wrong', text: ['Place details come from Google, from posts and from other people. AI Save reads posts with artificial intelligence and can make mistakes. Opening hours, prices and addresses change. Check with the place before you go, above all for allergies, access and bookings.', 'We do not run the places or the events you find here, and what you do there is between you and them.'] },
      { heading: 'Plans with other people', text: ['Whoever hosts an event is responsible for it. Meet people you don’t know in public places, and look after yourself.'] },
      { heading: 'Paying', list: ['Some features can need a paid plan. The price is shown before you pay.', 'A subscription renews by itself until you cancel. Cancel any time in Settings; you keep it until the end of the time you paid for.', 'Refunds follow the law where you live. Nothing here takes away your rights under Australian Consumer Law.'] },
      { heading: 'If something goes wrong', text: ['We work to keep the app running and safe, but we can’t promise it will never stop or lose something. As far as the law allows, we are not responsible for losses that come from using it.'] },
      { heading: 'Ending it', text: ['You can delete your account in Settings at any time. We can close the service or change these terms; we will tell you in the app before an important change starts.'] },
      { heading: 'Which law', text: ['The law of New South Wales, Australia, applies.'] },
    ],
  },
  'delete-account': {
    title: 'Delete your account', updated: UPDATED,
    about: 'How to delete your account on The Unsaved, what goes and what stays.',
    parts: [
      { heading: 'In the app or on the website', list: ['Sign in, open You, then the gear for Settings.', 'Tap Login and security, then Delete my account.', 'Read what will go, type DELETE, and confirm. It happens straight away and can’t be undone.'] },
      { heading: 'If you can’t sign in', text: [`Write to ${CONTACT_EMAIL} from the email address of your account and ask us to delete it. We will check that it is yours before we do.`] },
      { heading: 'What goes', list: [
        'Your account, name, username, email, picture, the line about you, your top 3 and settings.',
        'Places you saved, with your notes and ratings, and your collections.',
        'Plans you host, for everyone. People who were coming are told it is off.',
        'Your albums, photos, videos, reviews, comments, likes, friends and birthdays.',
        'Your answers to other people’s plans.',
        'What AI Save found for you.',
      ] },
      { heading: 'What stays', list: [
        'An album other people added photos or places to. It goes to one of them, without your photos and words.',
        'The public details of a place, such as its name and address, which never said who saved it.',
        'Payment records that Stripe must keep by law.',
        'Copies in our database’s safety backups, until those backups expire.',
      ] },
      { heading: 'Before you can', text: ['If you pay for a subscription, cancel it first in Settings, so you are not charged again. If you manage a venue on The Unsaved or are on our team, that has to be closed first.'] },
    ],
  },
};
