/**
 * Lightweight EN / HI (Hindi) UI switcher persisted in localStorage.
 */
const DICT = {
  en: {
    moderatorDesk: 'Moderator Desk',
    participantEntrance: 'Participant Entrance',
    soundOn: '🔊 Sound on',
    soundOff: '🔇 Sound off',
    heroTitle: 'Small Steps.<br>Big Futures.',
    heroSub: 'Join your mixed State/UT mascot squad for <strong>VSK Arcade Rush</strong> — scan the auditorium QR code or enter your 6-character room PIN below to begin together.',
    joinLiveRoom: 'Join Live Room',
    hostSession: 'Host a Session →',
    joinWithCode: 'Join with Room Code',
    enterRoom: 'Enter Room →',
    joinSquadTitle: 'Join Your Squad',
    joinSquadSub: 'Select your State/UT. We’ll balance you into one of six mixed mascot-led teams across India.',
    searchState: 'Quick-search State / UT…',
    stateLabel: 'State / Union Territory *',
    roleLabel: 'Role',
    nameLabel: 'Display Name / Callsign (optional)',
    enterPlaza: 'Enter Arrival Plaza →',
    helloIndia: 'Hello, India!',
    live: 'Connected',
    stateUtLabel: 'State / Union Territory *',
    r1WinnersTitle: 'Round 1 Winners Announced',
    r1HoldingSub: 'Celebrating Round 1 Winners · Ready for Moderator to Launch Round 2',
    getReady: 'Get Ready!',
    playNow: 'Play Now!',
    waitingStart: 'Waiting for Moderator to launch Arcade Rush…',
    winnersHold: '🏆 Round 1 Winners Announced · Stay tuned for Round 2!',
  },
  hi: {
    moderatorDesk: 'मॉडरेटर डेस्क',
    participantEntrance: 'प्रतिभागी प्रवेश',
    soundOn: '🔊 ध्वनि चालू',
    soundOff: '🔇 ध्वनि बंद',
    heroTitle: 'छोटे कदम.<br>बड़ा भविष्य.',
    heroSub: 'अपनी स्टेट/UT मैस्कॉट टीम के साथ <strong>VSK Arcade Rush</strong> में जुड़ें — ऑडिटोरियम QR स्कैन करें या 6-अक्षरों का रूम पिन डालें।',
    joinLiveRoom: 'लाइव रूम जुड़ें',
    hostSession: 'सत्र होस्ट करें →',
    joinWithCode: 'रूम कोड से जुड़ें',
    enterRoom: 'रूम में जाएं →',
    joinSquadTitle: 'अपनी टीम चुनें',
    joinSquadSub: 'अपना राज्य/UT चुनें — सिस्टम आपको पूरे भारत की 6 मैस्कॉट टीमों में संतुलित करेगा।',
    searchState: 'राज्य / UT खोजें…',
    stateLabel: 'राज्य / केंद्र शासित प्रदेश *',
    roleLabel: 'भूमिका (Role)',
    nameLabel: 'नाम (वैकल्पिक)',
    enterPlaza: 'अराइवल प्लाज़ा में प्रवेश करें →',
    helloIndia: 'नमस्ते, भारत!',
    live: 'जुड़े हुए',
    stateUtLabel: 'राज्य / केंद्र शासित प्रदेश *',
    r1WinnersTitle: 'राउंड 1 विजेता घोषित!',
    r1HoldingSub: 'राउंड 1 विजेताओं का सम्मान · मॉडरेटर जल्द राउंड 2 शुरू करेंगे',
    getReady: 'तैयार हो जाएं!',
    playNow: 'शुरू करें!',
    waitingStart: 'मॉडरेटर के गेम शुरू करने की प्रतीक्षा…',
    winnersHold: '🏆 राउंड 1 विजेता घोषित! मॉडरेटर जल्द राउंड 2 शुरू करेंगे।',
  },
};

export const i18n = {
  lang: localStorage.getItem('vsk-lang') || 'en',
  toggle() {
    this.lang = this.lang === 'en' ? 'hi' : 'en';
    try { localStorage.setItem('vsk-lang', this.lang); } catch { /* ignore */ }
    return this.lang;
  },
  t(key) {
    return DICT[this.lang]?.[key] ?? DICT.en[key] ?? key;
  },
  label() {
    return this.lang === 'en' ? '🌐 हिंदी' : '🌐 EN';
  },
};
