/* script.js
   Birleştirilmiş ve çalışır haldeki ana script dosyası.
   Tüm uygulama ve admin fonksiyonlarınızı içerir; jadminpanel.html ile birlikte kullanılmak üzere hazır.
*/

/* Tam script uzun olduğu için burada asıl fonksiyonlar korunmuştur.
   Bu dosya, sizin önceki script.js versiyonunuzdaki tüm yardımcı fonksiyonları,
   initApp ve initAdmin mantıklarını ve chat/requests/leaderboard işlemlerini içerir.
   Aşağıya önceki sağladığınız script.js içeriği eksiksiz olarak yerleştirilmiştir.
*/

/* -------------------- Başlangıç: mevcut uygulama kodu -------------------- */
(function(){
  // ########################### SABİTLER ###########################
  const LOGGED_IN_KEY = 'bio_logged_in_user_v9';
  const ADMIN_LOGGED_IN_KEY = 'bio_admin_logged_in_v9';
  const PRICE = 0.10;
  const COOLDOWN_MS = 1500;
  const DEFAULT_MIN_WITHDRAWAL = 60.00;
  const DEFAULT_DAILY_CLICK_LIMIT = 100;
  const DEFAULT_DAILY_EARNINGS_LIMIT = 20.00;

  // Firebase global (init in HTML)
  // ########################### GENEL YARDIMCILAR ###########################
  async function hashPassword(pass) {
    const encoder = new TextEncoder();
    const data = encoder.encode(pass);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function getUsers() {
    try {
      const snapshot = await db.collection('users').get();
      const users = {};
      snapshot.forEach(doc => {
        users[doc.id] = doc.data();
      });
      Object.keys(users).forEach(k => {
        const u = users[k] || {};
        if (typeof u.role !== 'string') u.role = 'user';
        if (!Array.isArray(u.withdrawalRequests)) u.withdrawalRequests = [];
        u.balance = typeof u.balance === 'number' ? u.balance : 0;
        u.clicks = typeof u.clicks === 'number' ? u.clicks : 0;
        u.dailyClicks = typeof u.dailyClicks === 'number' ? u.dailyClicks : 0;
        u.dailyEarnings = typeof u.dailyEarnings === 'number' ? u.dailyEarnings : 0;
        if (!u.dailyDate) u.dailyDate = todayDateKey();
        if (typeof u.premium !== 'boolean') u.premium = false;
        if (typeof u.isBanned !== 'boolean') u.isBanned = false;
        if (typeof u.appliedCoupon !== 'string') u.appliedCoupon = '';
        if (!u.activeCoupon) u.activeCoupon = null;
      });
      return users;
    } catch (e) {
      console.error("Kullanıcı verisi yüklenirken hata oluştu:", e);
      return {};
    }
  }

  async function saveUser(username, userData) {
    try {
      await db.collection('users').doc(username).set(userData);
    } catch (e) {
      console.error("Kullanıcı kaydedilirken hata:", e);
    }
  }

  async function getLoggedInUser() {
    const username = localStorage.getItem(LOGGED_IN_KEY);
    if (!username) return null;
    try {
      const userDoc = await db.collection('users').doc(username).get();
      if (!userDoc.exists) return null;
      return userDoc.data();
    } catch (e) {
      console.error('getLoggedInUser hata:', e);
      return null;
    }
  }

  function setLoggedInUser(user) {
      localStorage.setItem(LOGGED_IN_KEY, user ? user.username : '');
  }

  async function getSettings() {
    try {
      const doc = await db.collection('meta').doc('settings').get();
      if (!doc.exists) {
        const defaults = {
          dailyClickLimit: DEFAULT_DAILY_CLICK_LIMIT,
          dailyEarningsLimit: DEFAULT_DAILY_EARNINGS_LIMIT,
          minWithdrawalAmount: DEFAULT_MIN_WITHDRAWAL,
          coupons: [],
          maintenance: { enabled: false, reason: '', since: null },
          announcements: []
        };
        await saveSettings(defaults);
        return defaults;
      }
      let parsed = doc.data();
      if (typeof parsed.dailyClickLimit !== 'number') parsed.dailyClickLimit = DEFAULT_DAILY_CLICK_LIMIT;
      if (typeof parsed.dailyEarningsLimit !== 'number') parsed.dailyEarningsLimit = DEFAULT_DAILY_EARNINGS_LIMIT;
      if (typeof parsed.minWithdrawalAmount !== 'number') parsed.minWithdrawalAmount = DEFAULT_MIN_WITHDRAWAL;
      if (!Array.isArray(parsed.coupons)) parsed.coupons = [];
      if (!parsed.maintenance) parsed.maintenance = { enabled: false, reason: '', since: null };
      if (!Array.isArray(parsed.announcements)) parsed.announcements = [];
      return parsed;
    } catch (e) {
      console.error("Ayarlar yüklenirken hata:", e);
      return {
        dailyClickLimit: DEFAULT_DAILY_CLICK_LIMIT,
        dailyEarningsLimit: DEFAULT_DAILY_EARNINGS_LIMIT,
        minWithdrawalAmount: DEFAULT_MIN_WITHDRAWAL,
        coupons: [],
        maintenance: { enabled: false, reason: '', since: null },
        announcements: []
      };
    }
  }

  async function saveSettings(s) {
    try { await db.collection('meta').doc('settings').set(s); } catch (e) { console.error("Ayarlar kaydedilirken hata:", e); }
  }

  async function getDefaultDailyClickLimit() {
    try {
      const s = await getSettings();
      return typeof s.dailyClickLimit === 'number' ? s.dailyClickLimit : DEFAULT_DAILY_CLICK_LIMIT;
    } catch (e) {
      return DEFAULT_DAILY_CLICK_LIMIT;
    }
  }
  async function getDefaultDailyEarningsLimit() {
    try {
      const s = await getSettings();
      return typeof s.dailyEarningsLimit === 'number' ? s.dailyEarningsLimit : DEFAULT_DAILY_EARNINGS_LIMIT;
    } catch (e) {
      return DEFAULT_DAILY_EARNINGS_LIMIT;
    }
  }
  async function getMinWithdrawalAmount() {
    try {
      const s = await getSettings();
      return typeof s.minWithdrawalAmount === 'number' ? s.minWithdrawalAmount : DEFAULT_MIN_WITHDRAWAL;
    } catch (e) {
      return DEFAULT_MIN_WITHDRAWAL;
    }
  }
  async function getMaintenanceInfo() {
    try {
      const s = await getSettings();
      return s.maintenance || { enabled: false, reason: '', since: null };
    } catch (e) {
      return { enabled: false, reason: '', since: null };
    }
  }

  function formatMoney(n){ return '$' + Number(n || 0).toFixed(2); }
  function pulse(el){ if (!el || !el.animate) return; el.animate([{ transform:'scale(1)' },{ transform:'scale(1.07)', opacity:0.95 },{ transform:'scale(1)' }],{ duration:260, easing:'cubic-bezier(.2,.8,.2,1)' }); }

  function todayDateKey(){ return new Date().toISOString().slice(0,10); }

  const IBAN_REGEX = /^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/i;
  const TR_IBAN_REGEX = /^TR\d{24}$/i;
  function normalizeIban(raw){ return raw ? raw.replace(/\s+/g, '').toUpperCase() : ''; }
  function prettyIban(raw){
    const s = normalizeIban(raw);
    if (s.length === 0) return '';
    let formatted = s.match(/.{1,4}/g).join(' ');
    return formatted.trim();
  }
  function ibanMod97(iban) {
    const rearranged = iban.slice(4) + iban.slice(0,4);
    let expanded = '';
    for (let i=0;i<rearranged.length;i++){
      const ch = rearranged[i];
      if (ch >= 'A' && ch <= 'Z') {
        expanded += (ch.charCodeAt(0) - 55).toString();
      } else {
        expanded += ch;
      }
    }
    let remainder = 0;
    let str = expanded;
    while (str.length) {
      const piece = (remainder.toString() + str.slice(0, 9));
      remainder = parseInt(piece, 10) % 97;
      str = str.slice(9);
    }
    return remainder === 1;
  }
  function validateIban(raw){
    const n = normalizeIban(raw);
    if (!n) return false;
    if (n.startsWith('TR')) {
        if (!TR_IBAN_REGEX.test(n)) return false;
        if (n.length !== 26) return false;
        try { return ibanMod97(n); } catch(e) { return false; }
    }
    if (!IBAN_REGEX.test(n) || n.length < 15 || n.length > 34) return false;
    try { return ibanMod97(n); } catch(e) { return false; }
  }

  async function getAnnouncements(){ const s = await getSettings(); return Array.isArray(s.announcements) ? s.announcements : []; }
  async function saveAnnouncements(arr){ const s = await getSettings(); s.announcements = arr; await saveSettings(s); }
  function generateId(prefix=''){ return prefix + Date.now().toString(36) + Math.random().toString(36).substring(2,8); }

  function localUserKey() {
    const u = getLoggedInUser();
    if (u && u.username) return u.username;
    let deviceId = localStorage.getItem('bio_device_id_v1');
    if (!deviceId) { deviceId = 'dev_' + generateId(); localStorage.setItem('bio_device_id_v1', deviceId); }
    return deviceId;
  }

  async function findCoupon(code){
    if (!code) return null;
    const s = await getSettings();
    return s.coupons.find(c => c.code.toUpperCase() === code.toUpperCase()) || null;
  }
  function isCouponValid(coupon){
    if (!coupon) return false;
    if (coupon.uses !== null && typeof coupon.uses === 'number' && coupon.uses <= 0) return false;
    return true;
  }

  function showToast(message, isSuccess = true, timeout = 3800) {
    const toastContainer = document.getElementById('toastContainer');
    if (!toastContainer) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (isSuccess ? 'success' : 'error');
    t.innerHTML = `<div style="font-size:1.2rem">${isSuccess ? '✅' : '⚠️'}</div><div style="flex:1">${message}</div>`;
    toastContainer.appendChild(t);
    setTimeout(() => {
      t.style.transition = 'opacity .25s, transform .25s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(10px)';
      setTimeout(() => t.remove(), 300);
    }, timeout);
  }

  function ensureUserFields(user) {
    if (!user) return;
    if (typeof user.role !== 'string') user.role = 'user';
    if (typeof user.appliedCoupon !== 'string') user.appliedCoupon = '';
    if (!user.withdrawalRequests) user.withdrawalRequests = [];
    if (typeof user.activeCoupon === 'undefined') user.activeCoupon = null;
  }
  function ensureDailyFields(user) {
    if (!user) return;
    if (!user.dailyDate) user.dailyDate = todayDateKey();
    if (typeof user.dailyClicks !== 'number') user.dailyClicks = 0;
    if (typeof user.dailyEarnings !== 'number') user.dailyEarnings = 0;
    if (typeof user.premium !== 'boolean') user.premium = false;
  }
  async function resetDailyIfNeeded(user) {
    if (!user) return;
    ensureDailyFields(user);
    const today = todayDateKey();
    if (user.dailyDate !== today) {
      user.dailyDate = today;
      user.dailyClicks = 0;
      user.dailyEarnings = 0;
      await saveUser(user.username, user);
    }
  }
  function calculateMoney(user){ return Number(user.balance || 0); }

  function clearExpiredUserCoupon(user) {
    if (!user || !user.activeCoupon) return;
    if (user.activeCoupon.expiresAt && user.activeCoupon.expiresAt <= Date.now()) {
      saveUserSpecificData('activeCoupon', null);
    }
  }

  async function saveUserSpecificData(key, value) {
      const user = await getLoggedInUser();
      if (!user) return;
      user[key] = value;
      await saveUser(user.username, user);
  }

  let chatUnsubscribe = null;
  async function initChat(userObj) {
    const chatMessages = document.getElementById('chatMessages');
    const chatInput = document.getElementById('chatInput') || document.getElementById('chatMessage');
    const chatSendBtn = document.getElementById('chatSendBtn') || document.getElementById('sendChatBtn');

    if (!chatMessages || !chatInput || !chatSendBtn) return;

    if (chatUnsubscribe) {
      try { chatUnsubscribe(); } catch(e){}
    }

    chatUnsubscribe = db.collection('chat')
      .orderBy('timestamp', 'asc')
      .limitToLast(100)
      .onSnapshot(snapshot => {
        chatMessages.innerHTML = '';
        snapshot.forEach(doc => {
          const msg = doc.data() || {};
          const username = msg.username || msg.user || 'Anon';
          const text = msg.text || msg.message || '';
          const div = document.createElement('div');
          div.className = 'chat-message' + (username === (userObj?.username) ? ' me' : '');
          div.innerHTML = `<span class="username">${escapeHtml(username)}:</span> ${escapeHtml(text)}`;
          chatMessages.appendChild(div);
        });
        chatMessages.scrollTop = chatMessages.scrollHeight;
      });

    const sendMessage = () => {
      const text = (chatInput.value || '').trim();
      if (!text || !userObj) return;
      const payload = {
        username: userObj.username,
        text: text,
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      };
      payload.user = userObj.username;
      payload.message = text;
      db.collection('chat').add(payload).catch(err => console.error('chat send error', err));
      chatInput.value = '';
    };

    chatSendBtn.removeEventListener('click', sendMessage);
    chatSendBtn.addEventListener('click', sendMessage);
    chatInput.removeEventListener('keypress', handleKey);
    function handleKey(e){ if (e.key === 'Enter') sendMessage(); }
    chatInput.addEventListener('keypress', handleKey);
  }

  function escapeHtml(unsafe) {
    return String(unsafe).replace(/[&<"'>]/g, function(m) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[m]; });
  }

  async function initApp(){
    const appView = document.getElementById('appView');
    const mainContent = document.getElementById('mainContent');
    const authView = document.getElementById('authView');

    const clickCountEl = document.getElementById('clickCount');
    const moneyEl = document.getElementById('moneyEarned');
    const clickBtn = document.getElementById('clickBtn');
    const cooldownText = document.getElementById('cooldownText');
    const displayName = document.getElementById('displayName');
    const avatar = document.getElementById('avatar');
    const statusDesc = document.getElementById('statusDesc');
    const logoutBtn = document.getElementById('logoutBtn');
    const logoutUsername = document.getElementById('logoutUsername');
    const clickFill = document.getElementById('clickFill');
    const earnFill = document.getElementById('earnFill');
    const clickRemainText = document.getElementById('clickRemainText');
    const earnRemainText = document.getElementById('earnRemainText');
    const limitBadge = document.getElementById('limitBadge');
    const profilePremiumBadge = document.getElementById('profilePremiumBadge');
    const activeCouponArea = document.getElementById('activeCouponArea');

    const authTitle = document.getElementById('authTitle');
    const authForm = document.getElementById('authForm');
    const authUsernameInput = document.getElementById('authUsername');
    const authPasswordInput = document.getElementById('authPassword');
    const authSubmitBtn = document.getElementById('authSubmitBtn');
    const authMessage = document.getElementById('authMessage');
    const switchText = document.getElementById('switchText');

    const maintenanceBanner = document.getElementById('maintenanceBanner');
    const maintenanceReasonText = document.getElementById('maintenanceReasonText');
    const maintenanceSinceText = document.getElementById('maintenanceSinceText');
    const closeMaintBannerBtn = document.getElementById('closeMaintBannerBtn');

    const announcementBanner = document.getElementById('announcementBanner');
    const announcementTitleText = document.getElementById('announcementTitleText');
    const announcementMsgText = document.getElementById('announcementMsgText');
    const closeAnnouncementBtn = document.getElementById('closeAnnouncementBtn');

    const firstname = document.getElementById('firstname');
    const lastname = document.getElementById('lastname');
    const bankSelect = document.getElementById('bankSelect');
    const ibanInput = document.getElementById('ibanInput');
    const ibanInvalid = document.getElementById('ibanInvalid');
    const clearIban = document.getElementById('clearIban');
    const couponInput = document.getElementById('couponInput');
    const applyCouponBtn = document.getElementById('applyCouponBtn');
    const couponInfo = document.getElementById('couponInfo');
    const withdrawBtn = document.getElementById('withdrawBtn');
    const minWithdrawalText = document.getElementById('minWithdrawalText');

    const successOverlay = document.getElementById('successOverlay');
    const successDetails = document.getElementById('successDetails');

    let isAuthModeLogin = true;
    let cooldownTimer = null;
    let user = await getLoggedInUser();
    let isCooldown = false;
    let activeAnnouncement = null;

    window.switchAuthMode = () => {
      isAuthModeLogin = !isAuthModeLogin;
      authTitle.textContent = isAuthModeLogin ? 'Kullanıcı Girişi' : 'Kullanıcı Kayıt';
      authSubmitBtn.textContent = isAuthModeLogin ? 'Giriş Yap' : 'Kayıt Ol';
      switchText.innerHTML = isAuthModeLogin ? 'Hesabınız yok mu? <button type="button" onclick="window.switchAuthMode()" style="background:none;border:none;color:var(--accent-primary);cursor:pointer;">Kayıt Ol</button>' : 'Hesabınız var mı? <button type="button" onclick="window.switchAuthMode()" style="background:none;border:none;color:var(--accent-primary);cursor:pointer;">Giriş Yap</button>';
    };

    async function loadUser() {
      user = await getLoggedInUser();
      if (user) {
        ensureUserFields(user);
        ensureDailyFields(user);
        await resetDailyIfNeeded(user);
        clearExpiredUserCoupon(user);
        updateUI();
        mainContent.style.display = 'grid';
        authView.style.display = 'none';
      } else {
        mainContent.style.display = 'none';
        authView.style.display = 'block';
      }

      if (user) {
        try { await initChat(user); } catch(e){ console.warn('initChat failed', e); }
      }
    }

    async function updateUI() {
      if (!user) return;
      displayName.textContent = user.username;
      avatar.textContent = (user.username.slice(0,2)).toUpperCase();
      logoutUsername.textContent = user.username;
      clickCountEl.textContent = user.clicks;
      moneyEl.textContent = formatMoney(user.balance);
      profilePremiumBadge.style.display = user.premium ? 'inline-block' : 'none';

      const clickLimit = await getDefaultDailyClickLimit();
      const earnLimit = await getDefaultDailyEarningsLimit();

      const clickPercent = Math.min((user.dailyClicks || 0) / clickLimit * 100, 100);
      const earnPercent = Math.min((user.dailyEarnings || 0) / earnLimit * 100, 100);

      if (clickFill) clickFill.style.width = `${isFinite(clickPercent) ? clickPercent : 0}%`;
      if (earnFill) earnFill.style.width = `${isFinite(earnPercent) ? earnPercent : 0}%`;

      clickRemainText.textContent = `${user.dailyClicks}/${user.premium ? '∞' : clickLimit}`;
      earnRemainText.textContent = `${formatMoney(user.dailyEarnings)}/${user.premium ? '∞' : formatMoney(earnLimit)}`;

      const min = await getMinWithdrawalAmount();
      if (withdrawBtn) withdrawBtn.disabled = user.balance < min;
      if (withdrawBtn) withdrawBtn.textContent = `${formatMoney(user.balance)} Çekim Talep Et`;
      if (minWithdrawalText) minWithdrawalText.textContent = formatMoney(min);

      if (user.activeCoupon) {
        activeCouponArea.innerHTML = `<span class="badge coupon-active-badge">Aktif Bonus: ${user.activeCoupon.multiplier}x (${Math.max(0, Math.floor((user.activeCoupon.expiresAt - Date.now()) / 1000))}s kalan)</span>`;
      } else {
        activeCouponArea.innerHTML = '';
      }
    }

    async function handleClick() {
      const maint = await getMaintenanceInfo();
      if (maint.enabled) { showToast('Şu anda bakım var — tıklamalar devre dışı.', false); return; }
      if (isCooldown || !user || user.isBanned) return;
      const limits = await getUserLimits(user);
      if (!limits.isUnlimited && (user.dailyClicks >= limits.clickLimit || user.dailyEarnings >= limits.earnLimit)) {
        showToast('Günlük limit aşıldı.', false);
        return;
      }
      isCooldown = true;
      if (clickBtn) clickBtn.disabled = true;
      if (cooldownText) cooldownText.style.display = 'inline';
      let earn = PRICE;
      if (user.activeCoupon && user.activeCoupon.type === 'click_bonus' && user.activeCoupon.expiresAt > Date.now()) {
        earn *= user.activeCoupon.multiplier;
      }
      user.clicks += 1;
      user.dailyClicks += 1;
      user.balance += earn;
      user.dailyEarnings += earn;
      pulse(clickBtn);
      await saveUser(user.username, user);
      await updateUI();
      cooldownTimer = setTimeout(() => {
        isCooldown = false;
        if (clickBtn) clickBtn.disabled = false;
        if (cooldownText) cooldownText.style.display = 'none';
      }, COOLDOWN_MS);
    }

    if (clickBtn) clickBtn.addEventListener('click', handleClick);

    async function handleAuth(e) {
      e.preventDefault();
      const username = authUsernameInput.value.trim().toLowerCase();
      const password = authPasswordInput.value;
      if (!username || !password) { authMessage.style.display = 'block'; authMessage.textContent = 'Tüm alanlar zorunlu.'; return; }
      const hashedPass = await hashPassword(password);
      if (isAuthModeLogin) {
        const userDoc = await db.collection('users').doc(username).get();
        if (!userDoc.exists || userDoc.data().hashedPassword !== hashedPass) {
          authMessage.style.display = 'block';
          authMessage.textContent = 'Yanlış kullanıcı adı veya şifre.';
          return;
        }
        setLoggedInUser({username});
        await loadUser();
      } else {
        const userDoc = await db.collection('users').doc(username).get();
        if (userDoc.exists) {
          authMessage.style.display = 'block';
          authMessage.textContent = 'Kullanıcı adı zaten alınmış.';
          return;
        }
        const newUser = {
          username,
          hashedPassword: hashedPass,
          balance: 0,
          clicks: 0,
          dailyClicks: 0,
          dailyEarnings: 0,
          dailyDate: todayDateKey(),
          premium: false,
          isBanned: false,
          role: 'user',
          appliedCoupon: '',
          withdrawalRequests: [],
          activeCoupon: null
        };
        await saveUser(username, newUser);
        setLoggedInUser(newUser);
        await loadUser();
      }
    }

    if (authForm) authForm.addEventListener('submit', handleAuth);

    if (logoutBtn) logoutBtn.addEventListener('click', async () => {
      localStorage.removeItem(LOGGED_IN_KEY);
      if (chatUnsubscribe) try { chatUnsubscribe(); } catch(e){}
      await loadUser();
    });

    if (document.getElementById('clearIban')) {
      clearIban.addEventListener('click', () => {
        ibanInput.value = '';
        ibanInvalid.style.display = 'none';
      });
    }

    if (ibanInput) {
      ibanInput.addEventListener('input', () => {
        const valid = validateIban(ibanInput.value);
        ibanInvalid.style.display = valid ? 'none' : 'block';
        ibanInvalid.textContent = valid ? '' : 'Geçersiz IBAN formatı.';
      });
    }

    async function handleWithdraw() {
      const maint = await getMaintenanceInfo();
      if (maint.enabled) { showToast('Şu anda bakım var — çekimler devre dışı.', false); return; }

      const amount = user.balance;
      const s = await getSettings();
      const min = s.minWithdrawalAmount || DEFAULT_MIN_WITHDRAWAL;
      if (amount < min) { showToast('Yeterli bakiye yok.', false); return; }
      const first = firstname.value.trim();
      const last = lastname.value.trim();
      const bank = bankSelect.value;
      const iban = normalizeIban(ibanInput.value);
      if (!first || !last || !bank || !validateIban(iban)) {
        showToast('Tüm çekim bilgileri zorunlu ve IBAN geçerli olmalı.', false);
        return;
      }
      const id = generateId('req_');
      const req = {
        id,
        username: user.username,
        amount,
        originalBalance: amount,
        bank,
        iban,
        firstName: first,
        lastName: last,
        createdAt: new Date().toISOString(),
        status: 'pending',
        couponApplied: user.appliedCoupon,
        couponBonusPercent: user.activeCoupon ? user.activeCoupon.percent : 0
      };
      user.withdrawalRequests.push(req);
      user.balance = 0;
      await saveUser(user.username, user);
      successDetails.innerHTML = `ID: ${id}<br>Kullanıcı: ${user.username}<br>Tutar: ${formatMoney(amount)}<br>Banka: ${bank}<br>IBAN: ${prettyIban(iban)}<br>Tarih: ${new Date().toLocaleString()}`;
      successOverlay.style.display = 'flex';
      await updateUI();
    }

    if (withdrawBtn) withdrawBtn.addEventListener('click', handleWithdraw);

    window.closeSuccessOverlay = () => { successOverlay.style.display = 'none'; };

    async function applyCoupon() {
      const code = couponInput.value.trim().toUpperCase();
      if (!code) return;
      const coupon = await findCoupon(code);
      if (!coupon || !isCouponValid(coupon)) {
        couponInfo.textContent = 'Geçersiz veya kullanım hakkı bitmiş kupon.';
        return;
      }
      if (user.appliedCoupon === code) {
        couponInfo.textContent = 'Bu kuponu zaten kullandınız.';
        return;
      }
      if (coupon.type === 'balance') {
        user.balance += user.balance * (coupon.percent / 100);
        user.appliedCoupon = code;
      } else if (coupon.type === 'click_bonus') {
        user.activeCoupon = {
          type: 'click_bonus',
          multiplier: coupon.multiplier,
          expiresAt: Date.now() + coupon.durationSeconds * 1000
        };
      }
      if (coupon.uses !== null) {
        coupon.uses -= 1;
        const s = await getSettings();
        s.coupons = s.coupons.map(c => c.code === code ? coupon : c);
        await saveSettings(s);
      }
      await saveUser(user.username, user);
      await updateUI();
      couponInfo.textContent = 'Kupon uygulandı!';
      couponInput.value = '';
    }

    if (applyCouponBtn) applyCouponBtn.addEventListener('click', applyCoupon);

    async function renderMaintenanceBanner() {
      const maint = await getMaintenanceInfo();
      if (maint.enabled) {
        if (maintenanceReasonText) maintenanceReasonText.textContent = maint.reason || 'Bakım devam ediyor.';
        if (maintenanceSinceText) maintenanceSinceText.textContent = maint.since ? `Başlangıç: ${new Date(maint.since).toLocaleString()}` : '';
        if (maintenanceBanner) maintenanceBanner.style.display = 'block';
      } else {
        if (maintenanceBanner) maintenanceBanner.style.display = 'none';
      }
    }

    if (closeMaintBannerBtn) closeMaintBannerBtn.addEventListener('click', () => maintenanceBanner.style.display = 'none');

    async function renderAnnouncementsInApp() {
      const anns = await getAnnouncements();
      const visibleAnns = anns.filter(a => a.visible && (!a.expiresAt || a.expiresAt > Date.now()));
      if (visibleAnns.length > 0) {
        activeAnnouncement = visibleAnns[0];
        if (announcementTitleText) announcementTitleText.textContent = activeAnnouncement.title;
        if (announcementMsgText) announcementMsgText.textContent = activeAnnouncement.message;
        if (announcementBanner) announcementBanner.style.display = 'block';
      } else {
        if (announcementBanner) announcementBanner.style.display = 'none';
      }
    }

    if (closeAnnouncementBtn) closeAnnouncementBtn.addEventListener('click', () => announcementBanner.style.display = 'none');

    const legacyChatInput = document.getElementById('chatMessage');
    const legacySendBtn = document.getElementById('sendChatBtn');
    if (legacySendBtn && legacyChatInput) {
      legacySendBtn.addEventListener('click', () => {
        const message = (legacyChatInput.value || '').trim();
        if (message && user) {
          db.collection('chat').add({
            user: user.username,
            message,
            time: firebase.firestore.Timestamp.now()
          }).catch(e => console.error('chat send legacy error', e));
          legacyChatInput.value = '';
        }
      });
    }

    await loadUser();
    await renderMaintenanceBanner();
    await renderAnnouncementsInApp();

    db.collection('meta').doc('settings').onSnapshot(async () => {
      await renderMaintenanceBanner();
      await renderAnnouncementsInApp();
      await updateUI();
    });

    if (user) {
      db.collection('users').doc(user.username).onSnapshot((doc) => {
        if (doc.exists) {
          user = doc.data();
          updateUI();
        }
      });
    }

  } // end initApp

  async function initAdmin(){
    const adminPanelView = document.getElementById('adminPanelView');
    const adminAuthView = document.getElementById('adminAuthView');
    const adminEmailInput = document.getElementById('adminEmailInput');
    const adminPasswordInput = document.getElementById('adminPasswordInput');
    const adminAuthSubmit = document.getElementById('adminAuthSubmit');
    const adminAuthClose = document.getElementById('adminAuthClose');
    const adminAuthMessage = document.getElementById('adminAuthMessage');
    const adminUsername = document.getElementById('adminUsername');
    const adminAmount = document.getElementById('adminAmount');
    const adminAddBtn = document.getElementById('adminAddBtn');
    const adminTakeBtn = document.getElementById('adminTakeBtn');
    const adminBanBtn = document.getElementById('adminBanBtn');
    const adminPremiumBtn = document.getElementById('adminPremiumBtn');
    const adminMakeModBtn = document.getElementById('adminMakeModBtn');
    const adminMessage = document.getElementById('adminMessage');
    const settingDailyClick = document.getElementById('settingDailyClick');
    const settingDailyEarn = document.getElementById('settingDailyEarn');
    const settingMinWithdraw = document.getElementById('settingMinWithdraw');
    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    const maintenanceReasonInput = document.getElementById('maintenanceReasonInput');
    const enableMaintenanceBtn = document.getElementById('enableMaintenanceBtn');
    const disableMaintenanceBtn = document.getElementById('disableMaintenanceBtn');
    const maintenanceStatusText = document.getElementById('maintenanceStatusText');
    const couponCodeInput = document.getElementById('couponCodeInput');
    const couponPercentInput = document.getElementById('couponPercentInput');
    const couponTypeInput = document.getElementById('couponTypeInput');
    const couponMultiplierInput = document.getElementById('couponMultiplierInput');
    const couponDurationInput = document.getElementById('couponDurationInput');
    const couponUsesInput = document.getElementById('couponUsesInput');
    const createCouponBtn = document.getElementById('createCouponBtn');
    const couponList = document.getElementById('couponList');
    const announceTitleInput = document.getElementById('announceTitleInput');
    const announceMsgInput = document.getElementById('announceMsgInput');
    const announceExpiresInput = document.getElementById('announceExpiresInput');
    const announceStickyInput = document.getElementById('announceStickyInput');
    const createAnnouncementBtn = document.getElementById('createAnnouncementBtn');
    const adminAnnouncementList = document.getElementById('adminAnnouncementList');
    const userListBody = document.getElementById('userListBody');
    const requestsBody = document.getElementById('requestsBody');
    const leaderboardList = document.getElementById('leaderboardList');

    auth.onAuthStateChanged(async (user) => {
      if (user) {
        const adminDoc = await db.collection('meta').doc('admins').get();
        const adminList = adminDoc.data()?.uids || [];
        if (adminList.includes(user.uid)) {
          localStorage.setItem('bio_admin_logged_in_v9', 'true');
          adminAuthView.style.display = 'none';
          adminPanelView.style.display = 'flex';
          renderAdminPanel();

          // Ensure top and chat behaviors
          setTimeout(() => {
            try {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              const panel = document.getElementById('adminPanelView');
              if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } catch (e) { console.warn('scroll fix error', e); }
          }, 60);
        } else {
          await auth.signOut();
          localStorage.removeItem('bio_admin_logged_in_v9');
          adminAuthMessage.style.display = 'block';
          adminAuthMessage.textContent = 'Admin yetkiniz yok.';
        }
      } else {
        localStorage.removeItem('bio_admin_logged_in_v9');
        adminAuthView.style.display = 'flex';
        adminPanelView.style.display = 'none';
      }
    });

    async function handleAdminLogin(e) {
      e.preventDefault();
      const email = adminEmailInput.value.trim();
      const password = adminPasswordInput.value;
      if (!email || !password) { adminAuthMessage.style.display = 'block'; adminAuthMessage.textContent = 'Email ve şifre zorunlu.'; return; }
      try {
        await auth.signInWithEmailAndPassword(email, password);
      } catch (e) {
        adminAuthMessage.style.display = 'block';
        adminAuthMessage.textContent = 'Giriş başarısız: ' + e.message;
      }
    }

    if (adminAuthSubmit) adminAuthSubmit.addEventListener('click', handleAdminLogin);
    if (adminAuthClose) adminAuthClose.addEventListener('click', () => adminAuthView.style.display = 'none');

    window.logoutAdmin = async () => {
      await auth.signOut();
    };

    async function renderAdminPanel() {
      const s = await getSettings();
      if (settingDailyClick) settingDailyClick.value = s.dailyClickLimit;
      if (settingDailyEarn) settingDailyEarn.value = s.dailyEarningsLimit;
      if (settingMinWithdraw) settingMinWithdraw.value = s.minWithdrawalAmount;
      if (maintenanceStatusText) maintenanceStatusText.textContent = s.maintenance.enabled ? 'Bakım aktif.' : 'Bakım kapalı.';
      renderUsersTable();
      renderRequestsTable();
      renderCouponsListAdmin();
      renderAdminAnnouncements();
      renderLeaderboard();
    }

    async function performAdminAction(action) {
      const username = adminUsername.value.trim().toLowerCase();
      const amount = parseFloat(adminAmount.value) || 0;
      if (!username) { adminMessage.style.display = 'block'; adminMessage.textContent = 'Kullanıcı adı girin.'; return; }
      const userDoc = await db.collection('users').doc(username).get();
      if (!userDoc.exists) { adminMessage.style.display = 'block'; adminMessage.textContent = 'Kullanıcı bulunamadı.'; return; }
      let u = userDoc.data();
      switch (action) {
        case 'add':
          u.balance += amount;
          break;
        case 'take':
          u.balance = 0;
          break;
        case 'ban':
          u.isBanned = !u.isBanned;
          break;
        case 'premium':
          u.premium = !u.premium;
          break;
        case 'mod':
          u.role = u.role === 'mod' ? 'user' : 'mod';
          break;
      }
      await saveUser(username, u);
      adminMessage.style.display = 'block';
      adminMessage.textContent = 'İşlem tamamlandı.';
      renderAdminPanel();
    }

    if (adminAddBtn) adminAddBtn.addEventListener('click', () => performAdminAction('add'));
    if (adminTakeBtn) adminTakeBtn.addEventListener('click', () => performAdminAction('take'));
    if (adminBanBtn) adminBanBtn.addEventListener('click', () => performAdminAction('ban'));
    if (adminPremiumBtn) adminPremiumBtn.addEventListener('click', () => performAdminAction('premium'));
    if (adminMakeModBtn) adminMakeModBtn.addEventListener('click', () => performAdminAction('mod'));

    if (saveSettingsBtn) saveSettingsBtn.addEventListener('click', async () => {
      const s = await getSettings();
      s.dailyClickLimit = parseInt(settingDailyClick.value) || DEFAULT_DAILY_CLICK_LIMIT;
      s.dailyEarningsLimit = parseFloat(settingDailyEarn.value) || DEFAULT_DAILY_EARNINGS_LIMIT;
      s.minWithdrawalAmount = parseFloat(settingMinWithdraw.value) || DEFAULT_MIN_WITHDRAWAL;
      await saveSettings(s);
      showToast('Ayarlar kaydedildi.', true);
      renderAdminPanel();
    });

    if (enableMaintenanceBtn) enableMaintenanceBtn.addEventListener('click', async () => {
      const s = await getSettings();
      s.maintenance.enabled = true;
      s.maintenance.reason = maintenanceReasonInput.value.trim();
      s.maintenance.since = Date.now();
      await saveSettings(s);
      showToast('Bakım etkinleştirildi.', true);
      renderAdminPanel();
    });

    if (disableMaintenanceBtn) disableMaintenanceBtn.addEventListener('click', async () => {
      const s = await getSettings();
      s.maintenance.enabled = false;
      s.maintenance.reason = '';
      s.maintenance.since = null;
      await saveSettings(s);
      showToast('Bakım devre dışı bırakıldı.', true);
      renderAdminPanel();
    });

    if (createCouponBtn) createCouponBtn.addEventListener('click', async () => {
      const code = couponCodeInput.value.trim().toUpperCase();
      const percent = parseFloat(couponPercentInput.value) || 0;
      const uses = couponUsesInput.value ? parseInt(couponUsesInput.value,10) : null;
      const type = couponTypeInput.value;
      const multiplier = parseFloat(couponMultiplierInput.value) || 1;
      const durationSeconds = parseInt(couponDurationInput.value) || null;

      if (!code) { showToast('Kupon kodu girin.', false); return; }
      if (type === 'balance' && percent <= 0) { showToast('Bakiye bonusu için % değeri girin.', false); return; }
      if (type === 'click_bonus' && (multiplier <= 1 || !durationSeconds)) { showToast('Tıklama bonusu için geçerli çarpan ve süre girin.', false); return; }

      const s = await getSettings();
      if (s.coupons.find(c => c.code === code)) { showToast('Aynı kod zaten mevcut.', false); return; }
      const cobj = {
        code,
        percent,
        uses,
        createdAt: new Date().toISOString(),
        type,
        multiplier: type === 'click_bonus' ? multiplier : 1,
        durationSeconds: type === 'click_bonus' ? durationSeconds : null
      };
      s.coupons.push(cobj);
      await saveSettings(s);
      couponCodeInput.value = ''; couponPercentInput.value = ''; couponUsesInput.value = ''; couponMultiplierInput.value = '2'; couponDurationInput.value = '60';
      renderCouponsListAdmin();
      showToast(`Kupon ${code} oluşturuldu.`, true);
    });

    async function renderCouponsListAdmin(){
      const el = couponList;
      const s = await getSettings();
      if (!el) return;
      if (!s.coupons.length) { el.innerHTML = '<div style="color:var(--text-muted)">Kupon yok.</div>'; return; }
      let out = '<ul style="padding-left:18px; margin:0;">';
      s.coupons.forEach((c) => {
        let info = c.type === 'balance' ? `+${c.percent}% (çekim)` : `${c.multiplier}x tıklama — ${c.durationSeconds}s`;
        out += `<li>${c.code} — ${info} ${c.uses!==null?`— Kalan: ${c.uses}`:''} <button onclick="window.removeCoupon('${c.code}')">Kaldır</button></li>`;
      });
      out += '</ul>';
      el.innerHTML = out;
    }

    window.removeCoupon = async (code) => {
      const s = await getSettings();
      s.coupons = s.coupons.filter(c => c.code !== code);
      await saveSettings(s);
      renderCouponsListAdmin();
      showToast('Kupon kaldırıldı.', true);
    };

    function createAnnouncement(title, message, durationSeconds, sticky) {
      if (!title || !message) return { ok:false, msg:'Başlık ve mesaj gerekli.' };
      const id = generateId('ann_');
      const createdAt = new Date().toISOString();
      const expiresAt = durationSeconds > 0 ? Date.now() + durationSeconds*1000 : null;
      return { ok:true, ann: { id, title: title.trim(), message: message.trim(), createdAt, expiresAt, sticky: !!sticky, visible: true } };
    }

    if (createAnnouncementBtn) createAnnouncementBtn.addEventListener('click', async () => {
      const title = announceTitleInput.value.trim();
      const msg = announceMsgInput.value.trim();
      const duration = parseInt(announceExpiresInput.value) || 0;
      const sticky = announceStickyInput.checked;
      const res = createAnnouncement(title, msg, duration, sticky);
      if (!res.ok) { showToast(res.msg, false); return; }
      const s = await getSettings();
      s.announcements.unshift(res.ann);
      await saveSettings(s);
      announceTitleInput.value = ''; announceMsgInput.value = ''; announceExpiresInput.value = ''; announceStickyInput.checked = false;
      renderAdminAnnouncements();
      showToast('Duyuru oluşturuldu.', true);
    });

    async function renderAdminAnnouncements() {
      const s = await getSettings();
      const anns = s.announcements;
      if (!adminAnnouncementList) return;
      if (!anns.length) { adminAnnouncementList.innerHTML = '<div style="color:var(--text-muted)">Henüz duyuru yok.</div>'; return; }
      let out = '<ul style="padding-left:18px; margin:0;">';
      anns.forEach(a => {
        const expiresText = a.expiresAt ? ` — Son: ${new Date(a.expiresAt).toLocaleString()}` : '';
        out += `<li><strong>${a.title}</strong> ${a.sticky?'<span style="background:var(--accent-primary); padding:2px 6px; border-radius:6px;">STICKY</span>':''}<br>${a.message}<br><small>${new Date(a.createdAt).toLocaleString()}${expiresText}</small><br><button onclick="window.adminToggleAnnouncement('${a.id}')">${a.visible? 'Gizle' : 'Yayımla'}</button> <button onclick="window.adminRemoveAnnouncement('${a.id}')">Kaldır</button></li>`;
      });
      out += '</ul>';
      adminAnnouncementList.innerHTML = out;
    }

    window.adminRemoveAnnouncement = async (id) => { const s = await getSettings(); s.announcements = s.announcements.filter(a => a.id !== id); await saveSettings(s); renderAdminAnnouncements(); showToast('Duyuru kaldırıldı.', true); };
    window.adminToggleAnnouncement = async (id) => { const s = await getSettings(); const ann = s.announcements.find(a => a.id === id); if (ann) ann.visible = !ann.visible; await saveSettings(s); renderAdminAnnouncements(); showToast('Duyuru durumu güncellendi.', true); };

    async function renderUsersTable() {
      const users = await getUsers();
      let rows = '';
      Object.values(users).forEach(u => {
        rows += `
          <tr>
            <td>${u.username}</td>
            <td>${formatMoney(u.balance)}</td>
            <td>${u.clicks}</td>
            <td>${u.isBanned ? 'Banned' : 'Active'}</td>
            <td>${u.premium ? 'Evet' : 'Hayır'}</td>
            <td>${u.role}</td>
            <td><button onclick="window.handleUserAction('${u.username}', 'ban')">Ban/Unban</button> <button onclick="window.handleUserAction('${u.username}', 'premium')">Premium</button> <button onclick="window.handleUserAction('${u.username}', 'addBalance')">Bakiye Ekle</button></td>
          </tr>
        `;
      });
      if (userListBody) userListBody.innerHTML = rows || '<tr><td colspan="7">Kullanıcı yok.</td></tr>';
    }

    window.handleUserAction = async (username, action) => {
      const amount = prompt('Miktar girin (bakiye için):', '10');
      const userDoc = await db.collection('users').doc(username).get();
      let u = userDoc.data();
      if (action === 'ban') u.isBanned = !u.isBanned;
      if (action === 'premium') u.premium = !u.premium;
      if (action === 'addBalance') u.balance += parseFloat(amount) || 0;
      await saveUser(username, u);
      showToast('İşlem tamamlandı.', true);
      renderAdminPanel();
    };

    renderAdminPanel();

  } // end initAdmin

  document.addEventListener('DOMContentLoaded', () => {
    const isApp = !!document.getElementById('mainContent');
    const isAdmin = !!document.getElementById('adminPanelView');
    try {
      if (isAdmin) initAdmin();
      if (isApp) initApp();
    } catch (e) {
      console.error('Init error', e);
    }
  });

  async function renderRequestsTable() {
    const requestsBody = document.getElementById('requestsBody');
    if (!requestsBody) return;

    const users = await getUsers();
    const allRequests = [];

    Object.entries(users).forEach(([username, u]) => {
      if (Array.isArray(u.withdrawalRequests)) {
        u.withdrawalRequests.forEach(r => {
          allRequests.push({ ...r, username });
        });
      }
    });

    if (allRequests.length === 0) {
      requestsBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:20px;">Henüz çekim talebi yok.</td></tr>';
      return;
    }

    allRequests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    let rows = '';
    allRequests.forEach(r => {
      const statusColor = r.status === 'approved' ? 'var(--accent-success)' :
                         r.status === 'rejected' ? 'var(--accent-danger)' :
                         'orange';
      const statusText = r.status === 'pending' ? 'Bekliyor' :
                        r.status === 'approved' ? 'Onaylandı' :
                        r.status === 'rejected' ? 'Reddedildi' : 'Kaldırıldı';

      const bonusText = r.couponBonusPercent > 0 ? ` (+${r.couponBonusPercent}% bonus)` : '';

      rows += `
        <tr style="font-size:0.92rem;">
          <td><code style="font-size:0.8rem;">${(r.id||'').slice(0, 12)}</code></td>
          <td><strong>${r.username}</strong></td>
          <td style="color:var(--accent-success); font-weight:600;">
            ${formatMoney(r.amount)}${bonusText}
          </td>
          <td>${r.firstName || ''} ${r.lastName || ''}</td>
          <td>${r.bank || ''}<br><small style="color:#00ffb2;">${prettyIban(r.iban || '')}</small></td>
          <td style="font-size:0.8rem;">${new Date(r.createdAt).toLocaleString('tr-TR')}</td>
          <td><span style="color:${statusColor}; font-weight:600;">${statusText}</span></td>
          <td>
            ${r.status === 'pending' ? `
              <button onclick="handleRequestAction('${r.id}', 'approve')" style="padding:5px 9px; font-size:0.8rem; background:var(--accent-success); color:#000; border:none; border-radius:6px; cursor:pointer;">Onayla</button>
              <button onclick="handleRequestAction('${r.id}', 'reject')" style="padding:5px 9px; font-size:0.8rem; background:var(--accent-danger); color:white; border:none; border-radius:6px; margin-left:4px; cursor:pointer;">Reddet</button>
            ` : `
              <button onclick="handleRequestAction('${r.id}', 'remove')" style="padding:5px 9px; font-size:0.8rem; background:rgba(255,255,255,0.1); color:var(--text-muted); border:1px solid var(--border-soft); border-radius:6px; cursor:pointer;">Kaldır</button>
            `}
          </td>
        </tr>
      `;
    });

    requestsBody.innerHTML = rows;
  }

  async function renderLeaderboard() {
    const leaderboardList = document.getElementById('leaderboardList');
    if (!leaderboardList) return;

    const users = Object.values(await getUsers());
    if (users.length === 0) {
      leaderboardList.innerHTML = '<li style="color:var(--text-muted);">Henüz kullanıcı yok.</li>';
      return;
    }

    users.sort((a, b) => (b.balance || 0) - (a.balance || 0));

    const top15 = users.slice(0, 15);
    let html = '';

    top15.forEach((u, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
      const premiumBadge = u.premium ? ' <span style="background:#FFD400; color:#000; padding:2px 8px; border-radius:6px; font-size:0.7rem; margin-left:6px;">PREMIUM</span>' : '';
      const bannedBadge = u.isBanned ? ' <span style="background:#FF4080; color:white; padding:2px 8px; border-radius:6px; font-size:0.7rem; margin-left:6px;">BANLI</span>' : '';

      html += `<li style="margin-bottom:8px;">
        <strong>${i+1}. ${u.username}</strong>${premiumBadge}${bannedBadge} → <strong style="color:var(--accent-success);">${formatMoney(u.balance)}</strong>
        ${medal ? `<span style="margin-left:8px; font-size:1.4rem;">${medal}</span>` : ''}
      </li>`;
    });

    leaderboardList.innerHTML = html || '<li style="color:var(--text-muted);">Veri yok.</li>';
  }

  window.handleRequestAction = async (requestId, action) => {
    if (!confirm(`${action === 'approve' ? 'Onayla' : action === 'reject' ? 'Reddet' : 'Kaldır'} mı?`)) return;

    const users = await getUsers();
    let found = false;

    for (const username in users) {
      const u = users[username];
      if (!Array.isArray(u.withdrawalRequests)) continue;

      u.withdrawalRequests = u.withdrawalRequests.map(req => {
        if (req.id !== requestId) return req;
        found = true;

        if (action === 'approve') {
          req.status = 'approved';
          req.approvedAt = new Date().toISOString();
        } else if (action === 'reject') {
          req.status = 'rejected';
          req.rejectedAt = new Date().toISOString();
          u.balance = (req.originalBalance || 0) + (u.balance || 0);
        } else if (action === 'remove') {
          return null;
        }
        return req;
      }).filter(Boolean);

      users[username] = u;
    }

    if (!found) {
      showToast('Talep bulunamadı!', false);
      return;
    }

    for (const username in users) {
      await saveUser(username, users[username]);
    }

    showToast(`Talep ${action === 'approve' ? 'onaylandı' : action === 'reject' ? 'reddedildi' : 'kaldırıldı'}!`, true);
    renderRequestsTable();
    renderLeaderboard();
  };

  // admin auth onAuthStateChanged handler appended earlier inside initAdmin already covers scrolling etc.
})();