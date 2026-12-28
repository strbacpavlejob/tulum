import { readSignedOutLanguage } from "@/lib/signed-out-language";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

const resources = {
  EN: {
    translation: {
      // Tabs
      profile: "Profile",
      settings: "Settings",

      // Settings rows
      theme: "Theme",
      notifications: "Notifications",
      language: "Language",
      location: "Location",
      defaultVenueType: "Default Venue Type",
      reportBug: "Report a bug",
      notSet: "Not set",
      on: "On",
      off: "Off",

      // Theme options
      light: "Light",
      dark: "Dark",
      system: "System",

      // Language names
      english: "English",
      serbian: "Serbian",
      russian: "Russian",

      // Auth actions
      logOut: "Log out",
      deleteAccount: "Delete account",

      // Auth screens
      authMeetPeopleTagline: "Meet people at events near you",
      authSignInTitle: "Sign in to continue",
      authSignInSubtitle: "Choose how you'd like to join",
      authContinueWithApple: "Continue with Apple",
      authContinueWithGoogle: "Continue with Google",
      authTermsPrefix: "By continuing, you agree to our",
      authTermsOfService: "Terms of Service",
      authTermsAnd: "and",
      authPrivacyPolicy: "Privacy Policy",
      authSsoSignInFailed: "SSO sign in failed.",
      authEnterEmailOrUsername: "Enter your email or username.",
      authSignInLoading: "Sign in is still loading. Please try again.",
      authContinueVerification:
        "Continue with your next verification step to finish sign in.",
      authContinueSignInFailed: "Failed to continue sign in.",
      authEnterOtp: "Enter the one-time password sent to your email.",
      authSecondFactorRequired: "A second verification step is required.",
      authInvalidCode: "Invalid code. Please try again.",
      authVerifyCodeFailed: "Failed to verify code.",
      authContinueWithEmail: "Continue with email",
      authEmailSubtitle: "Sign in with your email and password.",
      authSendCode: "Send code",
      authCodeTitle: "Check your email",
      authCodeSubtitle: "Enter the 6-digit code we sent to {{email}}.",
      authVerifyCode: "Continue",
      authResendCode: "Send a new code",
      authCodeResent: "A new code is on its way.",
      authUseDifferentEmail: "Use a different email",
      authFirstName: "First name",
      authLastName: "Last name",
      authCodeExpired: "That code has expired. Send a new one.",
      authEmailInvalid: "Enter a valid email address.",
      authSignInFailed: "Sign-in didn't work. Please try again.",
      authBusyRetrying: "Lots of people are joining. Retrying…",
      authBusyLater: "Lots of people are joining. Try again in a minute.",
      authBusyTryAgain:
        "Lots of people are joining. Try again in {{seconds}} s.",
      authInAppTitle: "Open Tulum in your browser",
      authInAppBodyAndroid:
        "Google sign-in doesn't work in {{app}}'s browser. Open Tulum in Chrome, or continue with email.",
      authInAppBodyIos:
        "Google sign-in doesn't work in {{app}}'s browser. Tap ⋯ at the top and choose to open it in your browser, or continue with email.",
      authOpenInChrome: "Open in Chrome",
      authEmailSignInTitle: "Sign in with email",
      authPassword: "Password",
      authNewPassword: "New password",
      authShowPassword: "Show password",
      authHidePassword: "Hide password",
      authSignInButton: "Sign in",
      authForgotPassword: "Forgot password?",
      authNoAccountPrompt: "New to Tulum?",
      authCreateAccountLink: "Create an account",
      authHaveAccountPrompt: "Already have an account?",
      authSignInLink: "Sign in",
      authCreateAccountTitle: "Create your account",
      authCreateAccountSubtitle:
        "Choose a password of at least 8 characters. We'll email you a code to confirm your address.",
      authCreateAccountButton: "Create account",
      authDeviceCodeSubtitle:
        "You're signing in on a new device. Enter the 6-digit code we sent to {{email}}.",
      authResetTitle: "Reset your password",
      authResetSubtitle: "Enter your email and we'll send you a 6-digit code.",
      authResetCodeSubtitle:
        "Enter the code we sent to {{email}} and choose a new password.",
      authResetButton: "Save new password",
      authBackToSignIn: "Back to sign in",
      authWrongPassword: "Wrong email or password.",
      authNoAccount: "No account uses this email yet.",
      authEmailTaken: "This email already has an account. Sign in instead.",
      authPasswordTooShort: "Use at least 8 characters.",
      authPasswordPwned:
        "This password has appeared in a data breach. Choose a different one.",
      authPasswordPwnedSignIn:
        "This password has appeared in a data breach and can't be used anymore. Tap “Forgot password?” to choose a new one.",
      authNoPasswordYet:
        "This account doesn't have a password yet. Continue with Google, or tap “Forgot password?” to set one.",

      // Welcome carousel (the first screen when signed out)
      welcomeGetStarted: "Get started",
      welcomeHaveAccount: "I already have an account",
      welcomeTryAsGuest: "Try Tulum without an account",
      welcomeSlideLabel: "Slide {{number}} of {{count}}",
      welcomeFindTitle: "Find the party",
      welcomeFindBody:
        "Clubs, bars, gigs and parties near you, all on one map.",
      welcomeFindChipTonight: "Tonight",
      welcomeFindChipNearYou: "Near you",
      welcomeSwipeTitle: "Swipe on who's there",
      welcomeSwipeBody:
        "At the event? Swipe on the people who are there too.",
      welcomeSwipeChipHere: "You're here",
      welcomeMatchTitle: "Match",
      welcomeMatchBody:
        "Got a match? Exchange a few messages and continue the conversation in person.",
      welcomeMatchChipSayHi: "Say hi",

      // Sign-in prompt (a guest without an account tapped what needs one)
      signInPromptCreateAccount: "Create an account",
      signInPromptNotNow: "Not now",
      signInPromptEventTitle: "See who's going",
      signInPromptEventBody:
        "Create a free account to open the event, see who's going and join the party.",
      signInPromptFavoriteTitle: "Save events you like",
      signInPromptFavoriteBody:
        "Create a free account to keep your favorite events in one place.",
      signInPromptTicketsTitle: "Your tickets live here",
      signInPromptTicketsBody:
        "Join an event with a free account and your ticket shows up here.",
      signInPromptMatchesTitle: "Meet people at the party",
      signInPromptMatchesBody:
        "Create a free account, then swipe on the people at the same event as you.",
      signInPromptInboxTitle: "Chat with your matches",
      signInPromptInboxBody:
        "Create a free account to chat with the people you match with.",
      signInPromptProfileTitle: "Your profile is waiting",
      signInPromptProfileBody:
        "Create a free account to add your photos, set up your profile and pick your settings.",

      // Onboarding
      onboardingStepNameTitle: "What's your name?",
      onboardingStepNameSubtitle: "This is how you'll appear to others",
      onboardingStepBirthdayTitle: "When were you born?",
      onboardingStepBirthdaySubtitle:
        "Your age will be visible on your profile",
      onboardingStepGenderTitle: "How do you identify?",
      onboardingStepGenderSubtitle: "This helps us show you relevant people",
      onboardingStepInterestedTitle: "Who are you interested in?",
      onboardingStepInterestedSubtitle: "We'll tailor your matches accordingly",
      onboardingStepLookingForTitle: "Why are you here?",
      onboardingStepLookingForSubtitle:
        "Choose the one option that best describes why you're here.",
      onboardingStepTagsTitle: "What are your interests?",
      onboardingStepTagsSubtitle: "Pick things you enjoy to find your crowd",
      onboardingStepVenuesTitle: "What venues do you love?",
      onboardingStepVenuesSubtitle:
        "We'll surface events you'll actually enjoy",
      onboardingStepPhotoTitle: "Add a profile photo",
      onboardingStepPhotoSubtitle: "A photo helps others recognize you",
      onboardingStepBioTitle: "Tell us about yourself",
      onboardingStepBioSubtitle: "A short bio goes a long way",
      onboardingGenderMan: "Man",
      onboardingGenderWoman: "Woman",
      onboardingGenderOther: "Other",
      onboardingInterestedMen: "Men",
      onboardingInterestedWomen: "Women",
      onboardingInterestedEveryone: "Everyone",
      onboardingSeekingCasual: "Casual",
      onboardingSeekingRelationship: "Relationship",
      onboardingSeekingFriendship: "Friendship",
      onboardingSeekingParty: "Party",
      onboardingFirstNamePlaceholder: "First name",
      onboardingBirthdayPlaceholder: "DD / MM / YYYY",
      onboardingBirthdayFormat: "Format: DD / MM / YYYY",
      onboardingPermissionRequired: "Permission required",
      onboardingPhotoPermissionMessage:
        "Please allow access to your photo library.",
      onboardingUploadFailed: "Upload failed",
      onboardingRemoveFailed: "Remove failed",
      onboardingAddPhoto: "Add photo",
      onboardingAddUpToPhotos: "Add up to 3 photos",
      onboardingAddOnePhoto: "Add at least one photo, up to 3",
      launchEmailConsent: "Email me when the Tulum app is out",
      launchEmailConsentNote:
        "Only for that. You can turn it off any time in Settings.",
      onboardingBirthdayHint: "Scroll to your date of birth",
      onboardingPhotosAdded: "{{count}}/3 photos added",
      onboardingMissingRequiredFields: "Missing required fields",
      onboardingAuthError: "Authentication error. Please sign in again.",
      onboardingSaveFailed: "Save failed",
      onboardingSubmitError: "We couldn't save your profile. Please try again.",
      onboardingBioPlaceholder: "Tell others a little about yourself...",
      onboardingContinue: "Continue",
      onboardingCompleteProfile: "Complete Profile",

      // Delete alert
      deleteAlertTitle: "Delete account",
      deleteAlertDescription:
        "This action cannot be undone. All your data will be permanently deleted.",
      cancel: "Cancel",
      confirm: "Confirm",
      deletingAccount: "Deleting...",
      accountDeleted: "Your account was deleted.",
      deleteAccountFailed: "Account not deleted",
      deleteAccountTryAgain: "Your account is still active. Please try again.",
      deleteAccountHostsVenues:
        "This account hosts venues. Move them to another host before deleting it.",

      // Bug report
      bugReportPlaceholder: "Describe the bug...",
      bugReportSent: "Thanks! Your bug report was sent.",
      bugReportNotSent: "Your report wasn't sent. Please try again.",
      send: "Send",
      suggestVenue: "Suggest a venue",
      venueNamePlaceholder: "Venue name",
      instagramHandlePlaceholder: "Instagram handle (without @)",
      additionalInfoPlaceholder: "Additional info (optional)",
      nameRequired: "Name required",
      pleaseProvideVenueName: "Please provide a venue name",
      venueSuggestionSent: "Thanks! Your venue suggestion was sent.",
      venueSuggestionNotSent: "Your suggestion wasn't sent. Please try again.",
      sendFailed: "Failed to send",
      saveFailed: "Save failed",
      profileChangeNotSaved: "Your change wasn't saved. Please try again.",

      // Profile photos
      permissionRequired: "Permission required",
      photoLibraryPermissionDescription:
        "Please allow access to your photo library.",
      uploadFailed: "Upload failed",
      removeFailed: "Remove failed",

      // Profile edit labels
      tags: "Tags",
      work: "Work",
      education: "Education",
      whyYoureHere: "Why you're here",
      bio: "Bio",
      finishProfileTitle: "Finish your profile",
      finishProfileBody:
        "Tell your matches why you're here, what you're into and a little about you.",
      heightCm: "Height (cm)",
      children: "Children",
      drinking: "Drinking",
      languages: "Languages",
      relationshipStatus: "Relationship status",
      sexuality: "Sexuality",
      smoking: "Smoking",
      starSign: "Star sign",
      pets: "Pets",
      religion: "Religion",

      // Tickets
      noTicketsTitle: "No upcoming tickets yet",
      noTicketsSubtitle:
        "You have no upcoming tickets, so go to the map to find available events near you.",
      goToMap: "Go to Map",

      // Matches
      noMatchesTitle: "No swipes yet!",
      noMatchesSubtitle: "Check back after attending an event.",
      matchesLocked: "Matches are locked",
      matchesLockedSubtitle:
        "Matching unlocks during a live event with a valid ticket, so check your upcoming tickets below.",
      matchesUnlockButton: "View tickets",
      matchesAlmostThere: "Almost there!",
      matchesArriveAtVenue:
        "Swiping is only available at the event venue. Once you arrive, tap the location button below to verify your position and start matching.",
      matchesCheckLocation: "Check my location",
      callYandexTaxi: "Call Yandex Taxi",
      matchesYourLocation: "Your location",
      matchesEventVenue: "Event venue",
      matchesRetrySoon: "Please try again in a moment.",

      // Inbox
      newMatches: "New Matches",
      messages: "Messages",
      noMessagesYet: "No messages yet",
      noMessagesYetSubtitle:
        "You have no messages yet, so go to Matches and swipe to meet people at your event.",
      noMessagesYetButton: "Go to Matches",
      chatExpiredTitle: "Chat Expired",
      chatExpiredDescription:
        "This conversation has expired and can no longer be accessed.",
      sayHello: "Say hello!",

      // Chat location gate
      chatLocationRequired: "You need to be at the venue",
      chatLocationRequiredSubtitle:
        "While the event is live, chats only open at the event venue. Once you're there, allow location access and tap the location button below.",
      back: "Back",

      // Event details
      guestList: "Guest List",
      buyTicket: "Buy Ticket",
      attending: "Attending",

      // Filters / Calendar
      apply: "Apply",
      reset: "Reset",
      dateRange: "Date Range",
      filters: "Filters",
      filterVenueType: "Venue Type",
      selectVenueType: "Select venue type",
      capacity: "Capacity",
      min: "Min",
      max: "Max",
      onlyFavorites: "Only favorites",

      // Chat / Messaging
      atVenue: "at {{venue}}",
      typeAMessage: "Type a message...",

      // Find modal
      findYourMatch: "Find your match",
      pairCode: "Pair Code",
      pairCodeDescription:
        "Show this emoji to someone nearby to match instantly. Your pair code helps verify the connection.",

      // Guest list modal
      freeSpaces: "Free Spaces",
      spotsLeft: "{{count}} spots left",
      eventIsFull: "Event is full",
      avgAge: "Avg age",
      attend: "Attend",
      you: "You",

      // Swipe card
      like: "LIKE",
      pass: "PASS",

      // Discover card
      going: "going",
      beTheFirst: "Be the first",

      // Not found / Error screens
      screenNotFound: "This screen does not exist.",
      goToHome: "Go to home screen!",
      serverUnreachable:
        "Could not reach the server. Make sure the API is running and EXPO_PUBLIC_API_URL is set correctly.",
      retry: "Retry",

      // Match modal
      itsAMatch: "It's a Match!",
      youAndLikedEachOther: "You and {{name}} have liked each other",
      saySomethingNice: "Say something nice...",
      matchMessageFailed: "Couldn't send your message. Please try again.",

      // Map / Search
      searchEvents: "Search events...",
      showMyLocation: "Show my location",
      noEventsMatchSearch: "No events match your search.",
      venueFocusThisVenue: "This venue",
      venueFocusClear: "Show all events",
      noVenueEvents: "No upcoming events here on Tulum yet.",
      openInMaps: "Open in Maps",

      // Profile info sections
      photos: "Photos",
      interests: "Interests",
      addInterests: "Add interests…",
      workAndEducation: "Work & Education",
      select: "Select…",
      tellOthersAboutYourself: "Tell others about yourself…",
      profileVisibilityNote:
        "Guests you match with see your whole profile. Before that, guests at the same event see your photos, name, age, interests and bio, and guests going to it see your name, age and photo on its guest list. Choose below who can see you. To block or report someone, tap ⋯ on their profile or in your chat.",
      height: "Height",
      relationship: "Relationship",

      // Profile option values — looking for
      toDate: "to date",
      toParty: "to party",
      openToChat: "open to chat",
      readyForRelationship: "ready for a relationship",

      // Lifestyle options
      never: "never",
      socially: "socially",
      regularly: "regularly",
      preferNotToSay: "prefer not to say",

      // Yes / No
      no: "no",
      yes: "yes",

      // Relationship status options
      single: "single",
      divorced: "divorced",
      separated: "separated",

      // Sexuality options
      straight: "straight",
      gay: "gay",
      bisexual: "bisexual",

      // Star signs
      aries: "Aries",
      taurus: "Taurus",
      gemini: "Gemini",
      cancer: "Cancer",
      leo: "Leo",
      virgo: "Virgo",
      libra: "Libra",
      scorpio: "Scorpio",
      sagittarius: "Sagittarius",
      capricorn: "Capricorn",
      aquarius: "Aquarius",
      pisces: "Pisces",

      // Religion options
      atheist: "atheist",
      agnostic: "agnostic",
      christian: "christian",
      muslim: "muslim",
      jewish: "jewish",
      buddhist: "buddhist",
      hindu: "hindu",
      other: "other",

      // Pet options
      cat: "cat",
      dog: "dog",
      fish: "fish",
      bird: "bird",
      none: "none",

      // Additional spoken languages
      spanish: "Spanish",
      french: "French",
      german: "German",

      // Interest tags
      photography: "Photography",
      travel: "Travel",
      yoga: "Yoga",
      music: "Music",
      coffee: "Coffee",
      art: "Art",
      dancing: "Dancing",
      hiking: "Hiking",
      food: "Food",
      tech: "Tech",
      fitness: "Fitness",
      reading: "Reading",
      movies: "Movies",
      gaming: "Gaming",
      fashion: "Fashion",

      // Venue type options
      bar: "Bar",
      club: "Club",
      restaurant: "Restaurant",
      tavern: "Tavern",
      cafe: "Cafe",
      eventVenue: "Event Venue",

      // Filter / map
      all: "All",

      // Tickets sections
      liveNow: "Live now",
      startingSoon: "Starting soon",
      upcoming: "Upcoming",

      // Attend / event actions
      cancelAttendance: "Cancel attendance",
      noEventSelected: "No event selected",
      goingLabel: "Going",
      full: "Full",

      // Reservation sheet (shown once you attend) and the details row
      reservationGoingTitle: "You're going!",
      reservationGoingDescription:
        "{{venue}} takes reservations. Don't have one yet? Get in touch to save your spot.",
      reservationRowLabel: "Reservation",
      done: "Done",
      call: "Call",
      sms: "SMS",
      viber: "Viber",
      whatsapp: "WhatsApp",
      instagramDm: "Instagram DM",
      // Sharing
      share: "Share",
      linkCopied: "Link copied",
      linkShared: "Link shared",
      // Guest safety: block, report and who can see me (TASK-001)
      whoCanSeeMe: "Who can see me",
      visibilityEveryone: "Everyone going",
      visibilityEveryoneDescription:
        "Guests going to the same event see you on its guest list and in Matches.",
      visibilityLiked: "Only people I like",
      visibilityLikedDescription:
        "Guests see you only after you like them at that event. You can still browse and like.",
      visibilityHidden: "Hidden",
      visibilityHiddenDescription:
        "Nobody sees you on guest lists or in Matches, and Matches is paused for you. Your matches and chats stay open.",
      visibilitySaved: "Saved: {{option}}",
      reportOrBlock: "Report or block",
      reportAction: "Report",
      reportActionHint: "Tell us what happened. They're blocked too.",
      blockActionHint: "You won't see each other anymore.",
      safetySheetNote: "{{name}} won't be told.",
      block: "Block",
      blockConfirmTitle: "Block {{name}}?",
      blockConfirmDescription:
        "You won't see each other in Matches, on guest lists or in Messages, and your chat closes. {{name}} won't be told. You can't undo this.",
      guestBlocked: "{{name}} is blocked.",
      blockFailed: "Couldn't block. Please try again.",
      reportTitle: "Report {{name}}",
      reportDescription:
        "The Tulum team reviews every report. {{name}} is blocked when you send it and won't know who reported them.",
      reportReasonHarassment: "Harassment or threats",
      reportReasonInappropriate: "Inappropriate photos or messages",
      reportReasonFakeProfile: "Fake profile or scam",
      reportReasonSpam: "Spam or selling something",
      reportReasonUnderage: "Might be under 18",
      reportReasonUnsafeMeeting: "Made me feel unsafe in person",
      reportReasonOther: "Something else",
      reportDetailsPlaceholder: "Add details (optional)",
      reportDetailsRequired: "What happened?",
      reportSend: "Report and block",
      reportSent: "Thanks for telling us. {{name}} is blocked.",
      reportNotSent: "Your report wasn't sent. Please try again.",
      guestUnavailable: "This guest is no longer available.",
      chatUnavailable: "This chat is no longer available.",
      matchesHiddenTitle: "You're hidden",
      matchesHiddenSubtitle:
        "Guests at this event can't see you, and Matches is paused for you. You can change who sees you on your Profile.",
      matchesHiddenButton: "Go to Profile",
      guestListAttendToSee:
        "Only guests going to this event see who's going. Attend to see the guest list.",
      guestListNotShown: "Also going, not shown: {{count}}",
      // QR event page (/e/[id])
      eventJoinCta: "Join the party",
      eventJoining: "Joining…",
      eventLiveNow: "Live now",
      eventYoureGoing: "You're going!",
      eventMatchingOpensIn: "Matching opens in {{time}}.",
      eventMatchingOpenNow: "Matching is open: meet the people here.",
      eventGoToMatches: "Go to Matches",
      eventSeeWhoIsGoing: "See who's going",
      eventEnded: "This event has ended",
      eventEndedSubtitle: "See what else is on in Tulum.",
      eventSeeWhatsOn: "See what's on",
      eventNotFound: "We couldn't find this event",
      eventNotFoundSubtitle:
        "The link may be old. Open Tulum to see what's on.",
      eventOpenTulum: "Open Tulum",
      eventLoadFailed: "Couldn't load the event.",
      eventJoinFailed: "Couldn't join. Check your connection and try again.",
      eventSwitchQuestion:
        "You're going to {{other}} at the same time. Switch to {{event}}?",
      eventSwitch: "Switch",
      eventKeepOther: "Keep {{other}}",
      eventSignInToJoin: "Sign in with Google or Apple to join.",
      countdownHoursMinutes: "{{hours}} h {{minutes}} min",
      countdownMinutes: "{{minutes}} min",
      // Feed prompt for guests at an event they haven't joined (QR-8)
      nearbyJoinTitle: "You're at {{event}}",
      nearbyJoinBody: "Join to see who else is here and start matching.",
      nearbyJoinCta: "Join",
      nearbyAskTitle: "At an event right now?",
      nearbyAskBody:
        "Tulum can use your location to find the event you're at, so you can join it and start matching.",
      nearbyAskCta: "Find my event",
      nearbyLocating: "Finding your event…",
      nearbyNoneTitle: "No event is on here right now",
      nearbyNoneBody: "Find your event on the map and join it there.",
      nearbyNotNow: "Not now",
      nearbyOk: "OK",
      // Arrival check: the web app opened at an event (components/arrival)
      arrivalAskTitle: "At a party right now?",
      arrivalAskBody:
        "Turn on your location and Tulum finds the event you're at, so you can join it and start swiping.",
      arrivalEnableLocation: "Enable location",
      arrivalLocating: "Finding your event…",
      arrivalContinueWithout: "Continue without location",
      arrivalLocationNote: "Tulum uses your location only to find your event.",
      arrivalConfirmTitle: "Are you at {{venue}}?",
      arrivalConfirmYes: "Yes, I'm here",
      arrivalSomewhereElse: "I'm somewhere else",
      arrivalPickTitle: "Where are you right now?",
      arrivalPickBody: "Pick your venue to join its event and start swiping.",
      // Matches location gate and empty deck
      matchesLocationOffTitle: "Location is off for Tulum",
      matchesLocationOffIos:
        "Open Settings → Privacy & Security → Location Services → Safari Websites (or Chrome) and choose While Using the App. Then come back and tap Check again.",
      matchesLocationOffAndroid:
        "Tap the icon left of the address bar → Permissions → Location → Allow. Then tap Check again.",
      matchesLocationOffOther:
        "Allow location for this site in your browser's settings, then tap Check again.",
      matchesLocationOffApp:
        "Allow location for Tulum in your phone's settings, then tap Check again.",
      matchesCheckAgain: "Check again",
      matchesNobodyHereTitle: "No one else here yet",
      matchesNobodyHereSubtitle: "Guests show up here as they check in.",
      // Matches deck
      matchesHereNow: "{{count}} here now",
      matchesFilters: "Filters",
      matchesLike: "Like",
      matchesPass: "Pass",
      matchesLikesLeft: "{{count}} left",
      matchesLikesLeftLabel: "Likes left: {{count}}",
      matchesCardHint: "Swipe right to like, left to pass",
      matchesNoLikesLeft:
        "No likes left for these filters. You can still look around.",
      matchesLastLike:
        "That was your last like here. You can still look around.",
      matchesFindingMore: "Finding more people…",
      matchesSeenEveryoneTitle: "That's everyone for now",
      matchesSeenEveryoneSubtitle: "New guests show up here as they check in.",
      matchesSeeAgain: "See them again",
      matchesLikedEveryoneTitle: "You liked everyone here",
      matchesLikedEveryoneSubtitle:
        "A like back makes a match. New guests show up here as they check in.",
      matchesNoOneMatchesTitle: "No one here matches your filters",
      matchesNoOneMatchesSubtitle:
        "Widen the age range or change who you'd like to meet.",
      matchesChangeFilters: "Change filters",
      matchesFilterWho: "Who would you like to meet?",
      matchesFilterAge: "How old are they?",
      matchesFilterAgeRange: "Between {{min}} and {{max}}",
      matchesApplyFilters: "Apply filters",
    },
  },

  RS: {
    translation: {
      // Tabs
      profile: "Profil",
      settings: "Podešavanja",

      // Settings rows
      theme: "Tema",
      notifications: "Obaveštenja",
      language: "Jezik",
      location: "Lokacija",
      defaultVenueType: "Podrazumevani tip lokala",
      reportBug: "Prijavi grešku",
      notSet: "Nije postavljeno",
      on: "Uključeno",
      off: "Isključeno",

      // Theme options
      light: "Svetla",
      dark: "Tamna",
      system: "Sistem",

      // Language names
      english: "Engleski",
      serbian: "Srpski",
      russian: "Ruski",

      // Auth actions
      logOut: "Odjavi se",
      deleteAccount: "Obriši nalog",

      // Auth screens
      authMeetPeopleTagline: "Upoznaj ljude na događajima u blizini",
      authSignInTitle: "Prijavi se za nastavak",
      authSignInSubtitle: "Izaberi kako želiš da se pridružiš",
      authContinueWithApple: "Nastavi preko Apple-a",
      authContinueWithGoogle: "Nastavi preko Google-a",
      authTermsPrefix: "Nastavkom se slažeš sa našim",
      authTermsOfService: "Uslovima korišćenja",
      authTermsAnd: "i",
      authPrivacyPolicy: "Politikom privatnosti",
      authSsoSignInFailed: "SSO prijava nije uspela.",
      authEnterEmailOrUsername: "Unesi svoj email ili korisničko ime.",
      authSignInLoading: "Prijava se još učitava. Pokušaj ponovo.",
      authContinueVerification:
        "Nastavi sa sledećim korakom verifikacije da završiš prijavu.",
      authContinueSignInFailed: "Nastavak prijave nije uspeo.",
      authEnterOtp: "Unesi jednokratni kod poslat na email.",
      authSecondFactorRequired: "Potreban je drugi korak verifikacije.",
      authInvalidCode: "Neispravan kod. Pokušaj ponovo.",
      authVerifyCodeFailed: "Provera koda nije uspela.",
      authContinueWithEmail: "Nastavi sa email adresom",
      authEmailSubtitle: "Prijavi se email adresom i lozinkom.",
      authSendCode: "Pošalji kod",
      authCodeTitle: "Proveri email",
      authCodeSubtitle: "Unesi šestocifreni kod koji smo poslali na {{email}}.",
      authVerifyCode: "Nastavi",
      authResendCode: "Pošalji novi kod",
      authCodeResent: "Novi kod je na putu.",
      authUseDifferentEmail: "Koristi drugu email adresu",
      authFirstName: "Ime",
      authLastName: "Prezime",
      authCodeExpired: "Kod je istekao. Pošalji novi.",
      authEmailInvalid: "Unesi ispravnu email adresu.",
      authSignInFailed: "Prijava nije uspela. Pokušaj ponovo.",
      authBusyRetrying: "Mnogo ljudi se upravo prijavljuje. Pokušavamo ponovo…",
      authBusyLater:
        "Mnogo ljudi se upravo prijavljuje. Pokušaj ponovo za minut.",
      authBusyTryAgain:
        "Mnogo ljudi se upravo prijavljuje. Pokušaj ponovo za {{seconds}} s.",
      authInAppTitle: "Otvori Tulum u pregledaču",
      authInAppBodyAndroid:
        "Prijava preko Google-a ne radi u pregledaču aplikacije {{app}}. Otvori Tulum u Chrome-u ili nastavi sa email adresom.",
      authInAppBodyIos:
        "Prijava preko Google-a ne radi u pregledaču aplikacije {{app}}. Dodirni ⋯ na vrhu i izaberi otvaranje u pregledaču ili nastavi sa email adresom.",
      authOpenInChrome: "Otvori u Chrome-u",
      authEmailSignInTitle: "Prijava email adresom",
      authPassword: "Lozinka",
      authNewPassword: "Nova lozinka",
      authShowPassword: "Prikaži lozinku",
      authHidePassword: "Sakrij lozinku",
      authSignInButton: "Prijavi se",
      authForgotPassword: "Zaboravljena lozinka?",
      authNoAccountPrompt: "Prvi put ovde?",
      authCreateAccountLink: "Napravi nalog",
      authHaveAccountPrompt: "Već imaš nalog?",
      authSignInLink: "Prijavi se",
      authCreateAccountTitle: "Napravi nalog",
      authCreateAccountSubtitle:
        "Izaberi lozinku od najmanje 8 karaktera. Poslaćemo ti kod na email da potvrdimo adresu.",
      authCreateAccountButton: "Napravi nalog",
      authDeviceCodeSubtitle:
        "Prijavljuješ se sa novog uređaja. Unesi šestocifreni kod koji smo poslali na {{email}}.",
      authResetTitle: "Resetuj lozinku",
      authResetSubtitle: "Unesi email i poslaćemo ti šestocifreni kod.",
      authResetCodeSubtitle:
        "Unesi kod koji smo poslali na {{email}} i izaberi novu lozinku.",
      authResetButton: "Sačuvaj novu lozinku",
      authBackToSignIn: "Nazad na prijavu",
      authWrongPassword: "Pogrešan email ili lozinka.",
      authNoAccount: "Nijedan nalog ne koristi ovaj email.",
      authEmailTaken: "Ovaj email već ima nalog. Prijavi se.",
      authPasswordTooShort: "Koristi najmanje 8 karaktera.",
      authPasswordPwned:
        "Ova lozinka se pojavila u curenju podataka. Izaberi drugu.",
      authPasswordPwnedSignIn:
        "Ova lozinka se pojavila u curenju podataka i više ne može da se koristi. Dodirni „Zaboravljena lozinka?” da izabereš novu.",
      authNoPasswordYet:
        "Ovaj nalog još nema lozinku. Nastavi preko Google-a ili dodirni „Zaboravljena lozinka?” da je postaviš.",

      // Welcome carousel (the first screen when signed out)
      welcomeGetStarted: "Započni",
      welcomeHaveAccount: "Već imam nalog",
      welcomeTryAsGuest: "Probaj Tulum bez naloga",
      welcomeSlideLabel: "Slajd {{number}} od {{count}}",
      welcomeFindTitle: "Pronađi žurku",
      welcomeFindBody:
        "Klubovi, barovi i svirke u blizini, sve na jednoj mapi.",
      welcomeFindChipTonight: "Večeras",
      welcomeFindChipNearYou: "U blizini",
      welcomeSwipeTitle: "Svajpuj one koji su tu",
      welcomeSwipeBody:
        "Na događaju si? Svajpuj ljude koji su takođe tu.",
      welcomeSwipeChipHere: "Tu si",
      welcomeMatchTitle: "Meč",
      welcomeMatchBody:
        "Imaš meč? Razmenite par poruka i nastavite priču uživo.",
      welcomeMatchChipSayHi: "Javi se",

      // Sign-in prompt (a guest without an account tapped what needs one)
      signInPromptCreateAccount: "Napravi nalog",
      signInPromptNotNow: "Ne sada",
      signInPromptEventTitle: "Vidi ko dolazi",
      signInPromptEventBody:
        "Napravi besplatan nalog da otvoriš događaj, vidiš ko dolazi i pridružiš se žurci.",
      signInPromptFavoriteTitle: "Sačuvaj događaje koji ti se sviđaju",
      signInPromptFavoriteBody:
        "Napravi besplatan nalog i čuvaj omiljene događaje na jednom mestu.",
      signInPromptTicketsTitle: "Ovde su tvoje karte",
      signInPromptTicketsBody:
        "Pridruži se događaju uz besplatan nalog i karta će se pojaviti ovde.",
      signInPromptMatchesTitle: "Upoznaj ljude na žurci",
      signInPromptMatchesBody:
        "Napravi besplatan nalog, pa svajpuj ljude koji su na istom događaju kao ti.",
      signInPromptInboxTitle: "Dopisuj se sa mečevima",
      signInPromptInboxBody:
        "Napravi besplatan nalog da se dopisuješ sa ljudima sa kojima imaš meč.",
      signInPromptProfileTitle: "Tvoj profil te čeka",
      signInPromptProfileBody:
        "Napravi besplatan nalog da dodaš slike, urediš profil i izabereš podešavanja.",

      // Onboarding
      onboardingStepNameTitle: "Kako se zoveš?",
      onboardingStepNameSubtitle: "Ovako ćeš se prikazivati drugima",
      onboardingStepBirthdayTitle: "Kada si rođen/a?",
      onboardingStepBirthdaySubtitle:
        "Tvoje godine će biti vidljive na profilu",
      onboardingStepGenderTitle: "Kako se identifikuješ?",
      onboardingStepGenderSubtitle:
        "Ovo nam pomaže da prikažemo relevantne osobe",
      onboardingStepInterestedTitle: "Ko te zanima?",
      onboardingStepInterestedSubtitle: "Prilagodićemo tvoje mečeve tome",
      onboardingStepLookingForTitle: "Šta tražiš ovde?",
      onboardingStepLookingForSubtitle:
        "Izaberi jednu opciju koja najbolje opisuje zašto si ovde.",
      onboardingStepTagsTitle: "Koja su tvoja interesovanja?",
      onboardingStepTagsSubtitle:
        "Izaberi stvari koje voliš kako bi našao/la svoju ekipu",
      onboardingStepVenuesTitle: "Koje lokale voliš?",
      onboardingStepVenuesSubtitle:
        "Prikazaćemo događaje koje ćeš stvarno voleti",
      onboardingStepPhotoTitle: "Dodaj profilnu fotografiju",
      onboardingStepPhotoSubtitle:
        "Fotografija pomaže drugima da te prepoznaju",
      onboardingStepBioTitle: "Reci nešto o sebi",
      onboardingStepBioSubtitle: "Kratak opis mnogo znači",
      onboardingGenderMan: "Muškarac",
      onboardingGenderWoman: "Žena",
      onboardingGenderOther: "Drugo",
      onboardingInterestedMen: "Muškarci",
      onboardingInterestedWomen: "Žene",
      onboardingInterestedEveryone: "Svi",
      onboardingSeekingCasual: "Neobavezno",
      onboardingSeekingRelationship: "Veza",
      onboardingSeekingFriendship: "Prijateljstvo",
      onboardingSeekingParty: "Žurka",
      onboardingFirstNamePlaceholder: "Ime",
      onboardingBirthdayPlaceholder: "DD / MM / GGGG",
      onboardingBirthdayFormat: "Format: DD / MM / GGGG",
      onboardingPermissionRequired: "Potrebna dozvola",
      onboardingPhotoPermissionMessage:
        "Dozvoli pristup svojoj galeriji fotografija.",
      onboardingUploadFailed: "Otpremanje nije uspelo",
      onboardingRemoveFailed: "Uklanjanje nije uspelo",
      onboardingAddPhoto: "Dodaj fotografiju",
      onboardingAddUpToPhotos: "Dodaj do 3 fotografije",
      onboardingAddOnePhoto: "Dodaj bar jednu fotografiju, najviše 3",
      launchEmailConsent: "Pošalji mi email kad Tulum aplikacija izađe",
      launchEmailConsentNote:
        "Samo zbog toga. Možeš to da isključiš kad god želiš u Podešavanjima.",
      onboardingBirthdayHint: "Odaberi svoj datum rođenja",
      onboardingPhotosAdded: "Dodato fotografija: {{count}}/3",
      onboardingMissingRequiredFields: "Nedostaju obavezna polja",
      onboardingAuthError: "Greška pri autentikaciji. Prijavi se ponovo.",
      onboardingSaveFailed: "Čuvanje nije uspelo",
      onboardingSubmitError:
        "Nije moguće sačuvati tvoj profil. Pokušaj ponovo.",
      onboardingBioPlaceholder: "Reci drugima nešto o sebi...",
      onboardingContinue: "Nastavi",
      onboardingCompleteProfile: "Završi profil",

      // Delete alert
      deleteAlertTitle: "Obriši nalog",
      deleteAlertDescription:
        "Ova radnja se ne može poništiti. Svi vaši podaci će biti trajno obrisani.",
      cancel: "Otkaži",
      confirm: "Potvrdi",
      deletingAccount: "Brisanje...",
      accountDeleted: "Tvoj nalog je obrisan.",
      deleteAccountFailed: "Nalog nije obrisan",
      deleteAccountTryAgain: "Tvoj nalog je i dalje aktivan. Pokušaj ponovo.",
      deleteAccountHostsVenues:
        "Ovaj nalog upravlja lokalima. Prebaci ih na drugog organizatora pre brisanja naloga.",

      // Bug report
      bugReportPlaceholder: "Opiši grešku...",
      bugReportSent: "Hvala! Prijava greške je poslata.",
      bugReportNotSent: "Prijava nije poslata. Pokušaj ponovo.",
      send: "Pošalji",
      suggestVenue: "Predloži lokal",
      venueNamePlaceholder: "Naziv lokala",
      instagramHandlePlaceholder: "Instagram nalog (bez @)",
      additionalInfoPlaceholder: "Dodatne informacije (opciono)",
      nameRequired: "Ime je obavezno",
      pleaseProvideVenueName: "Molimo unesite naziv lokala",
      venueSuggestionSent: "Hvala! Predlog lokala je poslat.",
      venueSuggestionNotSent: "Predlog nije poslat. Pokušaj ponovo.",
      sendFailed: "Slanje nije uspelo",
      saveFailed: "Čuvanje nije uspelo",
      profileChangeNotSaved: "Izmena nije sačuvana. Pokušaj ponovo.",

      // Profile photos
      permissionRequired: "Potrebna dozvola",
      photoLibraryPermissionDescription:
        "Dozvoli pristup svojoj galeriji fotografija.",
      uploadFailed: "Otpremanje nije uspelo",
      removeFailed: "Uklanjanje nije uspelo",

      // Profile edit labels
      tags: "Oznake",
      work: "Posao",
      education: "Obrazovanje",
      whyYoureHere: "Zašto ste ovde",
      bio: "Biografija",
      finishProfileTitle: "Završi svoj profil",
      finishProfileBody:
        "Reci svojim mečevima zašto si ovde, šta voliš i nešto o sebi.",
      heightCm: "Visina (cm)",
      children: "Deca",
      drinking: "Alkohol",
      languages: "Jezici",
      relationshipStatus: "Status veze",
      sexuality: "Seksualnost",
      smoking: "Pušenje",
      starSign: "Horoskopski znak",
      pets: "Kućni ljubimci",
      religion: "Vera",

      // Tickets
      noTicketsTitle: "Još nema karata za predstojeće događaje",
      noTicketsSubtitle:
        "Nemaš karte za predstojeće događaje, pa idi na mapu da pronađeš dostupne događaje u blizini.",
      goToMap: "Idi na mapu",

      // Matches
      noMatchesTitle: "Nema mečeva!",
      noMatchesSubtitle: "Proveri ponovo posle prisustvovanja događaju.",
      matchesLocked: "Mečevi su zaključani",
      matchesLockedSubtitle:
        "Mečevi se otključavaju tokom aktivnog događaja uz važeću kartu, zato proveri svoje predstojeće karte ispod.",
      matchesUnlockButton: "Pogledaj karte",
      matchesAlmostThere: "Skoro si tu!",
      matchesArriveAtVenue:
        "Prevlačenje je dostupno samo na lokaciji događaja. Kada stigneš, dodirni dugme za lokaciju ispod da potvrdiš svoju poziciju i počneš sa mečevima.",
      matchesCheckLocation: "Proveri moju lokaciju",
      callYandexTaxi: "Pozovi Yandex Taxi",
      matchesYourLocation: "Tvoja lokacija",
      matchesEventVenue: "Mesto događaja",
      matchesRetrySoon: "Pokušaj ponovo za trenutak.",

      // Inbox
      newMatches: "Novi mečevi",
      messages: "Poruke",
      noMessagesYet: "Još nema poruka",
      noMessagesYetSubtitle:
        "Još nemaš poruke, zato idi na Mečeve i prevlači da upoznaš ljude na događaju.",
      noMessagesYetButton: "Idi na mečeve",
      chatExpiredTitle: "Razgovor istekao",
      chatExpiredDescription:
        "Ovaj razgovor je istekao i više mu nije moguće pristupiti.",
      sayHello: "Pozdravite se!",

      // Chat location gate
      chatLocationRequired: "Moraš biti na lokaciji događaja",
      chatLocationRequiredSubtitle:
        "Dok događaj traje, razgovori se otvaraju samo na lokaciji događaja. Kada stigneš, dozvoli pristup lokaciji i dodirni dugme za lokaciju ispod.",
      back: "Nazad",

      // Event details
      guestList: "Lista gostiju",
      buyTicket: "Kupi kartu",
      attending: "Prisustvuje",

      // Filters / Calendar
      apply: "Primeni",
      reset: "Resetuj",
      dateRange: "Opseg datuma",
      filters: "Filteri",
      filterVenueType: "Tip lokala",
      selectVenueType: "Izaberi tip lokala",
      capacity: "Kapacitet",
      min: "Min",
      max: "Maks",
      onlyFavorites: "Samo omiljeni",

      // Chat / Messaging
      atVenue: "u {{venue}}",
      typeAMessage: "Napiši poruku...",

      // Find modal
      findYourMatch: "Pronađi svog meča",
      pairCode: "Kod para",
      pairCodeDescription:
        "Pokaži ovaj emoji nekome u blizini da se odmah uparite. Vaš kod para pomaže potvrđivanju veze.",

      // Guest list modal
      freeSpaces: "Slobodna mesta",
      spotsLeft: "{{count}} mesta preostalo",
      eventIsFull: "Događaj je popunjen",
      avgAge: "Prosečne godine",
      attend: "Prisustvuj",
      you: "Ti",

      // Swipe card
      like: "SVIĐA MI SE",
      pass: "PRESKOČITI",

      // Discover card
      going: "ide",
      beTheFirst: "Budi prvi",

      // Not found / Error screens
      screenNotFound: "Ovaj ekran ne postoji.",
      goToHome: "Idi na početni ekran!",
      serverUnreachable:
        "Nije moguće dosegnuti server. Proveri da API radi i da je EXPO_PUBLIC_API_URL ispravno podešen.",
      retry: "Pokušaj ponovo",

      // Match modal
      itsAMatch: "Meč!",
      youAndLikedEachOther: "Ti i {{name}} ste se svideli jedno drugom",
      saySomethingNice: "Reci nešto lepo...",
      matchMessageFailed: "Poruka nije poslata. Pokušaj ponovo.",

      // Map / Search
      searchEvents: "Traži događaje...",
      showMyLocation: "Prikaži moju lokaciju",
      noEventsMatchSearch: "Nijedan događaj ne odgovara tvojoj pretrazi.",
      venueFocusThisVenue: "Ovaj lokal",
      venueFocusClear: "Prikaži sve događaje",
      noVenueEvents: "Ovde još nema predstojećih događaja na Tulumu.",
      openInMaps: "Otvori u mapama",

      // Profile info sections
      photos: "Fotografije",
      interests: "Interesovanja",
      addInterests: "Dodaj interesovanja…",
      workAndEducation: "Posao i obrazovanje",
      select: "Izaberi…",
      tellOthersAboutYourself: "Reci drugima o sebi…",
      profileVisibilityNote:
        "Gosti sa kojima imaš meč vide ceo tvoj profil. Pre toga gosti na istom događaju vide tvoje fotografije, ime, godine, interesovanja i biografiju, a gosti koji idu na njega vide tvoje ime, godine i fotografiju na listi gostiju. Ispod biraš ko može da te vidi. Da nekoga blokiraš ili prijaviš, dodirni ⋯ na njegovom profilu ili u razgovoru.",
      height: "Visina",
      relationship: "Veza",

      // Profile option values — looking for
      toDate: "za zabavu",
      toParty: "da se zabavljam",
      openToChat: "otvoren za razgovor",
      readyForRelationship: "spreman za vezu",

      // Lifestyle options
      never: "nikad",
      socially: "u društvu",
      regularly: "redovno",
      preferNotToSay: "ne želim da kažem",

      // Yes / No
      no: "ne",
      yes: "da",

      // Relationship status options
      single: "slobodan/na",
      divorced: "razveden/a",
      separated: "u razdvajanju",

      // Sexuality options
      straight: "heteroseksualac",
      gay: "gej",
      bisexual: "biseksualac",

      // Star signs
      aries: "Ovan",
      taurus: "Bik",
      gemini: "Blizanci",
      cancer: "Rak",
      leo: "Lav",
      virgo: "Devica",
      libra: "Vaga",
      scorpio: "Škorpija",
      sagittarius: "Strelac",
      capricorn: "Jarac",
      aquarius: "Vodolija",
      pisces: "Ribe",

      // Religion options
      atheist: "ateista",
      agnostic: "agnostik",
      christian: "hrišćanin",
      muslim: "musliman",
      jewish: "jevrejin",
      buddhist: "budista",
      hindu: "hinduista",
      other: "drugo",

      // Pet options
      cat: "mačka",
      dog: "pas",
      fish: "riba",
      bird: "ptica",
      none: "nema",

      // Additional spoken languages
      spanish: "Španski",
      french: "Francuski",
      german: "Nemački",

      // Interest tags
      photography: "Fotografija",
      travel: "Putovanja",
      yoga: "Joga",
      music: "Muzika",
      coffee: "Kafa",
      art: "Umetnost",
      dancing: "Ples",
      hiking: "Planinarenje",
      food: "Hrana",
      tech: "Tehnologija",
      fitness: "Fitnes",
      reading: "Čitanje",
      movies: "Filmovi",
      gaming: "Gaming",
      fashion: "Moda",

      // Venue type options
      bar: "Bar",
      club: "Klub",
      restaurant: "Restoran",
      tavern: "Kafana",
      cafe: "Kafić",
      eventVenue: "Prostor za događaje",

      // Filter / map
      all: "Sve",

      // Tickets sections
      liveNow: "Uživo",
      startingSoon: "Uskoro počinje",
      upcoming: "Predstojeće",

      // Attend / event actions
      cancelAttendance: "Otkaži prisustvo",
      noEventSelected: "Nije izabran događaj",
      goingLabel: "Ide",
      full: "Popunjeno",

      // Reservation sheet (shown once you attend) and the details row
      reservationGoingTitle: "Ideš!",
      reservationGoingDescription:
        "{{venue}} prima rezervacije. Još nemaš rezervaciju? Javi im se da ti sačuvaju mesto.",
      reservationRowLabel: "Rezervacija",
      done: "Gotovo",
      call: "Pozovi",
      sms: "SMS",
      viber: "Viber",
      whatsapp: "WhatsApp",
      instagramDm: "Instagram poruka",
      // Sharing
      share: "Podeli",
      linkCopied: "Link kopiran",
      linkShared: "Link podeljen",
      // Guest safety: block, report and who can see me (TASK-001)
      whoCanSeeMe: "Ko može da me vidi",
      visibilityEveryone: "Svi koji idu",
      visibilityEveryoneDescription:
        "Gosti koji idu na isti događaj vide te na listi gostiju i u Mečevima.",
      visibilityLiked: "Samo oni koji mi se sviđaju",
      visibilityLikedDescription:
        "Gosti te vide tek kada ih lajkuješ na tom događaju. I dalje možeš da pregledaš profile i lajkuješ.",
      visibilityHidden: "Skriveno",
      visibilityHiddenDescription:
        "Niko te ne vidi na listama gostiju ni u Mečevima, a Mečevi su ti pauzirani. Tvoji mečevi i razgovori ostaju otvoreni.",
      visibilitySaved: "Sačuvano: {{option}}",
      reportOrBlock: "Prijavi ili blokiraj",
      reportAction: "Prijavi",
      reportActionHint: "Reci nam šta se desilo. Osoba će biti i blokirana.",
      blockActionHint: "Više se nećete videti.",
      safetySheetNote: "{{name}} neće dobiti obaveštenje.",
      block: "Blokiraj",
      blockConfirmTitle: "Blokiranje: {{name}}",
      blockConfirmDescription:
        "Nećete se videti u Mečevima, na listama gostiju ni u Porukama, a vaš razgovor se zatvara. {{name}} neće dobiti obaveštenje. Ovo ne može da se poništi.",
      guestBlocked: "Blokirano: {{name}}.",
      blockFailed: "Blokiranje nije uspelo. Pokušaj ponovo.",
      reportTitle: "Prijava: {{name}}",
      reportDescription:
        "Tim Tuluma pregleda svaku prijavu. Kada je pošalješ, ta osoba je blokirana i neće znati ko ju je prijavio.",
      reportReasonHarassment: "Uznemiravanje ili pretnje",
      reportReasonInappropriate: "Neprikladne fotografije ili poruke",
      reportReasonFakeProfile: "Lažan profil ili prevara",
      reportReasonSpam: "Spam ili prodaja",
      reportReasonUnderage: "Možda nema 18 godina",
      reportReasonUnsafeMeeting: "Nebezbedno ponašanje uživo",
      reportReasonOther: "Nešto drugo",
      reportDetailsPlaceholder: "Dodaj detalje (nije obavezno)",
      reportDetailsRequired: "Šta se desilo?",
      reportSend: "Prijavi i blokiraj",
      reportSent: "Hvala na prijavi. Blokirano: {{name}}.",
      reportNotSent: "Prijava nije poslata. Pokušaj ponovo.",
      guestUnavailable: "Ovaj gost više nije dostupan.",
      chatUnavailable: "Ovaj razgovor više nije dostupan.",
      matchesHiddenTitle: "Tvoj profil je skriven",
      matchesHiddenSubtitle:
        "Gosti na ovom događaju te ne vide, a Mečevi su ti pauzirani. Ko može da te vidi menjaš na svom Profilu.",
      matchesHiddenButton: "Idi na Profil",
      guestListAttendToSee:
        "Samo gosti koji idu na ovaj događaj vide ko još ide. Prisustvuj da vidiš listu gostiju.",
      guestListNotShown: "Takođe idu, nisu prikazani: {{count}}",
      // QR event page (/e/[id])
      eventJoinCta: "Pridruži se žurci",
      eventJoining: "Pridružujemo te…",
      eventLiveNow: "Upravo traje",
      eventYoureGoing: "Ideš!",
      eventMatchingOpensIn: "Mečevanje počinje za {{time}}.",
      eventMatchingOpenNow: "Mečevanje je počelo: upoznaj ljude ovde.",
      eventGoToMatches: "Idi na mečeve",
      eventSeeWhoIsGoing: "Vidi ko ide",
      eventEnded: "Ovaj događaj je završen",
      eventEndedSubtitle: "Pogledaj šta se još dešava u Tulumu.",
      eventSeeWhatsOn: "Pogledaj događaje",
      eventNotFound: "Ne možemo da pronađemo ovaj događaj",
      eventNotFoundSubtitle:
        "Link je možda zastareo. Otvori Tulum da vidiš šta se dešava.",
      eventOpenTulum: "Otvori Tulum",
      eventLoadFailed: "Događaj se nije učitao.",
      eventJoinFailed:
        "Pridruživanje nije uspelo. Proveri vezu i pokušaj ponovo.",
      eventSwitchQuestion:
        "U isto vreme ideš na {{other}}. Da se prebaciš na {{event}}?",
      eventSwitch: "Prebaci se",
      eventKeepOther: "Ostani na {{other}}",
      eventSignInToJoin:
        "Prijavi se preko Google-a ili Apple-a da se pridružiš.",
      countdownHoursMinutes: "{{hours}} h {{minutes}} min",
      countdownMinutes: "{{minutes}} min",
      // Feed prompt for guests at an event they haven't joined (QR-8)
      nearbyJoinTitle: "Na događaju si: {{event}}",
      nearbyJoinBody: "Pridruži se da vidiš ko je još ovde i počni mečevanje.",
      nearbyJoinCta: "Pridruži se",
      nearbyAskTitle: "Da li si sada na nekom događaju?",
      nearbyAskBody:
        "Tulum može da iskoristi tvoju lokaciju da pronađe događaj na kom si, da mu se pridružiš i počneš mečevanje.",
      nearbyAskCta: "Pronađi moj događaj",
      nearbyLocating: "Tražimo tvoj događaj…",
      nearbyNoneTitle: "Ovde sada nema događaja",
      nearbyNoneBody: "Pronađi svoj događaj na mapi i pridruži mu se tamo.",
      nearbyNotNow: "Ne sada",
      nearbyOk: "U redu",
      arrivalAskTitle: "Da li si sada na žurci?",
      arrivalAskBody:
        "Uključi lokaciju i Tulum će pronaći događaj na kom si, da mu se pridružiš i počneš da svajpuješ.",
      arrivalEnableLocation: "Uključi lokaciju",
      arrivalLocating: "Tražimo tvoj događaj…",
      arrivalContinueWithout: "Nastavi bez lokacije",
      arrivalLocationNote:
        "Tulum koristi tvoju lokaciju samo da pronađe tvoj događaj.",
      arrivalConfirmTitle: "Da li si ovde: {{venue}}?",
      arrivalConfirmYes: "Da, ovde sam",
      arrivalSomewhereElse: "Na drugom sam mestu",
      arrivalPickTitle: "Gde si sada?",
      arrivalPickBody:
        "Izaberi mesto da se pridružiš njegovom događaju i počneš da svajpuješ.",
      // Matches location gate and empty deck
      matchesLocationOffTitle: "Lokacija je isključena za Tulum",
      matchesLocationOffIos:
        "Otvori Podešavanja → Privatnost i bezbednost → Usluge lokacije → Safari veb-sajtovi (ili Chrome) i izaberi Dok se aplikacija koristi. Zatim se vrati i dodirni Proveri ponovo.",
      matchesLocationOffAndroid:
        "Dodirni ikonu levo od adrese → Dozvole → Lokacija → Dozvoli. Zatim dodirni Proveri ponovo.",
      matchesLocationOffOther:
        "Dozvoli lokaciju za ovaj sajt u podešavanjima pregledača, pa dodirni Proveri ponovo.",
      matchesLocationOffApp:
        "Dozvoli lokaciju za Tulum u podešavanjima telefona, pa dodirni Proveri ponovo.",
      matchesCheckAgain: "Proveri ponovo",
      matchesNobodyHereTitle: "Ovde još nema nikog drugog",
      matchesNobodyHereSubtitle: "Gosti se pojavljuju ovde čim stignu.",
      // Matches deck
      matchesHereNow: "Ovde sada: {{count}}",
      matchesFilters: "Filteri",
      matchesLike: "Sviđa mi se",
      matchesPass: "Preskoči",
      matchesLikesLeft: "još {{count}}",
      matchesLikesLeftLabel: "Preostalo lajkova: {{count}}",
      matchesCardHint: "Prevuci desno za lajk, levo za preskakanje",
      matchesNoLikesLeft:
        "Nemaš više lajkova za ove filtere. I dalje možeš da gledaš.",
      matchesLastLike:
        "To ti je bio poslednji lajk ovde. I dalje možeš da gledaš.",
      matchesFindingMore: "Tražimo još ljudi…",
      matchesSeenEveryoneTitle: "To su svi za sada",
      matchesSeenEveryoneSubtitle: "Novi gosti se pojavljuju ovde čim stignu.",
      matchesSeeAgain: "Pogledaj ih ponovo",
      matchesLikedEveryoneTitle: "Svi ovde su dobili tvoj lajk",
      matchesLikedEveryoneSubtitle:
        "Kad ti neko uzvrati lajk, to je meč. Novi gosti se pojavljuju ovde čim stignu.",
      matchesNoOneMatchesTitle: "Niko ovde ne odgovara tvojim filterima",
      matchesNoOneMatchesSubtitle:
        "Proširi raspon godina ili promeni koga želiš da upoznaš.",
      matchesChangeFilters: "Promeni filtere",
      matchesFilterWho: "Koga želiš da upoznaš?",
      matchesFilterAge: "Koliko imaju godina?",
      matchesFilterAgeRange: "Između {{min}} i {{max}}",
      matchesApplyFilters: "Primeni filtere",
    },
  },

  RU: {
    translation: {
      // Tabs
      profile: "Профиль",
      settings: "Настройки",

      // Settings rows
      theme: "Тема",
      notifications: "Уведомления",
      language: "Язык",
      location: "Местоположение",
      defaultVenueType: "Тип заведения по умолчанию",
      reportBug: "Сообщить об ошибке",
      notSet: "Не задано",
      on: "Вкл",
      off: "Выкл",

      // Theme options
      light: "Светлая",
      dark: "Тёмная",
      system: "Системная",

      // Language names
      english: "Английский",
      serbian: "Сербский",
      russian: "Русский",

      // Auth actions
      logOut: "Выйти",
      deleteAccount: "Удалить аккаунт",

      // Auth screens
      authMeetPeopleTagline: "Знакомьтесь с людьми на событиях рядом с вами",
      authSignInTitle: "Войдите, чтобы продолжить",
      authSignInSubtitle: "Выберите, как хотите присоединиться",
      authContinueWithApple: "Продолжить через Apple",
      authContinueWithGoogle: "Продолжить через Google",
      authTermsPrefix: "Продолжая, вы соглашаетесь с нашими",
      authTermsOfService: "Условиями использования",
      authTermsAnd: "и",
      authPrivacyPolicy: "Политикой конфиденциальности",
      authSsoSignInFailed: "SSO вход не удался.",
      authEnterEmailOrUsername: "Введите email или имя пользователя.",
      authSignInLoading: "Вход все еще загружается. Попробуйте снова.",
      authContinueVerification:
        "Продолжите следующий шаг проверки, чтобы завершить вход.",
      authContinueSignInFailed: "Не удалось продолжить вход.",
      authEnterOtp: "Введите одноразовый код, отправленный на email.",
      authSecondFactorRequired: "Требуется второй шаг проверки.",
      authInvalidCode: "Неверный код. Попробуйте снова.",
      authVerifyCodeFailed: "Не удалось подтвердить код.",
      authContinueWithEmail: "Продолжить с email",
      authEmailSubtitle: "Войдите с помощью email и пароля.",
      authSendCode: "Отправить код",
      authCodeTitle: "Проверьте почту",
      authCodeSubtitle: "Введите 6-значный код, отправленный на {{email}}.",
      authVerifyCode: "Продолжить",
      authResendCode: "Отправить новый код",
      authCodeResent: "Новый код уже в пути.",
      authUseDifferentEmail: "Указать другой email",
      authFirstName: "Имя",
      authLastName: "Фамилия",
      authCodeExpired: "Срок действия кода истёк. Отправьте новый.",
      authEmailInvalid: "Введите корректный email.",
      authSignInFailed: "Не удалось войти. Попробуйте снова.",
      authBusyRetrying: "Сейчас входит много людей. Повторяем попытку…",
      authBusyLater: "Сейчас входит много людей. Попробуйте через минуту.",
      authBusyTryAgain:
        "Сейчас входит много людей. Попробуйте снова через {{seconds}} с.",
      authInAppTitle: "Откройте Tulum в браузере",
      authInAppBodyAndroid:
        "Вход через Google не работает во встроенном браузере {{app}}. Откройте Tulum в Chrome или продолжите с email.",
      authInAppBodyIos:
        "Вход через Google не работает во встроенном браузере {{app}}. Нажмите ⋯ вверху и выберите открытие в браузере или продолжите с email.",
      authOpenInChrome: "Открыть в Chrome",
      authEmailSignInTitle: "Вход по email",
      authPassword: "Пароль",
      authNewPassword: "Новый пароль",
      authShowPassword: "Показать пароль",
      authHidePassword: "Скрыть пароль",
      authSignInButton: "Войти",
      authForgotPassword: "Забыли пароль?",
      authNoAccountPrompt: "Впервые в Tulum?",
      authCreateAccountLink: "Создать аккаунт",
      authHaveAccountPrompt: "Уже есть аккаунт?",
      authSignInLink: "Войти",
      authCreateAccountTitle: "Создайте аккаунт",
      authCreateAccountSubtitle:
        "Придумайте пароль не короче 8 символов. Мы отправим код на вашу почту, чтобы подтвердить адрес.",
      authCreateAccountButton: "Создать аккаунт",
      authDeviceCodeSubtitle:
        "Вы входите с нового устройства. Введите 6-значный код, отправленный на {{email}}.",
      authResetTitle: "Сброс пароля",
      authResetSubtitle: "Введите email, и мы отправим вам 6-значный код.",
      authResetCodeSubtitle:
        "Введите код, отправленный на {{email}}, и придумайте новый пароль.",
      authResetButton: "Сохранить новый пароль",
      authBackToSignIn: "Назад ко входу",
      authWrongPassword: "Неверный email или пароль.",
      authNoAccount: "С этим email ещё нет аккаунта.",
      authEmailTaken: "С этим email уже есть аккаунт. Войдите.",
      authPasswordTooShort: "Используйте не меньше 8 символов.",
      authPasswordPwned:
        "Этот пароль встречался в утечке данных. Выберите другой.",
      authPasswordPwnedSignIn:
        "Этот пароль встречался в утечке данных и больше не подходит. Нажмите «Забыли пароль?», чтобы задать новый.",
      authNoPasswordYet:
        "У этого аккаунта ещё нет пароля. Продолжите через Google или нажмите «Забыли пароль?», чтобы задать его.",

      // Welcome carousel (the first screen when signed out)
      welcomeGetStarted: "Начать",
      welcomeHaveAccount: "У меня уже есть аккаунт",
      welcomeTryAsGuest: "Попробовать Tulum без аккаунта",
      welcomeSlideLabel: "Слайд {{number}} из {{count}}",
      welcomeFindTitle: "Найдите тусовку",
      welcomeFindBody: "Клубы, бары и концерты рядом — всё на одной карте.",
      welcomeFindChipTonight: "Сегодня",
      welcomeFindChipNearYou: "Рядом",
      welcomeSwipeTitle: "Свайпайте тех, кто здесь",
      welcomeSwipeBody:
        "Вы на событии? Свайпайте людей, которые тоже здесь.",
      welcomeSwipeChipHere: "Вы здесь",
      welcomeMatchTitle: "Матч",
      welcomeMatchBody:
        "Есть матч? Обменяйтесь парой сообщений и продолжите общение вживую.",
      welcomeMatchChipSayHi: "Напишите",

      // Sign-in prompt (a guest without an account tapped what needs one)
      signInPromptCreateAccount: "Создать аккаунт",
      signInPromptNotNow: "Не сейчас",
      signInPromptEventTitle: "Узнайте, кто идёт",
      signInPromptEventBody:
        "Создайте бесплатный аккаунт, чтобы открыть событие, узнать, кто идёт, и присоединиться.",
      signInPromptFavoriteTitle: "Сохраняйте понравившиеся события",
      signInPromptFavoriteBody:
        "Создайте бесплатный аккаунт, чтобы хранить избранные события в одном месте.",
      signInPromptTicketsTitle: "Здесь будут ваши билеты",
      signInPromptTicketsBody:
        "Присоединитесь к событию с бесплатным аккаунтом, и билет появится здесь.",
      signInPromptMatchesTitle: "Знакомьтесь на вечеринке",
      signInPromptMatchesBody:
        "Создайте бесплатный аккаунт и свайпайте людей, которые на том же событии, что и вы.",
      signInPromptInboxTitle: "Переписывайтесь с матчами",
      signInPromptInboxBody:
        "Создайте бесплатный аккаунт, чтобы переписываться с теми, с кем у вас матч.",
      signInPromptProfileTitle: "Ваш профиль ждёт вас",
      signInPromptProfileBody:
        "Создайте бесплатный аккаунт, чтобы добавить фото, настроить профиль и параметры.",

      // Onboarding
      onboardingStepNameTitle: "Как вас зовут?",
      onboardingStepNameSubtitle: "Так вас будут видеть другие",
      onboardingStepBirthdayTitle: "Когда вы родились?",
      onboardingStepBirthdaySubtitle: "Ваш возраст будет виден в профиле",
      onboardingStepGenderTitle: "Как вы себя идентифицируете?",
      onboardingStepGenderSubtitle:
        "Это поможет показывать вам подходящих людей",
      onboardingStepInterestedTitle: "Кто вам интересен?",
      onboardingStepInterestedSubtitle:
        "Мы подберем совпадения под ваши предпочтения",
      onboardingStepLookingForTitle: "Зачем вы здесь?",
      onboardingStepLookingForSubtitle:
        "Выберите один вариант, который лучше всего описывает, зачем вы здесь.",
      onboardingStepTagsTitle: "Какие у вас интересы?",
      onboardingStepTagsSubtitle:
        "Выберите то, что вам нравится, чтобы найти свою компанию",
      onboardingStepVenuesTitle: "Какие места вам нравятся?",
      onboardingStepVenuesSubtitle:
        "Мы покажем события, которые вам действительно понравятся",
      onboardingStepPhotoTitle: "Добавьте фото профиля",
      onboardingStepPhotoSubtitle: "Фото помогает другим вас узнать",
      onboardingStepBioTitle: "Расскажите о себе",
      onboardingStepBioSubtitle: "Короткое описание многое скажет",
      onboardingGenderMan: "Мужчина",
      onboardingGenderWoman: "Женщина",
      onboardingGenderOther: "Другое",
      onboardingInterestedMen: "Мужчины",
      onboardingInterestedWomen: "Женщины",
      onboardingInterestedEveryone: "Все",
      onboardingSeekingCasual: "Неформально",
      onboardingSeekingRelationship: "Отношения",
      onboardingSeekingFriendship: "Дружба",
      onboardingSeekingParty: "Вечеринка",
      onboardingFirstNamePlaceholder: "Имя",
      onboardingBirthdayPlaceholder: "ДД / ММ / ГГГГ",
      onboardingBirthdayFormat: "Формат: ДД / ММ / ГГГГ",
      onboardingPermissionRequired: "Требуется разрешение",
      onboardingPhotoPermissionMessage: "Разрешите доступ к вашей фотогалерее.",
      onboardingUploadFailed: "Не удалось загрузить",
      onboardingRemoveFailed: "Не удалось удалить",
      onboardingAddPhoto: "Добавить фото",
      onboardingAddUpToPhotos: "Добавьте до 3 фото",
      onboardingAddOnePhoto: "Добавьте хотя бы одно фото, максимум 3",
      launchEmailConsent:
        "Сообщите мне по email, когда выйдет приложение Tulum",
      launchEmailConsentNote:
        "Только для этого. Это можно отключить в любой момент в настройках.",
      onboardingBirthdayHint: "Прокрутите до даты рождения",
      onboardingPhotosAdded: "Добавлено фото: {{count}}/3",
      onboardingMissingRequiredFields: "Не заполнены обязательные поля",
      onboardingAuthError: "Ошибка аутентификации. Войдите снова.",
      onboardingSaveFailed: "Не удалось сохранить",
      onboardingSubmitError:
        "Не удалось сохранить ваш профиль. Попробуйте ещё раз.",
      onboardingBioPlaceholder: "Расскажите немного о себе...",
      onboardingContinue: "Продолжить",
      onboardingCompleteProfile: "Завершить профиль",

      // Delete alert
      deleteAlertTitle: "Удалить аккаунт",
      deleteAlertDescription:
        "Это действие нельзя отменить. Все ваши данные будут удалены навсегда.",
      cancel: "Отмена",
      confirm: "Подтвердить",
      deletingAccount: "Удаление...",
      accountDeleted: "Ваш аккаунт удалён.",
      deleteAccountFailed: "Аккаунт не удалён",
      deleteAccountTryAgain: "Ваш аккаунт всё ещё активен. Попробуйте ещё раз.",
      deleteAccountHostsVenues:
        "Этот аккаунт управляет заведениями. Передайте их другому организатору, прежде чем удалять аккаунт.",

      // Bug report
      bugReportPlaceholder: "Опишите ошибку...",
      bugReportSent: "Спасибо! Сообщение об ошибке отправлено.",
      bugReportNotSent: "Сообщение не отправлено. Попробуйте ещё раз.",
      send: "Отправить",
      suggestVenue: "Предложить заведение",
      venueNamePlaceholder: "Название заведения",
      instagramHandlePlaceholder: "Аккаунт в Instagram (без @)",
      additionalInfoPlaceholder: "Дополнительная информация (необязательно)",
      nameRequired: "Требуется имя",
      pleaseProvideVenueName: "Пожалуйста, укажите название заведения",
      venueSuggestionSent: "Спасибо! Предложение заведения отправлено.",
      venueSuggestionNotSent: "Предложение не отправлено. Попробуйте ещё раз.",
      sendFailed: "Не удалось отправить",
      saveFailed: "Не удалось сохранить",
      profileChangeNotSaved: "Изменение не сохранено. Попробуйте ещё раз.",

      // Profile photos
      permissionRequired: "Требуется разрешение",
      photoLibraryPermissionDescription:
        "Разрешите доступ к вашей фотогалерее.",
      uploadFailed: "Не удалось загрузить",
      removeFailed: "Не удалось удалить",

      // Profile edit labels
      tags: "Теги",
      work: "Работа",
      education: "Образование",
      whyYoureHere: "Зачем вы здесь",
      bio: "О себе",
      finishProfileTitle: "Заполните профиль",
      finishProfileBody:
        "Расскажите, зачем вы здесь, чем увлекаетесь, и пару слов о себе.",
      heightCm: "Рост (см)",
      children: "Дети",
      drinking: "Алкоголь",
      languages: "Языки",
      relationshipStatus: "Семейное положение",
      sexuality: "Сексуальность",
      smoking: "Курение",
      starSign: "Знак зодиака",
      pets: "Питомцы",
      religion: "Религия",

      // Tickets
      noTicketsTitle: "Пока нет билетов на предстоящие события",
      noTicketsSubtitle:
        "У вас нет билетов на ближайшие события, поэтому перейдите на карту и найдите доступные мероприятия рядом.",
      goToMap: "Перейти к карте",

      // Matches
      noMatchesTitle: "Нет свайпов!",
      noMatchesSubtitle: "Вернитесь после посещения мероприятия.",
      matchesLocked: "Матчи заблокированы",
      matchesLockedSubtitle:
        "Матчи открываются только во время активного события с действительным билетом, поэтому проверьте билеты ниже.",
      matchesUnlockButton: "Перейти к билетам",
      matchesAlmostThere: "Почти на месте!",
      matchesArriveAtVenue:
        "Свайпы доступны только на площадке мероприятия. Когда вы прибудете, нажмите кнопку геолокации ниже, чтобы подтвердить своё местоположение и начать знакомиться.",
      matchesCheckLocation: "Проверить мою геолокацию",
      callYandexTaxi: "Вызвать Яндекс.Такси",
      matchesYourLocation: "Ваше местоположение",
      matchesEventVenue: "Место проведения",
      matchesRetrySoon: "Попробуйте ещё раз чуть позже.",

      // Inbox
      newMatches: "Новые совпадения",
      messages: "Сообщения",
      noMessagesYet: "Сообщений пока нет",
      noMessagesYetSubtitle:
        "Сообщений пока нет, поэтому перейдите в Matches и свайпайте людей на вашем мероприятии.",
      noMessagesYetButton: "Перейти к матчам",
      chatExpiredTitle: "Чат истёк",
      chatExpiredDescription: "Этот разговор истёк и больше недоступен.",
      sayHello: "Поздоровайтесь!",

      // Chat location gate
      chatLocationRequired: "Нужно быть на площадке мероприятия",
      chatLocationRequiredSubtitle:
        "Пока идёт мероприятие, чат доступен только на площадке. Когда будете на месте, разрешите доступ к местоположению и нажмите кнопку геолокации ниже.",
      back: "Назад",

      // Event details
      guestList: "Список гостей",
      buyTicket: "Купить билет",
      attending: "Посещает",

      // Filters / Calendar
      apply: "Применить",
      reset: "Сбросить",
      dateRange: "Диапазон дат",
      filters: "Фильтры",
      filterVenueType: "Тип заведения",
      selectVenueType: "Выберите тип заведения",
      capacity: "Вместимость",
      min: "Мин",
      max: "Макс",
      onlyFavorites: "Только избранные",

      // Chat / Messaging
      atVenue: "в {{venue}}",
      typeAMessage: "Введите сообщение...",

      // Find modal
      findYourMatch: "Найти свой матч",
      pairCode: "Код пары",
      pairCodeDescription:
        "Покажите этот эмодзи кому-то рядом для мгновенного совпадения. Код пары подтверждает связь.",

      // Guest list modal
      freeSpaces: "Свободные места",
      spotsLeft: "{{count}} мест осталось",
      eventIsFull: "Мероприятие заполнено",
      avgAge: "Средний возраст",
      attend: "Посетить",
      you: "Вы",

      // Swipe card
      like: "НРАВИТСЯ",
      pass: "ПРОПУСТИТЬ",

      // Discover card
      going: "идут",
      beTheFirst: "Будь первым",

      // Not found / Error screens
      screenNotFound: "Этот экран не существует.",
      goToHome: "Перейти на главный экран!",
      serverUnreachable:
        "Не удалось достичь сервера. Убедитесь, что API запущен и EXPO_PUBLIC_API_URL настроен правильно.",
      retry: "Повторить",

      // Match modal
      itsAMatch: "Это матч!",
      youAndLikedEachOther: "Вы и {{name}} понравились друг другу",
      saySomethingNice: "Скажите что-нибудь приятное...",
      matchMessageFailed: "Не удалось отправить сообщение. Попробуйте ещё раз.",

      // Map / Search
      searchEvents: "Поиск мероприятий...",
      showMyLocation: "Показать моё местоположение",
      noEventsMatchSearch: "Ни одно событие не соответствует вашему запросу.",
      venueFocusThisVenue: "Это заведение",
      venueFocusClear: "Показать все события",
      noVenueEvents: "Здесь пока нет предстоящих событий в Tulum.",
      openInMaps: "Открыть в картах",

      // Profile info sections
      photos: "Фотографии",
      interests: "Интересы",
      addInterests: "Добавить интересы…",
      workAndEducation: "Работа и образование",
      select: "Выберите…",
      tellOthersAboutYourself: "Расскажите о себе…",
      profileVisibilityNote:
        "Гости, с которыми у вас матч, видят весь ваш профиль. До этого гости того же события видят ваши фото, имя, возраст, интересы и раздел «О себе», а те, кто туда идёт, — ваше имя, возраст и фото в списке гостей. Ниже выберите, кто может вас видеть. Чтобы заблокировать кого-то или пожаловаться, нажмите ⋯ в его профиле или в чате.",
      height: "Рост",
      relationship: "Отношения",

      // Profile option values — looking for
      toDate: "для свиданий",
      toParty: "для вечеринок",
      openToChat: "открыт к общению",
      readyForRelationship: "готов к отношениям",

      // Lifestyle options
      never: "никогда",
      socially: "в компании",
      regularly: "регулярно",
      preferNotToSay: "предпочитаю не говорить",

      // Yes / No
      no: "нет",
      yes: "да",

      // Relationship status options
      single: "одинок(а)",
      divorced: "разведён(а)",
      separated: "в разлуке",

      // Sexuality options
      straight: "гетеросексуал",
      gay: "гей",
      bisexual: "бисексуал",

      // Star signs
      aries: "Овен",
      taurus: "Телец",
      gemini: "Близнецы",
      cancer: "Рак",
      leo: "Лев",
      virgo: "Дева",
      libra: "Весы",
      scorpio: "Скорпион",
      sagittarius: "Стрелец",
      capricorn: "Козерог",
      aquarius: "Водолей",
      pisces: "Рыбы",

      // Religion options
      atheist: "атеист",
      agnostic: "агностик",
      christian: "христианин",
      muslim: "мусульманин",
      jewish: "иудей",
      buddhist: "буддист",
      hindu: "индуист",
      other: "другое",

      // Pet options
      cat: "кошка",
      dog: "собака",
      fish: "рыбка",
      bird: "птица",
      none: "нет",

      // Additional spoken languages
      spanish: "Испанский",
      french: "Французский",
      german: "Немецкий",

      // Interest tags
      photography: "Фотография",
      travel: "Путешествия",
      yoga: "Йога",
      music: "Музыка",
      coffee: "Кофе",
      art: "Искусство",
      dancing: "Танцы",
      hiking: "Туризм",
      food: "Еда",
      tech: "Технологии",
      fitness: "Фитнес",
      reading: "Чтение",
      movies: "Фильмы",
      gaming: "Игры",
      fashion: "Мода",

      // Venue type options
      bar: "Бар",
      club: "Клуб",
      restaurant: "Ресторан",
      tavern: "Таверна",
      cafe: "Кафе",
      eventVenue: "Площадка для мероприятий",

      // Filter / map
      all: "Все",

      // Tickets sections
      liveNow: "Сейчас идёт",
      startingSoon: "Скоро начнётся",
      upcoming: "Предстоящие",

      // Attend / event actions
      cancelAttendance: "Отменить посещение",
      noEventSelected: "Мероприятие не выбрано",
      goingLabel: "Идут",
      full: "Заполнено",

      // Reservation sheet (shown once you attend) and the details row
      reservationGoingTitle: "Вы идёте!",
      reservationGoingDescription:
        "{{venue}} принимает бронирования. Ещё не забронировали? Свяжитесь с ними, чтобы занять место.",
      reservationRowLabel: "Бронирование",
      done: "Готово",
      call: "Позвонить",
      sms: "СМС",
      viber: "Viber",
      whatsapp: "WhatsApp",
      instagramDm: "Instagram DM",
      // Sharing
      share: "Поделиться",
      linkCopied: "Ссылка скопирована",
      linkShared: "Ссылка отправлена",
      // Guest safety: block, report and who can see me (TASK-001)
      whoCanSeeMe: "Кто может меня видеть",
      visibilityEveryone: "Все, кто идёт",
      visibilityEveryoneDescription:
        "Гости того же события видят вас в списке гостей и в Матчах.",
      visibilityLiked: "Только те, кто мне нравится",
      visibilityLikedDescription:
        "Гости увидят вас, только когда вы поставите им лайк на этом событии. Смотреть профили и ставить лайки можно как раньше.",
      visibilityHidden: "Скрыто",
      visibilityHiddenDescription:
        "Никто не видит вас в списках гостей и в Матчах, а Матчи для вас на паузе. Ваши матчи и чаты остаются открытыми.",
      visibilitySaved: "Сохранено: {{option}}",
      reportOrBlock: "Пожаловаться или заблокировать",
      reportAction: "Пожаловаться",
      reportActionHint:
        "Расскажите, что случилось. Человек тоже будет заблокирован.",
      blockActionHint: "Вы больше не увидите друг друга.",
      safetySheetNote: "{{name}} не получит уведомления.",
      block: "Заблокировать",
      blockConfirmTitle: "Блокировка: {{name}}",
      blockConfirmDescription:
        "Вы больше не увидите друг друга в Матчах, списках гостей и Сообщениях, а ваш чат закроется. {{name}} не получит уведомления. Это действие нельзя отменить.",
      guestBlocked: "Заблокировано: {{name}}.",
      blockFailed: "Не удалось заблокировать. Попробуйте ещё раз.",
      reportTitle: "Жалоба: {{name}}",
      reportDescription:
        "Команда Tulum рассматривает каждую жалобу. После отправки этот человек будет заблокирован и не узнает, кто на него пожаловался.",
      reportReasonHarassment: "Домогательства или угрозы",
      reportReasonInappropriate: "Неприемлемые фото или сообщения",
      reportReasonFakeProfile: "Фейковый профиль или мошенничество",
      reportReasonSpam: "Спам или реклама",
      reportReasonUnderage: "Возможно, младше 18 лет",
      reportReasonUnsafeMeeting: "Небезопасное поведение при встрече",
      reportReasonOther: "Другое",
      reportDetailsPlaceholder: "Добавьте подробности (необязательно)",
      reportDetailsRequired: "Что произошло?",
      reportSend: "Пожаловаться и заблокировать",
      reportSent: "Спасибо за жалобу. Заблокировано: {{name}}.",
      reportNotSent: "Жалоба не отправлена. Попробуйте ещё раз.",
      guestUnavailable: "Этот гость больше недоступен.",
      chatUnavailable: "Этот чат больше недоступен.",
      matchesHiddenTitle: "Ваш профиль скрыт",
      matchesHiddenSubtitle:
        "Гости этого события вас не видят, а Матчи для вас на паузе. Изменить, кто вас видит, можно в Профиле.",
      matchesHiddenButton: "Открыть профиль",
      guestListAttendToSee:
        "Только гости, которые идут на это событие, видят, кто ещё идёт. Нажмите «Посетить», чтобы увидеть список гостей.",
      guestListNotShown: "Тоже идут, но не показаны: {{count}}",
      // QR event page (/e/[id])
      eventJoinCta: "Присоединиться",
      eventJoining: "Присоединяем…",
      eventLiveNow: "Идёт сейчас",
      eventYoureGoing: "Вы идёте!",
      eventMatchingOpensIn: "Матчи откроются через {{time}}.",
      eventMatchingOpenNow: "Матчи открыты: знакомьтесь с теми, кто здесь.",
      eventGoToMatches: "К матчам",
      eventSeeWhoIsGoing: "Кто идёт",
      eventEnded: "Это мероприятие закончилось",
      eventEndedSubtitle: "Посмотрите, что ещё есть в Tulum.",
      eventSeeWhatsOn: "Смотреть события",
      eventNotFound: "Мы не нашли это мероприятие",
      eventNotFoundSubtitle:
        "Возможно, ссылка устарела. Откройте Tulum, чтобы посмотреть события.",
      eventOpenTulum: "Открыть Tulum",
      eventLoadFailed: "Не удалось загрузить мероприятие.",
      eventJoinFailed:
        "Не удалось присоединиться. Проверьте связь и попробуйте ещё раз.",
      eventSwitchQuestion:
        "В это же время вы идёте на «{{other}}». Переключиться на «{{event}}»?",
      eventSwitch: "Переключиться",
      eventKeepOther: "Оставить «{{other}}»",
      eventSignInToJoin:
        "Войдите через Google или Apple, чтобы присоединиться.",
      countdownHoursMinutes: "{{hours}} ч {{minutes}} мин",
      countdownMinutes: "{{minutes}} мин",
      // Feed prompt for guests at an event they haven't joined (QR-8)
      nearbyJoinTitle: "Вы на событии: {{event}}",
      nearbyJoinBody:
        "Присоединяйтесь, чтобы увидеть, кто ещё здесь, и начать знакомиться.",
      nearbyJoinCta: "Присоединиться",
      nearbyAskTitle: "Вы сейчас на событии?",
      nearbyAskBody:
        "Tulum может использовать ваше местоположение, чтобы найти событие, на котором вы находитесь: тогда вы сможете присоединиться и начать знакомиться.",
      nearbyAskCta: "Найти моё событие",
      nearbyLocating: "Ищем ваше событие…",
      nearbyNoneTitle: "Здесь сейчас нет событий",
      nearbyNoneBody: "Найдите своё событие на карте и присоединитесь к нему там.",
      nearbyNotNow: "Не сейчас",
      nearbyOk: "Хорошо",
      arrivalAskTitle: "Вы сейчас на вечеринке?",
      arrivalAskBody:
        "Включите геолокацию, и Tulum найдёт событие, на котором вы находитесь, чтобы вы могли присоединиться и начать свайпать.",
      arrivalEnableLocation: "Включить геолокацию",
      arrivalLocating: "Ищем ваше событие…",
      arrivalContinueWithout: "Продолжить без геолокации",
      arrivalLocationNote:
        "Tulum использует геолокацию только чтобы найти ваше событие.",
      arrivalConfirmTitle: "Вы здесь: {{venue}}?",
      arrivalConfirmYes: "Да, я здесь",
      arrivalSomewhereElse: "Я в другом месте",
      arrivalPickTitle: "Где вы сейчас?",
      arrivalPickBody:
        "Выберите место, чтобы присоединиться к его событию и начать свайпать.",
      // Matches location gate and empty deck
      matchesLocationOffTitle: "Геолокация для Tulum выключена",
      matchesLocationOffIos:
        "Откройте Настройки → Конфиденциальность и безопасность → Службы геолокации → Веб-сайты Safari (или Chrome) и выберите «При использовании приложения». Затем вернитесь и нажмите «Проверить снова».",
      matchesLocationOffAndroid:
        "Нажмите на значок слева от адресной строки → Разрешения → Местоположение → Разрешить. Затем нажмите «Проверить снова».",
      matchesLocationOffOther:
        "Разрешите геолокацию для этого сайта в настройках браузера, затем нажмите «Проверить снова».",
      matchesLocationOffApp:
        "Разрешите геолокацию для Tulum в настройках телефона, затем нажмите «Проверить снова».",
      matchesCheckAgain: "Проверить снова",
      matchesNobodyHereTitle: "Здесь пока больше никого нет",
      matchesNobodyHereSubtitle: "Гости появятся здесь, когда придут.",
      // Matches deck
      matchesHereNow: "Сейчас здесь: {{count}}",
      matchesFilters: "Фильтры",
      matchesLike: "Нравится",
      matchesPass: "Пропустить",
      matchesLikesLeft: "ещё {{count}}",
      matchesLikesLeftLabel: "Осталось лайков: {{count}}",
      matchesCardHint: "Смахните вправо — лайк, влево — пропустить",
      matchesNoLikesLeft:
        "С этими фильтрами лайков больше нет. Смотреть можно и дальше.",
      matchesLastLike:
        "Это был ваш последний лайк здесь. Смотреть можно и дальше.",
      matchesFindingMore: "Ищем ещё людей…",
      matchesSeenEveryoneTitle: "Пока это все",
      matchesSeenEveryoneSubtitle: "Новые гости появятся здесь, когда придут.",
      matchesSeeAgain: "Посмотреть ещё раз",
      matchesLikedEveryoneTitle: "Вы лайкнули всех здесь",
      matchesLikedEveryoneSubtitle:
        "Ответный лайк — это матч. Новые гости появятся здесь, когда придут.",
      matchesNoOneMatchesTitle: "Никто здесь не подходит под ваши фильтры",
      matchesNoOneMatchesSubtitle:
        "Расширьте возрастной диапазон или измените, с кем хотите познакомиться.",
      matchesChangeFilters: "Изменить фильтры",
      matchesFilterWho: "С кем хотите познакомиться?",
      matchesFilterAge: "Сколько им лет?",
      matchesFilterAgeRange: "От {{min}} до {{max}}",
      matchesApplyFilters: "Применить фильтры",
    },
  },
};

i18n.use(initReactI18next).init({
  resources,
  // Serbian until the visitor picks another language (the store's
  // settings.language, and on the web the one picked signed out);
  // a string missing from a translation shows in English.
  lng: readSignedOutLanguage() ?? "RS",
  fallbackLng: "EN",
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
