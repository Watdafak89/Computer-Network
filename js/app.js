/**
 * NetQuest 16-Bit: Main Game Engine & Interactive Lab Controller
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'netquest_16bit_state_v1';
  const LEADERBOARD_KEY = 'netquest_16bit_leaderboard_v1';
  const CUSTOM_Q_KEY = 'netquest_16bit_custom_q_v1';

  const todayKey = () => new Date().toISOString().slice(0, 10);

  function createDefaultState() {
    return {
      profile: {
        name: '',
        studentId: '',
        classRoom: 'ห้อง 2/1',
        heroClass: 'paladin',
        created: false
      },
      xp: 0,
      coins: 50,
      hp: 130,
      inventory: {
        potion: 2,
        analyzer: 1,
        clock: 1,
        shield: 1
      },
      equipment: [],
      badges: [],
      unitProgress: {
        1: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        2: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        3: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        4: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        5: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        6: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        7: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        8: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        9: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 },
        10: { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 }
      },
      daily: {
        date: todayKey(),
        labsCompletedToday: 0,
        bossesDefeatedToday: 0,
        bestComboToday: 0,
        arcadeRunsToday: 0,
        claimed: []
      },
      arcadeHighScore: 0,
      crt: false
    };
  }

  const App = {
    state: createDefaultState(),
    currentUid: null,
    isTeacher: false,
    cloudQuestions: [],
    lockedUnits: [],
    courseDataReady: false,
    teacherStudentsList: [],
    teacherSkillSubmissions: [],
    teacherActiveTab: 'report',
    teacherReportRoom: 'ALL',
    teacherReportSearch: '',
    teacherReportSort: 'studentId',
    teacherSkillFilterUnit: 'all',
    teacherSkillFilterRoom: 'all',
    teacherSkillFilterStatus: 'all',
    teacherSkillSearch: '',
    activeGradingDocId: null,
    teacherStudentFilter: '',
    teacherStudentRoomFilter: 'all',
    currentUnitId: 1,
    currentTab: 'codex',
    stageExpanded: false,
    stageFontZoom: 'normal',
    _stageEscListenerBound: false,
    selectedClassTemp: 'paladin',
    selectedAuthClass: 'paladin',
    battle: null,
    arcade: null,
    labState: {},
    labTimers: [],
    hpRegenTimerId: null,
    hpRegenTicksSinceSave: 0,
    bossAnswerStreak: 0,

    escHtml(v) {
      return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    clearLabTimers() {
      if (Array.isArray(this.labTimers) && this.labTimers.length > 0) {
        this.labTimers.forEach((tid) => clearTimeout(tid));
      }
      this.labTimers = [];
    },

    addLabTimer(fn, delayMs) {
      const tid = setTimeout(() => {
        this.labTimers = (this.labTimers || []).filter((x) => x !== tid);
        fn();
      }, delayMs);
      this.labTimers.push(tid);
      return tid;
    },

    getBossStreakKey() {
      const uidPart = this.currentUid || this.state.profile.studentId || 'guest';
      return `netquest_boss_streak_${uidPart}`;
    },

    loadBossStreak() {
      try {
        const val = Number(localStorage.getItem(this.getBossStreakKey()) || '0');
        this.bossAnswerStreak = Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
      } catch (e) {
        this.bossAnswerStreak = 0;
      }
      return this.bossAnswerStreak;
    },

    saveBossStreak(val) {
      this.bossAnswerStreak = Math.max(0, Math.floor(Number(val) || 0));
      try { localStorage.setItem(this.getBossStreakKey(), String(this.bossAnswerStreak)); } catch (e) { /* ignore */ }
    },

    isTeacherRow(r) {
      if (!r) return false;
      const sid = String(r.studentId || '').trim().toLowerCase();
      if (r.isTeacher || r.role === 'teacher' || sid === 'watdafak' || sid.startsWith('teacher') || sid === '6720901099' || sid === 'demo') return true;
      if (this.isTeacher && sid && sid === String(this.state.profile.studentId || '').trim().toLowerCase()) return true;
      return false;
    },

    getHpRegenKey() {
      const uidPart = this.currentUid || this.state.profile.studentId || 'guest';
      return `netquest_hp_regen_ts_${uidPart}`;
    },

    touchHpRegenTimestamp() {
      try { localStorage.setItem(this.getHpRegenKey(), String(Date.now())); } catch (e) { /* ignore */ }
    },

    applyElapsedHpRegen() {
      const stats = this.getPlayerStats();
      if (this.state.hp >= stats.maxHp) {
        this.touchHpRegenTimestamp();
        return false;
      }
      const now = Date.now();
      let lastTs = now;
      try {
        const raw = Number(localStorage.getItem(this.getHpRegenKey()));
        if (Number.isFinite(raw) && raw > 0) lastTs = raw;
      } catch (e) { /* ignore */ }
      const intervalMs = 15000; // +5 HP every 15 seconds (+20 HP/min)
      const ticks = Math.floor((now - lastTs) / intervalMs);
      if (ticks <= 0) return false;
      const before = this.state.hp;
      this.state.hp = Math.min(stats.maxHp, this.state.hp + ticks * 5);
      const remainderMs = (now - lastTs) % intervalMs;
      try { localStorage.setItem(this.getHpRegenKey(), String(now - remainderMs)); } catch (e) { /* ignore */ }
      return this.state.hp > before;
    },

    startHpRegenTimer() {
      if (this.hpRegenTimerId) return;
      this.hpRegenTimerId = setInterval(() => {
        if (!this.currentUid && !this.state.profile.created) return;
        // Pause passive regen during an active boss battle so combat & Ping Potions stay meaningful
        if (this.battle && !this.battle.finished) {
          this.touchHpRegenTimestamp();
          return;
        }
        const stats = this.getPlayerStats();
        if (this.state.hp >= stats.maxHp) {
          this.touchHpRegenTimestamp();
          return;
        }
        this.state.hp = Math.min(stats.maxHp, this.state.hp + 5);
        this.touchHpRegenTimestamp();
        this.renderHUD();
        this.hpRegenTicksSinceSave += 1;
        if (this.state.hp >= stats.maxHp || this.hpRegenTicksSinceSave >= 4) {
          this.hpRegenTicksSinceSave = 0;
          this.saveState();
        }
      }, 15000);
    },

    init() {
      this.initTheme();
      if (global.FirebaseService) {
        FirebaseService.init();
      }
      this.updateCloudBadge();
      this.renderHUD();
      this.renderDashboard();
      this.startHpRegenTimer();
      if (!this._stageEscListenerBound) {
        this._stageEscListenerBound = true;
        document.addEventListener('keydown', (e) => {
          if (e.key !== 'Escape' || !this.stageExpanded) return;
          const stageEl = document.getElementById('view-stage');
          if (!stageEl || stageEl.classList.contains('hidden')) return;
          if (document.querySelector('.modal-backdrop:not(.hidden)')) return;
          soundFX.playSelect();
          this.stageExpanded = false;
          this.applyStagePresentationState();
          this.toast('🗗 กลับสู่มุมมองปกติแล้ว');
        });
      }
      this.applyStagePresentationState();

      // Hydrate last-known lockedUnits synchronously so refresh never flashes locked units as open
      try {
        const cachedLocks = JSON.parse(localStorage.getItem('netquest_locked_units_cache_v1') || 'null');
        if (Array.isArray(cachedLocks)) this.lockedUnits = cachedLocks;
      } catch (e) { /* ignore */ }

      // Always show Login screen immediately when opening a fresh link/tab
      let tabAuthed = false;
      try { tabAuthed = sessionStorage.getItem('netquest_tab_authed_v1') === '1'; } catch (e) { /* ignore */ }
      if (!tabAuthed) {
        this.openAuthModal('login');
      }

      if (global.FirebaseService) {
        FirebaseService.onAuthReady(async (session) => {
          if (!session) {
            this.currentUid = null;
            this.isTeacher = false;
            this.courseDataReady = false;
            this.state = createDefaultState();
            this.stageExpanded = false;
            this.stageFontZoom = 'normal';
            document.body.classList.remove('crt-active');
            document.getElementById('view-stage')?.classList.add('hidden');
            document.getElementById('view-dashboard')?.classList.remove('hidden');
            this.applyStagePresentationState();
            this.renderHUD();
            this.renderDashboard();
            this.openAuthModal('login');
            return;
          }

          this.currentUid = session.uid;
          this.isTeacher = Boolean(session.isTeacher);
          this.applyLoadedState(session.state, session.studentId);
          this.loadBossStreak();
          this.ensureTeacherDefaultProfile(session.studentId);
          this.syncDailyReset();
          if (this.applyElapsedHpRegen()) this.saveState();
          document.body.classList.toggle('crt-active', Boolean(this.state.crt));
          await this.refreshCloudCourseData();
          this.courseDataReady = true;
          this.closeModal('modal-auth');
          this.renderHUD();
          this.renderDashboard();
          if (!this.state.profile.created) {
            this.openProfileModal(true);
          }
        });
      } else {
        this.courseDataReady = true;
        this.loadState();
        this.syncDailyReset();
        this.applyElapsedHpRegen();
        if (this.state.crt) document.body.classList.add('crt-active');
        this.renderHUD();
        this.renderDashboard();
        if (!this.state.profile.created) this.openProfileModal(true);
      }
    },

    async refreshCloudCourseData() {
      if (!global.FirebaseService) return;
      try {
        this.cloudQuestions = await FirebaseService.fetchCustomQuestions();
      } catch (e) {
        this.cloudQuestions = [];
      }
      try {
        this.lockedUnits = await FirebaseService.fetchLockedUnits();
        try { localStorage.setItem('netquest_locked_units_cache_v1', JSON.stringify(this.lockedUnits)); } catch (e2) { /* ignore */ }
      } catch (e) {
        // Keep cached lockedUnits on transient failure instead of wiping to []
      }
      if (typeof FirebaseService.subscribeLockedUnits === 'function') {
        FirebaseService.subscribeLockedUnits((locked) => {
          this.lockedUnits = locked;
          try { localStorage.setItem('netquest_locked_units_cache_v1', JSON.stringify(this.lockedUnits)); } catch (e2) { /* ignore */ }
          this.renderDashboard();
          const stageEl = document.getElementById('view-stage');
          if (!this.canBypassUnitLocks() && stageEl && !stageEl.classList.contains('hidden') && this.isUnitLocked(this.currentUnitId)) {
            this.showWorldMap();
            this.toast(`🔒 หน่วยการเรียนรู้ที่ ${this.currentUnitId} ถูกล็อกโดยครูผู้สอนแล้ว`);
          }
          if (!document.getElementById('modal-teacher')?.classList.contains('hidden')) {
            this.renderTeacherUnitLocks();
          }
        });
      }
      if (this.currentUid && typeof FirebaseService.subscribeStudentDoc === 'function') {
        FirebaseService.subscribeStudentDoc(this.currentUid, (docData) => {
          if (this.isTeacher) return;
          const remoteBadges = docData && docData.state && Array.isArray(docData.state.badges)
            ? docData.state.badges
            : null;
          if (!remoteBadges) return;
          const hadGrade4 = this.state.badges.includes('grade4_sure');
          const hasGrade4 = remoteBadges.includes('grade4_sure');
          if (hadGrade4 !== hasGrade4) {
            if (hasGrade4) {
              this.state.badges.push('grade4_sure');
              soundFX.playLevelUp();
              this.toast('🎉 ครูผู้สอนมอบเหรียญตราพิเศษ "🎓 เกรด4 แน่นอน" ให้คุณแล้ว!');
            } else {
              this.state.badges = this.state.badges.filter((id) => id !== 'grade4_sure');
            }
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (e) { /* ignore */ }
            this.renderHUD();
            this.renderDashboard();
          }
        });
      }
    },

    applyTeacherUnlocks(shouldSave = true) {
      if (!this.isTeacher) return false;
      let changed = false;

      // 1. ปลดล็อกเหรียญตราทั้งหมด (All Badges: ปกติ + พิเศษ)
      const allBadgeIds = GameData.BADGES.map((b) => b.id);
      const currentBadges = Array.isArray(this.state.badges) ? this.state.badges : [];
      const mergedBadges = [...new Set([...currentBadges.filter((id) => allBadgeIds.includes(id)), ...allBadgeIds])];
      if (mergedBadges.length !== currentBadges.length || allBadgeIds.some((id) => !currentBadges.includes(id))) {
        this.state.badges = mergedBadges;
        changed = true;
      }

      // 2. ปลดล็อกเลเวลสูงสุดทั้งหมด (Max Rank LV.10)
      const maxRank = GameData.RANKS[GameData.RANKS.length - 1];
      const maxRankXp = maxRank ? maxRank.minXp : 6000;
      const curXp = Math.max(0, Math.round(Number(this.state.xp) || 0));
      if (curXp < maxRankXp) {
        this.state.xp = maxRankXp;
        changed = true;
      }

      // 3. ปลดล็อกความคืบหน้าครบทุกหน่วยการเรียนรู้ (All 10 Units / Stages)
      if (!this.state.unitProgress || typeof this.state.unitProgress !== 'object') {
        this.state.unitProgress = createDefaultState().unitProgress;
        changed = true;
      }
      for (const u of GameData.UNITS) {
        const up = this.state.unitProgress[u.id] || { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 };
        const curBest = Math.round(Number(up.bestScore) || 0);
        const curStars = Math.round(Number(up.stars) || 0);
        if (!up.labCleared || !up.bossCleared || curBest < 100 || curStars < 3) {
          this.state.unitProgress[u.id] = {
            ...up,
            labCleared: true,
            bossCleared: true,
            bestScore: Math.max(100, curBest),
            stars: Math.max(3, curStars)
          };
          changed = true;
        }
      }

      if (changed) {
        const stats = this.getPlayerStats();
        if (this.state.hp < stats.maxHp) {
          this.state.hp = stats.maxHp;
        }
        if (shouldSave) {
          this.saveState(true);
        }
      }
      return changed;
    },

    ensureTeacherDefaultProfile(teacherId) {
      if (!this.isTeacher) return;
      let changed = false;
      if (!this.state.profile.created) {
        const cleanLabel = teacherId || 'teacher';
        const mage = this.getClassObj('mage');
        this.state.profile = {
          name: `ครูผู้สอน (${cleanLabel})`,
          studentId: cleanLabel,
          classRoom: 'ครูผู้สอน',
          heroClass: 'mage',
          created: true
        };
        this.state.hp = mage.baseHp;
        changed = true;
      }
      if (this.applyTeacherUnlocks(false)) {
        changed = true;
      }
      if (changed) {
        this.saveState(true);
      }
    },

    applyLoadedState(loadedState, fallbackStudentId = '', fallbackProfileMeta = null) {
      const def = createDefaultState();
      if (loadedState && typeof loadedState === 'object') {
        this.state = {
          ...def,
          ...loadedState,
          profile: { ...def.profile, ...(loadedState.profile || {}) },
          inventory: { ...def.inventory, ...(loadedState.inventory || {}) },
          unitProgress: { ...def.unitProgress, ...(loadedState.unitProgress || {}) },
          daily: { ...def.daily, ...(loadedState.daily || {}) }
        };
      } else {
        this.state = def;
      }
      if (fallbackProfileMeta) {
        if (!this.state.profile.name && fallbackProfileMeta.name) this.state.profile.name = fallbackProfileMeta.name;
        if (!this.state.profile.classRoom && fallbackProfileMeta.classRoom) this.state.profile.classRoom = fallbackProfileMeta.classRoom;
        if (!this.state.profile.heroClass && fallbackProfileMeta.heroClass) this.state.profile.heroClass = fallbackProfileMeta.heroClass;
      }
      if (fallbackStudentId && !this.state.profile.studentId) {
        this.state.profile.studentId = fallbackStudentId;
      }
      if (this.state.profile.name && this.state.profile.name.trim()) {
        this.state.profile.created = true;
      }
      this.state.xp = Math.max(0, Math.round(Number(this.state.xp) || 0));
      this.state.coins = Math.max(0, Math.round(Number(this.state.coins) || 0));
      this.state.hp = Math.max(0, Math.round(Number(this.state.hp) || 100));
      this.state.arcadeHighScore = Math.max(0, Math.round(Number(this.state.arcadeHighScore) || 0));
    },

    loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          this.applyLoadedState(JSON.parse(raw));
        }
      } catch (e) {
        this.state = createDefaultState();
      }
    },

    buildStudentSummary() {
      const { current } = this.getRankInfo(this.state.xp);
      const cleared = Object.values(this.state.unitProgress).filter((u) => u.bossCleared).length;
      return {
        name: this.state.profile.name || this.state.profile.studentId || 'ผู้เรียน',
        studentId: this.state.profile.studentId || '',
        classRoom: this.state.profile.classRoom || '-',
        heroClass: this.state.profile.heroClass || 'paladin',
        level: current.level,
        xp: this.state.xp,
        unitsCleared: cleared,
        badgeCount: this.state.badges.length,
        arcadeHighScore: this.state.arcadeHighScore || 0,
        updatedAt: todayKey()
      };
    },

    saveState(immediate = false) {
      try {
        if (this.isDemoAccount()) {
          // Demo mode runs purely in memory/sandbox — never write to Cloud Firestore or leaderboard
          return;
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        this.syncLeaderboardEntry();
        if (global.FirebaseService && this.currentUid && this.state.profile.created) {
          FirebaseService.saveStudentState(this.currentUid, this.state, this.buildStudentSummary(), immediate);
        }
      } catch (e) { /* ignore storage quota */ }
    },

    updateCloudBadge() {
      const isCloud = global.FirebaseService && FirebaseService.isCloud();
      const info = global.FirebaseService ? FirebaseService.getActiveConfigInfo() : { projectId: '' };
      const hudPill = document.getElementById('hud-cloud-status');
      const authPill = document.getElementById('auth-cloud-pill');
      const banner = document.getElementById('auth-mode-banner');

      [hudPill, authPill].forEach((el) => {
        if (!el) return;
        el.classList.remove('cloud-online', 'cloud-local');
        if (isCloud) {
          el.classList.add('cloud-online');
          el.textContent = `☁️ Firebase: ${info.projectId}`;
        } else {
          el.classList.add('cloud-local');
          el.textContent = '💾 Local Mode';
        }
      });

      if (banner) {
        if (isCloud) {
          banner.innerHTML = `<b style="color:var(--emerald);">☁️ ระบบออนไลน์พร้อมใช้งาน</b> — ⚔️ พร้อมลุยอาณาจักรเครือข่ายคอมพิวเตอร์ 10 บทเรียน! ผจญภัยทำแล็บ ฝึกทักษะ ปราบบอส 16-Bit และสะสมเหรียญตราเกียรติยศสู่ตำนานไซเบอร์`;
        } else {
          banner.innerHTML = `<b style="color:var(--amber);">💾 กำลังทำงานในโหมดเครื่องท้องถิ่น (Local Mode)</b> — ยังไม่ได้ตั้งค่า Firebase Config แต่สามารถลงทะเบียน/ล็อกอินด้วยรหัสนักศึกษาบนเครื่องนี้ได้ทันที (ครูใส่ค่าได้ที่ปุ่ม ⚙️ ตั้งค่า Firebase)`;
        }
      }
    },

    syncDailyReset() {
      const t = todayKey();
      if (this.state.daily.date !== t) {
        this.state.daily = {
          date: t,
          labsCompletedToday: 0,
          bossesDefeatedToday: 0,
          bestComboToday: 0,
          arcadeRunsToday: 0,
          claimed: []
        };
        this.saveState();
      }
    },

    getClassObj(id) {
      return GameData.CLASSES.find((c) => c.id === (id || this.state.profile.heroClass)) || GameData.CLASSES[0];
    },

    getPlayerStats() {
      const cls = this.getClassObj();
      let maxHp = cls.baseHp;
      let atk = 25 + cls.atkBonus;
      let timeBonus = cls.timeBonus;
      let crit = cls.critBonus;
      let xpMult = cls.xpMult;
      let coinMult = cls.coinMult;
      let def = 0;

      this.state.equipment.forEach((eqId) => {
        const item = GameData.SHOP_ITEMS.find((i) => i.id === eqId);
        if (item && item.stat) {
          if (item.stat.hp) maxHp += item.stat.hp;
          if (item.stat.atk) atk += item.stat.atk;
          if (item.stat.time) timeBonus += item.stat.time;
          if (item.stat.crit) crit += item.stat.crit;
          if (item.stat.xp) xpMult += item.stat.xp;
          if (item.stat.def) def += item.stat.def;
        }
      });

      return { maxHp, atk, timeBonus, crit, xpMult, coinMult, def };
    },

    getRankInfo(xp) {
      let current = GameData.RANKS[0];
      let next = GameData.RANKS[1];
      for (let i = 0; i < GameData.RANKS.length; i++) {
        if (xp >= GameData.RANKS[i].minXp) {
          current = GameData.RANKS[i];
          next = GameData.RANKS[i + 1] || null;
        }
      }
      return { current, next };
    },

    addRewards(rawXp, rawCoins, reason) {
      const stats = this.getPlayerStats();
      this.state.xp = Math.max(0, Math.round(Number(this.state.xp) || 0));
      this.state.coins = Math.max(0, Math.round(Number(this.state.coins) || 0));
      const oldLevel = this.getRankInfo(this.state.xp).current.level;
      const gainedXp = Math.max(0, Math.round((Number(rawXp) || 0) * stats.xpMult));
      const gainedCoins = Math.max(0, Math.round((Number(rawCoins) || 0) * stats.coinMult));
      this.state.xp += gainedXp;
      this.state.coins += gainedCoins;
      const newLevel = this.getRankInfo(this.state.xp).current.level;

      if (reason) {
        if (gainedXp === 0 && gainedCoins === 0) {
          this.toast(`✅ ${reason} (ฝึกซ้ำสำเร็จ — ได้รับรางวัลครั้งแรกไปแล้ว)`);
        } else {
          const coinText = gainedCoins > 0 ? `, +${gainedCoins} 🪙` : '';
          this.toast(`✨ ${reason}: +${gainedXp} XP${coinText}`);
        }
      }
      if (newLevel > oldLevel) {
        soundFX.playLevelUp();
        this.state.hp = stats.maxHp;
        this.toast(`🎉 LEVEL UP! เลื่อนระดับเป็น LV.${newLevel}! ฟื้น HP เต็ม!`);
      } else if (gainedXp > 0 || gainedCoins > 0) {
        soundFX.playCoin();
      }
      this.checkBadges();
      this.saveState(true);
      this.renderHUD();
      this.renderDashboard();
    },

    unlockBadge(badgeId) {
      if (!this.state.badges.includes(badgeId)) {
        this.state.badges.push(badgeId);
        const b = GameData.BADGES.find((x) => x.id === badgeId);
        if (b) {
          soundFX.playPowerUp();
          this.toast(`🏅 ปลดล็อกเหรียญตรา: ${b.icon} ${b.name}!`);
        }
      }
    },

    checkBadges() {
      if (this.isTeacher) {
        this.applyTeacherUnlocks(false);
        return;
      }
      if (this.state.profile.created) this.unlockBadge('first_login');
      const totalUnits = GameData.UNITS.length;
      let clearedCount = 0;
      let labCount = 0;
      let perfectUnitsCount = 0;
      for (let i = 1; i <= totalUnits; i++) {
        const up = this.state.unitProgress[i];
        if (up && up.bossCleared) {
          clearedCount++;
          this.unlockBadge(`unit${i}_clear`);
          if ((up.bestScore || 0) >= 100) perfectUnitsCount++;
        }
        if (up && up.labCleared) labCount++;
      }
      if (clearedCount >= totalUnits) this.unlockBadge('grand_champion');
      if (this.state.arcadeHighScore >= 500) this.unlockBadge('arcade_hero');
      // Special Badges auto-checks
      if (labCount >= 5) this.unlockBadge('lab_scientist');
      if ((this.state.equipment || []).length >= 4) this.unlockBadge('full_equip');
      if (this.getRankInfo(this.state.xp).current.level >= 10) this.unlockBadge('max_level_legend');
      if (this.bossAnswerStreak >= 10) this.unlockBadge('streak_10');
      if (this.bossAnswerStreak >= 20) this.unlockBadge('streak_20');
      if (this.bossAnswerStreak >= 30) this.unlockBadge('streak_30');
      if (this.bossAnswerStreak >= 100 || perfectUnitsCount >= totalUnits) this.unlockBadge('streak_100');
      if (this.isTeacher) this.unlockBadge('teacher_grandmaster');
    },

    toast(msg) {
      const container = document.getElementById('toast-container');
      const el = document.createElement('div');
      el.className = 'toast-msg';
      el.textContent = msg;
      container.appendChild(el);
      setTimeout(() => {
        el.remove();
      }, 3600);
    },

    /* ---------------- HUD & PROFILE ---------------- */
    initTheme() {
      let saved = 'dark';
      try { saved = localStorage.getItem('netquest_theme_v1') || 'dark'; } catch (e) { /* ignore */ }
      const isLight = saved === 'light';
      document.body.classList.toggle('light-mode', isLight);
      const btn = document.getElementById('btn-theme');
      if (btn) btn.textContent = isLight ? '🌙 มืด' : '☀️ สว่าง';
    },

    toggleTheme() {
      soundFX.playSelect();
      const isLight = document.body.classList.toggle('light-mode');
      try { localStorage.setItem('netquest_theme_v1', isLight ? 'light' : 'dark'); } catch (e) { /* ignore */ }
      const btn = document.getElementById('btn-theme');
      if (btn) btn.textContent = isLight ? '🌙 มืด' : '☀️ สว่าง';
      this.toast(isLight ? '☀️ เปลี่ยนเป็นโหมดสว่าง (Light Mode) แล้ว' : '🌙 เปลี่ยนเป็นโหมดมืด (Dark Mode) แล้ว');
    },

    getAvatarFrameMeta(level, isTeacher = false) {
      if (isTeacher) {
        return {
          cls: 'frame-teacher',
          name: '👑 กรอบแกรนด์มาสเตอร์ครูผู้สอน (Teacher Royal Frame)',
          badge: '👑'
        };
      }
      const lv = Number(level) || 1;
      if (lv >= 10) return { cls: 'frame-tier-6', name: '💎 กรอบรุ้งตำนานไซเบอร์ (LV.10 MAX)', badge: '💎' };
      if (lv >= 9) return { cls: 'frame-tier-5', name: '⭐ กรอบทองคำสถาปนิก (LV.9)', badge: '⭐' };
      if (lv >= 7) return { cls: 'frame-tier-4', name: '🔮 กรอบอเมทิสต์ผู้บัญชาการ (LV.7–8)', badge: '✦' };
      if (lv >= 5) return { cls: 'frame-tier-3', name: '⚡ กรอบไพลินไซเบอร์ (LV.5–6)', badge: '' };
      if (lv >= 3) return { cls: 'frame-tier-2', name: '🛡️ กรอบมรกตเครือข่าย (LV.3–4)', badge: '' };
      return { cls: 'frame-tier-1', name: '🔩 กรอบทองแดงฝึกหัด (LV.1–2)', badge: '' };
    },

    renderHUD() {
      const cls = this.getClassObj();
      const stats = this.getPlayerStats();
      if (this.state.hp > stats.maxHp) this.state.hp = stats.maxHp;
      const { current, next } = this.getRankInfo(this.state.xp);
      const clearedUnits = Object.values(this.state.unitProgress).filter((u) => u.bossCleared).length;

      const frameMeta = this.getAvatarFrameMeta(current.level, this.isTeacher);
      const avatarEl = document.getElementById('hud-avatar');
      avatarEl.className = `hud-avatar-frame ${frameMeta.cls}`;
      avatarEl.title = frameMeta.name;
      avatarEl.innerHTML = `
        ${PixelSprites.render(cls.sprite, 46)}
        ${frameMeta.badge ? `<span class="avatar-frame-crest" aria-hidden="true">${frameMeta.badge}</span>` : ''}
        ${this.isTeacher ? '<span class="avatar-teacher-ribbon" aria-hidden="true">MASTER</span>' : ''}
      `;
      document.getElementById('hud-name').textContent = this.state.profile.name || 'ผู้เล่นใหม่';
      document.getElementById('hud-level').textContent = `LV.${current.level}`;
      const teacherBadge = document.getElementById('hud-teacher-badge');
      if (teacherBadge) teacherBadge.classList.toggle('hidden', !this.isTeacher);
      const grade4Badge = document.getElementById('hud-grade4-badge');
      if (grade4Badge) grade4Badge.classList.toggle('hidden', !this.state.badges.includes('grade4_sure'));
      const teacherMenuBtn = document.getElementById('btn-teacher-menu');
      const isCloud = global.FirebaseService && FirebaseService.isCloud();
      if (teacherMenuBtn) teacherMenuBtn.classList.toggle('hidden', isCloud ? !this.isTeacher : false);
      document.getElementById('hud-class').textContent = `[${cls.thName}]`;
      document.getElementById('hud-rank').textContent = `${current.title} (${this.state.profile.classRoom || '-'})`;

      const hpPct = Math.max(0, Math.min(100, Math.round((this.state.hp / stats.maxHp) * 100)));
      document.getElementById('hud-hp-fill').style.width = `${hpPct}%`;
      const hpTextEl = document.getElementById('hud-hp-text');
      const isRegenActive = this.state.hp < stats.maxHp && !(this.battle && !this.battle.finished);
      hpTextEl.textContent = isRegenActive
        ? `${this.state.hp}/${stats.maxHp} (+5/15s)`
        : `${this.state.hp}/${stats.maxHp}`;
      hpTextEl.title = 'HP ฟื้นฟูอัตโนมัติ +5 ทุก 15 วินาทีเมื่ออยู่นอกฉากต่อสู้';

      let xpPct = 100;
      let xpLabel = `${this.state.xp} XP (MAX)`;
      if (next) {
        const span = next.minXp - current.minXp;
        const prog = this.state.xp - current.minXp;
        xpPct = Math.max(4, Math.min(100, Math.round((prog / span) * 100)));
        xpLabel = `${this.state.xp}/${next.minXp} XP`;
      }
      document.getElementById('hud-xp-fill').style.width = `${xpPct}%`;
      document.getElementById('hud-xp-text').textContent = xpLabel;

      document.getElementById('hud-coins').textContent = this.state.coins;
      document.getElementById('hud-badges').textContent = `${this.state.badges.length}/${GameData.BADGES.length}`;
      document.getElementById('hud-units').textContent = `${clearedUnits}/${GameData.UNITS.length}`;

      const eqText = this.state.equipment.length > 0
        ? `⚔️ อุปกรณ์สวมใส่: ${this.state.equipment.length}/4 ชิ้น (ATK ${stats.atk} | CRIT ${Math.round(stats.crit * 100)}%)`
        : `⚔️ ATK ${stats.atk} | CRIT ${Math.round(stats.crit * 100)}% (แวะร้านค้าซื้ออุปกรณ์เพิ่มพลังได้!)`;
      const eqEl = document.getElementById('hero-equip-summary');
      if (eqEl) eqEl.textContent = eqText;
    },

    openProfileModal(firstTime = false) {
      soundFX.playSelect();
      const beforeBadges = this.state.badges.length;
      this.checkBadges();
      if (this.state.badges.length !== beforeBadges) {
        this.saveState();
      }
      this.renderHUD();
      this.renderDashboard();
      document.getElementById('inp-name').value = this.state.profile.name || '';
      document.getElementById('inp-sid').value = this.state.profile.studentId || '';
      document.getElementById('inp-room').value = this.state.profile.classRoom || 'ห้อง 2/1';
      this.selectedClassTemp = this.state.profile.heroClass || 'paladin';

      const closeBtn = document.getElementById('btn-close-profile');
      if (firstTime && !this.state.profile.created) {
        closeBtn.classList.add('hidden');
      } else {
        closeBtn.classList.remove('hidden');
      }
      this.renderProfileSpecialBadges();
      this.renderClassCards();
      document.getElementById('modal-profile').classList.remove('hidden');
    },

    renderProfileSpecialBadges() {
      const wrap = document.getElementById('profile-special-showcase');
      if (!wrap) return;
      const cls = this.getClassObj();
      const { current } = this.getRankInfo(this.state.xp);
      const frameMeta = this.getAvatarFrameMeta(current.level, this.isTeacher);
      const clearedUnits = Object.values(this.state.unitProgress).filter((u) => u.bossCleared).length;
      const specialBadges = GameData.BADGES.filter((b) => b.special);
      const unlockedSpecialCount = specialBadges.filter((b) => this.state.badges.includes(b.id)).length;
      const unlockedNormal = GameData.BADGES.filter((b) => !b.special && this.state.badges.includes(b.id));

      wrap.innerHTML = `
        <div class="profile-hero-banner">
          <div class="hud-avatar-frame ${frameMeta.cls}" title="${frameMeta.name}" style="width:66px; height:66px;">
            ${PixelSprites.render(cls.sprite, 52)}
            ${frameMeta.badge ? `<span class="avatar-frame-crest" aria-hidden="true">${frameMeta.badge}</span>` : ''}
            ${this.isTeacher ? '<span class="avatar-teacher-ribbon" aria-hidden="true">MASTER</span>' : ''}
          </div>
          <div style="flex:1; min-width:210px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="pixel-title" style="font-size:1rem; color:var(--cyan);">${this.escHtml(this.state.profile.name || 'ผู้เล่นใหม่')}</span>
              <span class="hud-badge-lv">LV.${current.level}</span>
              ${this.isTeacher ? '<span class="teacher-badge">👑 ครูผู้สอน</span>' : ''}
            </div>
            <div style="font-size:0.82rem; color:var(--amber); margin-top:2px;">${current.title} • ${frameMeta.name}</div>
            <div class="profile-hero-stats">
              <span class="profile-stat-chip">⚡ ${this.state.xp} XP</span>
              <span class="profile-stat-chip">🪙 ${this.state.coins} BitCoins</span>
              <span class="profile-stat-chip">🚩 ผ่าน ${clearedUnits}/${GameData.UNITS.length} หน่วย</span>
              <span class="profile-stat-chip">🏅 เหรียญตรา ${this.state.badges.length}/${GameData.BADGES.length}</span>
              <span class="profile-stat-chip">🔥 สตรีคตอบถูกต่อเนื่อง ${this.bossAnswerStreak} ข้อ</span>
            </div>
          </div>
        </div>

        <div class="profile-special-wrap">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <div style="font-weight:700; color:var(--amber); font-size:0.95rem;">✨ คลังเหรียญตราพิเศษ (Special Prestige Badges)</div>
            <span class="res-pill" style="font-size:0.78rem;">ปลดล็อกแล้ว ${unlockedSpecialCount}/${specialBadges.length} เหรียญ</span>
          </div>
          <div class="profile-special-grid">
            ${specialBadges.map((b) => {
              const unlocked = this.state.badges.includes(b.id);
              const isMythic = b.rarity === 'MYTHIC';
              return `
                <div class="special-badge-card ${unlocked ? 'unlocked' : ''} ${isMythic ? 'is-mythic' : ''}" style="--sb-color:${b.color};">
                  <div class="special-badge-icon">${b.icon}</div>
                  <div style="min-width:0;">
                    <span class="special-badge-rarity rarity-${b.rarity || 'RARE'}">${b.rarity || 'SPECIAL'}</span>
                    <div style="font-weight:700; font-size:0.84rem; line-height:1.25;">${b.name}</div>
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-top:2px; line-height:1.3;">${b.desc}</div>
                    <div style="font-size:0.72rem; margin-top:4px; font-weight:700; color:${unlocked ? 'var(--emerald)' : 'var(--amber)'};">
                      ${unlocked ? '✔ ปลดล็อกแล้ว' : '🔒 ยังไม่ปลดล็อก'}
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${unlockedNormal.length > 0 ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #334155; font-size:0.78rem; color:var(--text-muted);">
              <b>🏅 เหรียญตราปกติที่ได้รับ (${unlockedNormal.length}/${GameData.BADGES.length - specialBadges.length}):</b>
              <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
                ${unlockedNormal.map((b) => `<span class="profile-stat-chip" title="${b.desc}">${b.icon} ${b.name}</span>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `;
    },

    renderClassCards() {
      const grid = document.getElementById('class-select-grid');
      grid.innerHTML = GameData.CLASSES.map((c) => `
        <div class="class-card ${this.selectedClassTemp === c.id ? 'selected' : ''}" onclick="App.selectClass('${c.id}')">
          <div style="display:flex; justify-content:center; margin-bottom:6px;">
            ${PixelSprites.render(c.sprite, 64)}
          </div>
          <div style="font-weight:700; color:${c.color};">${c.name}</div>
          <div class="class-th-name" style="font-size:0.85rem; color:#fff;">${c.thName}</div>
          <div style="font-size:0.75rem; color:var(--text-muted); margin-top:6px;">${c.perk}</div>
        </div>
      `).join('');
    },

    selectClass(id) {
      soundFX.playSelect();
      this.selectedClassTemp = id;
      this.renderClassCards();
    },

    /* ---------------- AUTHENTICATION (STUDENT ID + FIREBASE) ---------------- */
    openAuthModal(tab = 'login') {
      this.updateCloudBadge();
      this.renderAuthClassCards();
      this.switchAuthTab(tab);
      this.showAuthError('');
      document.getElementById('modal-auth').classList.remove('hidden');
    },

    switchAuthTab(tab) {
      soundFX.playSelect();
      const isLogin = tab === 'login';
      document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
      document.getElementById('auth-tab-register').classList.toggle('active', !isLogin);
      document.getElementById('auth-pane-login').classList.toggle('hidden', !isLogin);
      document.getElementById('auth-pane-register').classList.toggle('hidden', isLogin);
      this.showAuthError('');
    },

    renderAuthClassCards() {
      const grid = document.getElementById('auth-class-grid');
      if (!grid) return;
      grid.innerHTML = GameData.CLASSES.map((c) => `
        <div class="class-card ${this.selectedAuthClass === c.id ? 'selected' : ''}" onclick="App.selectAuthClass('${c.id}')">
          <div style="display:flex; justify-content:center; margin-bottom:6px;">
            ${PixelSprites.render(c.sprite, 56)}
          </div>
          <div style="font-weight:700; color:${c.color}; font-size:0.9rem;">${c.name}</div>
          <div class="class-th-name" style="font-size:0.82rem; color:#fff;">${c.thName}</div>
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:4px;">${c.perk}</div>
        </div>
      `).join('');
    },

    selectAuthClass(id) {
      soundFX.playSelect();
      this.selectedAuthClass = id;
      this.renderAuthClassCards();
    },

    showAuthError(msg) {
      const box = document.getElementById('auth-error-box');
      if (!box) return;
      if (!msg) {
        box.classList.add('hidden');
        box.textContent = '';
      } else {
        box.classList.remove('hidden');
        box.textContent = `⚠️ ${msg}`;
      }
    },

    async submitLogin() {
      const sid = document.getElementById('auth-login-sid').value.trim();
      const pass = document.getElementById('auth-login-pass').value;
      const btn = document.getElementById('btn-login-submit');
      this.showAuthError('');
      if (!sid || !pass) {
        this.showAuthError('กรุณากรอกรหัสนักศึกษาและรหัสผ่านให้ครบถ้วน');
        return;
      }

      btn.disabled = true;
      btn.textContent = '⏳ กำลังตรวจสอบ...';
      const res = await FirebaseService.loginStudent({ studentId: sid, password: pass });
      btn.disabled = false;
      btn.textContent = '🔑 เข้าสู่ระบบทันที';

      if (!res.ok) {
        soundFX.playPlayerHurt();
        this.showAuthError(res.error);
        return;
      }

      this.currentUid = res.uid;
      this.isTeacher = Boolean(res.isTeacher);
      this.applyLoadedState(res.state, res.studentId);
      this.loadBossStreak();
      this.ensureTeacherDefaultProfile(res.studentId);
      this.syncDailyReset();
      await this.refreshCloudCourseData();
      this.closeModal('modal-auth');
      this.renderHUD();
      this.renderDashboard();
      if (!this.state.profile.created) {
        this.openProfileModal(true);
      } else {
        this.closeModal('modal-profile');
      }
      soundFX.playPowerUp();
      this.toast(`🔑 เข้าสู่ระบบสำเร็จ! ยินดีต้อนรับ ${this.state.profile.name || res.studentId} (${this.state.profile.classRoom || ''})${this.isTeacher ? ' [สิทธิ์ครูผู้สอน]' : ''}`);
    },

    async submitRegister() {
      const sid = document.getElementById('auth-reg-sid').value.trim();
      const name = document.getElementById('auth-reg-name').value.trim();
      const room = document.getElementById('auth-reg-room').value.trim() || 'ห้อง 2/1';
      const pass = document.getElementById('auth-reg-pass').value;
      const pass2 = document.getElementById('auth-reg-pass2').value;
      const btn = document.getElementById('btn-reg-submit');
      this.showAuthError('');

      if (!sid || !name || !pass) {
        this.showAuthError('กรุณากรอกรหัสนักศึกษา ชื่อ-นามสกุล และรหัสผ่านให้ครบถ้วน');
        return;
      }
      if (pass !== pass2) {
        this.showAuthError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        return;
      }

      const fresh = createDefaultState();
      const cls = this.getClassObj(this.selectedAuthClass);
      fresh.profile = {
        name,
        studentId: sid,
        classRoom: room,
        heroClass: this.selectedAuthClass,
        created: true
      };
      fresh.hp = cls.baseHp;
      if (this.selectedAuthClass === 'paladin') {
        fresh.inventory.shield = (fresh.inventory.shield || 0) + 1;
      }
      fresh.badges = ['first_login'];

      btn.disabled = true;
      btn.textContent = '⏳ กำลังสร้างบัญชี...';
      const res = await FirebaseService.registerStudent({
        studentId: sid,
        password: pass,
        name,
        classRoom: room,
        heroClass: this.selectedAuthClass,
        initialState: fresh
      });
      btn.disabled = false;
      btn.textContent = '🚀 ลงทะเบียนและเริ่มผจญภัย!';

      if (!res.ok) {
        soundFX.playPlayerHurt();
        this.showAuthError(res.error);
        return;
      }

      this.currentUid = res.uid;
      this.isTeacher = Boolean(res.isTeacher);
      this.applyLoadedState(res.state || fresh, res.studentId);
      this.loadBossStreak();
      this.ensureTeacherDefaultProfile(res.studentId);
      await this.refreshCloudCourseData();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        this.syncLeaderboardEntry();
      } catch (e) { /* ignore */ }
      this.closeModal('modal-auth');
      this.closeModal('modal-profile');
      this.renderHUD();
      this.renderDashboard();
      soundFX.playLevelUp();
      this.toast(`🎉 ลงทะเบียนสำเร็จ! ยินดีต้อนรับ ${name} (${room})`);
    },

    async quickDemoLogin() {
      soundFX.playSelect();
      const demoId = '6720901099';
      this.showAuthError('');
      const fresh = createDefaultState();
      fresh.profile = {
        name: 'ผู้ทดลองเล่น (โหมดเดโม)',
        studentId: demoId,
        classRoom: 'โหมดทดลองเล่น',
        heroClass: 'paladin',
        created: true
      };
      fresh.hp = 130;
      fresh.coins = 150;
      fresh.badges = ['first_login'];
      this.currentUid = null;
      this.isTeacher = false;
      this.courseDataReady = true;
      this.state = fresh;
      this.bossAnswerStreak = 0;
      this.closeModal('modal-auth');
      this.renderHUD();
      this.renderDashboard();
      soundFX.playPowerUp();
      this.toast('⚡ เข้าสู่โหมดทดลองเล่นเดโมแล้ว (เข้าเล่นได้ครบทุกแมพ • ไม่บันทึกลงฐานข้อมูล)');
    },

    async logoutStudent() {
      if (!this.currentUid) {
        this.openAuthModal('login');
        return;
      }
      if (!confirm('ต้องการออกจากระบบเพื่อสลับบัญชีนักศึกษาหรือไม่?')) return;
      this.stopBattleTimer();
      this.saveState(true);
      if (global.FirebaseService) {
        if (typeof FirebaseService.unsubscribeLockedUnits === 'function') {
          FirebaseService.unsubscribeLockedUnits();
        }
        if (typeof FirebaseService.unsubscribeStudentDoc === 'function') {
          FirebaseService.unsubscribeStudentDoc();
        }
        await FirebaseService.flushSave();
        await FirebaseService.logout();
      }
      this.currentUid = null;
      this.isTeacher = false;
      this.lockedUnits = [];
      this.state = createDefaultState();
      this.closeModal('modal-profile');
      this.closeModal('modal-teacher');
      this.stageExpanded = false;
      this.stageFontZoom = 'normal';
      this.showWorldMap();
      this.applyStagePresentationState();
      this.renderHUD();
      this.renderDashboard();
      this.openAuthModal('login');
      this.toast('🚪 ออกจากระบบเรียบร้อยแล้ว');
    },

    fillDemoStudent() {
      soundFX.playSelect();
      document.getElementById('inp-name').value = 'นายณัฐวุฒิ นักเครือข่าย';
      document.getElementById('inp-room').value = 'ห้อง 2/1';
    },

    saveProfile() {
      const name = document.getElementById('inp-name').value.trim();
      const sid = this.state.profile.studentId || document.getElementById('inp-sid').value.trim();
      const room = document.getElementById('inp-room').value.trim() || 'ห้อง 2/1';
      if (!name || !sid) {
        alert('กรุณากรอกชื่อ-นามสกุลก่อนบันทึก');
        return;
      }
      const isNew = !this.state.profile.created;
      this.state.profile = {
        name,
        studentId: sid,
        classRoom: room,
        heroClass: this.selectedClassTemp,
        created: true
      };
      if (isNew) {
        const stats = this.getPlayerStats();
        this.state.hp = stats.maxHp;
        if (this.selectedClassTemp === 'paladin') {
          this.state.inventory.shield = (this.state.inventory.shield || 0) + 1;
        }
        this.unlockBadge('first_login');
      } else {
        const stats = this.getPlayerStats();
        if (this.state.hp > stats.maxHp) this.state.hp = stats.maxHp;
      }
      this.saveState(true);
      this.closeModal('modal-profile');
      this.renderHUD();
      this.renderDashboard();
      soundFX.playPowerUp();
      this.toast(`บันทึกข้อมูล ${name} เรียบร้อย!`);
    },

    closeModal(id) {
      soundFX.playSelect();
      document.getElementById(id).classList.add('hidden');
    },

    toggleTeacherModalExpand() {
      soundFX.playSelect();
      const modal = document.getElementById('modal-teacher');
      const btn = document.getElementById('btn-teacher-expand');
      if (!modal) return;
      const expanded = modal.classList.toggle('teacher-modal-expanded');
      if (btn) btn.textContent = expanded ? '🗗 ย่อหน้าต่าง' : '⛶ เต็มจอ';
    },

    toggleSFX() {
      const on = soundFX.toggleSFX();
      document.getElementById('btn-sfx').textContent = on ? '🔊 SFX' : '🔇 SFX';
    },

    toggleBGM() {
      const on = soundFX.toggleBGM();
      document.getElementById('btn-bgm').textContent = on ? '🎵 BGM:ON' : '🎵 BGM';
      document.getElementById('btn-bgm').classList.toggle('px-btn-cyan', on);
    },

    toggleCRT() {
      this.state.crt = !this.state.crt;
      document.body.classList.toggle('crt-active', this.state.crt);
      this.saveState();
    },

    /* ---------------- DASHBOARD / WORLD MAP ---------------- */
    showWorldMap() {
      soundFX.playSelect();
      this.stopBattleTimer();
      this.clearLabTimers();
      this.battle = null;
      this.touchHpRegenTimestamp();
      document.getElementById('view-stage').classList.add('hidden');
      document.getElementById('view-dashboard').classList.remove('hidden');
      this.stageExpanded = false;
      this.applyStagePresentationState();
      this.renderHUD();
      this.renderDashboard();
    },

    isDemoAccount() {
      const sid = String((this.state && this.state.profile && this.state.profile.studentId) || '').trim().toLowerCase();
      return sid === '6720901099' || sid === 'demo';
    },

    canBypassUnitLocks() {
      return Boolean(this.isTeacher || this.isDemoAccount());
    },

    isUnitLocked(unitId) {
      return Array.isArray(this.lockedUnits) && this.lockedUnits.includes(Number(unitId));
    },

    continueNextUnit() {
      for (let i = 1; i <= GameData.UNITS.length; i++) {
        if (!this.canBypassUnitLocks() && this.isUnitLocked(i)) continue;
        if (!this.state.unitProgress[i] || !this.state.unitProgress[i].bossCleared) {
          this.openUnit(i);
          return;
        }
      }
      const firstOpen = GameData.UNITS.find((u) => this.canBypassUnitLocks() || !this.isUnitLocked(u.id));
      if (firstOpen) this.openUnit(firstOpen.id);
      else this.toast('🔒 ขณะนี้หน่วยการเรียนรู้ทั้งหมดถูกล็อกโดยครูผู้สอน');
    },

    renderDashboard() {
      // Render 10 Units
      const grid = document.getElementById('units-grid');
      grid.innerHTML = GameData.UNITS.map((u) => {
        const prog = this.state.unitProgress[u.id] || { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 };
        const starsStr = '★'.repeat(prog.stars) + '☆'.repeat(3 - prog.stars);
        const locked = !this.isDemoAccount() && this.isUnitLocked(u.id);
        return `
          <div class="unit-card ${prog.bossCleared ? 'cleared' : ''} ${locked ? 'locked' : ''}" onclick="App.openUnit(${u.id})">
            <div>
              <div class="unit-card-head">
                <div>
                  <span class="unit-code" style="color:${u.color};">${u.code}</span>
                  ${locked ? '<span class="unit-lock-pill">🔒 ล็อกโดยครู</span>' : ''}
                  <h3 style="margin-top:8px; font-size:1.05rem;">${u.title}</h3>
                </div>
                <div class="unit-boss-preview">${PixelSprites.render(u.boss.sprite, 52)}</div>
              </div>
              <p style="font-size:0.84rem; color:var(--text-muted); margin-top:8px;">${u.subtitle}</p>
            </div>
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.82rem; margin-bottom:8px;">
                <span>Lab: ${prog.labCleared ? '<b style="color:var(--emerald)">✔ ผ่านแล้ว</b>' : '<span style="color:var(--amber)">รอทำแล็บ</span>'}</span>
                <span>Boss: ${prog.bossCleared ? '<b style="color:var(--emerald)">✔ ปราบแล้ว</b>' : '<span style="color:var(--crimson)">ยังไม่ปราบ</span>'}</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; border-top:2px dashed #334155; padding-top:8px;">
                <span class="stars-row" style="color:var(--amber);">${starsStr}</span>
                ${locked
                  ? `<span class="px-btn px-btn-sm" style="border-color:var(--crimson); color:#fca5a5;">${this.isTeacher ? '🔒 ล็อก (ครูเข้าดูได้)' : '🔒 ถูกล็อก'}</span>`
                  : `<span class="px-btn px-btn-cyan px-btn-sm">${prog.bossCleared ? '🔁 เล่นซ้ำ' : '⚔️ เข้าภารกิจ'}</span>`
                }
              </div>
            </div>
          </div>
        `;
      }).join('');

      // Render Daily Quests
      const dqList = document.getElementById('daily-quests-list');
      dqList.innerHTML = GameData.DAILY_QUESTS.map((q) => {
        const val = this.state.daily[q.metric] || 0;
        const done = val >= q.target;
        const claimed = this.state.daily.claimed.includes(q.id);
        return `
          <div class="quest-item ${done && !claimed ? 'ready' : ''}">
            <div style="display:flex; justify-content:space-between; gap:8px; font-size:0.88rem; font-weight:700;">
              <span>${q.title}</span>
              <span style="color:var(--cyan);">${Math.min(val, q.target)}/${q.target}</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.78rem;">
              <span style="color:var(--amber);">รางวัล: +${q.rewardXp} XP, +${q.rewardCoins} 🪙</span>
              ${claimed
                ? '<span style="color:var(--emerald); font-weight:700;">✔ รับแล้ว</span>'
                : (done
                  ? `<button class="px-btn px-btn-amber px-btn-sm" onclick="App.claimDailyQuest('${q.id}')">รับรางวัล!</button>`
                  : '<span style="color:var(--text-muted);">กำลังทำ...</span>')}
            </div>
          </div>
        `;
      }).join('');

      // Render Badges
      document.getElementById('badge-counter-text').textContent = `${this.state.badges.length}/${GameData.BADGES.length}`;
      const bGrid = document.getElementById('badges-grid');
      bGrid.innerHTML = GameData.BADGES.map((b) => {
        const unlocked = this.state.badges.includes(b.id);
        return `
          <div class="badge-slot ${unlocked ? 'unlocked' : ''} ${b.special ? 'badge-special' : ''}" onclick="App.showBadgeTip('${b.id}')" title="${b.name}: ${b.desc}">
            <span>${b.icon}</span>
            <span class="badge-label">${b.name}</span>
          </div>
        `;
      }).join('');
    },

    showBadgeTip(id) {
      soundFX.playSelect();
      const b = GameData.BADGES.find((x) => x.id === id);
      if (!b) return;
      const unlocked = this.state.badges.includes(id);
      document.getElementById('badge-detail-tip').innerHTML =
        `${b.icon} <b>${b.name}</b> — ${b.desc} (${unlocked ? '<span style="color:var(--emerald)">ปลดล็อกแล้ว ✔</span>' : '<span style="color:var(--amber)">ยังไม่ปลดล็อก</span>'})`;
    },

    claimDailyQuest(id) {
      const q = GameData.DAILY_QUESTS.find((x) => x.id === id);
      if (!q || this.state.daily.claimed.includes(id)) return;
      if ((this.state.daily[q.metric] || 0) < q.target) return;
      this.state.daily.claimed.push(id);
      this.addRewards(q.rewardXp, q.rewardCoins, `ภารกิจรายวัน: ${q.title}`);
      this.renderDashboard();
    },

    /* ---------------- UNIT STAGE (CODEX / LAB / BOSS) ---------------- */
    openUnit(unitId) {
      if (!this.canBypassUnitLocks() && !this.courseDataReady) {
        this.toast('⏳ กำลังซิงก์สถานะบทเรียนจากระบบ กรุณารอสักครู่...');
        return;
      }
      if (!this.canBypassUnitLocks() && this.isUnitLocked(unitId)) {
        soundFX.playPlayerHurt();
        this.toast(`🔒 หน่วยการเรียนรู้ที่ ${unitId} ถูกล็อกโดยครูผู้สอนชั่วคราว (รอครูปลดล็อกก่อนเข้าเรียน)`);
        return;
      }
      soundFX.playSelect();
      this.currentUnitId = unitId;
      this.stopBattleTimer();
      this.clearLabTimers();
      const unit = GameData.UNITS.find((u) => u.id === unitId);
      if (!unit) return;

      document.getElementById('view-dashboard').classList.add('hidden');
      document.getElementById('view-stage').classList.remove('hidden');

      document.getElementById('stage-unit-code').textContent = unit.code;
      document.getElementById('stage-unit-code').style.color = unit.color;
      document.getElementById('stage-unit-title').textContent = unit.title;
      document.getElementById('stage-unit-sub').textContent = `${unit.zoneName} — ${unit.subtitle}`;

      this.refreshStageBadges();
      this.renderCodex(unit);
      this.renderLab(unit);
      const hasSkill = Boolean(GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unit.id]);
      const tabSkill = document.getElementById('tab-skill');
      const tabBoss = document.getElementById('tab-boss');
      if (tabSkill) tabSkill.classList.toggle('hidden', !hasSkill);
      if (tabBoss) tabBoss.textContent = hasSkill ? '4. ⚔️ ศึกดวลบอส 16-Bit (Quiz Battle)' : '3. ⚔️ ศึกดวลบอส 16-Bit (Quiz Battle)';
      this.renderSkillExercise(unit);
      this.renderBossLobby(unit);
      this.switchStageTab('codex');
      this.applyStagePresentationState();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    refreshStageBadges() {
      const prog = this.state.unitProgress[this.currentUnitId];
      document.getElementById('stage-lab-status').innerHTML = prog.labCleared
        ? '🔬 Lab: <b style="color:var(--emerald)">ผ่านแล้ว</b>'
        : '🔬 Lab: <span style="color:var(--amber)">ยังไม่ผ่าน</span>';
      document.getElementById('stage-boss-status').innerHTML = prog.bossCleared
        ? `👾 Boss: <b style="color:var(--emerald)">ปราบแล้ว (${'★'.repeat(prog.stars)})</b>`
        : '👾 Boss: <span style="color:var(--crimson)">ยังไม่ปราบ</span>';
    },

    applyStagePresentationState() {
      const stageEl = document.getElementById('view-stage');
      const isStageOpen = Boolean(stageEl && !stageEl.classList.contains('hidden'));
      const isExpanded = Boolean(this.stageExpanded && isStageOpen);

      document.body.classList.toggle('stage-teaching-mode', isExpanded);
      document.body.classList.toggle('stage-zoom-lg', isStageOpen && this.stageFontZoom === 'lg');
      document.body.classList.toggle('stage-zoom-xl', isStageOpen && this.stageFontZoom === 'xl');

      const expandBtn = document.getElementById('btn-stage-expand');
      if (expandBtn) {
        expandBtn.textContent = this.stageExpanded ? '🗗 ย่อหน้าจอ' : '⛶ ขยายเต็มจอ';
        expandBtn.classList.toggle('px-btn-emerald', Boolean(this.stageExpanded));
        expandBtn.classList.toggle('px-btn-cyan', !this.stageExpanded);
      }

      const fontBtn = document.getElementById('btn-stage-font');
      if (fontBtn) {
        const zoomLabels = {
          normal: '🔎 ตัวอักษร: ปกติ',
          lg: '🔎 ตัวอักษร: ใหญ่',
          xl: '🔎 ตัวอักษร: ใหญ่มาก'
        };
        fontBtn.textContent = zoomLabels[this.stageFontZoom] || zoomLabels.normal;
      }
    },

    toggleStageExpand() {
      soundFX.playSelect();
      this.stageExpanded = !this.stageExpanded;
      this.applyStagePresentationState();
      if (this.stageExpanded) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      this.toast(
        this.stageExpanded
          ? '🖥️ ขยายบทเรียนเต็มจอโหมดสอนแล้ว (กด Esc เพื่อย่อ)'
          : '🗗 กลับสู่มุมมองปกติแล้ว'
      );
    },

    cycleStageFontSize() {
      soundFX.playSelect();
      const order = ['normal', 'lg', 'xl'];
      const nextIdx = (order.indexOf(this.stageFontZoom) + 1) % order.length;
      this.stageFontZoom = order[nextIdx];
      this.applyStagePresentationState();
      const toastLabels = {
        normal: '🔎 ขนาดตัวอักษรบทเรียน: ปกติ',
        lg: '🔎 ขนาดตัวอักษรบทเรียน: ใหญ่ (เหมาะสำหรับสอนหน้าห้อง)',
        xl: '🔎 ขนาดตัวอักษรบทเรียน: ใหญ่มาก (ขยายพิเศษชัดเจนสุด)'
      };
      this.toast(toastLabels[this.stageFontZoom] || toastLabels.normal);
    },

    switchStageTab(tab) {
      soundFX.playSelect();
      this.currentTab = tab;
      ['codex', 'lab', 'skill', 'boss'].forEach((t) => {
        const tabEl = document.getElementById(`tab-${t}`);
        const bodyEl = document.getElementById(`stage-body-${t}`);
        if (tabEl) tabEl.classList.toggle('active', t === tab);
        if (bodyEl) bodyEl.classList.toggle('hidden', t !== tab);
      });
      if (tab !== 'boss') this.stopBattleTimer();
      if (tab !== 'lab') this.clearLabTimers();
    },

    /* ---------------- SKILL EXERCISES (UNITS 1 & 2) ---------------- */
    getSkillStorageKey(unitId) {
      const sid = this.state.profile.studentId || 'guest';
      return `netquest_skill_v1_${sid}_u${unitId}`;
    },

    loadSkillAnswers(unitId) {
      try {
        const raw = localStorage.getItem(this.getSkillStorageKey(unitId));
        return raw ? JSON.parse(raw) : { answers: {}, completed: false };
      } catch (e) {
        return { answers: {}, completed: false };
      }
    },

    saveSkillField(unitId, fieldId, value) {
      const data = this.loadSkillAnswers(unitId);
      data.answers[fieldId] = value;
      try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(data)); } catch (e) { /* ignore */ }
    },

    renderSkillExercise(unit) {
      const el = document.getElementById('stage-body-skill');
      if (!el) return;
      const ex = GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unit.id];
      if (!ex) {
        el.innerHTML = '';
        return;
      }
      const saved = this.loadSkillAnswers(unit.id);
      const ans = saved.answers || {};
      const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <div>
              <h3 style="color:var(--cyan);">📝 ${ex.title}</h3>
              <p style="font-size:0.86rem; color:var(--text-muted); margin-top:4px;">${ex.instruction}</p>
            </div>
            <span id="skill-status-pill" class="res-pill" style="color:${saved.completed ? 'var(--emerald)' : 'var(--amber)'};">
              ${saved.completed ? '✔ บันทึกและตรวจแล้ว' : '✏️ รอทำแบบฝึกทักษะ'}
            </span>
          </div>

          <div id="skill-teacher-grade-banner" class="hidden" style="margin-bottom:12px;"></div>
          <div style="display:flex; flex-direction:column; gap:14px; margin-top:14px;">
            ${ex.connectorPart ? '<h4 style="color:var(--amber); border-bottom:2px solid var(--border-dim); padding-bottom:6px;">ตอนที่ 1 ให้นักเรียนตอบคำถามต่อไปนี้</h4>' : ''}
            ${ex.writtenSections.map((sec) => `
              <div class="pixel-box" style="padding:14px;">
                <div style="font-weight:700; color:#f8fafc; margin-bottom:10px;">${sec.no}. ${sec.prompt}</div>
                <div style="display:flex; flex-direction:column; gap:10px;">
                  ${sec.items.map((it) => `
                    <div>
                      <label style="font-size:0.84rem; color:var(--cyan); display:block; margin-bottom:4px;">${it.label}</label>
                      ${it.multiline
                        ? `<textarea id="sk-${it.id}" class="px-textarea" rows="3" placeholder="${esc(it.placeholder)}" oninput="App.saveSkillField(${unit.id}, '${it.id}', this.value)">${esc(ans[it.id])}</textarea>`
                        : `<input id="sk-${it.id}" class="px-input" value="${esc(ans[it.id])}" placeholder="${esc(it.placeholder)}" oninput="App.saveSkillField(${unit.id}, '${it.id}', this.value)" />`
                      }
                      <div class="skill-model-ans hidden" style="margin-top:6px; padding:8px 10px; background:rgba(16,185,129,0.12); border-left:3px solid var(--emerald); font-size:0.82rem; color:#a7f3d0;">
                        💡 <b>แนวคำตอบ:</b> ${it.model}
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            `).join('')}

            ${ex.connectorPart ? `
              <div class="pixel-box" style="padding:14px;">
                <h4 style="color:var(--amber); margin-bottom:10px;">${ex.connectorPart.title}</h4>
                <div style="overflow-x:auto;">
                  <table class="pixel-table">
                    <thead>
                      <tr>
                        <th style="width:60px;">ข้อที่</th>
                        <th style="width:180px;">รูปภาพ</th>
                        <th>ชื่อหัวต่อ</th>
                        <th>สายที่ใช้</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${ex.connectorPart.rows.map((row) => {
                        const nKey = `u2_p2_n_${row.no}`;
                        const cKey = `u2_p2_c_${row.no}`;
                        return `
                          <tr id="sk-conn-row-${row.no}">
                            <td><b>${row.no}</b></td>
                            <td><div style="display:inline-block; border:2px solid var(--border-dim);">${row.svg}</div></td>
                            <td>
                              <select id="sk-${nKey}" class="px-select" onchange="App.saveSkillField(${unit.id}, '${nKey}', this.value)">
                                <option value="">-- เลือกชื่อหัวต่อ --</option>
                                ${ex.connectorPart.nameOptions.map((opt) => `<option value="${opt}" ${ans[nKey] === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                              </select>
                              <div class="skill-model-ans hidden" style="margin-top:4px; font-size:0.78rem; color:#6ee7b7;">เฉลย: ${row.ansName}</div>
                            </td>
                            <td>
                              <select id="sk-${cKey}" class="px-select" onchange="App.saveSkillField(${unit.id}, '${cKey}', this.value)">
                                <option value="">-- เลือกสายที่ใช้ --</option>
                                ${ex.connectorPart.cableOptions.map((opt) => `<option value="${opt}" ${ans[cKey] === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                              </select>
                              <div class="skill-model-ans hidden" style="margin-top:4px; font-size:0.78rem; color:#6ee7b7;">เฉลย: ${row.ansCable}</div>
                            </td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}

            ${Array.isArray(ex.matchingParts) ? ex.matchingParts.map((mp) => `
              <div class="pixel-box" style="padding:14px;">
                <h4 style="color:var(--amber); margin-bottom:10px;">${mp.title}</h4>
                <div style="overflow-x:auto;">
                  <table class="pixel-table">
                    <thead>
                      <tr>
                        <th style="width:52px;">ข้อ</th>
                        <th>รายการ / คำถาม</th>
                        <th style="width:230px;">คำตอบที่จับคู่</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${mp.rows.map((row) => `
                        <tr id="sk-match-row-${row.id}">
                          <td><b>${row.no}</b></td>
                          <td style="text-align:left;">${row.prompt}</td>
                          <td>
                            <select id="sk-${row.id}" class="px-select" onchange="App.saveSkillField(${unit.id}, '${row.id}', this.value)">
                              <option value="">-- เลือกคำตอบ --</option>
                              ${mp.options.map((opt) => `<option value="${opt.value}" ${ans[row.id] === opt.value ? 'selected' : ''}>${opt.label}</option>`).join('')}
                            </select>
                            <div class="skill-model-ans hidden" style="margin-top:4px; font-size:0.78rem; color:#6ee7b7;">เฉลย: ${row.ans}</div>
                          </td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `).join('') : ''}
          </div>

          <div id="skill-feedback-box" style="margin-top:14px; font-size:0.88rem; color:var(--text-muted);"></div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
            <button id="btn-skill-submit" class="px-btn px-btn-emerald" onclick="App.submitSkillExercise(${unit.id})">✔ ส่งงานให้ครูและตรวจคำตอบ</button>
            <button id="btn-skill-unsubmit" class="px-btn px-btn-crimson hidden" onclick="App.unsubmitSkillExercise(${unit.id})">↩️ ยกเลิกการส่งเพื่อแก้ไขคำตอบ</button>
            <button class="px-btn px-btn-cyan" onclick="App.printSkillWorksheet(${unit.id}, App.activeSkillSubmission && App.activeSkillSubmission.unitId === ${unit.id} ? App.activeSkillSubmission : null)">🖨️ พิมพ์ใบงาน / บันทึก PDF</button>
            <button class="px-btn px-btn-amber" onclick="App.toggleSkillModelAnswers()">💡 เปิด/ซ่อนแนวคำตอบ (เฉลย)</button>
            <button id="btn-skill-clear" class="px-btn px-btn-sm" onclick="App.clearSkillAnswers(${unit.id})">🧹 ล้างคำตอบ</button>
          </div>
        </div>
      `;
      this.activeSkillSubmission = null;
      this.hydrateStudentSkillCloudStatus(unit.id);
      el.querySelectorAll('.skill-model-ans').forEach((ansEl) => {
        const block = (ev) => {
          ev.preventDefault();
          if (ev.type === 'copy' || ev.type === 'cut' || ev.type === 'contextmenu') {
            this.toast('🚫 ห้ามคัดลอกแนวคำตอบ (กรุณาอ่านทำความเข้าใจแล้วพิมพ์ตอบด้วยตนเอง)');
          }
          return false;
        };
        ansEl.addEventListener('copy', block);
        ansEl.addEventListener('cut', block);
        ansEl.addEventListener('contextmenu', block);
        ansEl.addEventListener('selectstart', block);
        ansEl.addEventListener('dragstart', block);
      });
    },

    evaluateSkillAnswers(unitId, answersMap) {
      const ex = GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unitId];
      if (!ex) return { itemResults: {}, writtenMatched: 0, writtenTotal: 0, part2Correct: 0, part2Total: 0, autoPct: 0, suggestedScore10: 0 };
      const ans = answersMap || {};
      const itemResults = {};
      let writtenMatched = 0;
      let writtenTotal = 0;

      ex.writtenSections.forEach((sec) => {
        sec.items.forEach((it) => {
          writtenTotal++;
          const text = String(ans[it.id] || '').trim().toLowerCase();
          const kws = Array.isArray(it.keywords) ? it.keywords : [];
          const hit = text.length > 0 && (kws.length === 0 || kws.some((k) => text.includes(k.toLowerCase())));
          if (hit) writtenMatched++;
          itemResults[it.id] = { filled: text.length > 0, matched: hit };
        });
      });

      let part2Correct = 0;
      let part2Total = 0;
      if (ex.connectorPart) {
        part2Total = ex.connectorPart.rows.length;
        ex.connectorPart.rows.forEach((row) => {
          const nVal = ans[`u2_p2_n_${row.no}`] || '';
          const cVal = ans[`u2_p2_c_${row.no}`] || '';
          if (nVal === row.ansName && cVal === row.ansCable) part2Correct++;
        });
      }
      if (Array.isArray(ex.matchingParts)) {
        ex.matchingParts.forEach((mp) => {
          mp.rows.forEach((row) => {
            part2Total++;
            if ((ans[row.id] || '') === row.ans) part2Correct++;
          });
        });
      }

      const writtenRatio = writtenTotal > 0 ? writtenMatched / writtenTotal : 1;
      const part2Ratio = part2Total > 0 ? part2Correct / part2Total : 1;
      const combined = part2Total > 0 ? (writtenRatio * 0.6 + part2Ratio * 0.4) : writtenRatio;
      const autoPct = Math.round(combined * 100);
      const suggestedScore10 = Math.max(0, Math.min(10, Math.round(combined * 10)));
      return { itemResults, writtenMatched, writtenTotal, part2Correct, part2Total, autoPct, suggestedScore10 };
    },

    applySkillLockState(sub) {
      const container = document.getElementById('stage-body-skill');
      if (!container) return;
      const isGraded = Boolean(sub && sub.status === 'graded');
      const isSubmitted = Boolean(sub && sub.status === 'submitted');
      const locked = isGraded || isSubmitted;

      container.querySelectorAll('input, textarea, select').forEach((field) => {
        field.disabled = locked;
        field.style.opacity = locked ? '0.78' : '1';
      });

      const btnSubmit = document.getElementById('btn-skill-submit');
      const btnUnsubmit = document.getElementById('btn-skill-unsubmit');
      const btnClear = document.getElementById('btn-skill-clear');
      if (btnSubmit) btnSubmit.classList.toggle('hidden', locked);
      if (btnClear) btnClear.classList.toggle('hidden', locked);
      if (btnUnsubmit) btnUnsubmit.classList.toggle('hidden', !isSubmitted);
    },

    async hydrateStudentSkillCloudStatus(unitId) {
      if (!global.FirebaseService || !this.currentUid) {
        this.activeSkillSubmission = null;
        this.applySkillLockState(null);
        return;
      }
      const sub = await FirebaseService.fetchStudentSkillSubmission(this.currentUid, unitId);
      if (this.currentUnitId !== unitId) return;
      this.activeSkillSubmission = sub || null;
      const banner = document.getElementById('skill-teacher-grade-banner');
      const pill = document.getElementById('skill-status-pill');

      if (sub && sub.answers) {
        // Hydrate answers from Cloud if user logged in on another device, and persist locally so unsubmit never loses text
        const localSaved = this.loadSkillAnswers(unitId);
        let localUpdated = false;
        Object.entries(sub.answers).forEach(([key, val]) => {
          const field = document.getElementById(`sk-${key}`);
          if (field && !field.value && val) field.value = val;
          if (val && !localSaved.answers[key]) {
            localSaved.answers[key] = val;
            localUpdated = true;
          }
        });
        if (localUpdated || !localSaved.completed) {
          localSaved.completed = true;
          try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(localSaved)); } catch (e) { /* ignore */ }
        }
      }

      if (!sub) {
        if (banner) {
          banner.classList.add('hidden');
          banner.innerHTML = '';
        }
        if (pill) {
          pill.textContent = '✏️ รอทำแบบฝึกทักษะ';
          pill.style.color = 'var(--amber)';
        }
        this.applySkillLockState(null);
        return;
      }

      if (sub.status === 'graded' && typeof sub.teacherScore === 'number' && sub.teacherScore >= 0) {
        if (sub.teacherScore >= 8) {
          const hadMaster = this.state.badges.includes('skill_master');
          this.unlockBadge('skill_master');
          if (!hadMaster) {
            this.saveState();
            this.renderHUD();
          }
        }
        if (banner) {
          banner.classList.remove('hidden');
          banner.innerHTML = `
            <div style="padding:12px 14px; background:rgba(16,185,129,0.16); border:2px solid var(--emerald); font-size:0.88rem;">
              <b style="color:#4ade80;">✅ ครูผู้สอนตรวจแบบฝึกทักษะนี้แล้ว! คะแนนที่ได้: ${sub.teacherScore} / 10 คะแนน</b>
              <div style="font-size:0.8rem; color:#fde68a; margin-top:4px;">🔒 ใบงานนี้ได้รับคะแนนแล้ว ไม่สามารถแก้ไขหรือส่งซ้ำได้ (สามารถพิมพ์ใบงาน PDF หรือดูแนวคำตอบได้)</div>
              ${sub.teacherComment ? `<div style="margin-top:4px; color:#e2e8f0;">💬 ความเห็นครู: ${this.escHtml(sub.teacherComment)}</div>` : ''}
            </div>
          `;
        }
        if (pill) {
          pill.textContent = `🔒 ครูตรวจแล้ว (${sub.teacherScore}/10)`;
          pill.style.color = 'var(--emerald)';
        }
      } else {
        if (banner) {
          banner.classList.remove('hidden');
          banner.innerHTML = `
            <div style="padding:10px 14px; background:rgba(56,189,248,0.12); border:2px solid var(--cyan); font-size:0.84rem; color:#bae6fd;">
              ☁️ ส่งงานให้ครูเรียบร้อยแล้วเมื่อ <b>${this.escHtml(sub.submittedAt || '-')}</b> (คะแนนแนะนำเบื้องต้น: <b>${Math.round((sub.autoScore || 0) / 10)}/10</b> — รอครูตรวจ)
              <div style="margin-top:4px; font-size:0.8rem; color:#cbd5e1;">หากต้องการแก้ไขคำตอบ กดปุ่ม <b>↩️ ยกเลิกการส่งเพื่อแก้ไขคำตอบ</b> ด้านล่างก่อนครูตรวจ</div>
            </div>
          `;
        }
        if (pill) {
          pill.textContent = '☁️ ส่งงานแล้ว (รอครูตรวจ)';
          pill.style.color = 'var(--cyan)';
        }
      }
      this.applySkillLockState(sub);
    },

    async unsubmitSkillExercise(unitId) {
      if (this.activeSkillSubmission && this.activeSkillSubmission.status === 'graded') {
        soundFX.playPlayerHurt();
        alert('ครูตรวจและให้คะแนนใบงานนี้แล้ว ไม่สามารถยกเลิกการส่งหรือแก้ไขได้');
        return;
      }
      if (!confirm(`ต้องการยกเลิกการส่งแบบฝึกทักษะบทที่ ${unitId} เพื่อกลับไปแก้ไขคำตอบหรือไม่?\n(คำตอบเดิมที่คุณพิมพ์ไว้จะยังคงอยู่ครบ)`)) return;
      if (this.isDemoAccount()) {
        this.activeSkillSubmission = null;
        this.applySkillLockState(null);
        this.toast('⚡ โหมดเดโม: สามารถแก้ไขคำตอบได้เลย');
        return;
      }
      const res = await FirebaseService.unsubmitSkillExercise(this.currentUid, unitId);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถยกเลิกการส่งได้');
        return;
      }
      this.activeSkillSubmission = null;
      const fb = document.getElementById('skill-feedback-box');
      if (fb) fb.innerHTML = `<div style="color:#facc15;">↩️ ยกเลิกการส่งใบงานบทที่ ${unitId} เรียบร้อยแล้ว สามารถแก้ไขคำตอบและกดส่งใหม่ได้เลย</div>`;
      soundFX.playSelect();
      this.toast(`↩️ ยกเลิกการส่งบทที่ ${unitId} แล้ว — แก้ไขคำตอบได้เลย`);
      await this.hydrateStudentSkillCloudStatus(unitId);
    },

    printSkillWorksheet(unitId, customSubmission = null) {
      const ex = GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unitId];
      if (!ex) return;
      const saved = this.loadSkillAnswers(unitId);
      const ans = customSubmission ? (customSubmission.answers || {}) : (saved.answers || {});
      const studentName = customSubmission ? customSubmission.name : (this.state.profile.name || 'ผู้เรียน');
      const studentId = customSubmission ? customSubmission.studentId : (this.state.profile.studentId || '-');
      const classRoom = customSubmission ? customSubmission.classRoom : (this.state.profile.classRoom || '-');
      const tScore = customSubmission && customSubmission.status === 'graded' && customSubmission.teacherScore >= 0
        ? `${customSubmission.teacherScore} / 10` : '________ / 10';
      const tComment = customSubmission && customSubmission.teacherComment ? customSubmission.teacherComment : '........................................................................';
      const esc = (v) => String(v || '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br/>');

      const printEl = document.getElementById('skill-print-area');
      if (!printEl) return;
      printEl.innerHTML = `
        <div style="border:2px solid #0f172a; padding:18px; color:#0f172a; background:#fff;">
          <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:12px;">
            <div style="font-size:0.9rem; font-weight:700;">รายวิชาระบบเครือข่ายคอมพิวเตอร์ — วิทยาลัยเทคนิคจันทบุรี</div>
            <h2 style="margin:6px 0 4px; font-size:1.25rem;">${ex.title}</h2>
            <div style="font-size:0.88rem;">
              ชื่อ-นามสกุล: <b>${esc(studentName)}</b> &nbsp;|&nbsp; รหัสนักศึกษา: <b>${esc(studentId)}</b> &nbsp;|&nbsp; ห้อง: <b>${esc(classRoom)}</b> &nbsp;|&nbsp; วันที่พิมพ์: <b>${todayKey()}</b>
            </div>
          </div>

          ${ex.writtenSections.map((sec) => `
            <div style="margin-bottom:12px;">
              <div style="font-weight:700; margin-bottom:4px;">${sec.no}. ${sec.prompt}</div>
              ${sec.items.map((it) => `
                <div style="margin-left:14px; margin-bottom:5px; font-size:0.9rem;">
                  <b>${it.label}</b> ${esc(ans[it.id] || '(ยังไม่ได้ตอบ)')}
                </div>
              `).join('')}
            </div>
          `).join('')}

          ${ex.connectorPart ? `
            <div style="margin-top:14px;">
              <div style="font-weight:700; margin-bottom:6px;">${ex.connectorPart.title}</div>
              <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                <thead>
                  <tr style="background:#e2e8f0;">
                    <th style="border:1px solid #0f172a; padding:6px;">ข้อ</th>
                    <th style="border:1px solid #0f172a; padding:6px;">รูปภาพ</th>
                    <th style="border:1px solid #0f172a; padding:6px;">ชื่อหัวต่อ</th>
                    <th style="border:1px solid #0f172a; padding:6px;">สายที่ใช้</th>
                  </tr>
                </thead>
                <tbody>
                  ${ex.connectorPart.rows.map((row) => `
                    <tr>
                      <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${row.no}</td>
                      <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${row.svg}</td>
                      <td style="border:1px solid #0f172a; padding:6px;">${esc(ans[`u2_p2_n_${row.no}`] || '-')}</td>
                      <td style="border:1px solid #0f172a; padding:6px;">${esc(ans[`u2_p2_c_${row.no}`] || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : ''}

          ${Array.isArray(ex.matchingParts) ? ex.matchingParts.map((mp) => `
            <div style="margin-top:14px;">
              <div style="font-weight:700; margin-bottom:6px;">${mp.title}</div>
              <table style="width:100%; border-collapse:collapse; font-size:0.86rem;">
                <thead>
                  <tr style="background:#e2e8f0;">
                    <th style="border:1px solid #0f172a; padding:5px; width:44px;">ข้อ</th>
                    <th style="border:1px solid #0f172a; padding:5px;">รายการ</th>
                    <th style="border:1px solid #0f172a; padding:5px; width:160px;">คำตอบ</th>
                  </tr>
                </thead>
                <tbody>
                  ${mp.rows.map((row) => `
                    <tr>
                      <td style="border:1px solid #0f172a; padding:5px; text-align:center;">${row.no}</td>
                      <td style="border:1px solid #0f172a; padding:5px;">${esc(row.prompt)}</td>
                      <td style="border:1px solid #0f172a; padding:5px;">${esc(ans[row.id] || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `).join('') : ''}

          <div style="margin-top:18px; border-top:2px dashed #334155; padding-top:12px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:0.9rem;">
            <div>
              <div><b>ผลการตรวจของครูผู้สอน:</b> คะแนนที่ได้ <b>${tScore}</b></div>
              <div style="margin-top:4px;"><b>ความเห็นครู:</b> ${esc(tComment)}</div>
            </div>
            <div style="text-align:center; min-width:220px;">
              <div>ลงชื่อ .................................................... ครูผู้ตรวจ</div>
              <div style="margin-top:4px;">( นายวัชรพงษ์  สุขแช่ม )</div>
            </div>
          </div>
        </div>
      `;

      document.body.classList.add('printing-skill');
      const cleanupPrint = () => {
        document.body.classList.remove('printing-skill');
        window.removeEventListener('afterprint', cleanupPrint);
      };
      window.addEventListener('afterprint', cleanupPrint, { once: true });
      setTimeout(() => {
        window.print();
        // Fallback cleanup after print dialog closes in browsers without afterprint
        setTimeout(cleanupPrint, 2500);
      }, 80);
    },

    toggleSkillModelAnswers() {
      soundFX.playSelect();
      document.querySelectorAll('#stage-body-skill .skill-model-ans').forEach((el) => {
        el.classList.toggle('hidden');
      });
    },

    clearSkillAnswers(unitId) {
      if (this.activeSkillSubmission && (this.activeSkillSubmission.status === 'graded' || this.activeSkillSubmission.status === 'submitted')) {
        soundFX.playPlayerHurt();
        alert(this.activeSkillSubmission.status === 'graded'
          ? 'ครูตรวจและให้คะแนนแล้ว ไม่สามารถล้างหรือแก้ไขคำตอบได้'
          : 'กรุณากดยกเลิกการส่งก่อนล้างคำตอบ');
        return;
      }
      if (!confirm(`ต้องการล้างคำตอบแบบฝึกทักษะบทที่ ${unitId} ทั้งหมดหรือไม่?`)) return;
      const saved = this.loadSkillAnswers(unitId);
      saved.answers = {};
      try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(saved)); } catch (e) { /* ignore */ }
      const unit = GameData.UNITS.find((u) => u.id === unitId);
      if (unit) this.renderSkillExercise(unit);
      this.toast('🧹 ล้างคำตอบเรียบร้อยแล้ว');
    },

    async submitSkillExercise(unitId) {
      if (this.activeSkillSubmission && this.activeSkillSubmission.status === 'graded') {
        soundFX.playPlayerHurt();
        alert('ครูตรวจและให้คะแนนใบงานนี้แล้ว ไม่สามารถแก้ไขหรือส่งซ้ำได้');
        return;
      }
      const ex = GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unitId];
      if (!ex) return;
      const saved = this.loadSkillAnswers(unitId);
      const fb = document.getElementById('skill-feedback-box');

      let missingWritten = 0;
      ex.writtenSections.forEach((sec) => {
        sec.items.forEach((it) => {
          const val = (document.getElementById(`sk-${it.id}`)?.value || '').trim();
          saved.answers[it.id] = val;
          if (!val) missingWritten++;
        });
      });

      let connCorrect = 0;
      let connTotal = 0;
      if (ex.connectorPart) {
        connTotal = ex.connectorPart.rows.length;
        ex.connectorPart.rows.forEach((row) => {
          const nKey = `u2_p2_n_${row.no}`;
          const cKey = `u2_p2_c_${row.no}`;
          const nVal = document.getElementById(`sk-${nKey}`)?.value || '';
          const cVal = document.getElementById(`sk-${cKey}`)?.value || '';
          saved.answers[nKey] = nVal;
          saved.answers[cKey] = cVal;
          const ok = nVal === row.ansName && cVal === row.ansCable;
          if (ok) connCorrect++;
          const tr = document.getElementById(`sk-conn-row-${row.no}`);
          if (tr) tr.style.background = ok ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.16)';
        });
      }
      if (Array.isArray(ex.matchingParts)) {
        ex.matchingParts.forEach((mp) => {
          mp.rows.forEach((row) => {
            connTotal++;
            const val = document.getElementById(`sk-${row.id}`)?.value || '';
            saved.answers[row.id] = val;
            const ok = val === row.ans;
            if (ok) connCorrect++;
            const tr = document.getElementById(`sk-match-row-${row.id}`);
            if (tr) tr.style.background = ok ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.16)';
          });
        });
      }

      if (missingWritten > 0) {
        soundFX.playPlayerHurt();
        try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(saved)); } catch (e) { /* ignore */ }
        fb.innerHTML = `<div style="color:#fda4af;">⚠️ ยังตอบคำถามข้อเขียนไม่ครบ (เหลืออีก ${missingWritten} ช่อง) กรุณากรอกให้ครบก่อนส่งตรวจนะครับ</div>`;
        return;
      }

      if ((ex.connectorPart || (Array.isArray(ex.matchingParts) && ex.matchingParts.length > 0)) && connCorrect < connTotal) {
        soundFX.playPlayerHurt();
        try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(saved)); } catch (e) { /* ignore */ }
        fb.innerHTML = `<div style="color:#facc15;">🔎 ส่วนจับคู่/รูปภาพ ถูก <b>${connCorrect}/${connTotal} ข้อ</b> — แถวสีแดงยังมีจุดผิด ลองปรับคำตอบแล้วกดตรวจอีกครั้งนะ!</div>`;
        return;
      }

      const evalRes = this.evaluateSkillAnswers(unitId, saved.answers);
      const firstComplete = !saved.completed && !saved.rewarded && !this.activeSkillSubmission;
      saved.completed = true;
      saved.rewarded = true;
      try { localStorage.setItem(this.getSkillStorageKey(unitId), JSON.stringify(saved)); } catch (e) { /* ignore */ }

      let cloudMsg = '';
      if (this.isDemoAccount()) {
        cloudMsg = ' | ⚡ โหมดเดโม: ทดสอบตรวจคำตอบได้ทันที (ไม่มีการบันทึกลงฐานข้อมูล)';
      } else if (global.FirebaseService && this.currentUid) {
        const res = await FirebaseService.submitSkillExercise({
          uid: this.currentUid,
          unitId,
          studentId: this.state.profile.studentId || 'guest',
          name: this.state.profile.name || 'ผู้เรียน',
          classRoom: this.state.profile.classRoom || '-',
          answers: saved.answers,
          autoScore: evalRes.autoPct,
          part2Score: connCorrect,
          part2Total: connTotal
        });
        if (res.ok) {
          const isCloudMode = FirebaseService.isCloud();
          cloudMsg = isCloudMode
            ? ' | ☁️ ส่งใบงานขึ้นระบบให้ครูตรวจเรียบร้อยแล้ว!'
            : ' | 💾 บันทึกใบงานในระบบเครื่องนี้เรียบร้อยแล้ว!';
          const hadSub = this.state.badges.includes('skill_submitter');
          this.unlockBadge('skill_submitter');
          if (!hadSub) {
            this.saveState();
            this.renderHUD();
          }
        } else {
          cloudMsg = ` | ⚠️ ส่งขึ้น Cloud ไม่สำเร็จ (${res.error || 'ตรวจสอบอินเทอร์เน็ต'}) แต่บันทึกไว้ในเครื่องแล้ว`;
        }
      }

      const pill = document.getElementById('skill-status-pill');
      if (pill) {
        pill.textContent = '☁️ ส่งงานแล้ว (รอครูตรวจ)';
        pill.style.color = 'var(--cyan)';
      }

      soundFX.playPowerUp();
      fb.innerHTML = `
        <div style="color:#4ade80;">
          ✅ ส่งแบบฝึกทักษะบทเรียนที่ ${unitId} สำเร็จ!${cloudMsg}<br/>
          🤖 <b>ผลตรวจคำสำคัญเบื้องต้น (Auto-Check):</b> ตรงประเด็น ${evalRes.writtenMatched}/${evalRes.writtenTotal} ช่อง${connTotal > 0 ? ` | ตอนที่ 2 ได้ ${connCorrect}/${connTotal}` : ''} → คะแนนแนะนำเบื้องต้น <b>${evalRes.suggestedScore10}/10</b>
        </div>
      `;
      if (firstComplete) {
        this.addRewards(150, 35, `ส่งแบบฝึกทักษะบทที่ ${unitId}`);
      } else {
        this.toast(`☁️ อัปเดตและส่งแบบฝึกทักษะบทที่ ${unitId} ให้ครูเรียบร้อย!`);
      }
      this.hydrateStudentSkillCloudStatus(unitId);
    },

    renderCodex(unit) {
      const el = document.getElementById('stage-body-codex');
      const hasSkill = Boolean(GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[unit.id]);
      const facts = (GameData.UNIT_FUN_FACTS && GameData.UNIT_FUN_FACTS[unit.id]) || [];
      el.innerHTML = `
        <div class="pixel-box codex-diagram-box">
          <div style="font-weight:700; color:var(--cyan); margin-bottom:10px;">📊 แผนภาพอินโฟกราฟิกประจำหน่วย (Pixel Infographic)</div>
          ${unit.svgDiagram}
          ${unit.svgDiagram2 ? `<div style="margin-top:12px;">${unit.svgDiagram2}</div>` : ''}
        </div>
        <div class="codex-cards-grid">
          ${unit.codexCards.map((c) => `
            <div class="pixel-box codex-card">
              <h3>📌 ${c.title}</h3>
              <ul>${c.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>
            </div>
          `).join('')}
        </div>
        ${facts.length > 0 ? `
          <div class="pixel-box pixel-box-gold analogy-corner-box" style="margin-top:16px; padding:16px; background:rgba(245,158,11,0.07);">
            <h3 style="color:var(--amber); margin-bottom:10px; font-size:1rem;">💡 เกร็ดความรู้ &amp; เปรียบเทียบให้เข้าใจง่าย (Analogy Corner)</h3>
            <ul style="margin:0; padding-left:18px; display:flex; flex-direction:column; gap:8px; font-size:0.9rem; color:#e2e8f0; line-height:1.55;">
              ${facts.map((f) => `<li>${f}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
        <div style="margin-top:18px; display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap;">
          ${hasSkill ? `<button class="px-btn px-btn-cyan" onclick="App.switchStageTab('skill')">📝 ไปทำแบบฝึกทักษะบทที่ ${unit.id}</button>` : ''}
          <button class="px-btn px-btn-emerald" onclick="App.switchStageTab('lab')">ไปฝึกปฏิบัติในห้อง Lab Simulator ➜</button>
        </div>
      `;
    },

    /* ---------------- 10 INTERACTIVE PIXEL LAB SIMULATORS ---------------- */
    renderLab(unit) {
      const el = document.getElementById('stage-body-lab');
      if (unit.id === 1) this.initLab1(el);
      else if (unit.id === 2) this.initLabMedia(el);
      else if (unit.id === 3) this.initLab3(el);
      else if (unit.id === 4) this.initLab2(el);
      else if (unit.id === 5) this.initLab5(el);
      else if (unit.id === 6) this.initLabWindowsNet(el);
      else if (unit.id === 7) this.initLabNosVm(el);
      else if (unit.id === 8) this.initLab4(el);
      else if (unit.id === 9) this.initLab6(el);
      else if (unit.id === 10) this.initLabUserPerm(el);
    },

    completeUnitLab(unitId, msg) {
      const prog = this.state.unitProgress[unitId];
      const firstTime = !prog.labCleared;
      prog.labCleared = true;
      if (firstTime) {
        this.state.daily.labsCompletedToday += 1;
      }
      this.refreshStageBadges();
      this.addRewards(firstTime ? 150 : 0, firstTime ? 45 : 0, msg || `ผ่านปฏิบัติการ Lab หน่วยที่ ${unitId}`);
    },

    /* === LAB 1: Topology Architect & Fault Simulator === */
    initLab1(el) {
      this.labState[1] = { mode: 'star', links: [], faultCut: false, packetActive: false, scenarioDone: false };
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--emerald); margin-bottom:8px;">🔬 Lab 1: สถาปนิกผังเครือข่าย &amp; จำลองสายสัญญาณขาด</h3>
          <p style="color:var(--text-muted); margin-bottom:14px;">
            ภารกิจ: 1) เชื่อมสายครบทุกโหนดในผัง Star แล้วกดจำลองส่งแพ็กเก็ต + ทดลองตัดสาย เพื่อดูผลกระทบ 2) ตอบสถานการณ์เลือกเครือข่าย 4 ข้อให้ครบ
          </p>
          <div class="lab-grid-2">
            <div class="topo-board">
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.lab1SetMode('star')">⭐ Star Topology</button>
                <button class="px-btn px-btn-amber px-btn-sm" onclick="App.lab1SetMode('bus')">🚌 Bus Topology</button>
                <button class="px-btn px-btn-violet px-btn-sm" onclick="App.lab1SetMode('mesh')">🕸️ Mesh Topology</button>
              </div>
              <div id="lab1-svg-wrap"></div>
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
                <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.lab1ConnectAll()">🔌 เชื่อมสายทุกโหนด</button>
                <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.lab1SimulatePacket()">📨 ส่งแพ็กเก็ต</button>
                <button class="px-btn px-btn-crimson px-btn-sm" onclick="App.lab1ToggleFault()">✂️ จำลองสายเส้นที่ 1 ขาด</button>
              </div>
              <div id="lab1-sim-log" style="margin-top:10px; font-size:0.86rem; color:#93c5fd; min-height:42px;">
                คำแนะนำ: กด "เชื่อมสายทุกโหนด" แล้วลองกด "จำลองสายเส้นที่ 1 ขาด" เทียบระหว่าง Star กับ Bus
              </div>
            </div>

            <div class="pixel-box" style="padding:14px;">
              <h4 style="color:var(--amber); margin-bottom:10px;">📋 วิเคราะห์สถานการณ์จริง (4 ข้อ)</h4>
              <div style="display:flex; flex-direction:column; gap:10px; font-size:0.88rem;">
                <div>
                  <label>1. ห้องเรียนคอม 35 เครื่อง ต้องการสายขาด 1 เส้นแล้วไม่ล่มทั้งห้อง:</label>
                  <select id="l1-q1" class="px-select">
                    <option value="">-- เลือก --</option>
                    <option value="star">LAN - Star Topology</option>
                    <option value="bus">LAN - Bus Topology</option>
                    <option value="pan">PAN - Bluetooth</option>
                  </select>
                </div>
                <div>
                  <label>2. เชื่อมต่อนาฬิกา Smart Watch กับมือถือในระยะ 2 เมตร:</label>
                  <select id="l1-q2" class="px-select">
                    <option value="">-- เลือก --</option>
                    <option value="wan">WAN</option>
                    <option value="pan">PAN</option>
                    <option value="man">MAN</option>
                  </select>
                </div>
                <div>
                  <label>3. เชื่อมเครือข่ายวิทยาลัย 4 วิทยาเขตครอบคลุมทั้งจังหวัด:</label>
                  <select id="l1-q3" class="px-select">
                    <option value="">-- เลือก --</option>
                    <option value="pan">PAN</option>
                    <option value="man">MAN</option>
                    <option value="bus">Bus</option>
                  </select>
                </div>
                <div>
                  <label>4. ศูนย์ข้อมูลธนาคารต้องการเส้นทางสำรองทุกเครื่องต่อถึงกัน:</label>
                  <select id="l1-q4" class="px-select">
                    <option value="">-- เลือก --</option>
                    <option value="mesh">Mesh Topology</option>
                    <option value="bus">Bus Topology</option>
                    <option value="ring">Ring Topology</option>
                  </select>
                </div>
                <button class="px-btn px-btn-emerald" onclick="App.lab1Check()">✔ ตรวจผลปฏิบัติการ Lab 1</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.lab1RenderSVG();
    },

    lab1SetMode(mode) {
      soundFX.playSelect();
      this.labState[1].mode = mode;
      this.labState[1].packetActive = false;
      this.lab1RenderSVG();
    },

    lab1ConnectAll() {
      soundFX.playWireSnap();
      this.labState[1].links = [1, 2, 3, 4];
      this.lab1RenderSVG();
      document.getElementById('lab1-sim-log').textContent = `✔ เชื่อมต่อสายในผัง ${this.labState[1].mode.toUpperCase()} เรียบร้อย! ลองส่งแพ็กเก็ตหรือตัดสายดูได้เลย`;
    },

    lab1SimulatePacket() {
      if (this.labState[1].links.length < 4) {
        alert('กรุณากด "เชื่อมสายทุกโหนด" ก่อนส่งแพ็กเก็ต');
        return;
      }
      soundFX.playLaserAttack();
      this.labState[1].packetActive = true;
      this.lab1RenderSVG();
      const s = this.labState[1];
      let msg = '📨 แพ็กเก็ตวิ่งถึงทุกโหนดสมบูรณ์!';
      if (s.faultCut && s.mode === 'bus') msg = '❌ สายหลัก Bus ขาด! แพ็กเก็ตส่งไม่ได้ เครือข่ายล่มทั้งวง!';
      else if (s.faultCut && s.mode === 'star') msg = '⚠️ PC-1 สายขาด แต่ PC-2, PC-3, Server ยังส่งผ่าน Switch ได้ปกติ!';
      else if (s.faultCut && s.mode === 'mesh') msg = '✅ สายเส้น 1 ขาด แต่ Mesh วิ่งอ้อมผ่านเส้นทางสำรองได้ 100%!';
      document.getElementById('lab1-sim-log').textContent = msg;
    },

    lab1ToggleFault() {
      soundFX.playCrimp();
      this.labState[1].faultCut = !this.labState[1].faultCut;
      this.lab1RenderSVG();
      const s = this.labState[1];
      if (!s.faultCut) {
        document.getElementById('lab1-sim-log').textContent = '🔧 ซ่อมสายสัญญาณเส้นที่ 1 กลับมาใช้งานได้แล้ว';
      } else {
        this.lab1SimulatePacket();
      }
    },

    lab1RenderSVG() {
      const s = this.labState[1];
      const connected = s.links.length === 4;
      let lines = '';
      let nodes = '';

      if (s.mode === 'star') {
        if (connected) {
          lines += `<line x1="210" y1="150" x2="80" y2="65" stroke="${s.faultCut ? '#ef4444' : '#22c55e'}" stroke-width="4" stroke-dasharray="${s.faultCut ? '6,6' : 'none'}"/>`;
          lines += `<line x1="210" y1="150" x2="340" y2="65" stroke="#22c55e" stroke-width="4"/>`;
          lines += `<line x1="210" y1="150" x2="80" y2="235" stroke="#22c55e" stroke-width="4"/>`;
          lines += `<line x1="210" y1="150" x2="340" y2="235" stroke="#22c55e" stroke-width="4"/>`;
        }
        if (s.packetActive && connected) {
          lines += `<circle cx="275" cy="108" r="7" fill="#38bdf8" class="packet-dot"/>`;
          lines += `<circle cx="275" cy="192" r="7" fill="#38bdf8" class="packet-dot"/>`;
        }
        nodes = `
          <rect x="180" y="130" width="60" height="40" fill="#1d4ed8" stroke="#93c5fd" stroke-width="3"/>
          <text x="210" y="154" fill="#fff" font-size="11" text-anchor="middle" font-weight="bold">SWITCH</text>
          <rect x="52" y="45" width="56" height="36" fill="${s.faultCut ? '#7f1d1d' : '#0f766e'}" stroke="#fff" stroke-width="2"/><text x="80" y="67" fill="#fff" font-size="11" text-anchor="middle">PC-1 ${s.faultCut ? '✖' : ''}</text>
          <rect x="312" y="45" width="56" height="36" fill="#0f766e" stroke="#fff" stroke-width="2"/><text x="340" y="67" fill="#fff" font-size="11" text-anchor="middle">PC-2</text>
          <rect x="52" y="215" width="56" height="36" fill="#0f766e" stroke="#fff" stroke-width="2"/><text x="80" y="237" fill="#fff" font-size="11" text-anchor="middle">PC-3</text>
          <rect x="312" y="215" width="56" height="36" fill="#6d28d9" stroke="#fff" stroke-width="2"/><text x="340" y="237" fill="#fff" font-size="11" text-anchor="middle">SERVER</text>
        `;
      } else if (s.mode === 'bus') {
        if (connected) {
          lines += `<line x1="40" y1="150" x2="380" y2="150" stroke="${s.faultCut ? '#ef4444' : '#f59e0b'}" stroke-width="6" stroke-dasharray="${s.faultCut ? '10,8' : 'none'}"/>`;
          lines += `<line x1="90" y1="150" x2="90" y2="75" stroke="#94a3b8" stroke-width="3"/>`;
          lines += `<line x1="170" y1="150" x2="170" y2="225" stroke="#94a3b8" stroke-width="3"/>`;
          lines += `<line x1="250" y1="150" x2="250" y2="75" stroke="#94a3b8" stroke-width="3"/>`;
          lines += `<line x1="330" y1="150" x2="330" y2="225" stroke="#94a3b8" stroke-width="3"/>`;
        }
        nodes = `
          <rect x="32" y="140" width="12" height="20" fill="#ef4444"/><rect x="376" y="140" width="12" height="20" fill="#ef4444"/>
          <rect x="64" y="45" width="52" height="30" fill="${s.faultCut ? '#7f1d1d' : '#334155'}" stroke="#fff" stroke-width="2"/><text x="90" y="64" fill="#fff" font-size="10" text-anchor="middle">PC-1</text>
          <rect x="144" y="225" width="52" height="30" fill="${s.faultCut ? '#7f1d1d' : '#334155'}" stroke="#fff" stroke-width="2"/><text x="170" y="244" fill="#fff" font-size="10" text-anchor="middle">PC-2</text>
          <rect x="224" y="45" width="52" height="30" fill="${s.faultCut ? '#7f1d1d' : '#334155'}" stroke="#fff" stroke-width="2"/><text x="250" y="64" fill="#fff" font-size="10" text-anchor="middle">PC-3</text>
          <rect x="304" y="225" width="52" height="30" fill="${s.faultCut ? '#7f1d1d' : '#6d28d9'}" stroke="#fff" stroke-width="2"/><text x="330" y="244" fill="#fff" font-size="10" text-anchor="middle">SRV</text>
        `;
      } else {
        if (connected) {
          lines += `<line x1="90" y1="70" x2="330" y2="70" stroke="${s.faultCut ? '#ef4444' : '#a855f7'}" stroke-width="3" stroke-dasharray="${s.faultCut ? '6,6' : 'none'}"/>`;
          lines += `<line x1="90" y1="230" x2="330" y2="230" stroke="#a855f7" stroke-width="3"/>`;
          lines += `<line x1="90" y1="70" x2="90" y2="230" stroke="#a855f7" stroke-width="3"/>`;
          lines += `<line x1="330" y1="70" x2="330" y2="230" stroke="#a855f7" stroke-width="3"/>`;
          lines += `<line x1="90" y1="70" x2="330" y2="230" stroke="#38bdf8" stroke-width="3"/>`;
          lines += `<line x1="330" y1="70" x2="90" y2="230" stroke="#38bdf8" stroke-width="3"/>`;
        }
        if (s.packetActive && connected) {
          lines += `<circle cx="210" cy="150" r="8" fill="#22c55e" class="packet-dot"/>`;
        }
        nodes = `
          <rect x="64" y="52" width="52" height="34" fill="#6d28d9" stroke="#fff" stroke-width="2"/><text x="90" y="73" fill="#fff" font-size="10" text-anchor="middle">NODE A</text>
          <rect x="304" y="52" width="52" height="34" fill="#6d28d9" stroke="#fff" stroke-width="2"/><text x="330" y="73" fill="#fff" font-size="10" text-anchor="middle">NODE B</text>
          <rect x="64" y="212" width="52" height="34" fill="#6d28d9" stroke="#fff" stroke-width="2"/><text x="90" y="233" fill="#fff" font-size="10" text-anchor="middle">NODE C</text>
          <rect x="304" y="212" width="52" height="34" fill="#6d28d9" stroke="#fff" stroke-width="2"/><text x="330" y="233" fill="#fff" font-size="10" text-anchor="middle">NODE D</text>
        `;
      }

      document.getElementById('lab1-svg-wrap').innerHTML = `
        <svg viewBox="0 0 420 290" class="topo-svg" shape-rendering="crispEdges">
          <rect width="420" height="290" fill="#050a18"/>
          ${lines}${nodes}
        </svg>
      `;
    },

    lab1Check() {
      const a1 = document.getElementById('l1-q1').value;
      const a2 = document.getElementById('l1-q2').value;
      const a3 = document.getElementById('l1-q3').value;
      const a4 = document.getElementById('l1-q4').value;
      if (this.labState[1].links.length < 4) {
        alert('อย่าลืมกด "เชื่อมสายทุกโหนด" บนกระดานจำลองด้วยนะครับ!');
        return;
      }
      if (a1 === 'star' && a2 === 'pan' && a3 === 'man' && a4 === 'mesh') {
        this.completeUnitLab(1, 'ผ่าน Lab 1 สถาปนิกผังเครือข่าย');
      } else {
        soundFX.playPlayerHurt();
        alert('ยังมีบางข้อไม่ถูกต้อง ลองทบทวนขนาดเครือข่าย PAN/LAN/MAN/WAN และ Topology อีกครั้งนะ!');
      }
    },

    /* === LAB 2: 16-Bit RJ-45 Cable Crimper & Device Placement === */
    initLab2(el) {
      this.labState[2] = { standard: 'T568B', pins: Array(8).fill(null), crimped: false, testerPassed: false, attempts: 0 };
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--amber); margin-bottom:8px;">🔬 Lab 4: ห้องปฏิบัติการเข้าหัวสาย LAN RJ-45 &amp; ติดตั้งอุปกรณ์</h3>
          <div class="lab-grid-2">
            <div class="rj45-shell">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span style="font-weight:700; color:var(--cyan);">เลือกโหมดมาตรฐาน:</span>
                <div style="display:flex; gap:6px;">
                  <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.lab2SetStd('T568B')">T568B (มาตรฐานหลัก)</button>
                  <button class="px-btn px-btn-violet px-btn-sm" onclick="App.lab2SetStd('T568A')">T568A</button>
                </div>
              </div>
              <div id="lab2-std-hint" style="font-size:0.84rem; color:var(--amber); margin-top:8px;">
                เป้าหมายปัจจุบัน: เรียงสีสาย <b>T568B</b> จาก Pin 1 → Pin 8 ให้ถูกต้อง
              </div>

              <div class="rj45-pins-row" id="lab2-pins-row"></div>

              <div style="font-size:0.84rem; font-weight:700;">คลิกเลือกสีสายไฟเพื่อเสียบเข้าพินถัดไป (หรือคลิกที่พินเพื่อถอดออก):</div>
              <div class="wire-palette" id="lab2-wire-palette"></div>

              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
                <button class="px-btn px-btn-sm" onclick="App.lab2ResetWires()">🔄 ล้างสายใหม่</button>
                <button class="px-btn px-btn-amber px-btn-sm" onclick="App.lab2Crimp()">🗜️ บีบหัวสายด้วยคีม (Crimp)</button>
                <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.lab2RunTester()">🔦 เปิด LAN Cable Tester</button>
              </div>

              <div class="tester-box">
                <div style="display:flex; justify-content:space-between; font-size:0.82rem;">
                  <span>เครื่องทดสอบสาย LAN (RJ-45 Tester)</span>
                  <span id="lab2-tester-status" style="color:var(--text-muted);">พร้อมทดสอบ</span>
                </div>
                <div class="tester-leds" id="lab2-leds">
                  ${[1,2,3,4,5,6,7,8].map((p) => `<div id="led-${p}" class="tester-led">P${p}</div>`).join('')}
                </div>
              </div>
            </div>

            <div class="pixel-box" style="padding:14px;">
              <h4 style="color:var(--cyan); margin-bottom:10px;">🛠️ ติดตั้งอุปกรณ์เครือข่ายให้ถูกจุด</h4>
              <div style="display:flex; flex-direction:column; gap:12px; font-size:0.88rem;">
                <div>
                  <label>1. จุดรับเน็ตจากผู้ให้บริการ ISP และเชื่อมเครือข่ายต่างวง:</label>
                  <select id="l2-dev1" class="px-select">
                    <option value="">-- เลือกอุปกรณ์ --</option>
                    <option value="hub">Hub (Layer 1)</option>
                    <option value="router">Router (Layer 3)</option>
                    <option value="repeater">Repeater</option>
                  </select>
                </div>
                <div>
                  <label>2. จุดกระจายสาย UTP ในห้องปฏิบัติการ 30 เครื่อง (จำ MAC Address):</label>
                  <select id="l2-dev2" class="px-select">
                    <option value="">-- เลือกอุปกรณ์ --</option>
                    <option value="switch">Switch Layer 2</option>
                    <option value="hub">Hub</option>
                    <option value="modem">Modem 56K</option>
                  </select>
                </div>
                <div>
                  <label>3. จุดกระจายสัญญาณไร้สาย Wi-Fi สำหรับโถงอาคารเรียน:</label>
                  <select id="l2-dev3" class="px-select">
                    <option value="">-- เลือกอุปกรณ์ --</option>
                    <option value="ap">Access Point (AP)</option>
                    <option value="crimper">Crimping Tool</option>
                    <option value="nic">UTP Wall Jack</option>
                  </select>
                </div>
                <div>
                  <label>4. สายสัญญาณสำหรับเดินเชื่อมตึกไกล 700 เมตร ผ่านแนวสายไฟแรงสูง:</label>
                  <select id="l2-dev4" class="px-select">
                    <option value="">-- เลือกสายสัญญาณ --</option>
                    <option value="utp">สาย UTP Cat5e</option>
                    <option value="fiber">สาย Fiber Optic</option>
                    <option value="coax">สาย Coaxial</option>
                  </select>
                </div>
                <button class="px-btn px-btn-emerald" onclick="App.lab2VerifyAll()">✔ ส่งงาน Lab หน่วยที่ 4</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.lab2RenderPins();
    },

    lab2SetStd(std) {
      soundFX.playSelect();
      this.labState[2].standard = std;
      this.lab2ResetWires();
      document.getElementById('lab2-std-hint').innerHTML = `เป้าหมายปัจจุบัน: เรียงสีสาย <b>${std}</b> จาก Pin 1 → Pin 8 ให้ถูกต้อง`;
    },

    lab2RenderPins() {
      const s = this.labState[2];
      const pinsRow = document.getElementById('lab2-pins-row');
      pinsRow.innerHTML = s.pins.map((wireId, idx) => {
        const wire = GameData.T568B.find((w) => w.id === wireId);
        return `
          <div class="rj45-pin-slot ${wire ? 'filled' : ''}" onclick="App.lab2RemovePin(${idx})" title="คลิกเพื่อถอดสายออก">
            <span style="font-size:0.7rem; color:var(--amber);">P${idx + 1}</span>
            ${wire ? `
              <div class="wire-visual" style="background:${wire.color};">
                ${wire.stripe ? `<div class="wire-stripe" style="--stripe-color:${wire.stripe};"></div>` : ''}
              </div>
              <span style="font-size:0.65rem; text-align:center;">${wire.name}</span>
            ` : '<span style="font-size:0.7rem; color:#475569;">ว่าง</span><span></span>'}
          </div>
        `;
      }).join('');

      const palette = document.getElementById('lab2-wire-palette');
      palette.innerHTML = GameData.T568B.map((w) => {
        const used = s.pins.includes(w.id);
        return `
          <button class="wire-pick-btn" ${used || s.crimped ? 'disabled' : ''} onclick="App.lab2AddWire('${w.id}')">
            <span class="wire-swatch" style="background:${w.stripe ? `repeating-linear-gradient(45deg,${w.color},${w.color} 4px,${w.stripe} 4px,${w.stripe} 8px)` : w.color};"></span>
            <span>${w.name}</span>
          </button>
        `;
      }).join('');
    },

    lab2AddWire(id) {
      const s = this.labState[2];
      if (s.crimped) return;
      const emptyIdx = s.pins.indexOf(null);
      if (emptyIdx === -1) return;
      soundFX.playWireSnap();
      s.pins[emptyIdx] = id;
      this.lab2RenderPins();
    },

    lab2RemovePin(idx) {
      const s = this.labState[2];
      if (s.crimped || !s.pins[idx]) return;
      soundFX.playSelect();
      s.pins[idx] = null;
      this.lab2RenderPins();
    },

    lab2ResetWires() {
      soundFX.playSelect();
      this.clearLabTimers();
      const s = this.labState[2];
      s.testing = false;
      s.pins = Array(8).fill(null);
      s.crimped = false;
      s.testerPassed = false;
      const stEl = document.getElementById('lab2-tester-status');
      if (stEl) stEl.textContent = 'พร้อมทดสอบ';
      for (let p = 1; p <= 8; p++) {
        const led = document.getElementById(`led-${p}`);
        if (led) led.className = 'tester-led';
      }
      this.lab2RenderPins();
    },

    lab2Crimp() {
      const s = this.labState[2];
      if (s.pins.includes(null)) {
        alert('กรุณาใส่สายให้ครบทั้ง 8 พินก่อนบีบหัวสายด้วยคีม!');
        return;
      }
      soundFX.playCrimp();
      s.crimped = true;
      this.lab2RenderPins();
      this.toast('🗜️ ย้ำหัว RJ-45 แล้ว! กดเปิดเครื่อง LAN Cable Tester ได้เลย');
    },

    lab2RunTester() {
      const s = this.labState[2];
      if (!s.crimped) {
        alert('กรุณากด "บีบหัวสายด้วยคีม (Crimp)" ก่อนทดสอบสาย!');
        return;
      }
      if (s.testing) return;
      s.testing = true;
      this.clearLabTimers();
      s.attempts += 1;
      const targetOrder = s.standard === 'T568A' ? GameData.T568A_ORDER : GameData.T568B_ORDER;
      let allOk = true;
      for (let i = 1; i <= 8; i++) {
        const led = document.getElementById(`led-${i}`);
        if (led) led.className = 'tester-led';
      }
      const statusInit = document.getElementById('lab2-tester-status');
      if (statusInit) statusInit.textContent = 'กำลังสแกนพิน 1-8...';

      for (let i = 0; i < 8; i++) {
        const ok = s.pins[i] === targetOrder[i];
        if (!ok) allOk = false;
        this.addLabTimer(() => {
          soundFX.playTesterBeep(i + 1);
          const led = document.getElementById(`led-${i + 1}`);
          if (led) led.classList.add(ok ? 'led-ok' : 'led-fail');
          if (i === 7) {
            s.testing = false;
            s.testerPassed = allOk;
            const stEl = document.getElementById('lab2-tester-status');
            if (!stEl) return;
            if (allOk) {
              stEl.innerHTML = `<b style="color:var(--emerald)">PASS! สายตรงมาตรฐาน ${s.standard} ✔</b>`;
              if (s.attempts === 1 && s.standard === 'T568B') this.unlockBadge('perfect_crimper');
            } else {
              stEl.innerHTML = `<b style="color:var(--crimson)">FAIL! มีพินสีผิด กดล้างสายแล้วเรียงใหม่</b>`;
              s.crimped = false;
              this.lab2RenderPins();
            }
          }
        }, i * 160);
      }
    },

    lab2VerifyAll() {
      const s = this.labState[2];
      if (!s.testerPassed) {
        alert('กรุณาเข้าหัวสาย RJ-45 และทดสอบด้วย LAN Cable Tester ให้ผ่าน (PASS) ก่อนนะครับ');
        return;
      }
      const d1 = document.getElementById('l2-dev1').value;
      const d2 = document.getElementById('l2-dev2').value;
      const d3 = document.getElementById('l2-dev3').value;
      const d4 = document.getElementById('l2-dev4').value;
      if (d1 === 'router' && d2 === 'switch' && d3 === 'ap' && d4 === 'fiber') {
        this.completeUnitLab(4, 'ผ่าน Lab 4 การเข้าหัวสาย UTP กับหัวต่อ RJ-45');
      } else {
        soundFX.playPlayerHurt();
        alert('สาย RJ-45 ผ่านแล้ว! แต่อุปกรณ์เครือข่ายทางขวายังเลือกผิดบางจุด ลองตรวจสอบดูนะ');
      }
    },

    /* === LAB 3: OSI 7-Layer Tower & Encapsulation Factory === */
    initLab3(el) {
      const rows = [7, 6, 5, 4, 3, 2, 1];
      const layerOpts = [
        'Application', 'Presentation', 'Session', 'Transport', 'Network', 'Data Link', 'Physical'
      ];
      const pduOpts = ['Data', 'Segment', 'Packet', 'Frame', 'Bits'];
      const protoOpts = [
        'HTTP / DNS / FTP',
        'SSL / TLS / JPEG',
        'Session / NetBIOS',
        'TCP / UDP (Port)',
        'IP / Router',
        'MAC / Switch',
        'UTP / Fiber / Hub'
      ];

      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--violet); margin-bottom:8px;">🔬 Lab 3: หอคอย OSI 7 Layers &amp; โรงงานห่อหุ้มแพ็กเก็ต</h3>
          <p style="color:var(--text-muted); margin-bottom:12px;">
            จับคู่ชื่อชั้นสื่อสาร หน่วยข้อมูล (PDU) และโปรโตคอล/อุปกรณ์ประจำ Layer 7 ลงมาถึง Layer 1 ให้ถูกต้อง แล้วรัน Encapsulation Simulation
          </p>
          <div class="topo-board" style="margin-bottom:14px;">
            <div id="lab3-svg-wrap"></div>
          </div>
          <div class="osi-stack-list">
            ${rows.map((lvl) => `
              <div class="osi-row">
                <b style="color:var(--amber);">Layer ${lvl}</b>
                <select id="osi-name-${lvl}" class="osi-select" onchange="App.renderLab3SVG()">
                  <option value="">-- เลือกชื่อชั้น --</option>
                  ${layerOpts.map((o) => `<option value="${o}">${o}</option>`).join('')}
                </select>
                <select id="osi-pdu-${lvl}" class="osi-select" onchange="App.renderLab3SVG()">
                  <option value="">-- เลือก PDU --</option>
                  ${pduOpts.map((p) => `<option value="${p}">${p}</option>`).join('')}
                </select>
                <select id="osi-proto-${lvl}" class="osi-select" onchange="App.renderLab3SVG()">
                  <option value="">-- โปรโตคอล/อุปกรณ์ --</option>
                  ${protoOpts.map((pr) => `<option value="${pr}">${pr}</option>`).join('')}
                </select>
              </div>
            `).join('')}
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
            <button class="px-btn px-btn-emerald" onclick="App.lab3Check()">✔ ตรวจความถูกต้องและรัน Encapsulation</button>
            <button class="px-btn px-btn-sm" onclick="App.lab3AutoHint()">💡 ใบ้ L7 และ L1</button>
          </div>
          <div id="lab3-encap-box" class="pixel-box" style="margin-top:14px; padding:12px; background:#050a18; min-height:58px; font-family:var(--font-mono); color:var(--cyan);">
            สถานะโรงงานแพ็กเก็ต: รอตรวจความถูกต้องของชั้น OSI...
          </div>
        </div>
      `;
      this.renderLab3SVG();
    },

    renderLab3SVG(activeLvl = 0) {
      const wrap = document.getElementById('lab3-svg-wrap');
      if (!wrap) return;
      const expected = { 7: 'Application', 6: 'Presentation', 5: 'Session', 4: 'Transport', 3: 'Network', 2: 'Data Link', 1: 'Physical' };
      const colors = { 7: '#7c3aed', 6: '#6d28d9', 5: '#5b21b6', 4: '#2563eb', 3: '#0284c7', 2: '#0d9488', 1: '#16a34a' };
      const rowsHtml = [7, 6, 5, 4, 3, 2, 1].map((lvl, idx) => {
        const y = 18 + idx * 28;
        const nVal = document.getElementById(`osi-name-${lvl}`)?.value || '';
        const pVal = document.getElementById(`osi-pdu-${lvl}`)?.value || '';
        const ok = nVal === expected[lvl];
        const glow = activeLvl === lvl;
        const fill = glow ? '#f59e0b' : ok ? colors[lvl] : '#1e293b';
        const stroke = glow ? '#fde047' : ok ? '#4ade80' : '#475569';
        return `
          <rect x="28" y="${y}" width="310" height="22" fill="${fill}" stroke="${stroke}" stroke-width="${glow ? 3 : 2}"/>
          <text x="42" y="${y + 15}" fill="#fff" font-size="11" font-weight="bold">L${lvl}: ${nVal || '???'}</text>
          <text x="326" y="${y + 15}" fill="${ok ? '#bbf7d0' : '#94a3b8'}" font-size="10" text-anchor="end">${pVal || 'PDU ?'}</text>
        `;
      }).join('');
      wrap.innerHTML = `
        <svg viewBox="0 0 600 225" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="225" fill="#070d1d"/>
          ${rowsHtml}
          <rect x="364" y="22" width="212" height="182" fill="#0f172a" stroke="#a855f7" stroke-width="2"/>
          <text x="470" y="44" fill="#c084fc" font-size="12" font-weight="bold" text-anchor="middle">PACKET ENCAPSULATION</text>
          <rect x="394" y="58" width="152" height="24" fill="#312e81" stroke="#38bdf8"/><text x="470" y="74" fill="#e0f2fe" font-size="10" text-anchor="middle">L7-5: [ DATA ]</text>
          <rect x="386" y="88" width="168" height="24" fill="#1e3a8a" stroke="#38bdf8"/><text x="470" y="104" fill="#e0f2fe" font-size="10" text-anchor="middle">L4: [ TCP | DATA ]</text>
          <rect x="378" y="118" width="184" height="24" fill="#0c4a6e" stroke="#22d3ee"/><text x="470" y="134" fill="#e0f2fe" font-size="10" text-anchor="middle">L3: [ IP | TCP | DATA ]</text>
          <rect x="372" y="148" width="196" height="24" fill="#115e59" stroke="#4ade80"/><text x="470" y="164" fill="#dcfce7" font-size="10" text-anchor="middle">L2: [ MAC | IP | DATA | FCS ]</text>
          <text x="470" y="192" fill="#facc15" font-size="11" font-family="monospace" text-anchor="middle">L1: 10110010 01101001...</text>
        </svg>
      `;
    },

    lab3AutoHint() {
      soundFX.playSelect();
      document.getElementById('osi-name-7').value = 'Application';
      document.getElementById('osi-pdu-7').value = 'Data';
      document.getElementById('osi-proto-7').value = 'HTTP / DNS / FTP';
      document.getElementById('osi-name-1').value = 'Physical';
      document.getElementById('osi-pdu-1').value = 'Bits';
      document.getElementById('osi-proto-1').value = 'UTP / Fiber / Hub';
      this.renderLab3SVG();
      this.toast('💡 ใส่คำใบ้ Layer 7 และ Layer 1 ให้แล้ว!');
    },

    lab3Check() {
      const answerKey = {
        7: { name: 'Application', pdu: 'Data', proto: 'HTTP / DNS / FTP' },
        6: { name: 'Presentation', pdu: 'Data', proto: 'SSL / TLS / JPEG' },
        5: { name: 'Session', pdu: 'Data', proto: 'Session / NetBIOS' },
        4: { name: 'Transport', pdu: 'Segment', proto: 'TCP / UDP (Port)' },
        3: { name: 'Network', pdu: 'Packet', proto: 'IP / Router' },
        2: { name: 'Data Link', pdu: 'Frame', proto: 'MAC / Switch' },
        1: { name: 'Physical', pdu: 'Bits', proto: 'UTP / Fiber / Hub' }
      };

      let wrong = [];
      for (let l = 7; l >= 1; l--) {
        const n = document.getElementById(`osi-name-${l}`).value;
        const p = document.getElementById(`osi-pdu-${l}`).value;
        const pr = document.getElementById(`osi-proto-${l}`).value;
        if (n !== answerKey[l].name || p !== answerKey[l].pdu || pr !== answerKey[l].proto) {
          wrong.push(`L${l}`);
        }
      }

      if (wrong.length > 0) {
        soundFX.playPlayerHurt();
        document.getElementById('lab3-encap-box').innerHTML =
          `<span style="color:var(--crimson)">❌ พบจุดที่ยังไม่ถูกต้องในชั้น: ${wrong.join(', ')} (ลองเปิดดูตารางในคัมภีร์ความรู้ได้นะ)</span>`;
        return;
      }

      const steps = [
        'L7 Application: สร้างข้อมูลเว็บ [HTTP Data]',
        'L6 Presentation: เข้ารหัส TLS [Encrypted Data]',
        'L5 Session: เปิด Session ID #9941',
        'L4 Transport: ห่อ TCP Header + Port 443 → [Segment]',
        'L3 Network: ห่อ IP Header (Src/Dst IP) → [Packet]',
        'L2 Data Link: ห่อ MAC Header + FCS → [Frame]',
        'L1 Physical: แปลงเป็น Bits 01011001 ส่งข้ามสายไฟเบอร์สำเร็จ! ✔'
      ];
      this.clearLabTimers();
      const box = document.getElementById('lab3-encap-box');
      box.innerHTML = '';
      steps.forEach((st, idx) => {
        this.addLabTimer(() => {
          const curBox = document.getElementById('lab3-encap-box');
          if (!curBox) return;
          soundFX.playTesterBeep(idx + 1);
          curBox.innerHTML += `<div>▶ ${st}</div>`;
          if (idx === steps.length - 1) {
            this.completeUnitLab(3, 'ผ่าน Lab 3 หอคอย OSI 7 Layers');
          }
        }, idx * 240);
      });
    },

    /* === LAB 4: Network Doctor IPv4 & Green-Screen CLI Terminal === */
    initLab4(el) {
      this.labState[4] = { testedPing: false, allFixed: false };
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--cyan); margin-bottom:8px;">🔬 Lab 8: หมอรักษาเครือข่าย IPv4 &amp; Cyber CLI Terminal</h3>
          <p style="color:var(--text-muted); margin-bottom:12px;">
            วงเครือข่ายห้องแล็บคือ <b>192.168.10.0 /24</b> | Subnet Mask: <b>255.255.255.0</b> | Gateway Router: <b>192.168.10.1</b><br/>
            ภารกิจ: แก้ค่า IP ของ PC ทั้ง 3 เครื่องที่มีปัญหา แล้วรันคำสั่ง <code>ping 192.168.10.1</code> และ <code>ping 8.8.8.8</code> ใน Terminal!
          </p>
          <div class="topo-board" style="margin-bottom:14px;">
            <div id="lab8-svg-wrap"></div>
          </div>
          <div class="lab-grid-2">
            <div>
              <div class="pc-fix-card" id="pc-card-1">
                <div style="display:flex; justify-content:space-between;">
                  <b style="color:var(--crimson);">PC-01 (แจ้งเตือน: IP Conflict ชน Gateway!)</b>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin-top:8px;">
                  <div><small>IPv4 Address</small><input id="pc1-ip" class="pc-input" value="192.168.10.1" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Subnet Mask</small><input id="pc1-mask" class="pc-input" value="255.255.255.0" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Gateway</small><input id="pc1-gw" class="pc-input" value="192.168.10.1" oninput="App.lab4MarkDirty()" /></div>
                </div>
              </div>

              <div class="pc-fix-card" id="pc-card-2">
                <div style="display:flex; justify-content:space-between;">
                  <b style="color:var(--crimson);">PC-02 (แจ้งเตือน: อยู่คนละ Network ID!)</b>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin-top:8px;">
                  <div><small>IPv4 Address</small><input id="pc2-ip" class="pc-input" value="192.168.99.25" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Subnet Mask</small><input id="pc2-mask" class="pc-input" value="255.255.255.0" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Gateway</small><input id="pc2-gw" class="pc-input" value="192.168.10.1" oninput="App.lab4MarkDirty()" /></div>
                </div>
              </div>

              <div class="pc-fix-card" id="pc-card-3">
                <div style="display:flex; justify-content:space-between;">
                  <b style="color:var(--crimson);">PC-03 (แจ้งเตือน: ออกเน็ตไม่ได้ Gateway ผิด!)</b>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin-top:8px;">
                  <div><small>IPv4 Address</small><input id="pc3-ip" class="pc-input" value="192.168.10.30" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Subnet Mask</small><input id="pc3-mask" class="pc-input" value="255.255.255.0" oninput="App.lab4MarkDirty()" /></div>
                  <div><small>Gateway</small><input id="pc3-gw" class="pc-input" value="192.168.10.254" oninput="App.lab4MarkDirty()" /></div>
                </div>
              </div>
              <button class="px-btn px-btn-emerald" onclick="App.lab4ValidatePCs()">💾 บันทึกการตั้งค่า IP ทั้ง 3 เครื่อง</button>
            </div>

            <div class="cli-terminal">
              <div style="display:flex; justify-content:space-between; border-bottom:1px solid #10b981; padding-bottom:6px; margin-bottom:8px;">
                <span>NETQUEST CLI v2.4 (Admin)</span>
                <div style="display:flex; gap:4px; flex-wrap:wrap;">
                  <button class="px-btn px-btn-sm" onclick="App.lab4RunCmd('ipconfig')">ipconfig</button>
                  <button class="px-btn px-btn-sm" onclick="App.lab4RunCmd('ping 192.168.10.1')">ping GW</button>
                  <button class="px-btn px-btn-sm" onclick="App.lab4RunCmd('ping 8.8.8.8')">ping 8.8.8.8</button>
                </div>
              </div>
              <div id="lab4-cli-out" class="cli-output">Microsoft Windows [Version 10.0.22621]
(c) NetQuest Vocational Lab. พิมพ์คำสั่งเช่น ipconfig, ping 192.168.10.1, ping 8.8.8.8, tracert 8.8.8.8
</div>
              <div class="cli-input-row">
                <span>C:\NetTech&gt;</span>
                <input id="lab4-cli-in" class="cli-input" placeholder="พิมพ์คำสั่งแล้วกด Enter..." onkeydown="if(event.key==='Enter') App.lab4RunCmd(this.value)" />
                <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.lab4RunCmd(document.getElementById('lab4-cli-in').value)">RUN</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.renderLab8SVG(false, false, false);
    },

    renderLab8SVG(ok1 = false, ok2 = false, ok3 = false) {
      const wrap = document.getElementById('lab8-svg-wrap');
      if (!wrap) return;
      const all = ok1 && ok2 && ok3;
      const c1 = ok1 ? '#22c55e' : '#ef4444';
      const c2 = ok2 ? '#22c55e' : '#ef4444';
      const c3 = ok3 ? '#22c55e' : '#ef4444';
      wrap.innerHTML = `
        <svg viewBox="0 0 600 185" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="185" fill="#070d1d"/>
          <line x1="120" y1="38" x2="232" y2="92" stroke="${c1}" stroke-width="3" stroke-dasharray="${ok1 ? '' : '6,4'}"/>
          <line x1="120" y1="92" x2="232" y2="92" stroke="${c2}" stroke-width="3" stroke-dasharray="${ok2 ? '' : '6,4'}"/>
          <line x1="120" y1="146" x2="232" y2="92" stroke="${c3}" stroke-width="3" stroke-dasharray="${ok3 ? '' : '6,4'}"/>
          <line x1="308" y1="92" x2="386" y2="92" stroke="${all ? '#22c55e' : '#f59e0b'}" stroke-width="4"/>
          <line x1="474" y1="92" x2="520" y2="92" stroke="${all ? '#38bdf8' : '#ef4444'}" stroke-width="4" stroke-dasharray="${all ? '' : '6,4'}"/>

          <rect x="20" y="20" width="102" height="36" fill="#0f172a" stroke="${c1}" stroke-width="2"/><text x="71" y="42" fill="${c1}" font-size="11" font-weight="bold" text-anchor="middle">PC-01 ${ok1 ? '✔' : '✖'}</text>
          <rect x="20" y="74" width="102" height="36" fill="#0f172a" stroke="${c2}" stroke-width="2"/><text x="71" y="96" fill="${c2}" font-size="11" font-weight="bold" text-anchor="middle">PC-02 ${ok2 ? '✔' : '✖'}</text>
          <rect x="20" y="128" width="102" height="36" fill="#0f172a" stroke="${c3}" stroke-width="2"/><text x="71" y="150" fill="${c3}" font-size="11" font-weight="bold" text-anchor="middle">PC-03 ${ok3 ? '✔' : '✖'}</text>

          <rect x="232" y="70" width="76" height="44" fill="#1d4ed8" stroke="#93c5fd" stroke-width="2"/>
          <text x="270" y="96" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">SWITCH</text>

          <rect x="386" y="64" width="88" height="56" fill="#0f172a" stroke="#f59e0b" stroke-width="2"/>
          <text x="430" y="88" fill="#facc15" font-size="10" font-weight="bold" text-anchor="middle">GATEWAY</text>
          <text x="430" y="106" fill="#cbd5e1" font-size="9" text-anchor="middle">192.168.10.1</text>

          <rect x="520" y="64" width="66" height="56" fill="#0f172a" stroke="${all ? '#38bdf8' : '#64748b'}" stroke-width="2"/>
          <text x="553" y="88" fill="${all ? '#38bdf8' : '#94a3b8'}" font-size="10" font-weight="bold" text-anchor="middle">🌐 DNS</text>
          <text x="553" y="106" fill="#cbd5e1" font-size="9" text-anchor="middle">8.8.8.8</text>
        </svg>
      `;
    },

    lab4MarkDirty() {
      if (this.labState[4]) this.labState[4].allFixed = false;
      [1, 2, 3].forEach((n) => document.getElementById(`pc-card-${n}`)?.classList.remove('fixed'));
      this.renderLab8SVG(false, false, false);
    },

    lab4IsValidOctetHost(ip, usedIps) {
      const m = /^192\.168\.10\.(\d{1,3})$/.exec((ip || '').trim());
      if (!m) return false;
      const last = Number(m[1]);
      if (last < 2 || last > 254) return false; // .1 is gateway
      if (usedIps.includes(ip.trim())) return false;
      return true;
    },

    lab4ValidatePCs() {
      const ip1 = document.getElementById('pc1-ip').value.trim();
      const mask1 = document.getElementById('pc1-mask').value.trim();
      const gw1 = document.getElementById('pc1-gw').value.trim();

      const ip2 = document.getElementById('pc2-ip').value.trim();
      const mask2 = document.getElementById('pc2-mask').value.trim();
      const gw2 = document.getElementById('pc2-gw').value.trim();

      const ip3 = document.getElementById('pc3-ip').value.trim();
      const mask3 = document.getElementById('pc3-mask').value.trim();
      const gw3 = document.getElementById('pc3-gw').value.trim();

      const ok1 = this.lab4IsValidOctetHost(ip1, []) && mask1 === '255.255.255.0' && gw1 === '192.168.10.1';
      const ok2 = this.lab4IsValidOctetHost(ip2, [ip1]) && mask2 === '255.255.255.0' && gw2 === '192.168.10.1';
      const ok3 = this.lab4IsValidOctetHost(ip3, [ip1, ip2]) && mask3 === '255.255.255.0' && gw3 === '192.168.10.1';

      document.getElementById('pc-card-1').classList.toggle('fixed', ok1);
      document.getElementById('pc-card-2').classList.toggle('fixed', ok2);
      document.getElementById('pc-card-3').classList.toggle('fixed', ok3);
      this.renderLab8SVG(ok1, ok2, ok3);

      if (ok1 && ok2 && ok3) {
        this.labState[4].allFixed = true;
        soundFX.playPowerUp();
        this.toast('✅ แก้ไข IPv4 ของ PC ทั้ง 3 เครื่องถูกต้อง! ต่อไปกดรัน ping 8.8.8.8 เพื่อยืนยันผล');
      } else {
        soundFX.playPlayerHurt();
        alert('ยังมีบางเครื่องตั้งค่าผิด! ตรวจสอบว่า IP อยู่ในวง 192.168.10.2 - .254 ไม่ซ้ำกัน Mask 255.255.255.0 และ Gateway 192.168.10.1');
      }
    },

    lab4RunCmd(rawCmd) {
      const cmd = (rawCmd || '').trim().toLowerCase();
      if (!cmd) return;
      soundFX.playSelect();
      const inEl = document.getElementById('lab4-cli-in');
      if (inEl) inEl.value = '';
      const outEl = document.getElementById('lab4-cli-out');

      const ip1 = document.getElementById('pc1-ip').value.trim();
      const mask1 = document.getElementById('pc1-mask').value.trim();
      const gw1 = document.getElementById('pc1-gw').value.trim();
      const allFixed = this.labState[4].allFixed;

      let res = `\nC:\\NetTech> ${rawCmd}\n`;
      if (cmd === 'cls' || cmd === 'clear') {
        outEl.textContent = '';
        return;
      } else if (cmd === 'help') {
        res += 'คำสั่งที่ใช้ได้: ipconfig, ipconfig /all, ping 192.168.10.1, ping 8.8.8.8, tracert 8.8.8.8, cls';
      } else if (cmd.startsWith('ipconfig')) {
        res += `Ethernet adapter CampusLAN:\n   IPv4 Address. . . . : ${ip1}${ip1 === '192.168.10.1' ? ' (DUPLICATE!)' : ''}\n   Subnet Mask . . . . : ${mask1}\n   Default Gateway . . : ${gw1}`;
      } else if (cmd === 'ping 192.168.10.1') {
        if (allFixed || (ip1 !== '192.168.10.1' && ip1.startsWith('192.168.10.'))) {
          res += 'Reply from 192.168.10.1: bytes=32 time=1ms TTL=64\nReply from 192.168.10.1: bytes=32 time=1ms TTL=64\nPackets: Sent = 2, Received = 2, Lost = 0 (0% loss)';
        } else {
          res += 'PING: transmit failed. General failure (IP Conflict with Gateway!)';
        }
      } else if (cmd === 'ping 8.8.8.8') {
        if (allFixed) {
          res += 'Reply from 8.8.8.8: bytes=32 time=14ms TTL=117\nReply from 8.8.8.8: bytes=32 time=13ms TTL=117\n✔ เชื่อมต่ออินเทอร์เน็ตสำเร็จ 100%!';
          this.completeUnitLab(8, 'ผ่าน Lab 8 ตรวจสอบและแก้ปัญหาเครือข่าย CLI');
        } else {
          res += 'Request timed out. (กรุณาแก้ไขและกด "บันทึกการตั้งค่า IP ทั้ง 3 เครื่อง" ก่อน!)';
        }
      } else if (cmd.startsWith('tracert')) {
        res += allFixed
          ? '  1    1 ms    192.168.10.1 (Campus Gateway)\n  2    9 ms    10.250.0.1 (ISP Core)\n  3   14 ms    8.8.8.8 (Google DNS)\nTrace complete.'
          : '  1     *        *        *     Request timed out.';
      } else {
        res += `'${rawCmd}' is not recognized. พิมพ์ help เพื่อดูรายการคำสั่ง`;
      }
      outEl.textContent += res + '\n';
      outEl.scrollTop = outEl.scrollHeight;
    },

    /* === LAB 5: Wireless Wi-Fi & DHCP DORA Server Control Center === */
    initLab5(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--cyan); margin-bottom:8px;">🔬 Lab 5: ศูนย์ควบคุม Wi-Fi ความเร็วสูง &amp; DHCP Server (DORA)</h3>
          <div class="topo-board" style="margin-bottom:14px;">
            <div id="lab5-svg-wrap"></div>
          </div>
          <div class="lab-grid-2">
            <div class="pixel-box" style="padding:14px;">
              <h4 style="color:var(--amber); margin-bottom:10px;">📡 ตั้งค่า Router ไร้สาย &amp; DHCP Pool</h4>
              <div style="display:flex; flex-direction:column; gap:10px; font-size:0.88rem;">
                <div>
                  <label>1. เลือกย่านความถี่สำหรับห้อง Lab ที่มีโน้ตบุ๊กหนาแน่น 35 เครื่อง:</label>
                  <select id="l5-band" class="px-select" onchange="App.renderLab5SVG()">
                    <option value="24old">2.4 GHz (802.11b)</option>
                    <option value="5ax">5 GHz (Wi-Fi 6 / 802.11ax)</option>
                  </select>
                </div>
                <div>
                  <label>2. กรณีใช้คลื่น 2.4 GHz ต้องตั้ง Channel ชุดใดที่ไม่กวนกัน:</label>
                  <select id="l5-ch" class="px-select" onchange="App.renderLab5SVG()">
                    <option value="123">Channel 1, 2, 3</option>
                    <option value="1611">Channel 1, 6, 11</option>
                  </select>
                </div>
                <div>
                  <label>3. มาตรฐานการเข้ารหัสความปลอดภัย Wi-Fi ที่แนะนำ:</label>
                  <select id="l5-sec" class="px-select" onchange="App.renderLab5SVG()">
                    <option value="wep">WEP (64-bit)</option>
                    <option value="wpa3">WPA3-Personal / Enterprise</option>
                  </select>
                </div>
                <div>
                  <label>4. ตั้งค่า DHCP IP Pool ช่วงที่แจกให้ลูกข่าย (Gateway คือ 192.168.50.1):</label>
                  <select id="l5-pool" class="px-select" onchange="App.renderLab5SVG()">
                    <option value="bad">192.168.50.1 - 192.168.50.10 (ชน Gateway!)</option>
                    <option value="good">192.168.50.100 - 192.168.50.200 (ถูกต้อง)</option>
                  </select>
                </div>
                <button class="px-btn px-btn-emerald" onclick="App.lab5StartDORA()">🚀 บันทึกและจำลอง DHCP DORA Handshake</button>
              </div>
            </div>

            <div class="pixel-box" style="padding:14px; background:#050a18;">
              <h4 style="color:var(--emerald); margin-bottom:10px;">🔄 สถานะลำดับขั้นตอน DORA Handshake</h4>
              <div id="lab5-dora-log" style="font-family:var(--font-mono); font-size:0.86rem; display:flex; flex-direction:column; gap:8px; color:var(--text-muted);">
                <div>[รอการตั้งค่า Wi-Fi และ DHCP ทางซ้าย...]</div>
              </div>
            </div>
          </div>
        </div>
      `;
      this.renderLab5SVG(0);
    },

    renderLab5SVG(doraStep = 0) {
      const wrap = document.getElementById('lab5-svg-wrap');
      if (!wrap) return;
      const band = document.getElementById('l5-band')?.value || '24old';
      const ch = document.getElementById('l5-ch')?.value || '123';
      const sec = document.getElementById('l5-sec')?.value || 'wep';
      const pool = document.getElementById('l5-pool')?.value || 'bad';
      const secColor = sec === 'wpa3' ? '#22c55e' : '#ef4444';
      const waveColor = band === '5ax' ? '#38bdf8' : '#f59e0b';
      const doraLabels = ['รอเชื่อมต่อ', '1. DISCOVER ➜', '2. ⬅ OFFER', '3. REQUEST ➜', '4. ✔ ACK (.101)'];
      wrap.innerHTML = `
        <svg viewBox="0 0 600 185" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="185" fill="#070d1d"/>
          <rect x="26" y="42" width="136" height="96" fill="#0f172a" stroke="${waveColor}" stroke-width="3"/>
          <text x="94" y="66" fill="${waveColor}" font-size="12" font-weight="bold" text-anchor="middle">📡 WI-FI AP</text>
          <text x="94" y="88" fill="#e2e8f0" font-size="10" text-anchor="middle">${band === '5ax' ? '5 GHz Wi-Fi 6' : '2.4 GHz (802.11b)'}</text>
          <text x="94" y="106" fill="${ch === '1611' ? '#4ade80' : '#fca5a5'}" font-size="10" text-anchor="middle">Ch: ${ch === '1611' ? '1 / 6 / 11' : '1, 2, 3 (ชนกัน)'}</text>
          <text x="94" y="124" fill="${secColor}" font-size="10" font-weight="bold" text-anchor="middle">🔒 ${sec === 'wpa3' ? 'WPA3 SECURE' : 'WEP UNSAFE'}</text>

          <line x1="166" y1="90" x2="310" y2="90" stroke="${doraStep > 0 ? '#22c55e' : waveColor}" stroke-width="4" stroke-dasharray="8,6"/>
          <rect x="192" y="68" width="96" height="22" fill="#1e293b" stroke="${doraStep === 4 ? '#4ade80' : '#38bdf8'}"/>
          <text x="240" y="83" fill="#fff" font-size="10" text-anchor="middle">${doraLabels[doraStep] || doraLabels[0]}</text>

          <rect x="314" y="42" width="122" height="96" fill="#0f172a" stroke="${doraStep === 4 ? '#22c55e' : '#64748b'}" stroke-width="3"/>
          <text x="375" y="72" fill="#38bdf8" font-size="12" font-weight="bold" text-anchor="middle">💻 CLIENT</text>
          <text x="375" y="96" fill="${doraStep === 4 ? '#4ade80' : '#94a3b8'}" font-size="10" text-anchor="middle">${doraStep === 4 ? '192.168.50.101' : 'No IP Yet'}</text>
          <text x="375" y="118" fill="#cbd5e1" font-size="10" text-anchor="middle">35 Devices Lab</text>

          <rect x="454" y="42" width="122" height="96" fill="#0f172a" stroke="${pool === 'good' ? '#10b981' : '#ef4444'}" stroke-width="3"/>
          <text x="515" y="70" fill="#facc15" font-size="11" font-weight="bold" text-anchor="middle">DHCP SERVER</text>
          <text x="515" y="94" fill="${pool === 'good' ? '#4ade80' : '#fca5a5'}" font-size="10" text-anchor="middle">${pool === 'good' ? '.100 - .200 ✔' : '.1 - .10 (ชน GW!)'}</text>
          <text x="515" y="118" fill="#94a3b8" font-size="10" text-anchor="middle">GW: .50.1</text>
        </svg>
      `;
    },

    lab5StartDORA() {
      const band = document.getElementById('l5-band').value;
      const ch = document.getElementById('l5-ch').value;
      const sec = document.getElementById('l5-sec').value;
      const pool = document.getElementById('l5-pool').value;

      if (band !== '5ax' || ch !== '1611' || sec !== 'wpa3' || pool !== 'good') {
        soundFX.playPlayerHurt();
        alert('การตั้งค่ายังไม่เหมาะสม! แนะนำเลือก 5 GHz (Wi-Fi 6), Channel 1/6/11, เข้ารหัส WPA3 และ Pool .100-.200');
        return;
      }

      const steps = [
        { k: 'D - DISCOVER', m: 'Client Broadcast: มี DHCP Server ในวง 192.168.50.0 ไหม?', c: '#38bdf8' },
        { k: 'O - OFFER', m: 'DHCP Server: เสนอให้ใช้ IP 192.168.50.101 /24 (GW .1)', c: '#10b981' },
        { k: 'R - REQUEST', m: 'Client: ตกลงครับ ขอเช่าใช้ IP 192.168.50.101!', c: '#a855f7' },
        { k: 'A - ACKNOWLEDGE', m: 'DHCP Server: อนุมัติ! Client เชื่อมต่อ Wi-Fi 6 (WPA3) สำเร็จ!', c: '#facc15' }
      ];
      this.clearLabTimers();
      const log = document.getElementById('lab5-dora-log');
      log.innerHTML = '';
      steps.forEach((st, idx) => {
        this.addLabTimer(() => {
          const curLog = document.getElementById('lab5-dora-log');
          if (!curLog) return;
          soundFX.playTesterBeep(idx + 2);
          this.renderLab5SVG(idx + 1);
          curLog.innerHTML += `<div style="border:2px solid ${st.c}; padding:8px; color:#e2e8f0; background:#0f172a;"><b style="color:${st.c}">${st.k}</b><br/>${st.m}</div>`;
          if (idx === steps.length - 1) {
            this.completeUnitLab(5, 'ผ่าน Lab 5 Wi-Fi & DHCP DORA');
          }
        }, idx * 280);
      });
    },

    /* === LAB 6: Pixel Firewall Defender === */
    initLab6(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <h3 style="color:var(--crimson); margin-bottom:8px;">🔬 Lab 9: ป้อมปราการ Windows Defender Firewall</h3>
          <p style="color:var(--text-muted); margin-bottom:12px;">
            ตั้งกฎ Firewall (ALLOW / DENY) สำหรับพอร์ตบริการของวิทยาลัยให้ปลอดภัย ก่อนคลื่นแพ็กเก็ตโจมตีจะบุกเข้ามา!
          </p>
          <div class="topo-board" style="margin-bottom:14px;">
            <div id="lab9-svg-wrap"></div>
          </div>
          <div class="lab-grid-2">
            <div>
              <table class="pixel-table">
                <thead>
                  <tr><th>Port / Service</th><th>ความเสี่ยง / การใช้งาน</th><th>กฎ Firewall</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td><b>Port 443 (HTTPS)</b></td>
                    <td>เว็บระบบทะเบียนนักศึกษาแบบเข้ารหัส</td>
                    <td><select id="fw-443" class="px-select" onchange="App.renderLab9SVG()"><option value="ALLOW">ALLOW (อนุญาต)</option><option value="DENY" selected>DENY (บล็อก)</option></select></td>
                  </tr>
                  <tr>
                    <td><b>Port 23 (Telnet)</b></td>
                    <td>รีโมตแบบ Plain-text ไม่เข้ารหัส</td>
                    <td><select id="fw-23" class="px-select" onchange="App.renderLab9SVG()"><option value="ALLOW" selected>ALLOW (อนุญาต)</option><option value="DENY">DENY (บล็อก)</option></select></td>
                  </tr>
                  <tr>
                    <td><b>Port 22 (SSH)</b></td>
                    <td>รีโมตแอดมินแบบเข้ารหัสปลอดภัย</td>
                    <td><select id="fw-22" class="px-select" onchange="App.renderLab9SVG()"><option value="ALLOW">ALLOW (อนุญาต)</option><option value="DENY" selected>DENY (บล็อก)</option></select></td>
                  </tr>
                  <tr>
                    <td><b>Port 445 (SMB WAN)</b></td>
                    <td>ช่องโหว่ยอดนิยมแพร่กระจาย Ransomware</td>
                    <td><select id="fw-445" class="px-select" onchange="App.renderLab9SVG()"><option value="ALLOW" selected>ALLOW (อนุญาต)</option><option value="DENY">DENY (บล็อก)</option></select></td>
                  </tr>
                  <tr>
                    <td><b>Port 53 (DNS)</b></td>
                    <td>แปลงชื่อโดเมนเว็บไซต์ให้เครือข่าย</td>
                    <td><select id="fw-53" class="px-select" onchange="App.renderLab9SVG()"><option value="ALLOW">ALLOW (อนุญาต)</option><option value="DENY" selected>DENY (บล็อก)</option></select></td>
                  </tr>
                </tbody>
              </table>
              <button class="px-btn px-btn-crimson" style="margin-top:12px;" onclick="App.lab6Simulate()">🛡️ เปิด Firewall สกัดการโจมตี!</button>
            </div>

            <div class="pixel-box" style="padding:14px; background:#050a18;">
              <h4 style="color:var(--amber); margin-bottom:10px;">📡 บันทึกการตรวจจับ Packet (Firewall Log)</h4>
              <div id="lab6-fw-log" style="font-family:var(--font-mono); font-size:0.84rem; color:var(--text-muted); display:flex; flex-direction:column; gap:6px;">
                <div>รอการตั้งค่ากฎ Firewall ทั้ง 5 พอร์ต...</div>
              </div>
            </div>
          </div>
        </div>
      `;
      this.renderLab9SVG();
    },

    renderLab9SVG() {
      const wrap = document.getElementById('lab9-svg-wrap');
      if (!wrap) return;
      const ports = [
        { id: 'fw-443', label: 'HTTPS :443', safe: 'ALLOW', y: 24 },
        { id: 'fw-23', label: 'Telnet :23', safe: 'DENY', y: 58 },
        { id: 'fw-22', label: 'SSH :22', safe: 'ALLOW', y: 92 },
        { id: 'fw-445', label: 'SMB :445', safe: 'DENY', y: 126 },
        { id: 'fw-53', label: 'DNS :53', safe: 'ALLOW', y: 160 }
      ];
      const rows = ports.map((p) => {
        const val = document.getElementById(p.id)?.value || 'DENY';
        const allow = val === 'ALLOW';
        const lineColor = allow ? '#22c55e' : '#ef4444';
        return `
          <rect x="24" y="${p.y}" width="112" height="24" fill="#1e293b" stroke="${p.safe === 'DENY' ? '#f59e0b' : '#38bdf8'}"/>
          <text x="80" y="${p.y + 16}" fill="#fff" font-size="10" text-anchor="middle">${p.label}</text>
          <line x1="138" y1="${p.y + 12}" x2="254" y2="${p.y + 12}" stroke="${lineColor}" stroke-width="3"/>
          ${allow
            ? `<line x1="344" y1="${p.y + 12}" x2="454" y2="${p.y + 12}" stroke="#22c55e" stroke-width="3"/><text x="400" y="${p.y + 8}" fill="#4ade80" font-size="9" text-anchor="middle">ALLOW ➜</text>`
            : `<text x="398" y="${p.y + 16}" fill="#ef4444" font-size="10" font-weight="bold" text-anchor="middle">🛡️ BLOCKED</text>`}
        `;
      }).join('');
      wrap.innerHTML = `
        <svg viewBox="0 0 600 202" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="202" fill="#070d1d"/>
          ${rows}
          <rect x="256" y="18" width="86" height="170" fill="#7f1d1d" stroke="#ef4444" stroke-width="3"/>
          <text x="299" y="96" fill="#fff" font-size="12" font-weight="bold" text-anchor="middle">FIREWALL</text>
          <text x="299" y="114" fill="#fde047" font-size="10" text-anchor="middle">WINDOWS</text>
          <rect x="458" y="42" width="118" height="120" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
          <text x="517" y="98" fill="#38bdf8" font-size="12" font-weight="bold" text-anchor="middle">🏫 CAMPUS</text>
          <text x="517" y="118" fill="#cbd5e1" font-size="10" text-anchor="middle">INTERNAL LAN</text>
        </svg>
      `;
    },

    lab6Simulate() {
      const r443 = document.getElementById('fw-443').value;
      const r23 = document.getElementById('fw-23').value;
      const r22 = document.getElementById('fw-22').value;
      const r445 = document.getElementById('fw-445').value;
      const r53 = document.getElementById('fw-53').value;

      const log = document.getElementById('lab6-fw-log');
      const ok = r443 === 'ALLOW' && r23 === 'DENY' && r22 === 'ALLOW' && r445 === 'DENY' && r53 === 'ALLOW';

      if (!ok) {
        soundFX.playPlayerHurt();
        log.innerHTML = `
          <div style="color:var(--crimson);">❌ ALERT! การตั้งค่า Firewall ยังมีช่องโหว่หรือบล็อกบริการจำเป็น:</div>
          <div>- HTTPS (443), SSH (22), DNS (53) ควร ALLOW</div>
          <div>- Telnet (23 ไม่เข้ารหัส) และ SMB WAN (445 เสี่ยง Ransomware) ควร DENY!</div>
        `;
        return;
      }

      const waves = [
        '✔ ALLOW TCP:443 — นักศึกษาเข้าใช้งานเว็บทะเบียนแบบ HTTPS สำเร็จ',
        '🛡️ BLOCKED TCP:23 — ป้องกันบอตพยายามเจาะรหัส Telnet สำเร็จ!',
        '✔ ALLOW TCP:22 — ผู้ดูแลระบบเชื่อมต่อ SSH เข้ารหัสสำเร็จ',
        '🛡️ BLOCKED TCP:445 — สกัดมัลแวร์ Ransomware จากภายนอกสำเร็จ!',
        '✔ ALLOW UDP:53 — ระบบ DNS แปลงชื่อโดเมนทำงานราบรื่น'
      ];
      this.clearLabTimers();
      log.innerHTML = '';
      waves.forEach((w, idx) => {
        this.addLabTimer(() => {
          const curLog = document.getElementById('lab6-fw-log');
          if (!curLog) return;
          soundFX.playTesterBeep(idx + 3);
          curLog.innerHTML += `<div style="color:${w.startsWith('🛡️') ? '#fbbf24' : '#4ade80'}">${w}</div>`;
          if (idx === waves.length - 1) {
            this.completeUnitLab(9, 'ผ่าน Lab 9 Windows Firewall & ป้องกันภัยคุกคาม');
          }
        }, idx * 240);
      });
    },

    /* === LAB 2 (NEW): Media, Device & Connector Engineering Lab === */
    initLabMedia(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <div class="lab-title-row">
            <div>
              <h3 style="color:var(--amber);">🔌 Lab 2: วิศวกรเลือกอุปกรณ์ สื่อนำสัญญาณ และหัวต่อ</h3>
              <p style="font-size:0.86rem; color:var(--text-muted);">วิเคราะห์โจทย์งานติดตั้งจริง 4 สถานการณ์ แล้วเลือกอุปกรณ์ สื่อกลาง และหัวต่อสัญญาณให้เหมาะสมครบทุกข้อ</p>
            </div>
          </div>
          <div class="topo-board" style="margin-top:10px;">
            <div id="lab-media-svg-wrap"></div>
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px; margin-top:12px;">
            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--cyan); margin-bottom:6px;">ภารกิจ 1: เดินสายเชื่อมตึกเรียนห่างกัน 500 ม. ใกล้หม้อแปลงไฟฟ้า</div>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกสื่อนำสัญญาณ:</label>
              <select id="lm-m1" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกสื่อกลาง --</option>
                <option value="utp">สาย UTP Cat5e (ระยะไม่เกิน 100 ม.)</option>
                <option value="fiber">สาย Fiber Optic (ใยแก้วนำแสง)</option>
                <option value="ir">อินฟราเรด (Infrared)</option>
              </select>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกหัวต่อมาตรฐาน:</label>
              <select id="lm-c1" class="px-input" style="margin-top:4px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกหัวต่อ --</option>
                <option value="rj11">RJ-11 (สายโทรศัพท์)</option>
                <option value="bnc">BNC (สาย Coaxial)</option>
                <option value="sc_lc">SC / LC (หัวต่อไฟเบอร์ออปติก)</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--emerald); margin-bottom:6px;">ภารกิจ 2: เชื่อมคอมพิวเตอร์ 30 เครื่องในห้องแล็บแบบ Full-Duplex</div>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกอุปกรณ์ศูนย์กลาง:</label>
              <select id="lm-d2" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกอุปกรณ์ --</option>
                <option value="hub">Hub (Layer 1 กระจายทุกพอร์ต)</option>
                <option value="switch">Switch (Layer 2 จดจำ MAC Address)</option>
                <option value="repeater">Repeater (ทวนสัญญาณอย่างเดียว)</option>
              </select>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกสาย + หัวต่อในห้องแล็บ:</label>
              <select id="lm-c2" class="px-input" style="margin-top:4px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกสายและหัวต่อ --</option>
                <option value="utp_rj45">สาย UTP Cat6 + หัวต่อ RJ-45</option>
                <option value="coax_bnc">สาย Coaxial + หัวต่อ BNC</option>
                <option value="phone_rj11">สายโทรศัพท์ + หัวต่อ RJ-11</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--violet); margin-bottom:6px;">ภารกิจ 3: เชื่อมเครือข่าย LAN ของวิทยาลัยออกสู่อินเทอร์เน็ต</div>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกอุปกรณ์หาเส้นทาง (Layer 3):</label>
              <select id="lm-d3" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกอุปกรณ์ --</option>
                <option value="router">Router (เชื่อมต่างเครือข่ายด้วย IP)</option>
                <option value="nic">NIC (การ์ดแลนประจำเครื่อง)</option>
                <option value="bridge">Bridge (เชื่อม LAN 2 ฝั่ง)</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--amber); margin-bottom:6px;">ภารกิจ 4: เชื่อมสัญญาณไร้สายข้ามถนนระหว่างอาคาร (แนวสายตา LOS)</div>
              <label style="font-size:0.8rem; color:var(--text-muted);">เลือกสื่อกลางไร้สายที่เหมาะสม:</label>
              <select id="lm-w4" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabMediaSVG()">
                <option value="">-- เลือกสื่อไร้สาย --</option>
                <option value="bluetooth">Bluetooth (ระยะ 10 ม.)</option>
                <option value="microwave">คลื่นไมโครเวฟ (Point-to-Point Microwave)</option>
                <option value="ir">อินฟราเรดรีโมตทีวี</option>
              </select>
            </div>
          </div>

          <div id="lab-media-log" style="margin-top:12px; font-size:0.86rem; color:var(--text-muted);">เลือกคำตอบให้ครบทั้ง 4 ภารกิจ แล้วกดปุ่มตรวจสอบด้านล่าง</div>
          <div style="margin-top:12px; display:flex; gap:10px; flex-wrap:wrap;">
            <button class="px-btn px-btn-emerald" onclick="App.checkLabMedia()">✔ ตรวจสเปกอุปกรณ์และสื่อนำสัญญาณ</button>
          </div>
        </div>
      `;
      this.renderLabMediaSVG();
    },

    renderLabMediaSVG() {
      const wrap = document.getElementById('lab-media-svg-wrap');
      if (!wrap) return;
      const m1 = document.getElementById('lm-m1')?.value || '';
      const c1 = document.getElementById('lm-c1')?.value || '';
      const d2 = document.getElementById('lm-d2')?.value || '';
      const c2 = document.getElementById('lm-c2')?.value || '';
      const d3 = document.getElementById('lm-d3')?.value || '';
      const w4 = document.getElementById('lm-w4')?.value || '';
      const ok1 = m1 === 'fiber' && c1 === 'sc_lc';
      const ok2 = d2 === 'switch' && c2 === 'utp_rj45';
      const ok3 = d3 === 'router';
      const ok4 = w4 === 'microwave';
      wrap.innerHTML = `
        <svg viewBox="0 0 600 185" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="185" fill="#070d1d"/>
          <rect x="14" y="14" width="278" height="72" fill="#0f172a" stroke="${ok1 ? '#22c55e' : '#38bdf8'}" stroke-width="2"/>
          <text x="153" y="34" fill="${ok1 ? '#4ade80' : '#38bdf8'}" font-size="11" font-weight="bold" text-anchor="middle">1) ตึก A ⟷ ตึก B (500m + EMI)</text>
          <line x1="66" y1="60" x2="240" y2="60" stroke="${ok1 ? '#22c55e' : '#f59e0b'}" stroke-width="4" stroke-dasharray="${ok1 ? '' : '6,4'}"/>
          <text x="153" y="54" fill="#fff" font-size="10" text-anchor="middle">${m1 ? m1.toUpperCase() : '?'} / ${c1 ? c1.toUpperCase() : '?'}</text>

          <rect x="308" y="14" width="278" height="72" fill="#0f172a" stroke="${ok2 ? '#22c55e' : '#10b981'}" stroke-width="2"/>
          <text x="447" y="34" fill="${ok2 ? '#4ade80' : '#6ee7b7'}" font-size="11" font-weight="bold" text-anchor="middle">2) ห้องแล็บ 30 PC (Full-Duplex)</text>
          <text x="447" y="64" fill="#fff" font-size="11" text-anchor="middle">💻 ⟷ [ ${d2 ? d2.toUpperCase() : 'DEVICE ?'} ] ⟷ ${c2 ? c2.toUpperCase() : 'CABLE ?'}</text>

          <rect x="14" y="98" width="278" height="72" fill="#0f172a" stroke="${ok3 ? '#22c55e' : '#a855f7'}" stroke-width="2"/>
          <text x="153" y="118" fill="${ok3 ? '#4ade80' : '#c084fc'}" font-size="11" font-weight="bold" text-anchor="middle">3) LAN วิทยาลัย ⟷ 🌐 อินเทอร์เน็ต</text>
          <text x="153" y="148" fill="#fff" font-size="11" text-anchor="middle">LAN ⟷ [ ${d3 ? d3.toUpperCase() : 'LAYER 3 ?'} ] ⟷ WAN</text>

          <rect x="308" y="98" width="278" height="72" fill="#0f172a" stroke="${ok4 ? '#22c55e' : '#f59e0b'}" stroke-width="2"/>
          <text x="447" y="118" fill="${ok4 ? '#4ade80' : '#facc15'}" font-size="11" font-weight="bold" text-anchor="middle">4) ไร้สายข้ามถนนระหว่างอาคาร (LOS)</text>
          <text x="447" y="148" fill="#fff" font-size="11" text-anchor="middle">🏢 📡 ~~~ ${w4 ? w4.toUpperCase() : 'WIRELESS ?'} ~~~ 📡 🏢</text>
        </svg>
      `;
    },

    checkLabMedia() {
      const m1 = document.getElementById('lm-m1').value;
      const c1 = document.getElementById('lm-c1').value;
      const d2 = document.getElementById('lm-d2').value;
      const c2 = document.getElementById('lm-c2').value;
      const d3 = document.getElementById('lm-d3').value;
      const w4 = document.getElementById('lm-w4').value;
      const log = document.getElementById('lab-media-log');

      const errs = [];
      if (m1 !== 'fiber' || c1 !== 'sc_lc') errs.push('ภารกิจ 1: เดินสายข้ามตึก 500 ม. กัน EMI ต้องใช้ Fiber Optic + หัวต่อ SC/LC');
      if (d2 !== 'switch' || c2 !== 'utp_rj45') errs.push('ภารกิจ 2: ห้องแล็บ 30 เครื่อง Full-Duplex ต้องใช้ Switch + สาย UTP Cat6 หัวต่อ RJ-45');
      if (d3 !== 'router') errs.push('ภารกิจ 3: การเชื่อมต่างเครือข่ายออกอินเทอร์เน็ตต้องใช้ Router (Layer 3)');
      if (w4 !== 'microwave') errs.push('ภารกิจ 4: เชื่อมไร้สายข้ามอาคารแนวสายตา (LOS) ใช้คลื่นไมโครเวฟแบบ Point-to-Point');

      if (errs.length > 0) {
        soundFX.playPlayerHurt();
        log.innerHTML = `<div style="color:#fda4af;">❌ ยังมีจุดไม่ถูกต้อง:<br>• ${errs.join('<br>• ')}</div>`;
        return;
      }
      soundFX.playPowerUp();
      log.innerHTML = `<div style="color:#4ade80;">✔ ยอดเยี่ยม! เลือกอุปกรณ์ สื่อนำสัญญาณ และหัวต่อได้ถูกต้องครบทั้ง 4 สถานการณ์</div>`;
      this.completeUnitLab(2, 'ผ่าน Lab 2 อุปกรณ์และสื่อนำสัญญาณ');
    },

    /* === LAB 6 (NEW): Windows Network, Static IP & File/Printer Sharing === */
    initLabWindowsNet(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <div class="lab-title-row">
            <div>
              <h3 style="color:#60a5fa;">🪟 Lab 6: ตั้งค่าเครือข่าย Windows และแชร์ไฟล์/เครื่องพิมพ์</h3>
              <p style="font-size:0.86rem; color:var(--text-muted);">ตั้งค่าเครื่อง <b>LAB-PC01</b> ให้อยู่ใน Workgroup <code>ROOM301</code>, ตั้ง Static IPv4 วง <code>192.168.10.x/24</code> (Gateway <code>192.168.10.1</code>, DNS <code>8.8.8.8</code>), เปิดแชร์โฟลเดอร์ & เครื่องพิมพ์ แล้วทดสอบเข้าถึงด้วย UNC Path</p>
            </div>
          </div>
          <div class="topo-board" style="margin-top:10px;">
            <div id="lab-win-svg-wrap"></div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-top:12px;">
            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--cyan); margin-bottom:8px;">1) System Properties (ชื่อเครื่อง &amp; เครือข่าย)</div>
              <label style="font-size:0.8rem;">Computer Name:</label>
              <input id="lw-name" class="px-input" value="LAB-PC01" oninput="App.renderLabWinSVG()" style="margin:4px 0 8px;" />
              <label style="font-size:0.8rem;">Workgroup Name (กำหนดเป็น ROOM301):</label>
              <input id="lw-wg" class="px-input" value="WORKGROUP" oninput="App.renderLabWinSVG()" style="margin-top:4px;" />
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--emerald); margin-bottom:8px;">2) TCP/IPv4 Properties (ncpa.cpl)</div>
              <label style="font-size:0.8rem;">IPv4 Address (เช่น 192.168.10.20):</label>
              <input id="lw-ip" class="px-input" value="192.168.10.20" oninput="App.renderLabWinSVG()" style="margin:4px 0 6px;" />
              <label style="font-size:0.8rem;">Subnet Mask:</label>
              <input id="lw-mask" class="px-input" value="255.255.255.0" oninput="App.renderLabWinSVG()" style="margin:4px 0 6px;" />
              <label style="font-size:0.8rem;">Default Gateway:</label>
              <input id="lw-gw" class="px-input" value="192.168.1.1" oninput="App.renderLabWinSVG()" style="margin:4px 0 6px;" />
              <label style="font-size:0.8rem;">Preferred DNS Server:</label>
              <input id="lw-dns" class="px-input" value="" placeholder="เช่น 8.8.8.8" oninput="App.renderLabWinSVG()" style="margin-top:4px;" />
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--amber); margin-bottom:8px;">3) File &amp; Printer Sharing + Run (Win+R)</div>
              <label style="display:flex; gap:8px; align-items:center; font-size:0.84rem; margin-bottom:6px; cursor:pointer;">
                <input type="checkbox" id="lw-disc" onchange="App.renderLabWinSVG()" /> เปิด Network Discovery &amp; File Sharing
              </label>
              <label style="display:flex; gap:8px; align-items:center; font-size:0.84rem; margin-bottom:6px; cursor:pointer;">
                <input type="checkbox" id="lw-folder" onchange="App.renderLabWinSVG()" /> แชร์โฟลเดอร์ชื่อ <code>Homework</code> (สิทธิ์ Read/Change)
              </label>
              <label style="display:flex; gap:8px; align-items:center; font-size:0.84rem; margin-bottom:10px; cursor:pointer;">
                <input type="checkbox" id="lw-printer" onchange="App.renderLabWinSVG()" /> แชร์เครื่องพิมพ์ <code>LAB-LaserJet</code>
              </label>
              <label style="font-size:0.8rem;">ทดสอบพิมพ์ UNC Path เข้าถึงโฟลเดอร์ที่แชร์:</label>
              <input id="lw-unc" class="px-input" placeholder="เช่น \\\\LAB-PC01\\Homework" oninput="App.renderLabWinSVG()" style="margin-top:4px;" />
            </div>
          </div>

          <div id="lab-win-log" style="margin-top:12px; font-size:0.86rem; color:var(--text-muted);">กรอกและติ๊กตั้งค่าให้ครบ แล้วกดปุ่ม "ทดสอบเชื่อมต่อเครือข่าย Windows"</div>
          <div style="margin-top:12px;">
            <button class="px-btn px-btn-emerald" onclick="App.checkLabWindowsNet()">✔ ทดสอบเชื่อมต่อเครือข่าย Windows</button>
          </div>
        </div>
      `;
      this.renderLabWinSVG();
    },

    renderLabWinSVG() {
      const wrap = document.getElementById('lab-win-svg-wrap');
      if (!wrap) return;
      const name = document.getElementById('lw-name')?.value.trim() || 'LAB-PC01';
      const wg = document.getElementById('lw-wg')?.value.trim().toUpperCase() || 'WORKGROUP';
      const ip = document.getElementById('lw-ip')?.value.trim() || '-';
      const gw = document.getElementById('lw-gw')?.value.trim() || '-';
      const disc = document.getElementById('lw-disc')?.checked;
      const folder = document.getElementById('lw-folder')?.checked;
      const printer = document.getElementById('lw-printer')?.checked;
      const unc = document.getElementById('lw-unc')?.value.trim() || '\\\\...';
      const gwOk = gw === '192.168.10.1';
      const wgOk = wg === 'ROOM301';
      wrap.innerHTML = `
        <svg viewBox="0 0 600 185" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="185" fill="#070d1d"/>
          <rect x="20" y="20" width="212" height="145" fill="#0f172a" stroke="${wgOk && gwOk ? '#22c55e' : '#3b82f6'}" stroke-width="3"/>
          <text x="126" y="42" fill="#60a5fa" font-size="12" font-weight="bold" text-anchor="middle">🪟 ${this.escHtml(name)}</text>
          <text x="126" y="62" fill="${wgOk ? '#4ade80' : '#facc15'}" font-size="10" text-anchor="middle">Workgroup: ${this.escHtml(wg)}</text>
          <text x="126" y="82" fill="#e2e8f0" font-size="10" text-anchor="middle">IP: ${this.escHtml(ip)}</text>
          <text x="126" y="98" fill="${gwOk ? '#4ade80' : '#fca5a5'}" font-size="10" text-anchor="middle">GW: ${this.escHtml(gw)}</text>
          <rect x="34" y="112" width="88" height="38" fill="#1e293b" stroke="${folder ? '#22c55e' : '#475569'}"/><text x="78" y="135" fill="${folder ? '#4ade80' : '#94a3b8'}" font-size="10" text-anchor="middle">📁 ${folder ? 'Shared' : 'Closed'}</text>
          <rect x="130" y="112" width="88" height="38" fill="#1e293b" stroke="${printer ? '#22c55e' : '#475569'}"/><text x="174" y="135" fill="${printer ? '#4ade80' : '#94a3b8'}" font-size="10" text-anchor="middle">🖨️ ${printer ? 'Shared' : 'Closed'}</text>

          <line x1="234" y1="92" x2="394" y2="92" stroke="${disc && folder ? '#22c55e' : '#64748b'}" stroke-width="4" stroke-dasharray="8,5"/>
          <rect x="246" y="66" width="136" height="22" fill="#1e293b" stroke="#a855f7"/>
          <text x="314" y="81" fill="#e9d5ff" font-size="9" text-anchor="middle">${this.escHtml(unc.slice(0, 22))}</text>

          <rect x="396" y="38" width="184" height="108" fill="#0f172a" stroke="${disc ? '#38bdf8' : '#64748b'}" stroke-width="3"/>
          <text x="488" y="68" fill="#38bdf8" font-size="12" font-weight="bold" text-anchor="middle">💻 CLIENT PC</text>
          <text x="488" y="92" fill="#cbd5e1" font-size="10" text-anchor="middle">Workgroup: ROOM301</text>
          <text x="488" y="114" fill="${disc ? '#4ade80' : '#94a3b8'}" font-size="10" text-anchor="middle">Discovery: ${disc ? 'ON ✔' : 'OFF'}</text>
        </svg>
      `;
    },

    checkLabWindowsNet() {
      const name = document.getElementById('lw-name').value.trim();
      const wg = document.getElementById('lw-wg').value.trim().toUpperCase();
      const ip = document.getElementById('lw-ip').value.trim();
      const mask = document.getElementById('lw-mask').value.trim();
      const gw = document.getElementById('lw-gw').value.trim();
      const dns = document.getElementById('lw-dns').value.trim();
      const disc = document.getElementById('lw-disc').checked;
      const folder = document.getElementById('lw-folder').checked;
      const printer = document.getElementById('lw-printer').checked;
      const unc = document.getElementById('lw-unc').value.trim();
      const log = document.getElementById('lab-win-log');

      const errs = [];
      if (!name) errs.push('กรุณาระบุชื่อเครื่อง (Computer Name)');
      if (wg !== 'ROOM301') errs.push('Workgroup ต้องตั้งเป็น ROOM301 ตามโจทย์');
      if (!/^192\.168\.10\.([2-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4])$/.test(ip)) errs.push('IPv4 Address ต้องอยู่ในวง 192.168.10.2–254 (ห้ามซ้ำ Gateway .1)');
      if (mask !== '255.255.255.0') errs.push('Subnet Mask สำหรับ /24 ต้องเป็น 255.255.255.0');
      if (gw !== '192.168.10.1') errs.push('Default Gateway ต้องเป็น 192.168.10.1 (ตรงวงเดียวกับ IP)');
      if (!dns) errs.push('กรุณาระบุ DNS Server (เช่น 8.8.8.8 หรือ 1.1.1.1)');
      if (!disc || !folder || !printer) errs.push('กรุณาเปิด Network Discovery, แชร์โฟลเดอร์ Homework และแชร์เครื่องพิมพ์ให้ครบ');
      const expectedUnc1 = `\\\\${name}\\Homework`.toLowerCase();
      const expectedUnc2 = `\\\\${ip}\\Homework`.toLowerCase();
      if (unc.toLowerCase() !== expectedUnc1 && unc.toLowerCase() !== expectedUnc2) {
        errs.push(`UNC Path ไม่ถูกต้อง (ต้องเป็น \\\\${name}\\Homework หรือ \\\\${ip}\\Homework)`);
      }

      if (errs.length > 0) {
        soundFX.playPlayerHurt();
        log.innerHTML = `<div style="color:#fda4af;">❌ พบข้อผิดพลาดในการตั้งค่า Windows:<br>• ${errs.join('<br>• ')}</div>`;
        return;
      }
      soundFX.playPowerUp();
      log.innerHTML = `<div style="color:#4ade80;">✔ เชื่อมต่อ <code>${this.escHtml(unc)}</code> สำเร็จ! พบโฟลเดอร์แชร์ Homework และเครื่องพิมพ์ LAB-LaserJet ใน Workgroup ROOM301</div>`;
      this.completeUnitLab(6, 'ผ่าน Lab 6 การใช้งานเครือข่ายใน Windows');
    },

    /* === LAB 7 (NEW): Virtual Server & NOS Deployment Lab === */
    initLabNosVm(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <div class="lab-title-row">
            <div>
              <h3 style="color:#818cf8;">🖥️ Lab 7: สร้างเครื่องจำลอง (VM) และติดตั้งระบบปฏิบัติการเครือข่าย (NOS)</h3>
              <p style="font-size:0.86rem; color:var(--text-muted);">ตั้งค่า Virtual Machine สำหรับติดตั้ง <b>Network OS</b> ให้ผ่านสเปกขั้นต่ำ (vCPU ≥ 2, RAM ≥ 2048 MB, Disk ≥ 30 GB), ตั้งการ์ดแลน VM ให้รับ IP วง LAN จริง และ Mount ไฟล์ติดตั้ง .ISO</p>
            </div>
          </div>
          <div class="topo-board" style="margin-top:10px;">
            <div id="lab-nos-svg-wrap"></div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:12px; margin-top:12px;">
            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--cyan); margin-bottom:8px;">1) เลือก Hypervisor &amp; ระบบปฏิบัติการเครือข่าย</div>
              <label style="font-size:0.8rem;">ซอฟต์แวร์จำลองเครื่อง (Hypervisor):</label>
              <select id="l7-hv" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabNosSVG()">
                <option value="">-- เลือก Hypervisor --</option>
                <option value="vbox">Oracle VirtualBox / VMware Workstation</option>
                <option value="paint">Microsoft Paint</option>
              </select>
              <label style="font-size:0.8rem;">ระบบปฏิบัติการเครือข่าย (NOS):</label>
              <select id="l7-nos" class="px-input" style="margin-top:4px;" onchange="App.renderLabNosSVG()">
                <option value="">-- เลือก NOS --</option>
                <option value="winserver">Windows Server 2022 (Active Directory)</option>
                <option value="ubuntu">Ubuntu Server 24.04 LTS (Open-Source)</option>
                <option value="dos">MS-DOS 6.22</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--emerald); margin-bottom:8px;">2) จัดสรรทรัพยากรฮาร์ดแวร์เสมือน</div>
              <label style="font-size:0.8rem;">จำนวน vCPU (ขั้นต่ำ 2 Cores):</label>
              <select id="l7-cpu" class="px-input" style="margin:4px 0 6px;" onchange="App.renderLabNosSVG()">
                <option value="1">1 vCPU</option>
                <option value="2">2 vCPU</option>
                <option value="4">4 vCPU</option>
              </select>
              <label style="font-size:0.8rem;">หน่วยความจำ RAM (ขั้นต่ำ 2048 MB):</label>
              <select id="l7-ram" class="px-input" style="margin:4px 0 6px;" onchange="App.renderLabNosSVG()">
                <option value="512">512 MB</option>
                <option value="2048">2048 MB (2 GB)</option>
                <option value="4096">4096 MB (4 GB)</option>
              </select>
              <label style="font-size:0.8rem;">Virtual Hard Disk (ขั้นต่ำ 30 GB):</label>
              <select id="l7-disk" class="px-input" style="margin-top:4px;" onchange="App.renderLabNosSVG()">
                <option value="10">10 GB</option>
                <option value="40">40 GB (Dynamically Allocated)</option>
                <option value="80">80 GB</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--amber); margin-bottom:8px;">3) Virtual Network &amp; Optical Drive (.ISO)</div>
              <label style="font-size:0.8rem;">โหมดการ์ดแลน VM (ให้เครื่องอื่นใน LAN เข้าถึงได้):</label>
              <select id="l7-net" class="px-input" style="margin:4px 0 8px;" onchange="App.renderLabNosSVG()">
                <option value="nat">NAT (ซ่อนหลัง Host)</option>
                <option value="bridged">Bridged Adapter (รับ IP วง LAN จริง)</option>
                <option value="hostonly">Host-Only (คุยเฉพาะเครื่องแม่)</option>
              </select>
              <label style="font-size:0.8rem;">ไฟล์แผ่นติดตั้งระบบปฏิบัติการ:</label>
              <select id="l7-iso" class="px-input" style="margin-top:4px;" onchange="App.renderLabNosSVG()">
                <option value="">-- ยังไม่ใส่แผ่น --</option>
                <option value="iso">NOS_Server_Installer.iso</option>
                <option value="txt">readme.txt</option>
              </select>
            </div>
          </div>

          <div id="lab-nos-log" class="cli-terminal" style="margin-top:12px; min-height:76px; font-size:0.82rem; color:#94a3b8;">[Hypervisor Console] รอการตั้งค่า VM และกดปุ่ม "Power On &amp; ติดตั้ง NOS"...</div>
          <div style="margin-top:12px;">
            <button class="px-btn px-btn-emerald" onclick="App.deployLabNosVm()">🚀 Power On VM &amp; ติดตั้ง NOS</button>
          </div>
        </div>
      `;
      this.renderLabNosSVG();
    },

    renderLabNosSVG() {
      const wrap = document.getElementById('lab-nos-svg-wrap');
      if (!wrap) return;
      const hv = document.getElementById('l7-hv')?.value || '';
      const nos = document.getElementById('l7-nos')?.value || '';
      const cpu = Number(document.getElementById('l7-cpu')?.value || 1);
      const ram = Number(document.getElementById('l7-ram')?.value || 512);
      const disk = Number(document.getElementById('l7-disk')?.value || 10);
      const net = document.getElementById('l7-net')?.value || 'nat';
      const iso = document.getElementById('l7-iso')?.value || '';
      const specOk = cpu >= 2 && ram >= 2048 && disk >= 30;
      const netOk = net === 'bridged';
      const nosLabel = nos === 'winserver' ? 'Windows Server 2022' : nos === 'ubuntu' ? 'Ubuntu Server 24.04' : 'ยังไม่เลือก NOS';
      wrap.innerHTML = `
        <svg viewBox="0 0 600 190" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="190" fill="#070d1d"/>
          <rect x="24" y="16" width="340" height="82" fill="#1e1b4b" stroke="${specOk && iso === 'iso' ? '#22c55e' : '#6366f1'}" stroke-width="3"/>
          <text x="194" y="38" fill="#a5b4fc" font-size="12" font-weight="bold" text-anchor="middle">🖥️ VM: ${nosLabel}</text>
          <text x="194" y="60" fill="${specOk ? '#4ade80' : '#fca5a5'}" font-size="11" text-anchor="middle">vCPU: ${cpu} | RAM: ${ram} MB | Disk: ${disk} GB</text>
          <text x="194" y="82" fill="${iso === 'iso' ? '#38bdf8' : '#94a3b8'}" font-size="10" text-anchor="middle">💿 Optical: ${iso === 'iso' ? 'NOS_Server_Installer.iso ✔' : 'Empty / Invalid'}</text>

          <rect x="24" y="106" width="340" height="30" fill="#312e81" stroke="${hv === 'vbox' ? '#22c55e' : '#a855f7'}" stroke-width="2"/>
          <text x="194" y="125" fill="#e9d5ff" font-size="11" font-weight="bold" text-anchor="middle">Hypervisor: ${hv === 'vbox' ? 'VirtualBox / VMware ✔' : 'ยังไม่เลือก'}</text>

          <rect x="24" y="144" width="340" height="30" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
          <text x="194" y="163" fill="#cbd5e1" font-size="10" text-anchor="middle">Host Hardware (VT-x / AMD-V Physical NIC)</text>

          <line x1="366" y1="60" x2="432" y2="95" stroke="${netOk ? '#22c55e' : '#f59e0b'}" stroke-width="4" stroke-dasharray="${netOk ? '' : '6,4'}"/>
          <rect x="434" y="48" width="144" height="96" fill="#0f172a" stroke="${netOk ? '#22c55e' : '#f59e0b'}" stroke-width="3"/>
          <text x="506" y="76" fill="${netOk ? '#4ade80' : '#facc15'}" font-size="11" font-weight="bold" text-anchor="middle">VIRTUAL NIC</text>
          <text x="506" y="100" fill="#fff" font-size="11" text-anchor="middle">${net.toUpperCase()}</text>
          <text x="506" y="124" fill="${netOk ? '#4ade80' : '#fca5a5'}" font-size="9" text-anchor="middle">${netOk ? 'LAN IP 192.168.10.5 ✔' : 'เครื่องอื่นเข้าไม่ได้'}</text>
        </svg>
      `;
    },

    deployLabNosVm() {
      const hv = document.getElementById('l7-hv').value;
      const nos = document.getElementById('l7-nos').value;
      const cpu = Number(document.getElementById('l7-cpu').value);
      const ram = Number(document.getElementById('l7-ram').value);
      const disk = Number(document.getElementById('l7-disk').value);
      const net = document.getElementById('l7-net').value;
      const iso = document.getElementById('l7-iso').value;
      const log = document.getElementById('lab-nos-log');

      const errs = [];
      if (hv !== 'vbox') errs.push('กรุณาเลือกซอฟต์แวร์ Hypervisor (VirtualBox / VMware)');
      if (nos !== 'winserver' && nos !== 'ubuntu') errs.push('กรุณาเลือกระบบปฏิบัติการเครือข่าย (Windows Server หรือ Ubuntu Server)');
      if (cpu < 2 || ram < 2048 || disk < 30) errs.push('ทรัพยากร VM ไม่พอ! ต้องใช้ vCPU ≥ 2, RAM ≥ 2048 MB และ Disk ≥ 30 GB');
      if (net !== 'bridged') errs.push('โหมด Virtual Network ต้องเป็น Bridged Adapter เพื่อให้เครื่องอื่นใน LAN เชื่อมต่อ Server ได้');
      if (iso !== 'iso') errs.push('ยังไม่ได้ Mount ไฟล์แผ่นติดตั้ง .ISO ในไดรฟ์เสมือน');

      if (errs.length > 0) {
        soundFX.playPlayerHurt();
        log.innerHTML = `<div style="color:#fda4af;">[BOOT FAILED]<br>• ${errs.join('<br>• ')}</div>`;
        return;
      }

      const nosName = nos === 'winserver' ? 'Windows Server 2022' : 'Ubuntu Server 24.04 LTS';
      const steps = [
        `[BIOS] VT-x/AMD-V Enabled | ${cpu} vCPU | ${ram} MB RAM | ${disk} GB Virtual Disk`,
        `[BOOT] Mounting NOS_Server_Installer.iso ... OK`,
        `[INSTALL] Installing ${nosName} Core & Network Services ... 100%`,
        `[NET] Bridged Adapter Active → Assigned LAN IP 192.168.10.5/24`,
        `✔ [READY] ${nosName} บูตสำเร็จและพร้อมให้บริการในเครือข่ายแล้ว! (บันทึก Snapshot สำเร็จ)`
      ];
      this.clearLabTimers();
      log.innerHTML = '';
      steps.forEach((line, idx) => {
        this.addLabTimer(() => {
          const curLog = document.getElementById('lab-nos-log');
          if (!curLog) return;
          soundFX.playTesterBeep(idx + 2);
          curLog.innerHTML += `<div style="color:${idx === steps.length - 1 ? '#4ade80' : '#38bdf8'}">${line}</div>`;
          if (idx === steps.length - 1) {
            this.completeUnitLab(7, 'ผ่าน Lab 7 ติดตั้งระบบปฏิบัติการเครือข่ายบน VM');
          }
        }, idx * 240);
      });
    },

    /* === LAB 10 (NEW): Windows User, Group & NTFS Permission Manager === */
    initLabUserPerm(el) {
      el.innerHTML = `
        <div class="pixel-box lab-panel">
          <div class="lab-title-row">
            <div>
              <h3 style="color:#facc15;">🔑 Lab 10: จัดการบัญชีผู้ใช้ กลุ่มผู้ใช้ และสิทธิ์โฟลเดอร์ (lusrmgr.msc + NTFS)</h3>
              <p style="font-size:0.86rem; color:var(--text-muted);">สร้างบัญชีครู (<code>teacher01</code>) และนักศึกษา (<code>student01</code>), จัดเข้ากลุ่มให้ถูกต้อง และกำหนดสิทธิ์โฟลเดอร์ <code>Exam_Bank</code> ตามหลัก <b>Least Privilege</b> (ครูแก้ไขได้เต็มที่ แต่นักศึกษาอ่านได้อย่างเดียว ห้ามแก้ไข/ลบ)</p>
            </div>
          </div>
          <div class="topo-board" style="margin-top:10px;">
            <div id="lab-u10-svg-wrap"></div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-top:12px;">
            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--cyan); margin-bottom:8px;">1) สร้างบัญชีผู้ใช้ &amp; ระดับบัญชี</div>
              <div style="font-size:0.82rem; margin-bottom:4px;">บัญชี <code>teacher01</code> — กลุ่มที่สังกัด:</div>
              <select id="l10-tgroup" class="px-input" style="margin-bottom:10px;" onchange="App.renderLabU10SVG()">
                <option value="">-- เลือกกลุ่มผู้ใช้ --</option>
                <option value="Teachers">Teachers (กลุ่มครูผู้สอน)</option>
                <option value="Students">Students (กลุ่มนักศึกษา)</option>
                <option value="Guests">Guests (ผู้ใช้ชั่วคราว)</option>
              </select>

              <div style="font-size:0.82rem; margin-bottom:4px;">บัญชี <code>student01</code> — ระดับบัญชี (Account Type):</div>
              <select id="l10-stype" class="px-input" style="margin-bottom:8px;" onchange="App.renderLabU10SVG()">
                <option value="">-- เลือกระดับบัญชี --</option>
                <option value="admin">Administrator (คุมเครื่องทั้งหมด)</option>
                <option value="standard">Standard User (ใช้งานทั่วไป ปลอดภัย)</option>
              </select>

              <div style="font-size:0.82rem; margin-bottom:4px;">บัญชี <code>student01</code> — กลุ่มที่สังกัด:</div>
              <select id="l10-sgroup" class="px-input" onchange="App.renderLabU10SVG()">
                <option value="">-- เลือกกลุ่มผู้ใช้ --</option>
                <option value="Teachers">Teachers</option>
                <option value="Students">Students</option>
              </select>
            </div>

            <div class="pixel-box" style="padding:12px;">
              <div style="font-weight:700; color:var(--amber); margin-bottom:8px;">2) NTFS Permissions โฟลเดอร์ <code>\\\\LAB-SRV\\Exam_Bank</code></div>
              <div style="font-size:0.82rem; margin-bottom:4px;">สิทธิ์ของกลุ่ม <b>Teachers</b>:</div>
              <select id="l10-tperm" class="px-input" style="margin-bottom:10px;" onchange="App.renderLabU10SVG()">
                <option value="">-- กำหนดสิทธิ์ NTFS --</option>
                <option value="full">Full Control / Modify (สร้าง/แก้ไข/ลบได้)</option>
                <option value="read">Read Only (อ่านอย่างเดียว)</option>
                <option value="deny">Deny All (ห้ามเข้าถึง)</option>
              </select>

              <div style="font-size:0.82rem; margin-bottom:4px;">สิทธิ์ของกลุ่ม <b>Students</b>:</div>
              <select id="l10-sperm" class="px-input" style="margin-bottom:10px;" onchange="App.renderLabU10SVG()">
                <option value="">-- กำหนดสิทธิ์ NTFS --</option>
                <option value="full">Full Control (แก้/ลบข้อสอบได้)</option>
                <option value="read">Read &amp; Execute (อ่านได้อย่างเดียว ห้ามแก้ไข)</option>
              </select>

              <div style="font-size:0.82rem; margin-bottom:4px;">กฎความปลอดภัย: หากบัญชีถูกตั้งทั้ง <b>Allow Read</b> และ <b>Deny Read</b> ผลคือ:</div>
              <select id="l10-rule" class="px-input" onchange="App.renderLabU10SVG()">
                <option value="">-- เลือกผลลัพธ์ --</option>
                <option value="allow">Allow ชนะ (เปิดอ่านได้)</option>
                <option value="deny">Explicit Deny ชนะ Allow เสมอ (ถูกปฏิเสธ)</option>
              </select>
            </div>
          </div>

          <div id="lab-u10-log" class="cli-terminal" style="margin-top:12px; min-height:70px; font-size:0.82rem; color:#94a3b8;">[Windows Security Audit] ตั้งค่าบัญชี กลุ่ม และสิทธิ์ NTFS ให้ครบ แล้วกด "ทดสอบ Sign-in และตรวจสิทธิ์"</div>
          <div style="margin-top:12px;">
            <button class="px-btn px-btn-emerald" onclick="App.checkLabUserPerm()">🔐 ทดสอบ Sign-in และตรวจสิทธิ์การเข้าถึง</button>
          </div>
        </div>
      `;
      this.renderLabU10SVG();
    },

    renderLabU10SVG() {
      const wrap = document.getElementById('lab-u10-svg-wrap');
      if (!wrap) return;
      const tg = document.getElementById('l10-tgroup')?.value || '?';
      const st = document.getElementById('l10-stype')?.value || '?';
      const sg = document.getElementById('l10-sgroup')?.value || '?';
      const tp = document.getElementById('l10-tperm')?.value || '?';
      const sp = document.getElementById('l10-sperm')?.value || '?';
      const tOk = tg === 'Teachers' && tp === 'full';
      const sOk = st === 'standard' && sg === 'Students' && sp === 'read';
      wrap.innerHTML = `
        <svg viewBox="0 0 600 185" class="pixel-infographic-svg" shape-rendering="crispEdges">
          <rect width="600" height="185" fill="#070d1d"/>
          <rect x="18" y="22" width="136" height="60" fill="#0f172a" stroke="${tOk ? '#22c55e' : '#facc15'}" stroke-width="2"/>
          <text x="86" y="46" fill="#facc15" font-size="11" font-weight="bold" text-anchor="middle">👑 teacher01</text>
          <text x="86" y="66" fill="#cbd5e1" font-size="10" text-anchor="middle">Group: ${tg}</text>

          <rect x="18" y="104" width="136" height="60" fill="#0f172a" stroke="${sOk ? '#22c55e' : '#38bdf8'}" stroke-width="2"/>
          <text x="86" y="128" fill="#38bdf8" font-size="11" font-weight="bold" text-anchor="middle">👤 student01</text>
          <text x="86" y="148" fill="#cbd5e1" font-size="9" text-anchor="middle">${st} / ${sg}</text>

          <line x1="156" y1="52" x2="394" y2="76" stroke="${tOk ? '#22c55e' : '#f59e0b'}" stroke-width="3" stroke-dasharray="${tOk ? '' : '6,4'}"/>
          <rect x="206" y="34" width="134" height="22" fill="#1e293b" stroke="${tOk ? '#22c55e' : '#f59e0b'}"/>
          <text x="273" y="49" fill="#fff" font-size="9" text-anchor="middle">NTFS: ${tp.toUpperCase()}</text>

          <line x1="156" y1="134" x2="394" y2="110" stroke="${sOk ? '#22c55e' : '#ef4444'}" stroke-width="3" stroke-dasharray="${sOk ? '' : '6,4'}"/>
          <rect x="206" y="128" width="134" height="22" fill="#1e293b" stroke="${sOk ? '#22c55e' : '#ef4444'}"/>
          <text x="273" y="143" fill="#fff" font-size="9" text-anchor="middle">NTFS: ${sp.toUpperCase()}</text>

          <rect x="396" y="38" width="184" height="108" fill="#0f172a" stroke="${tOk && sOk ? '#22c55e' : '#eab308'}" stroke-width="3"/>
          <text x="488" y="70" fill="#facc15" font-size="12" font-weight="bold" text-anchor="middle">🔐 EXAM_BANK</text>
          <text x="488" y="92" fill="#cbd5e1" font-size="10" text-anchor="middle">\\\\LAB-SRV\\Exam_Bank</text>
          <text x="488" y="118" fill="${tOk && sOk ? '#4ade80' : '#94a3b8'}" font-size="10" text-anchor="middle">${tOk && sOk ? 'Least Privilege ✔' : 'รอตั้งค่าสิทธิ์'}</text>
        </svg>
      `;
    },

    checkLabUserPerm() {
      const tgroup = document.getElementById('l10-tgroup').value;
      const stype = document.getElementById('l10-stype').value;
      const sgroup = document.getElementById('l10-sgroup').value;
      const tperm = document.getElementById('l10-tperm').value;
      const sperm = document.getElementById('l10-sperm').value;
      const rule = document.getElementById('l10-rule').value;
      const log = document.getElementById('lab-u10-log');

      const errs = [];
      if (tgroup !== 'Teachers') errs.push('teacher01 ต้องอยู่ในกลุ่ม Teachers');
      if (stype !== 'standard') errs.push('student01 ควรเป็นบัญชี Standard User ตามหลัก Least Privilege (ไม่ควรให้สิทธิ์ Administrator)');
      if (sgroup !== 'Students') errs.push('student01 ต้องอยู่ในกลุ่ม Students');
      if (tperm !== 'full') errs.push('กลุ่ม Teachers ต้องได้รับสิทธิ์ Full Control / Modify ในโฟลเดอร์ Exam_Bank');
      if (sperm !== 'read') errs.push('กลุ่ม Students ต้องได้รับสิทธิ์ Read & Execute (อ่านได้อย่างเดียว ห้ามแก้ไข/ลบ)');
      if (rule !== 'deny') errs.push('กฎเหล็ก NTFS: Explicit Deny จะชนะ Allow เสมอ');

      if (errs.length > 0) {
        soundFX.playPlayerHurt();
        log.innerHTML = `<div style="color:#fda4af;">❌ การตรวจสอบสิทธิ์ไม่ผ่าน:<br>• ${errs.join('<br>• ')}</div>`;
        return;
      }

      soundFX.playPowerUp();
      log.innerHTML = `
        <div style="color:#38bdf8;">[TEST 1] Sign-in as <b>teacher01</b> (Group: Teachers) → เปิด/แก้ไข \\\\LAB-SRV\\Exam_Bank ✔ ALLOWED</div>
        <div style="color:#facc15;">[TEST 2] Sign-in as <b>student01</b> (Standard User, Group: Students) → อ่านไฟล์ ✔ ALLOWED | ลบไฟล์ 🛡️ ACCESS DENIED</div>
        <div style="color:#4ade80;">✔ ระบบบัญชีผู้ใช้ กลุ่ม และสิทธิ์ NTFS ผ่านมาตรฐาน Least Privilege 100%!</div>
      `;
      this.completeUnitLab(10, 'ผ่าน Lab 10 การสร้างบัญชีผู้ใช้ กลุ่ม และกำหนดสิทธิ์');
    },

    /* ---------------- TURN-BASED 16-BIT BOSS BATTLE ---------------- */
    getUnitQuestions(unitId) {
      const unit = GameData.UNITS.find((u) => u.id === unitId);
      const base = unit ? [...unit.quiz] : [];
      const extra = [];
      try {
        const raw = localStorage.getItem(CUSTOM_Q_KEY);
        if (raw) {
          JSON.parse(raw).forEach((q) => {
            if (Number(q.unitId) === unitId) extra.push(q);
          });
        }
      } catch (e) { /* ignore */ }
      (this.cloudQuestions || []).forEach((q) => {
        if (Number(q.unitId) === unitId && !extra.some((x) => x.q === q.q)) {
          extra.push(q);
        }
      });
      return base.concat(extra);
    },

    renderBossLobby(unit) {
      const prog = this.state.unitProgress[unit.id];
      const questions = this.getUnitQuestions(unit.id);
      const totalQ = questions.length;
      const labBuff = prog.labCleared ? '⚡ บัฟห้อง Lab ทำงาน: พลังโจมตี +10 ต่อบอส!' : '💡 คำแนะนำ: ผ่าน Lab ขั้นที่ 2 ก่อนเพื่อรับโบนัสโจมตี +10';
      document.getElementById('stage-body-boss').innerHTML = `
        <div class="battle-arena" style="text-align:center;">
          <div style="display:flex; justify-content:center; margin-bottom:10px;">
            ${PixelSprites.render(unit.boss.sprite, 108)}
          </div>
          <h2 class="pixel-title" style="color:var(--crimson); font-size:1.4rem;">${unit.boss.name}</h2>
          <div style="font-size:1.05rem; color:#fff; margin-top:4px;">${unit.boss.thName} (HP: ${unit.boss.hp} | คำถามทั้งหมด ${totalQ} ข้อ)</div>
          <p style="color:var(--amber); margin:10px auto; max-width:560px; font-style:italic;">"${unit.boss.taunt}"</p>
          <div style="color:var(--cyan); font-size:0.9rem; margin-bottom:8px;">${labBuff}</div>
          <div class="boss-rules-box">
            <div style="font-weight:700; color:var(--amber); margin-bottom:4px;">📋 กติกาการดวลบอสและการให้ดาว (ต้องตอบให้ครบทุกข้อ ${totalQ}/${totalQ} ข้อ):</div>
            <div>• <b style="color:#facc15;">★★★ (3 ดาว)</b>: ตอบถูกครบทุกข้อ <b>100%</b> (${totalQ}/${totalQ} ข้อ)</div>
            <div>• <b style="color:#38bdf8;">★★☆ (2 ดาว)</b>: ตอบถูกไม่ครบทุกข้อ แต่ได้ <b>70% – 99%</b> (ลดลง 1 ดาว)</div>
            <div>• <b style="color:#4ade80;">★☆☆ (1 ดาว)</b>: ตอบถูก <b>50% – 69%</b> (ลดลง 2 ดาว)</div>
            <div>• <b style="color:#f87171;">ไม่ผ่าน (0 ดาว)</b>: ตอบถูกน้อยกว่า 50% (ต้องลองสู้ใหม่อีกครั้ง)</div>
          </div>
          <button class="px-btn px-btn-crimson" onclick="App.startBossBattle(${unit.id})">⚔️ เริ่มการต่อสู้กับบอส!</button>
        </div>
      `;
    },

    startBossBattle(unitId) {
      if (!this.canBypassUnitLocks() && (!this.courseDataReady || this.isUnitLocked(unitId))) {
        soundFX.playPlayerHurt();
        this.toast(`🔒 หน่วยการเรียนรู้ที่ ${unitId} ถูกล็อกโดยครูผู้สอนชั่วคราว`);
        this.showWorldMap();
        return;
      }
      soundFX.playLaserAttack();
      const unit = GameData.UNITS.find((u) => u.id === unitId);
      const stats = this.getPlayerStats();
      this.applyElapsedHpRegen();
      if (this.state.hp < 20) this.state.hp = Math.min(stats.maxHp, 20);
      this.touchHpRegenTimestamp();

      const questions = this.getUnitQuestions(unitId);
      const labCleared = this.state.unitProgress[unitId].labCleared;

      this.battle = {
        unit,
        questions,
        qIndex: 0,
        bossHp: unit.boss.hp,
        bossMaxHp: unit.boss.hp,
        overkillDmg: 0,
        combo: 0,
        maxCombo: 0,
        correctCount: 0,
        wrongCount: 0,
        eliminatedOptions: [],
        shieldActive: false,
        answered: false,
        finished: false,
        timeLeft: 25 + stats.timeBonus,
        timerId: null,
        labAtkBonus: labCleared ? 10 : 0
      };
      this.renderHUD();
      this.renderBattleUI();
      this.startBattleTimer();
    },

    stopBattleTimer() {
      if (this.battle && this.battle.timerId) {
        clearInterval(this.battle.timerId);
        this.battle.timerId = null;
      }
      if (this.arcade && this.arcade.timerId) {
        clearInterval(this.arcade.timerId);
        this.arcade.timerId = null;
      }
    },

    startBattleTimer() {
      if (!this.battle) return;
      clearInterval(this.battle.timerId);
      this.battle.timerId = setInterval(() => {
        if (!this.battle || this.battle.answered) return;
        this.battle.timeLeft -= 1;
        const tEl = document.getElementById('battle-timer-val');
        if (tEl) tEl.textContent = `${this.battle.timeLeft}s`;
        if (this.battle.timeLeft <= 0) {
          this.handleBattleAnswer(-1);
        }
      }, 1000);
    },

    renderBattleUI() {
      const b = this.battle;
      const cls = this.getClassObj();
      const stats = this.getPlayerStats();
      const q = b.questions[b.qIndex];
      const bossPct = Math.max(0, Math.round((b.bossHp / b.bossMaxHp) * 100));
      const heroPct = Math.max(0, Math.round((this.state.hp / stats.maxHp) * 100));
      const eliminated = Array.isArray(b.eliminatedOptions) ? b.eliminatedOptions : [];
      const remainingCount = Math.max(1, b.questions.length - b.qIndex);

      document.getElementById('stage-body-boss').innerHTML = `
        <div class="battle-arena">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
            <span class="unit-code" style="color:var(--cyan);">ข้อที่ ${b.qIndex + 1} / ${b.questions.length} (ถูกแล้ว ${b.correctCount})</span>
            <span id="battle-combo-pill" class="combo-pill">🔥 COMBO x${b.combo}</span>
            <span class="res-pill" style="border-color:var(--amber);">⏱️ เวลา: <b id="battle-timer-val" style="color:var(--amber);">${b.timeLeft}s</b></span>
          </div>

          ${b.bossHp <= 0 ? `
            <div class="boss-overkill-banner">
              ⚡ บอสพลังชีวิตหมดแล้ว! (Overkill +${b.overkillDmg}) — ตอบคำถามที่เหลืออีก ${remainingCount} ข้อให้ครบทุกข้อเพื่อปิดฉากและคว้า ★★★ (3 ดาว)!
            </div>
          ` : ''}

          <div class="battle-stage">
            <div class="combatant">
              <div id="hero-sprite-stage" class="sprite-stage">${PixelSprites.render(cls.sprite, 88)}</div>
              <b style="color:#f8fafc;">${this.escHtml(this.state.profile.name || 'ผู้กล้า')} ${b.shieldActive ? '🛡️' : ''}</b>
              <div class="pixel-bar-track" style="width:180px;"><div id="battle-hero-bar" class="pixel-bar-fill bar-hp" style="width:${heroPct}%"></div></div>
              <small id="battle-hero-hp-text" style="color:#e2e8f0;">${this.state.hp} / ${stats.maxHp} HP</small>
            </div>

            <div class="pixel-title" style="color:var(--amber); font-size:1.3rem;">VS</div>

            <div class="combatant">
              <div id="boss-sprite-stage" class="sprite-stage">${PixelSprites.render(b.unit.boss.sprite, 92)}</div>
              <b style="color:var(--crimson);">${b.unit.boss.thName}</b>
              <div class="pixel-bar-track" style="width:180px;"><div id="battle-boss-bar" class="pixel-bar-fill bar-boss" style="width:${bossPct}%"></div></div>
              <small id="battle-boss-hp-text" style="color:#e2e8f0;">${b.bossHp} / ${b.bossMaxHp} HP${b.bossHp <= 0 ? ' (OVERKILL!)' : ''}</small>
            </div>
          </div>

          <div class="pixel-box" style="padding:16px;">
            <h3 style="font-size:1.08rem; color:var(--text-main);">❓ ${this.escHtml(q.q)}</h3>
            <div class="quiz-options-grid" id="battle-options">
              ${q.options.map((opt, idx) => {
                const isElim = eliminated.includes(idx);
                return `
                  <button id="b-opt-${idx}" class="quiz-option-btn" ${isElim ? 'disabled style="opacity:0.25;"' : ''} onclick="App.handleBattleAnswer(${idx})">
                    <b>${['ก', 'ข', 'ค', 'ง'][idx] || idx + 1}.</b> ${this.escHtml(opt)}
                  </button>
                `;
              }).join('')}
            </div>

            <div id="battle-feedback" style="margin-top:12px;"></div>

            <div class="battle-items-bar">
              <span style="font-size:0.84rem; color:var(--text-muted); align-self:center;">🎒 กระเป๋าไอเทม:</span>
              <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.useBattleItem('potion')">🧪 Ping Potion (${this.state.inventory.potion || 0})</button>
              <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.useBattleItem('analyzer')">🔍 50/50 (${this.state.inventory.analyzer || 0})</button>
              <button class="px-btn px-btn-amber px-btn-sm" onclick="App.useBattleItem('clock')">⏱️ +15s (${this.state.inventory.clock || 0})</button>
              <button class="px-btn px-btn-violet px-btn-sm" onclick="App.useBattleItem('shield')">🛡️ Shield (${this.state.inventory.shield || 0})</button>
            </div>
          </div>
        </div>
      `;
    },

    useBattleItem(type) {
      if (!this.battle || this.battle.answered) return;
      if ((this.state.inventory[type] || 0) <= 0) {
        alert('ไอเทมชนิดนี้หมดแล้ว! สามารถแวะซื้อเพิ่มได้ใน 🛒 ร้านค้า');
        return;
      }
      const stats = this.getPlayerStats();
      if (type === 'potion') {
        this.state.inventory.potion -= 1;
        this.state.hp = Math.min(stats.maxHp, this.state.hp + 45);
        soundFX.playPowerUp();
        this.toast('🧪 ใช้ Ping Potion ฟื้นฟู +45 HP!');
        this.renderBattleUI();
      } else if (type === 'clock') {
        this.state.inventory.clock -= 1;
        this.battle.timeLeft += 15;
        soundFX.playPowerUp();
        this.toast('⏱️ ใช้ Overclock Crystal เพิ่มเวลา +15 วินาที!');
        document.getElementById('battle-timer-val').textContent = `${this.battle.timeLeft}s`;
      } else if (type === 'shield') {
        if (this.battle.shieldActive) return;
        this.state.inventory.shield -= 1;
        this.battle.shieldActive = true;
        soundFX.playPowerUp();
        this.toast('🛡️ เปิดเกราะ Firewall Shield กันดาเมจ 1 ครั้ง!');
        this.renderBattleUI();
      } else if (type === 'analyzer') {
        if (Array.isArray(this.battle.eliminatedOptions) && this.battle.eliminatedOptions.length > 0) {
          this.toast('🔍 ใช้ 50/50 กับข้อนี้ไปแล้ว!');
          return;
        }
        const q = this.battle.questions[this.battle.qIndex];
        const wrongIndices = q.options.map((_, i) => i).filter((i) => i !== q.ans);
        if (wrongIndices.length < 2) return;
        this.state.inventory.analyzer -= 1;
        this.battle.eliminatedOptions = wrongIndices.slice(0, 2);
        soundFX.playPowerUp();
        this.battle.eliminatedOptions.forEach((wi) => {
          const btn = document.getElementById(`b-opt-${wi}`);
          if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.25';
          }
        });
        this.toast('🔍 Packet Sniffer ตัดตัวเลือกที่ผิดออกให้แล้ว 2 ข้อ!');
      }
      this.saveState();
      this.renderHUD();
    },

    handleBattleAnswer(selectedIdx) {
      if (!this.battle || this.battle.answered) return;
      this.battle.answered = true;
      clearInterval(this.battle.timerId);

      const b = this.battle;
      const q = b.questions[b.qIndex];
      const stats = this.getPlayerStats();
      const isCorrect = selectedIdx === q.ans;
      const isLastQuestion = b.qIndex >= b.questions.length - 1;
      const nextBtnText = isLastQuestion ? '🏁 สรุปผลการดวลบอสและรับดาว ➜' : 'ข้อถัดไป ➜';

      // Highlight options
      q.options.forEach((_, idx) => {
        const btn = document.getElementById(`b-opt-${idx}`);
        if (!btn) return;
        btn.disabled = true;
        if (idx === q.ans) btn.classList.add('correct');
        else if (idx === selectedIdx) btn.classList.add('wrong');
      });

      const fb = document.getElementById('battle-feedback');
      if (isCorrect) {
        b.combo += 1;
        b.correctCount += 1;
        this.saveBossStreak(this.bossAnswerStreak + 1);
        if (b.combo > b.maxCombo) b.maxCombo = b.combo;
        if (b.combo > this.state.daily.bestComboToday) this.state.daily.bestComboToday = b.combo;
        const beforeBadgeLen = this.state.badges.length;
        if (b.combo >= 4) this.unlockBadge('combo_master');
        if (this.bossAnswerStreak >= 10) this.unlockBadge('streak_10');
        if (this.bossAnswerStreak >= 20) this.unlockBadge('streak_20');
        if (this.bossAnswerStreak >= 30) this.unlockBadge('streak_30');
        if (this.bossAnswerStreak >= 100) this.unlockBadge('streak_100');
        if (this.state.badges.length !== beforeBadgeLen) this.saveState(true);

        const isCrit = Math.random() < stats.crit;
        const baseDmg = stats.atk + b.labAtkBonus + (b.combo - 1) * 5;
        const dmg = Math.round(baseDmg * (isCrit ? 1.5 : 1));
        const prevBossHp = b.bossHp;
        b.bossHp = Math.max(0, b.bossHp - dmg);
        if (dmg > prevBossHp) {
          b.overkillDmg += (dmg - prevBossHp);
        }

        soundFX.playBossHit();
        const bossEl = document.getElementById('boss-sprite-stage');
        if (bossEl) bossEl.classList.add('sprite-hit');

        const overkillNote = (!isLastQuestion && b.bossHp <= 0)
          ? `<div style="font-size:0.84rem; color:#fde047; margin-top:4px;">⚡ พลังชีวิตบอสหมดแล้ว! ตอบข้อที่เหลือให้ครบทุกข้อเพื่อคว้า ★★★ (3 ดาว)</div>`
          : '';

        fb.innerHTML = `
          <div class="pixel-box" style="padding:12px; border-color:var(--emerald); background:rgba(16,185,129,0.12);">
            <b style="color:var(--emerald);">⚔️ ${prevBossHp <= 0 ? 'OVERKILL โจมตีซ้ำ' : 'โจมตีบอส'} -${dmg} HP! ${isCrit ? '💥 CRITICAL HIT!' : ''} (Combo x${b.combo} | 🔥 สตรีคสะสม ${this.bossAnswerStreak} ข้อ)</b>
            <div style="font-size:0.88rem; margin-top:4px;">💡 เฉลย: ${this.escHtml(q.exp)}</div>
            ${overkillNote}
            <button class="px-btn px-btn-cyan px-btn-sm" style="margin-top:10px;" onclick="App.nextBattleStep()">${nextBtnText}</button>
          </div>
        `;
      } else {
        b.combo = 0;
        b.wrongCount += 1;
        this.saveBossStreak(0);
        let dmgTaken = Math.round(b.unit.boss.atk * (1 - stats.def));
        if (b.shieldActive) {
          dmgTaken = 0;
          b.shieldActive = false;
        }
        this.state.hp = Math.max(0, this.state.hp - dmgTaken);
        if (dmgTaken > 0) {
          this.touchHpRegenTimestamp();
          this.saveState(true);
        }
        soundFX.playPlayerHurt();
        const heroEl = document.getElementById('hero-sprite-stage');
        if (heroEl) heroEl.classList.add('sprite-hit');

        const hpNote = (!isLastQuestion && this.state.hp <= 0)
          ? `<div style="font-size:0.84rem; color:#fbbf24; margin-top:4px;">⚠️ HP เหลือ 0 แล้ว แต่ยังต้องตอบคำถามที่เหลือให้ครบทุกข้อเพื่อสรุปผลคะแนน!</div>`
          : '';

        fb.innerHTML = `
          <div class="pixel-box" style="padding:12px; border-color:var(--crimson); background:rgba(239,68,68,0.12);">
            <b style="color:var(--crimson);">${selectedIdx === -1 ? '⏱️ หมดเวลา!' : '❌ ตอบผิด!'} ${dmgTaken === 0 ? '🛡️ โล่ Firewall ป้องกันดาเมจไว้ได้!' : `โดนบอสโจมตี -${dmgTaken} HP!`}</b>
            <div style="font-size:0.88rem; margin-top:4px;">💡 เฉลย: ${this.escHtml(q.exp)}</div>
            ${hpNote}
            <button class="px-btn px-btn-amber px-btn-sm" style="margin-top:10px;" onclick="App.nextBattleStep()">${nextBtnText}</button>
          </div>
        `;
      }
      // Sync Battle Arena HP bars & Combo immediately
      const bossBar = document.getElementById('battle-boss-bar');
      const bossHpTxt = document.getElementById('battle-boss-hp-text');
      const heroBar = document.getElementById('battle-hero-bar');
      const heroHpTxt = document.getElementById('battle-hero-hp-text');
      const comboPill = document.getElementById('battle-combo-pill');
      if (bossBar) bossBar.style.width = `${Math.max(0, Math.round((b.bossHp / b.bossMaxHp) * 100))}%`;
      if (bossHpTxt) bossHpTxt.textContent = `${b.bossHp} / ${b.bossMaxHp} HP${b.bossHp <= 0 ? ' (OVERKILL!)' : ''}`;
      if (heroBar) heroBar.style.width = `${Math.max(0, Math.round((this.state.hp / stats.maxHp) * 100))}%`;
      if (heroHpTxt) heroHpTxt.textContent = `${this.state.hp} / ${stats.maxHp} HP`;
      if (comboPill) comboPill.textContent = `🔥 COMBO x${b.combo}`;
      this.renderHUD();
    },

    nextBattleStep() {
      const b = this.battle;
      if (!b) return;
      // Always require answering every question in the unit before finishing
      if (b.qIndex >= b.questions.length - 1) {
        const totalQ = Math.max(1, b.questions.length);
        const pct = Math.round((b.correctCount / totalQ) * 100);
        const won = pct >= 50;
        if (won) b.bossHp = 0;
        this.finishBattle(won);
        return;
      }
      b.qIndex += 1;
      b.answered = false;
      b.eliminatedOptions = [];
      b.timeLeft = 25 + this.getPlayerStats().timeBonus;
      this.renderBattleUI();
      this.startBattleTimer();
    },

    finishBattle(won) {
      const b = this.battle;
      if (b) b.finished = true;
      this.stopBattleTimer();
      this.touchHpRegenTimestamp();
      const totalQ = Math.max(1, b.questions.length);
      const wrongCount = Math.max(0, totalQ - b.correctCount);
      const pct = Math.round((b.correctCount / totalQ) * 100);
      // 3 stars = 100% (all questions correct), 2 stars = 70-99%, 1 star = 50-69%, 0 stars = <50%
      const stars = won
        ? (b.correctCount === totalQ ? 3 : pct >= 70 ? 2 : 1)
        : 0;
      const stats = this.getPlayerStats();

      if (won) {
        soundFX.playVictoryFanfare();
        if (this.state.hp < 20) this.state.hp = Math.max(20, Math.round(stats.maxHp * 0.25));
        const prog = this.state.unitProgress[b.unit.id];
        const firstBossClear = !prog.bossCleared;
        prog.bossCleared = true;
        if (pct > prog.bestScore) prog.bestScore = pct;
        if (stars > prog.stars) prog.stars = stars;
        this.state.daily.bossesDefeatedToday += 1;
        this.refreshStageBadges();
        const bossXp = firstBossClear ? (160 + b.correctCount * 12) : 0;
        const bossCoins = firstBossClear ? (60 + b.maxCombo * 5) : 0;
        if (bossXp > 0 || bossCoins > 0) {
          this.addRewards(bossXp, bossCoins, `ปราบบอส ${b.unit.boss.thName}`);
        } else {
          this.checkBadges();
          this.saveState(true);
          this.renderHUD();
          this.renderDashboard();
          this.toast(`⚔️ ฝึกซ้อมปราบบอส ${b.unit.boss.thName} สำเร็จ! (รับรางวัลรอบแรกไปแล้ว)`);
        }
      } else {
        soundFX.playPlayerHurt();
        this.state.hp = Math.max(20, Math.round(stats.maxHp * 0.25));
        this.saveState();
        this.renderHUD();
        this.toast('💚 HP จะฟื้นฟูอัตโนมัติ +5 ทุก 15 วินาที (หรือซื้อ Ping Potion ในร้านค้า)');
      }

      let starExplain = '';
      if (stars === 3) {
        starExplain = '🏆 ยอดเยี่ยม! ตอบถูกครบทุกข้อ 100% รับเต็ม ★★★ (3 ดาว)!';
      } else if (stars === 2) {
        starExplain = `⭐ ตอบผิด ${wrongCount} ข้อ จึงลดเหลือ ★★☆ (2 ดาว) — ตอบถูกครบทุกข้อ (${totalQ}/${totalQ}) เพื่อรับ 3 ดาว!`;
      } else if (stars === 1) {
        starExplain = `⭐ ตอบผิด ${wrongCount} ข้อ จึงลดเหลือ ★☆☆ (1 ดาว) — ตอบถูก 70% ขึ้นไปรับ 2 ดาว / ครบทุกข้อรับ 3 ดาว!`;
      } else {
        starExplain = `💡 ตอบถูกไม่ถึง 50% (ต้องตอบถูกอย่างน้อย ${Math.ceil(totalQ * 0.5)}/${totalQ} ข้อจึงจะปราบบอสผ่าน) ลองทบทวนคัมภีร์แล้วสู้ใหม่!`;
      }

      document.getElementById('stage-body-boss').innerHTML = `
        <div class="battle-arena" style="text-align:center; padding:28px;">
          <h2 class="pixel-title" style="color:${won ? 'var(--amber)' : 'var(--crimson)'}; font-size:1.6rem;">
            ${won ? '🎉 VICTORY! ปราบบอสสำเร็จ!' : '💀 DEFEAT! พ่ายแพ้ในการต่อสู้'}
          </h2>
          <div style="font-size:2rem; color:var(--amber); margin:10px 0;">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
          <p style="font-size:1.05rem;">ตอบครบทุกข้อ: ถูก <b>${b.correctCount} / ${totalQ}</b> ข้อ (${pct}%) | คอมโบสูงสุด x${b.maxCombo}</p>
          <p style="font-size:0.9rem; color:${stars === 3 ? 'var(--emerald)' : 'var(--cyan)'}; margin-top:8px;">${starExplain}</p>
          <div style="display:flex; justify-content:center; gap:12px; margin-top:18px; flex-wrap:wrap;">
            <button class="px-btn px-btn-cyan" onclick="App.showWorldMap()">🗺️ กลับแผนที่โลก</button>
            <button class="px-btn px-btn-amber" onclick="App.startBossBattle(${b.unit.id})">🔁 ท้าทายบอสอีกครั้ง</button>
          </div>
        </div>
      `;
      this.battle = null;
    },

    /* ---------------- SHOP & EQUIPMENT ---------------- */
    openShop() {
      soundFX.playSelect();
      this.renderShop();
      document.getElementById('modal-shop').classList.remove('hidden');
    },

    renderShop() {
      document.getElementById('shop-coins').textContent = this.state.coins;
      const grid = document.getElementById('shop-items-grid');
      grid.innerHTML = GameData.SHOP_ITEMS.map((item) => {
        const ownedEquip = item.type === 'equipment' && this.state.equipment.includes(item.id);
        const qty = item.type === 'consumable' ? (this.state.inventory[item.id] || 0) : 0;
        return `
          <div class="shop-card">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                ${PixelSprites.render(item.sprite, 48)}
                <span class="res-pill" style="font-size:0.75rem;">
                  ${item.type === 'equipment' ? (ownedEquip ? '✔ สวมใส่แล้ว' : 'อุปกรณ์ถาวร') : `มีอยู่: ${qty}`}
                </span>
              </div>
              <h4 style="color:var(--cyan); margin-top:8px;">${item.name}</h4>
              <p style="font-size:0.82rem; color:var(--text-muted); margin-top:4px;">${item.desc}</p>
            </div>
            <button class="px-btn px-btn-amber px-btn-sm" ${ownedEquip ? 'disabled' : ''} onclick="App.buyItem('${item.id}')">
              ${ownedEquip ? 'สวมใส่เรียบร้อย' : `ซื้อ 🪙 ${item.price}`}
            </button>
          </div>
        `;
      }).join('');
    },

    buyItem(id) {
      const item = GameData.SHOP_ITEMS.find((i) => i.id === id);
      if (!item) return;
      if (item.type === 'equipment' && this.state.equipment.includes(id)) return;
      if (this.state.coins < item.price) {
        soundFX.playPlayerHurt();
        alert('เหรียญ BitCoins ไม่เพียงพอ! ลองทำ Lab หรือตอบคำถามเพื่อสะสมเหรียญเพิ่มนะ');
        return;
      }
      this.state.coins = Math.max(0, Math.round(Number(this.state.coins) || 0) - item.price);
      if (item.type === 'equipment') {
        this.state.equipment.push(id);
        this.state.hp = this.getPlayerStats().maxHp;
      } else {
        this.state.inventory[id] = (this.state.inventory[id] || 0) + 1;
      }
      this.unlockBadge('shopaholic');
      this.checkBadges();
      soundFX.playCoin();
      this.toast(`🛒 ซื้อ ${item.name} สำเร็จ!`);
      this.saveState(true);
      this.renderHUD();
      this.renderDashboard();
      this.renderShop();
    },

    /* ---------------- ENDLESS ARCADE ---------------- */
    openArcade() {
      soundFX.playSelect();
      const pool = [];
      GameData.UNITS.forEach((u) => {
        this.getUnitQuestions(u.id).forEach((q) => pool.push({ ...q, unitCode: u.code }));
      });
      // Unbiased Fisher-Yates shuffle
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      this.arcade = { pool, idx: 0, hearts: 3, score: 0, streak: 0, viewingBoard: false };
      this.state.daily.arcadeRunsToday += 1;
      this.saveState();
      this.renderDashboard();
      const boardBtn = document.getElementById('btn-arcade-board');
      if (boardBtn) boardBtn.textContent = '🏆 ตารางคะแนน';
      this.renderArcade();
      document.getElementById('modal-arcade').classList.remove('hidden');
    },

    stopArcade() {
      this.arcade = null;
      this.renderDashboard();
      this.closeModal('modal-arcade');
    },

    async toggleArcadeLeaderboard() {
      soundFX.playSelect();
      if (!this.arcade) return;
      this.arcade.viewingBoard = !this.arcade.viewingBoard;
      const boardBtn = document.getElementById('btn-arcade-board');
      if (this.arcade.viewingBoard) {
        if (boardBtn) boardBtn.textContent = '🎮 กลับหน้าอาร์เคด';
        await this.renderArcadeLeaderboard();
      } else {
        if (boardBtn) boardBtn.textContent = '🏆 ตารางคะแนน';
        this.renderArcade();
      }
    },

    async renderArcadeLeaderboard() {
      const body = document.getElementById('arcade-body');
      if (!body) return;
      this.syncLeaderboardEntry();
      body.innerHTML = `<div style="padding:20px; text-align:center; color:var(--cyan);">⏳ กำลังโหลดตารางคะแนน Endless Arcade...</div>`;
      const fallback = this.getLeaderboardData();
      const rawList = global.FirebaseService
        ? await FirebaseService.fetchLeaderboard(fallback)
        : fallback;
      const list = [...rawList]
        .filter((r) => !this.isTeacherRow(r))
        .sort((a, b) => (b.arcadeHighScore || 0) - (a.arcadeHighScore || 0));
      const isCloud = global.FirebaseService && FirebaseService.isCloud();

      body.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; font-size:0.85rem;">
          <span style="color:${isCloud ? 'var(--emerald)' : 'var(--amber)'}; font-weight:700;">
            🕹️ อันดับคะแนนสูงสุด Endless Arcade (${isCloud ? '☁️ Cloud Firestore' : '💾 Local Mode'})
          </span>
          <div style="display:flex; gap:6px;">
            <button class="px-btn px-btn-sm" onclick="App.renderArcadeLeaderboard()">🔄 รีเฟรช</button>
            <button class="px-btn px-btn-violet px-btn-sm" onclick="App.toggleArcadeLeaderboard()">🎮 กลับหน้าอาร์เคด</button>
          </div>
        </div>
        <table class="pixel-table">
          <thead>
            <tr><th>อันดับ</th><th>รหัสนักศึกษา</th><th>ชื่อ-นามสกุล</th><th>ห้อง</th><th>คะแนนสูงสุด</th></tr>
          </thead>
          <tbody>
            ${list.map((r, i) => {
              const heroKey = r.heroClass || 'paladin';
              const clsObj = this.getClassObj(heroKey);
              const isRowTeacher = Boolean(r.isTeacher || r.role === 'teacher' || String(r.studentId || '').toLowerCase() === 'watdafak' || (r.studentId === this.state.profile.studentId && this.isTeacher));
              const rowLv = r.level || this.getRankInfo(r.xp || 0).current.level;
              const fm = this.getAvatarFrameMeta(rowLv, isRowTeacher);
              return `
                <tr style="${r.studentId === this.state.profile.studentId ? 'background:rgba(168,85,247,0.18);' : ''}">
                  <td>
                    <div style="display:inline-flex; align-items:center; gap:8px;">
                      <b>#${i + 1}</b>
                      <span class="mini-avatar-frame ${fm.cls}" title="${clsObj.thName} • ${fm.name}">
                        ${PixelSprites.render(heroKey, 26)}
                        ${fm.badge ? `<span class="mini-frame-crest" aria-hidden="true">${fm.badge}</span>` : ''}
                      </span>
                    </div>
                  </td>
                  <td>${this.escHtml(r.studentId)}</td>
                  <td>${this.escHtml(r.name)}${r.hasGrade4Badge ? ' <span class="grade4-pill" style="margin-left:4px;">🎓 เกรด4 แน่นอน</span>' : ''}</td>
                  <td>${this.escHtml(r.classRoom)}</td>
                  <td><b style="color:var(--amber);">🏆 ${r.arcadeHighScore || 0}</b></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    renderArcade() {
      const a = this.arcade;
      const body = document.getElementById('arcade-body');
      if (!a) return;
      if (a.hearts <= 0 || a.idx >= a.pool.length) {
        if (!a.finished) {
          a.finished = true;
          const isRecord = a.score > this.state.arcadeHighScore;
          if (isRecord) this.state.arcadeHighScore = a.score;
          const beforeBadges = this.state.badges.length;
          this.checkBadges();
          const badgeUnlocked = this.state.badges.length !== beforeBadges;
          const withinDailyRewardCap = (this.state.daily.arcadeRunsToday || 0) <= 3;
          const rewardXp = withinDailyRewardCap ? Math.min(80, Math.round(a.score / 10)) : 0;
          const rewardCoins = withinDailyRewardCap ? Math.min(40, Math.round(a.score / 18)) : 0;
          if (rewardXp > 0 || rewardCoins > 0) {
            this.addRewards(rewardXp, rewardCoins, `จบเกม Endless Arcade (${a.score} แต้ม)`);
          } else {
            if (isRecord || badgeUnlocked) {
              this.saveState(true);
              this.renderHUD();
              this.renderDashboard();
            }
            this.toast(withinDailyRewardCap
              ? `🕹️ จบเกมอาร์เคด (${a.score} แต้ม) — สะสมคะแนนให้มากขึ้นเพื่อรับ XP และเหรียญโบนัส!`
              : `🕹️ จบเกมอาร์เคด (${a.score} แต้ม) — รับโบนัส XP/เหรียญครบ 3 รอบ/วันแล้ว ยังเล่นทำสถิติสูงสุดได้ต่อ!`);
          }
        }
        body.innerHTML = `
          <div style="text-align:center; padding:24px;">
            <h3 class="pixel-title" style="color:var(--amber); font-size:1.4rem;">🕹️ GAME OVER!</h3>
            <p style="font-size:1.2rem; margin:10px 0;">คะแนนรอบนี้: <b style="color:var(--cyan)">${a.score}</b> | สถิติสูงสุด: <b style="color:var(--emerald)">${this.state.arcadeHighScore}</b></p>
            <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin-top:12px;">
              <button class="px-btn px-btn-violet" onclick="App.openArcade()">🔁 เล่นอาร์เคดอีกรอบ</button>
              <button class="px-btn px-btn-amber" onclick="App.toggleArcadeLeaderboard()">🏆 ดูตารางคะแนนอาร์เคด</button>
            </div>
          </div>
        `;
        return;
      }

      const q = a.pool[a.idx];
      body.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <span class="res-pill">❤️ หัวใจ: ${'❤️'.repeat(a.hearts)}${'🖤'.repeat(3 - a.hearts)}</span>
          <span class="res-pill">⚡ Streak: x${a.streak}</span>
          <span class="res-pill">🏆 Score: <b style="color:var(--amber);">${a.score}</b> (High: ${this.state.arcadeHighScore})</span>
        </div>
        <div class="pixel-box" style="padding:16px;">
          <span class="unit-code" style="color:var(--violet);">${q.unitCode}</span>
          <h4 style="margin-top:8px; font-size:1.05rem;">${this.escHtml(q.q)}</h4>
          <div class="quiz-options-grid">
            ${q.options.map((opt, idx) => `
              <button class="quiz-option-btn" onclick="App.answerArcade(${idx})">${['ก', 'ข', 'ค', 'ง'][idx]}. ${this.escHtml(opt)}</button>
            `).join('')}
          </div>
          <div id="arcade-fb" style="margin-top:10px; font-size:0.88rem;"></div>
        </div>
      `;
    },

    answerArcade(idx) {
      const a = this.arcade;
      if (!a) return;
      const q = a.pool[a.idx];
      if (idx === q.ans) {
        a.streak += 1;
        a.score += 100 + (a.streak - 1) * 25;
        soundFX.playCoin();
        a.idx += 1;
        this.renderArcade();
      } else {
        a.streak = 0;
        a.hearts -= 1;
        soundFX.playPlayerHurt();
        a.idx += 1;
        this.toast(`❌ พลาด! เฉลย: ${q.options[q.ans]}`);
        this.renderArcade();
      }
    },

    /* ---------------- RELAX MODE: BATTLE CITY 1990 ---------------- */
    openRelaxTank() {
      soundFX.playSelect();
      document.getElementById('modal-relax-tank').classList.remove('hidden');
      if (global.BattleCityGame) {
        BattleCityGame.init('bc-canvas');
      }
    },

    closeRelaxTank() {
      soundFX.playSelect();
      if (global.BattleCityGame) {
        BattleCityGame.destroy();
      }
      document.getElementById('modal-relax-tank').classList.add('hidden');
    },

    /* ---------------- ENCYCLOPEDIA ---------------- */
    openEncyclopedia() {
      soundFX.playSelect();
      document.getElementById('encyclopedia-body').innerHTML = `
        <div style="display:flex; flex-direction:column; gap:18px;">
          <div>
            <h4 style="color:var(--amber); margin-bottom:8px;">1. ตารางสีสาย UTP RJ-45 (T568B vs T568A)</h4>
            <table class="pixel-table">
              <thead><tr><th>Pin</th><th>มาตรฐาน T568B (สายตรงนิยมสุด)</th><th>มาตรฐาน T568A</th></tr></thead>
              <tbody>
                ${[0,1,2,3,4,5,6,7].map((i) => {
                  const b = GameData.T568B.find((x) => x.id === GameData.T568B_ORDER[i]);
                  const a = GameData.T568B.find((x) => x.id === GameData.T568A_ORDER[i]);
                  return `<tr><td><b>Pin ${i + 1}</b></td><td>${b.name}</td><td>${a.name}</td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div>
            <h4 style="color:var(--cyan); margin-bottom:8px;">2. ตารางหมายเลขพอร์ต (Well-Known Ports)</h4>
            <table class="pixel-table">
              <thead><tr><th>Port</th><th>Protocol</th><th>หน้าที่การทำงาน</th></tr></thead>
              <tbody>
                ${GameData.ENCYCLOPEDIA_PORTS.map((p) => `<tr><td><b>${p.port}</b></td><td>${p.proto}</td><td>${p.desc}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div>
            <h4 style="color:var(--emerald); margin-bottom:8px;">3. ตาราง Subnet Mask มาตรฐาน IPv4</h4>
            <table class="pixel-table">
              <thead><tr><th>CIDR</th><th>Subnet Mask</th><th>จำนวน Host ที่ใช้ได้</th><th>ตัวอย่างการใช้งาน</th></tr></thead>
              <tbody>
                <tr><td>/8</td><td>255.0.0.0</td><td>16,777,214</td><td>Class A องค์กรขนาดยักษ์</td></tr>
                <tr><td>/16</td><td>255.255.0.0</td><td>65,534</td><td>Class B มหาวิทยาลัย/องค์กรใหญ่</td></tr>
                <tr><td>/24</td><td>255.255.255.0</td><td>254</td><td>Class C ห้องปฏิบัติการ/สำนักงาน</td></tr>
                <tr><td>/25</td><td>255.255.255.128</td><td>126</td><td>แบ่ง 2 วงย่อย</td></tr>
                <tr><td>/30</td><td>255.255.255.252</td><td>2</td><td>ลิงก์เชื่อม Router-to-Router</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
      document.getElementById('modal-encyclopedia').classList.remove('hidden');
    },

    /* ---------------- LEADERBOARD & CSV ---------------- */
    getLeaderboardData() {
      let list = [...GameData.INITIAL_LEADERBOARD];
      try {
        const raw = localStorage.getItem(LEADERBOARD_KEY);
        if (raw) list = JSON.parse(raw);
      } catch (e) { /* ignore */ }
      return list.sort((a, b) => b.xp - a.xp);
    },

    syncLeaderboardEntry() {
      if (!this.state.profile.created || this.isTeacher) return;
      let list = this.getLeaderboardData();
      const { current } = this.getRankInfo(this.state.xp);
      const cleared = Object.values(this.state.unitProgress).filter((u) => u.bossCleared).length;
      const entry = {
        name: this.state.profile.name,
        studentId: this.state.profile.studentId,
        classRoom: this.state.profile.classRoom,
        heroClass: this.state.profile.heroClass,
        level: current.level,
        xp: this.state.xp,
        unitsCleared: cleared,
        badgeCount: this.state.badges.length,
        hasGrade4Badge: this.state.badges.includes('grade4_sure'),
        arcadeHighScore: this.state.arcadeHighScore || 0,
        updatedAt: todayKey()
      };
      const idx = list.findIndex((x) => x.studentId === entry.studentId);
      if (idx >= 0) list[idx] = entry;
      else list.push(entry);
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(list));
    },

    async openLeaderboard() {
      soundFX.playSelect();
      this.syncLeaderboardEntry();
      document.getElementById('leaderboard-body').innerHTML = `<div style="padding:20px; text-align:center; color:var(--cyan);">⏳ กำลังดึงข้อมูลอันดับล่าสุด...</div>`;
      document.getElementById('modal-leaderboard').classList.remove('hidden');

      const fallback = this.getLeaderboardData();
      const rawList = global.FirebaseService
        ? await FirebaseService.fetchLeaderboard(fallback)
        : fallback;
      const list = rawList.filter((r) => !this.isTeacherRow(r));
      const isCloud = global.FirebaseService && FirebaseService.isCloud();

      document.getElementById('leaderboard-body').innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; font-size:0.85rem;">
          <span style="color:${isCloud ? 'var(--emerald)' : 'var(--amber)'}; font-weight:700;">
            ${isCloud ? '☁️ ซิงก์อันดับ Real-time จาก Cloud Firestore' : '💾 แสดงอันดับจากบัญชีในเครื่องนี้ + ข้อมูลจำลอง'}
          </span>
          <button class="px-btn px-btn-sm" onclick="App.openLeaderboard()">🔄 รีเฟรช</button>
        </div>
        <table class="pixel-table">
          <thead>
            <tr><th>อันดับ</th><th>รหัสนักศึกษา</th><th>ชื่อ-นามสกุล</th><th>ห้อง</th><th>LV</th><th>XP</th><th>ผ่าน (หน่วย)</th><th>เหรียญ</th></tr>
          </thead>
          <tbody>
            ${list.map((r, i) => {
              const heroKey = r.heroClass || 'paladin';
              const clsObj = this.getClassObj(heroKey);
              const isRowTeacher = Boolean(r.isTeacher || r.role === 'teacher' || String(r.studentId || '').toLowerCase() === 'watdafak' || (r.studentId === this.state.profile.studentId && this.isTeacher));
              const fm = this.getAvatarFrameMeta(r.level || 1, isRowTeacher);
              return `
                <tr style="${r.studentId === this.state.profile.studentId ? 'background:rgba(56,189,248,0.16);' : ''}">
                  <td>
                    <div style="display:inline-flex; align-items:center; gap:8px;">
                      <b>#${i + 1}</b>
                      <span class="mini-avatar-frame ${fm.cls}" title="${clsObj.thName} • ${fm.name}">
                        ${PixelSprites.render(heroKey, 26)}
                        ${fm.badge ? `<span class="mini-frame-crest" aria-hidden="true">${fm.badge}</span>` : ''}
                      </span>
                    </div>
                  </td>
                  <td>${this.escHtml(r.studentId)}</td>
                  <td>${this.escHtml(r.name)}${r.hasGrade4Badge ? ' <span class="grade4-pill" style="margin-left:4px;">🎓 เกรด4 แน่นอน</span>' : ''}</td>
                  <td>${this.escHtml(r.classRoom)}</td>
                  <td>LV.${r.level}</td>
                  <td><b>${r.xp}</b></td>
                  <td>${r.unitsCleared}/${GameData.UNITS.length}</td>
                  <td>🏅 ${r.badgeCount}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    async exportCSV() {
      const fallback = this.getLeaderboardData();
      const rawList = global.FirebaseService
        ? await FirebaseService.fetchLeaderboard(fallback)
        : fallback;
      const list = rawList.filter((r) => !this.isTeacherRow(r));
      const header = ['Rank', 'StudentID', 'Name', 'ClassRoom', 'Level', 'XP', 'UnitsCleared', 'Badges', 'UpdatedAt'];
      const rows = list.map((r, i) => [
        i + 1,
        r.studentId,
        `"${String(r.name || '').replace(/"/g, '""')}"`,
        `"${String(r.classRoom || '').replace(/"/g, '""')}"`,
        r.level,
        r.xp,
        `${r.unitsCleared}/${GameData.UNITS.length}`,
        r.badgeCount,
        r.updatedAt
      ].join(','));
      const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `NetQuest_Leaderboard_${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      this.toast('📥 ดาวน์โหลดไฟล์คะแนน CSV เรียบร้อย!');
    },

    /* ---------------- CERTIFICATE & PRINT ---------------- */
    openCertificate() {
      soundFX.playSelect();
      const { current } = this.getRankInfo(this.state.xp);
      const cleared = Object.values(this.state.unitProgress).filter((u) => u.bossCleared).length;
      const cls = this.getClassObj();

      document.getElementById('certificate-print-area').innerHTML = `
        <div style="font-size:0.9rem; color:#92400e; font-weight:700;">NETQUEST 16-BIT — CYBER NETWORK ACADEMY</div>
        <h2>เกียรติบัตรและใบรายงานผลการเรียนรู้รายวิชาระบบเครือข่ายคอมพิวเตอร์</h2>
        <p>ขอมอบเกียรติบัตรฉบับนี้เพื่อแสดงว่า</p>
        <div style="font-size:1.5rem; font-weight:700; color:#1e3a8a; margin:8px 0;">
          ${this.escHtml(this.state.profile.name || 'ผู้เรียน')} (รหัส ${this.escHtml(this.state.profile.studentId || '-')})
        </div>
        <div>ระดับชั้น: <b>${this.escHtml(this.state.profile.classRoom || '-')}</b> | อาชีพ: <b>${cls.thName}</b> | ยศ: <b>LV.${current.level} ${current.title}</b></div>
        <div style="margin-top:8px;">คะแนนประสบการณ์รวม: <b>${this.state.xp} XP</b> | ผ่านภารกิจ: <b>${cleared}/${GameData.UNITS.length} หน่วย</b> | เหรียญตรา: <b>${this.state.badges.length}/${GameData.BADGES.length}</b></div>
        ${this.state.badges.includes('grade4_sure') ? `
          <div style="display:inline-block; margin-top:10px; padding:6px 16px; background:#fef9c3; border:2px solid #ca8a04; color:#854d0e; font-weight:700; font-size:0.95rem;">
            🎓 ได้รับเหรียญตราเกียรติยศพิเศษ: เกรด4 แน่นอน (รับรองโดยครูผู้สอน)
          </div>
        ` : ''}

        <table class="cert-table">
          <thead>
            <tr><th>หน่วยการเรียนรู้</th><th>ห้อง Lab ปฏิบัติการ</th><th>ดวลบอสทดสอบความรู้</th><th>คะแนนสูงสุด</th><th>ระดับดาว</th></tr>
          </thead>
          <tbody>
            ${GameData.UNITS.map((u) => {
              const p = this.state.unitProgress[u.id];
              return `
                <tr>
                  <td style="text-align:left;">${u.code}: ${u.title}</td>
                  <td>${p.labCleared ? 'ผ่าน ✔' : 'รอทำ'}</td>
                  <td>${p.bossCleared ? 'ผ่าน ✔' : 'ยังไม่ผ่าน'}</td>
                  <td>${p.bestScore}%</td>
                  <td>${'★'.repeat(p.stars)}${'☆'.repeat(3 - p.stars)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <div style="display:flex; justify-content:space-between; margin-top:20px; font-size:0.85rem;">
          <span>วันที่ออกรายงาน: ${todayKey()}</span>
          <span>ลงชื่อ................................................ครูผู้สอน</span>
        </div>
      `;
      document.getElementById('modal-certificate').classList.remove('hidden');
    },

    /* ---------------- BOSS GALLERY & TEACHER MODE ---------------- */
    openBossPreview() {
      soundFX.playSelect();
      document.getElementById('boss-gallery-grid').innerHTML = GameData.UNITS.map((u) => `
        <div class="shop-card">
          <div style="display:flex; align-items:center; gap:10px;">
            ${PixelSprites.render(u.boss.sprite, 54)}
            <div>
              <b style="color:${u.color};">${u.code}</b>
              <div style="font-weight:700; font-size:0.9rem;">${u.boss.thName}</div>
              <small style="color:var(--crimson);">HP ${u.boss.hp} | ATK ${u.boss.atk}</small>
            </div>
          </div>
          <p style="font-size:0.8rem; color:var(--text-muted); margin-top:6px;">"${u.boss.taunt}"</p>
        </div>
      `).join('');
      document.getElementById('modal-boss-gallery').classList.remove('hidden');
    },

    getTeacherUniqueRooms(includeSkillRooms = false) {
      const rooms = new Set();
      (this.teacherStudentsList || []).forEach((s) => {
        if (!s || this.isTeacherRow(s)) return;
        const rm = String(s.classRoom || '').trim();
        if (rm) rooms.add(rm);
      });
      if (includeSkillRooms) {
        (this.teacherSkillSubmissions || []).forEach((s) => {
          if (!s) return;
          const rm = String(s.classRoom || '').trim();
          if (rm) rooms.add(rm);
        });
      }
      return [...rooms].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    },

    syncTeacherRoomDropdowns() {
      const studentRooms = this.getTeacherUniqueRooms(false);
      const skillRooms = this.getTeacherUniqueRooms(true);

      const repSel = document.getElementById('teacher-report-room');
      if (repSel) {
        if (this.teacherReportRoom !== 'ALL' && !studentRooms.includes(this.teacherReportRoom)) {
          this.teacherReportRoom = 'ALL';
        }
        repSel.innerHTML = `<option value="ALL"${this.teacherReportRoom === 'ALL' ? ' selected' : ''}>ทุกห้องเรียน</option>`
          + studentRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherReportRoom === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('');
      }

      const skillSel = document.getElementById('teacher-skill-room');
      if (skillSel) {
        if (this.teacherSkillFilterRoom !== 'all' && !skillRooms.includes(this.teacherSkillFilterRoom)) {
          this.teacherSkillFilterRoom = 'all';
        }
        skillSel.innerHTML = `<option value="all"${this.teacherSkillFilterRoom === 'all' ? ' selected' : ''}>ทุกห้อง</option>`
          + skillRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherSkillFilterRoom === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('');
      }

      const stuSel = document.getElementById('teacher-student-room');
      if (stuSel) {
        if (this.teacherStudentRoomFilter !== 'all' && !studentRooms.includes(this.teacherStudentRoomFilter)) {
          this.teacherStudentRoomFilter = 'all';
        }
        stuSel.innerHTML = `<option value="all"${this.teacherStudentRoomFilter === 'all' ? ' selected' : ''}>ทุกห้อง</option>`
          + studentRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherStudentRoomFilter === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('');
      }
    },

    renderTeacherKpiStrip() {
      const strip = document.getElementById('teacher-kpi-strip');
      const students = (this.teacherStudentsList || []).filter((s) => s && !this.isTeacherRow(s));
      const uniqueRooms = this.getTeacherUniqueRooms(false);
      const allSubs = this.teacherSkillSubmissions || [];
      const pendingCount = allSubs.filter((s) => s && s.status !== 'graded').length;
      const gradedCount = allSubs.length - pendingCount;
      const totalUnits = GameData.UNITS.length;
      const lockedCount = (this.lockedUnits || []).filter((id) => Number(id) >= 1 && Number(id) <= totalUnits).length;
      const openUnits = Math.max(0, totalUnits - lockedCount);
      const grade4Count = students.filter((s) => this.studentHasBadge(s, 'grade4_sure')).length;

      const badgeEl = document.getElementById('teacher-pending-badge');
      if (badgeEl) {
        badgeEl.textContent = String(pendingCount);
        badgeEl.classList.toggle('hidden', pendingCount <= 0);
      }

      if (!strip) return;
      strip.innerHTML = `
        <div class="teacher-kpi-card is-clickable" style="--kpi-color: var(--cyan);" onclick="App.switchTeacherTab('students')" title="คลิกเพื่อไปยังหน้าจัดการนักเรียน">
          <div class="kpi-label">👥 นักเรียนทั้งหมด</div>
          <div class="kpi-value">${students.length}</div>
          <div class="kpi-sub">${uniqueRooms.length > 0 ? `จาก ${uniqueRooms.length} ห้องเรียน` : 'ยังไม่มีข้อมูลห้องเรียน'}</div>
        </div>
        <div class="teacher-kpi-card is-clickable" style="--kpi-color: ${pendingCount > 0 ? 'var(--amber)' : 'var(--emerald)'};" onclick="App.switchTeacherTab('skills')" title="คลิกเพื่อไปตรวจใบงานแบบฝึกทักษะ">
          <div class="kpi-label">📝 ใบงานรอตรวจ</div>
          <div class="kpi-value"${pendingCount > 0 ? ' style="color:var(--amber);"' : ''}>${pendingCount}</div>
          <div class="kpi-sub">ตรวจแล้ว ${gradedCount} / ทั้งหมด ${allSubs.length} ใบงาน</div>
        </div>
        <div class="teacher-kpi-card is-clickable" style="--kpi-color: ${lockedCount > 0 ? 'var(--amber)' : 'var(--emerald)'};" onclick="App.switchTeacherTab('locks')" title="คลิกเพื่อเปิด-ปิดบทเรียน">
          <div class="kpi-label">🔓 บทเรียนที่เปิด</div>
          <div class="kpi-value">${openUnits} / ${totalUnits} หน่วย</div>
          <div class="kpi-sub">${lockedCount > 0 ? `ล็อกอยู่ ${lockedCount} หน่วย` : 'เปิดให้เรียนครบทุกหน่วย'}</div>
        </div>
        <div class="teacher-kpi-card is-clickable" style="--kpi-color: var(--violet);" onclick="App.switchTeacherTab('report')" title="คลิกเพื่อดูรายงานคะแนนรวม">
          <div class="kpi-label">🎓 ได้เหรียญเกรด 4</div>
          <div class="kpi-value">${grade4Count}</div>
          <div class="kpi-sub">${students.length > 0 ? `คิดเป็น ${Math.round((grade4Count / students.length) * 100)}% ของนักเรียน` : 'ยังไม่มีข้อมูลนักเรียน'}</div>
        </div>
      `;
    },

    refreshTeacherDerivedViews() {
      this.syncTeacherRoomDropdowns();
      this.renderTeacherKpiStrip();
      this.renderTeacherReportTable();
    },

    switchTeacherTab(tab) {
      const validTabs = ['report', 'skills', 'students', 'locks', 'settings'];
      const targetTab = validTabs.includes(tab) ? tab : 'report';
      this.teacherActiveTab = targetTab;
      if (global.soundFX) soundFX.playSelect();

      document.querySelectorAll('#modal-teacher .teacher-tab-btn').forEach((btn) => {
        const isActive = btn.dataset.tab === targetTab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
      validTabs.forEach((t) => {
        const pane = document.getElementById(`teacher-pane-${t}`);
        if (pane) pane.classList.toggle('hidden', t !== targetTab);
      });
    },

    buildTeacherReportRows() {
      const students = (this.teacherStudentsList || []).filter((s) => s && !this.isTeacherRow(s));
      const subsByUid = {};
      const subsBySid = {};
      const preferSub = (existing, incoming) => {
        if (!existing) return incoming;
        if (existing.status !== 'graded' && incoming.status === 'graded') return incoming;
        if (existing.status === 'graded' && incoming.status !== 'graded') return existing;
        return String(incoming.submittedAt || '') > String(existing.submittedAt || '') ? incoming : existing;
      };

      (this.teacherSkillSubmissions || []).forEach((sub) => {
        if (!sub) return;
        const unitNum = Number(sub.unitId);
        if (!Number.isFinite(unitNum) || unitNum < 1 || unitNum > 10) return;
        if (sub.uid) {
          if (!subsByUid[sub.uid]) subsByUid[sub.uid] = {};
          subsByUid[sub.uid][unitNum] = preferSub(subsByUid[sub.uid][unitNum], sub);
        }
        const sidKey = String(sub.studentId || '').trim().toLowerCase();
        if (sidKey) {
          if (!subsBySid[sidKey]) subsBySid[sidKey] = {};
          subsBySid[sidKey][unitNum] = preferSub(subsBySid[sidKey][unitNum], sub);
        }
      });

      const rows = students.map((s) => {
        const sidKey = String(s.studentId || '').trim().toLowerCase();
        const uidMap = (s.uid && subsByUid[s.uid]) ? subsByUid[s.uid] : {};
        const sidMap = (sidKey && subsBySid[sidKey]) ? subsBySid[sidKey] : {};

        const unitScores = {};
        const unitSubIds = {};
        let skillTotal = 0;
        let skillGradedCount = 0;
        let skillSubmittedCount = 0;

        for (let u = 1; u <= 10; u++) {
          const sub = uidMap[u] || sidMap[u] || null;
          if (!sub) {
            unitScores[u] = null;
            unitSubIds[u] = null;
          } else {
            skillSubmittedCount++;
            unitSubIds[u] = sub.id || null;
            if (sub.status === 'graded' && typeof sub.teacherScore === 'number' && sub.teacherScore >= 0) {
              const sc = Math.max(0, Math.min(10, Math.round(sub.teacherScore)));
              unitScores[u] = sc;
              skillTotal += sc;
              skillGradedCount++;
            } else {
              unitScores[u] = 'pending';
            }
          }
        }

        const up = (s.state && s.state.unitProgress && typeof s.state.unitProgress === 'object')
          ? s.state.unitProgress
          : null;
        let labCleared = 0;
        let bossClearedFromState = 0;
        let bossScoreSum = 0;
        let bossScoreCount = 0;

        if (up) {
          for (let u = 1; u <= 10; u++) {
            const p = up[u] || up[String(u)];
            if (!p) continue;
            if (p.labCleared === true) labCleared++;
            if (p.bossCleared === true) bossClearedFromState++;
            const bestScore = Number(p.bestScore || 0);
            if (p.bossCleared === true || bestScore > 0) {
              bossScoreSum += Math.max(0, Math.min(100, bestScore));
              bossScoreCount++;
            }
          }
        }

        const bossCleared = up ? bossClearedFromState : (Number(s.unitsCleared) || 0);
        const bossAvgPct = bossScoreCount > 0 ? Math.round(bossScoreSum / bossScoreCount) : 0;
        const coins = (s.state && typeof s.state.coins === 'number') ? s.state.coins : 0;
        const badgeCount = (s.state && Array.isArray(s.state.badges))
          ? s.state.badges.length
          : (Number(s.badgeCount) || 0);
        const hasGrade4 = this.studentHasBadge(s, 'grade4_sure');

        return {
          uid: s.uid || '',
          studentId: String(s.studentId || '-'),
          name: String(s.name || '-'),
          classRoom: String(s.classRoom || '-'),
          unitScores,
          unitSubIds,
          skillTotal,
          skillGradedCount,
          skillSubmittedCount,
          labCleared,
          bossCleared,
          bossAvgPct,
          level: Number(s.level) || 1,
          xp: Number(s.xp) || 0,
          coins,
          badgeCount,
          hasGrade4
        };
      });

      const roomFilter = this.teacherReportRoom || 'ALL';
      const searchQ = (this.teacherReportSearch || '').trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (roomFilter !== 'ALL' && String(r.classRoom || '') !== String(roomFilter)) return false;
        if (searchQ) {
          return r.studentId.toLowerCase().includes(searchQ)
            || r.name.toLowerCase().includes(searchQ)
            || r.classRoom.toLowerCase().includes(searchQ);
        }
        return true;
      });

      const sortMode = this.teacherReportSort || 'studentId';
      filtered.sort((a, b) => {
        if (sortMode === 'totalDesc') {
          if (b.skillTotal !== a.skillTotal) return b.skillTotal - a.skillTotal;
          if (b.xp !== a.xp) return b.xp - a.xp;
          return a.studentId.localeCompare(b.studentId, 'th', { numeric: true });
        }
        if (sortMode === 'xpDesc') {
          if (b.xp !== a.xp) return b.xp - a.xp;
          if (b.skillTotal !== a.skillTotal) return b.skillTotal - a.skillTotal;
          return a.studentId.localeCompare(b.studentId, 'th', { numeric: true });
        }
        if (sortMode === 'room') {
          const rc = a.classRoom.localeCompare(b.classRoom, 'th', { numeric: true });
          if (rc !== 0) return rc;
          return a.studentId.localeCompare(b.studentId, 'th', { numeric: true });
        }
        return a.studentId.localeCompare(b.studentId, 'th', { numeric: true });
      });

      return filtered;
    },

    filterTeacherReport() {
      this.teacherReportRoom = document.getElementById('teacher-report-room')?.value || 'ALL';
      this.teacherReportSearch = document.getElementById('teacher-report-search')?.value || '';
      this.teacherReportSort = document.getElementById('teacher-report-sort')?.value || 'studentId';
      this.renderTeacherReportTable();
    },

    renderTeacherReportTable() {
      const summaryEl = document.getElementById('teacher-report-summary');
      const wrap = document.getElementById('teacher-report-table-wrap');
      if (!wrap) return;

      const rows = this.buildTeacherReportRows();
      const count = rows.length;
      const avgSkill = count > 0 ? (rows.reduce((sum, r) => sum + r.skillTotal, 0) / count).toFixed(1) : '0.0';
      const avgLab = count > 0 ? (rows.reduce((sum, r) => sum + r.labCleared, 0) / count).toFixed(1) : '0.0';
      const avgBoss = count > 0 ? (rows.reduce((sum, r) => sum + r.bossCleared, 0) / count).toFixed(1) : '0.0';
      const g4Count = rows.filter((r) => r.hasGrade4).length;
      const roomLabel = this.teacherReportRoom && this.teacherReportRoom !== 'ALL' ? this.teacherReportRoom : 'ทุกห้องเรียน';

      if (summaryEl) {
        summaryEl.innerHTML = `
          <span>👥 นักเรียน <b>${count}</b> คน${roomLabel !== 'ทุกห้องเรียน' ? ` (${this.escHtml(roomLabel)})` : ''}</span>
          <span>📝 คะแนนแบบฝึกทักษะเฉลี่ย <b style="color:var(--emerald);">${avgSkill}/100</b></span>
          <span>🔬 Lab เฉลี่ย <b style="color:var(--cyan);">${avgLab}/10</b></span>
          <span>⚔️ Boss เฉลี่ย <b style="color:var(--amber);">${avgBoss}/10</b></span>
          <span>🎓 เหรียญเกรด 4: <b style="color:var(--violet);">${g4Count}</b> คน</span>
        `;
      }

      if (count === 0) {
        wrap.innerHTML = `<div style="padding:18px; text-align:center; color:var(--text-muted); font-size:0.86rem;">ไม่พบข้อมูลนักเรียนตามเงื่อนไขที่เลือก</div>`;
        return;
      }

      wrap.innerHTML = `
        <table class="pixel-table teacher-report-table">
          <thead>
            <tr>
              <th>#</th>
              <th>รหัส</th>
              <th>ชื่อ-นามสกุล</th>
              <th>ห้อง</th>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((u) => `<th>บ.${u}</th>`).join('')}
              <th class="score-total-col">รวมใบงาน (/100)</th>
              <th>Lab</th>
              <th>Boss</th>
              <th>LV / XP</th>
              <th>🎓</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><code>${this.escHtml(r.studentId)}</code></td>
                <td style="text-align:left; font-weight:600;">${this.escHtml(r.name)}</td>
                <td>${this.escHtml(r.classRoom)}</td>
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((u) => {
                  const val = r.unitScores[u];
                  const subId = r.unitSubIds[u];
                  const safeSubId = subId ? this.escHtml(String(subId).replace(/\\/g, '')) : '';
                  if (typeof val === 'number') {
                    return `<td class="score-cell-ok"${safeSubId ? ` style="cursor:pointer;" title="บทที่ ${u}: ${val}/10 — คลิกเพื่อดู/แก้ไขคะแนน" onclick="App.jumpToGradeSubmission('${safeSubId}')"` : ''}>${val}</td>`;
                  }
                  if (val === 'pending') {
                    return `<td class="score-cell-pending" style="cursor:pointer;" title="บทที่ ${u}: ส่งแล้ว รอครูตรวจ — คลิกเพื่อเปิดหน้าตรวจทันที" onclick="App.jumpToGradeSubmission('${safeSubId}')">⏳</td>`;
                  }
                  return `<td class="score-cell-empty">-</td>`;
                }).join('')}
                <td class="score-total-col" title="ตรวจแล้ว ${r.skillGradedCount}/${r.skillSubmittedCount} ใบงานที่ส่ง"><b>${r.skillTotal}</b><span style="opacity:0.75; font-size:0.72rem;">/100</span></td>
                <td>${r.labCleared}/10</td>
                <td title="คะแนนบอสเฉลี่ย ${r.bossAvgPct}%">${r.bossCleared}/10</td>
                <td><b>LV.${r.level}</b> <span style="color:var(--text-muted);">(${r.xp})</span></td>
                <td>${r.hasGrade4 ? '<span title="ได้รับเหรียญตรา เกรด4 แน่นอน">🎓</span>' : '<span class="score-cell-empty">-</span>'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    },

    jumpToGradeSubmission(docId) {
      if (!docId) return;
      this.switchTeacherTab('skills');
      this.openTeacherSkillGrader(docId);
      const box = document.getElementById('teacher-skill-grader');
      if (box && typeof box.scrollIntoView === 'function') {
        setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
      }
    },

    async reloadTeacherReportUI() {
      soundFX.playSelect();
      if (!global.FirebaseService) return;
      try {
        const [studentsRes, skillsRes] = await Promise.all([
          FirebaseService.fetchAllStudentsForTeacher(),
          FirebaseService.fetchAllSkillSubmissionsForTeacher()
        ]);
        this.teacherStudentsList = Array.isArray(studentsRes) ? studentsRes : [];
        this.teacherSkillSubmissions = Array.isArray(skillsRes) ? skillsRes : [];
        this.refreshTeacherDerivedViews();
        this.renderTeacherSkillsTable();
        this.renderTeacherStudentsTable();
        this.toast('🔄 รีเฟรชข้อมูลรายงานคะแนนรวมและใบงานล่าสุดแล้ว');
      } catch (e) {
        soundFX.playPlayerHurt();
        this.toast('⚠️ ไม่สามารถโหลดข้อมูลล่าสุดได้ กรุณาลองอีกครั้ง');
      }
    },

    exportTotalScoreReportCSV() {
      const rows = this.buildTeacherReportRows();
      const roomLabel = this.teacherReportRoom && this.teacherReportRoom !== 'ALL'
        ? this.teacherReportRoom
        : 'ทุกห้อง';
      if (rows.length === 0) {
        this.toast(`ℹ️ ไม่มีข้อมูลนักเรียนสำหรับส่งออก (${roomLabel})`);
        return;
      }
      const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = [
        'ลำดับ', 'รหัสนักศึกษา', 'ชื่อ-นามสกุล', 'ห้อง',
        'บทที่ 1', 'บทที่ 2', 'บทที่ 3', 'บทที่ 4', 'บทที่ 5',
        'บทที่ 6', 'บทที่ 7', 'บทที่ 8', 'บทที่ 9', 'บทที่ 10',
        'รวมแบบฝึกทักษะ (/100)', 'ส่งใบงานแล้ว (/10)', 'ตรวจแล้ว (/10)',
        'ผ่าน Lab (/10)', 'ปราบบอส (/10)', 'คะแนนบอสเฉลี่ย (%)',
        'LV', 'XP', 'เหรียญ BitCoins', 'เหรียญตรา', 'เหรียญเกรด 4'
      ];
      const csvRows = rows.map((r, idx) => [
        idx + 1,
        csvCell(r.studentId),
        csvCell(r.name),
        csvCell(r.classRoom),
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((u) => {
          const val = r.unitScores[u];
          if (typeof val === 'number') return val;
          if (val === 'pending') return csvCell('รอตรวจ');
          return '-';
        }),
        r.skillTotal,
        r.skillSubmittedCount,
        r.skillGradedCount,
        r.labCleared,
        r.bossCleared,
        `${r.bossAvgPct}%`,
        r.level,
        r.xp,
        r.coins,
        csvCell(`${r.badgeCount}/${GameData.BADGES.length}`),
        csvCell(r.hasGrade4 ? 'ได้เหรียญเกรด 4' : '-')
      ].join(','));

      const csv = '\uFEFF' + [header.map(csvCell).join(','), ...csvRows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeRoom = roomLabel.replace(/[\\/:*?"<>|\s]+/g, '-');
      a.download = `NetQuest_TotalReport_${safeRoom}_${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      soundFX.playPowerUp();
      this.toast(`📥 ส่งออกรายงานคะแนนรวม (${roomLabel}: ${rows.length} คน) เรียบร้อย!`);
    },

    printTotalScoreReport() {
      const rows = this.buildTeacherReportRows();
      const roomLabel = this.teacherReportRoom && this.teacherReportRoom !== 'ALL'
        ? this.teacherReportRoom
        : 'ทุกห้องเรียน';
      if (rows.length === 0) {
        this.toast(`ℹ️ ไม่มีข้อมูลนักเรียนสำหรับพิมพ์ (${roomLabel})`);
        return;
      }
      const printEl = document.getElementById('skill-print-area');
      if (!printEl) return;

      const count = rows.length;
      const avgSkill = (rows.reduce((sum, r) => sum + r.skillTotal, 0) / count).toFixed(1);
      const avgLab = (rows.reduce((sum, r) => sum + r.labCleared, 0) / count).toFixed(1);
      const avgBoss = (rows.reduce((sum, r) => sum + r.bossCleared, 0) / count).toFixed(1);
      const g4Count = rows.filter((r) => r.hasGrade4).length;

      printEl.innerHTML = `
        <div class="teacher-report-print">
          <div class="teacher-report-print-header">
            <h2 style="margin:0 0 4px; font-size:1.12rem;">รายงานสรุปคะแนนรวม รายวิชาระบบเครือข่ายคอมพิวเตอร์ — วิทยาลัยเทคนิคจันทบุรี</h2>
            <div style="font-size:0.84rem;">
              ห้องเรียน: <b>${this.escHtml(roomLabel)}</b> &nbsp;|&nbsp;
              วันที่พิมพ์: <b>${todayKey()}</b> &nbsp;|&nbsp;
              จำนวนนักเรียน: <b>${count} คน</b>
            </div>
          </div>

          <div class="teacher-report-print-summary">
            คะแนนแบบฝึกทักษะเฉลี่ย: <b>${avgSkill}/100</b> &nbsp;|&nbsp;
            ผ่าน Lab เฉลี่ย: <b>${avgLab}/10</b> &nbsp;|&nbsp;
            ปราบบอสเฉลี่ย: <b>${avgBoss}/10</b> &nbsp;|&nbsp;
            ได้รับเหรียญเกรด 4: <b>${g4Count} คน</b>
          </div>

          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>รหัส</th>
                <th style="text-align:left;">ชื่อ-นามสกุล</th>
                <th>ห้อง</th>
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((u) => `<th>บ.${u}</th>`).join('')}
                <th class="score-total-col">รวม (/100)</th>
                <th>Lab</th>
                <th>Boss</th>
                <th>LV / XP</th>
                <th>เกรด4</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r, idx) => `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
                  <td style="text-align:center; font-family:monospace;">${this.escHtml(r.studentId)}</td>
                  <td style="text-align:left;">${this.escHtml(r.name)}</td>
                  <td style="text-align:center;">${this.escHtml(r.classRoom)}</td>
                  ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((u) => {
                    const val = r.unitScores[u];
                    if (typeof val === 'number') return `<td class="score-cell-ok">${val}</td>`;
                    if (val === 'pending') return `<td class="score-cell-pending">รอ</td>`;
                    return `<td class="score-cell-empty">-</td>`;
                  }).join('')}
                  <td class="score-total-col">${r.skillTotal}</td>
                  <td style="text-align:center;">${r.labCleared}/10</td>
                  <td style="text-align:center;">${r.bossCleared}/10</td>
                  <td style="text-align:center;">LV.${r.level} (${r.xp})</td>
                  <td style="text-align:center;">${r.hasGrade4 ? '✓' : '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="teacher-report-print-sign" style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px; font-size:0.82rem;">
            <div>
              หมายเหตุ: บ.1–บ.10 คือคะแนนแบบฝึกทักษะ (เต็มหน่วยละ 10 คะแนน) | "รอ" = ส่งใบงานแล้วรอครูตรวจ | "-" = ยังไม่ส่ง
            </div>
            <div style="text-align:center; min-width:240px;">
              <div>ลงชื่อ .................................................... ครูผู้สอน</div>
              <div style="margin-top:4px;">( นายวัชรพงษ์  สุขแช่ม )</div>
              <div style="font-size:0.75rem; margin-top:2px;">แผนกวิชาเทคโนโลยีสารสนเทศ วิทยาลัยเทคนิคจันทบุรี</div>
            </div>
          </div>
        </div>
      `;

      document.body.classList.add('printing-skill', 'printing-report');
      const cleanupPrint = () => {
        document.body.classList.remove('printing-skill', 'printing-report');
        printEl.innerHTML = '';
        window.removeEventListener('afterprint', cleanupPrint);
      };
      window.addEventListener('afterprint', cleanupPrint, { once: true });
      setTimeout(() => {
        window.print();
        setTimeout(cleanupPrint, 2500);
      }, 80);
    },

    async openTeacherModal() {
      soundFX.playSelect();
      const isCloud = global.FirebaseService && FirebaseService.isCloud();
      const canManageQuestions = !isCloud || this.isTeacher;
      if (isCloud && !this.isTeacher) {
        soundFX.playPlayerHurt();
        this.toast('🔒 เมนูนี้สำหรับครูผู้สอนเท่านั้น');
        return;
      }
      if (global.FirebaseService && isCloud && this.currentUid) {
        try {
          this.cloudQuestions = await FirebaseService.fetchCustomQuestions();
        } catch (e) { /* keep existing */ }
      }
      if (global.FirebaseService && canManageQuestions) {
        try {
          const [studentsRes, skillsRes] = await Promise.all([
            FirebaseService.fetchAllStudentsForTeacher(),
            FirebaseService.fetchAllSkillSubmissionsForTeacher()
          ]);
          this.teacherStudentsList = Array.isArray(studentsRes) ? studentsRes : [];
          this.teacherSkillSubmissions = Array.isArray(skillsRes) ? skillsRes : [];
        } catch (e) {
          this.teacherStudentsList = [];
          this.teacherSkillSubmissions = [];
        }
      } else {
        this.teacherStudentsList = [];
        this.teacherSkillSubmissions = [];
      }

      const customList = isCloud
        ? (this.cloudQuestions || [])
        : (() => {
            try { return JSON.parse(localStorage.getItem(CUSTOM_Q_KEY) || '[]'); } catch (e) { return []; }
          })();

      const fbInfo = global.FirebaseService
        ? FirebaseService.getActiveConfigInfo()
        : { mode: 'local', projectId: '', source: 'none' };

      const validTabs = ['report', 'skills', 'students', 'locks', 'settings'];
      if (!canManageQuestions) {
        this.teacherActiveTab = 'settings';
      } else if (!validTabs.includes(this.teacherActiveTab)) {
        this.teacherActiveTab = 'report';
      }
      const activeTab = this.teacherActiveTab;

      const studentRooms = this.getTeacherUniqueRooms(false);
      const skillRooms = this.getTeacherUniqueRooms(true);
      if (this.teacherReportRoom !== 'ALL' && !studentRooms.includes(this.teacherReportRoom)) {
        this.teacherReportRoom = 'ALL';
      }
      if (this.teacherSkillFilterRoom !== 'all' && !skillRooms.includes(this.teacherSkillFilterRoom)) {
        this.teacherSkillFilterRoom = 'all';
      }
      if (this.teacherStudentRoomFilter !== 'all' && !studentRooms.includes(this.teacherStudentRoomFilter)) {
        this.teacherStudentRoomFilter = 'all';
      }

      const pendingCount = (this.teacherSkillSubmissions || []).filter((s) => s && s.status !== 'graded').length;

      document.getElementById('teacher-body').innerHTML = `
        <div id="teacher-kpi-strip" class="teacher-kpi-strip"></div>

        <div class="teacher-tab-bar" role="tablist">
          <button type="button" class="teacher-tab-btn${activeTab === 'report' ? ' active' : ''}" data-tab="report" role="tab" aria-selected="${activeTab === 'report'}" onclick="App.switchTeacherTab('report')">
            📊 รายงานคะแนนรวม
          </button>
          <button type="button" class="teacher-tab-btn${activeTab === 'skills' ? ' active' : ''}" data-tab="skills" role="tab" aria-selected="${activeTab === 'skills'}" onclick="App.switchTeacherTab('skills')">
            📝 ตรวจแบบฝึกทักษะ
            <span id="teacher-pending-badge" class="teacher-tab-badge${pendingCount > 0 ? '' : ' hidden'}">${pendingCount}</span>
          </button>
          <button type="button" class="teacher-tab-btn${activeTab === 'students' ? ' active' : ''}" data-tab="students" role="tab" aria-selected="${activeTab === 'students'}" onclick="App.switchTeacherTab('students')">
            👥 จัดการนักเรียน
          </button>
          <button type="button" class="teacher-tab-btn${activeTab === 'locks' ? ' active' : ''}" data-tab="locks" role="tab" aria-selected="${activeTab === 'locks'}" onclick="App.switchTeacherTab('locks')">
            🔒 เปิด-ปิดบทเรียน
          </button>
          <button type="button" class="teacher-tab-btn${activeTab === 'settings' ? ' active' : ''}" data-tab="settings" role="tab" aria-selected="${activeTab === 'settings'}" onclick="App.switchTeacherTab('settings')">
            ⚙️ ข้อสอบ &amp; ตั้งค่า
          </button>
        </div>

        <!-- TAB 1: TOTAL SCORE REPORT -->
        <div id="teacher-pane-report" class="teacher-panel${activeTab === 'report' ? '' : ' hidden'}">
          ${!canManageQuestions ? `
            <div class="teacher-lock-box">
              🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะดูรายงานคะแนนรวมนักศึกษาได้
            </div>
          ` : `
            <div class="teacher-toolbar">
              <div class="teacher-toolbar-group" style="flex:1 1 360px;">
                <select id="teacher-report-room" class="px-select" onchange="App.filterTeacherReport()">
                  <option value="ALL"${this.teacherReportRoom === 'ALL' ? ' selected' : ''}>ทุกห้องเรียน</option>
                  ${studentRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherReportRoom === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                </select>
                <input id="teacher-report-search" class="px-input" style="flex:1 1 180px;" value="${this.escHtml(this.teacherReportSearch || '')}" placeholder="🔍 ค้นหารหัส / ชื่อ / ห้อง..." oninput="App.filterTeacherReport()" />
                <select id="teacher-report-sort" class="px-select" onchange="App.filterTeacherReport()">
                  <option value="studentId"${this.teacherReportSort === 'studentId' ? ' selected' : ''}>เรียงตามรหัส</option>
                  <option value="totalDesc"${this.teacherReportSort === 'totalDesc' ? ' selected' : ''}>คะแนนแบบฝึกทักษะสูง→ต่ำ</option>
                  <option value="xpDesc"${this.teacherReportSort === 'xpDesc' ? ' selected' : ''}>XP สูง→ต่ำ</option>
                  <option value="room"${this.teacherReportSort === 'room' ? ' selected' : ''}>เรียงตามห้อง</option>
                </select>
              </div>
              <div class="teacher-toolbar-group">
                <button type="button" class="px-btn px-btn-sm" onclick="App.reloadTeacherReportUI()">🔄 รีเฟรชข้อมูล</button>
                <button type="button" class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportTotalScoreReportCSV()">📥 ส่งออก Excel (CSV)</button>
                <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.printTotalScoreReport()">🖨️ พิมพ์ / PDF</button>
              </div>
            </div>
            <div id="teacher-report-summary" class="teacher-summary-bar"></div>
            <div id="teacher-report-table-wrap" class="teacher-table-scroll"></div>
            <div style="font-size:0.78rem; color:var(--text-muted);">
              💡 คลิกที่ช่อง <b>⏳</b> หรือคะแนนแต่ละบทเพื่อเปิดหน้าตรวจใบงานนั้นทันที • คะแนนรวมคำนวณจากแบบฝึกทักษะที่ครูตรวจแล้ว (บทที่ 1–10 เต็ม 100 คะแนน)
            </div>
          `}
        </div>

        <!-- TAB 2: SKILL WORKSHEET GRADING -->
        <div id="teacher-pane-skills" class="teacher-panel${activeTab === 'skills' ? '' : ' hidden'}">
          ${!canManageQuestions ? `
            <div class="teacher-lock-box">
              🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะตรวจและให้คะแนนแบบฝึกทักษะนักศึกษาได้
            </div>
          ` : `
            <div class="teacher-toolbar">
              <div class="teacher-toolbar-group" style="flex:1 1 420px;">
                <input id="teacher-skill-search" class="px-input" style="flex:1 1 170px;" value="${this.escHtml(this.teacherSkillSearch || '')}" placeholder="🔍 ค้นหา รหัส / ชื่อ / ห้อง..." oninput="App.filterTeacherSkills()" />
                <select id="teacher-skill-room" class="px-select" style="min-width:115px;" onchange="App.filterTeacherSkills()">
                  <option value="all"${this.teacherSkillFilterRoom === 'all' ? ' selected' : ''}>ทุกห้อง</option>
                  ${skillRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherSkillFilterRoom === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                </select>
                <select id="teacher-skill-unit" class="px-select" style="min-width:115px;" onchange="App.filterTeacherSkills()">
                  <option value="all"${this.teacherSkillFilterUnit === 'all' ? ' selected' : ''}>ทุกบทเรียน</option>
                  ${GameData.UNITS.map((u) => `<option value="${u.id}"${String(this.teacherSkillFilterUnit) === String(u.id) ? ' selected' : ''}>บทที่ ${u.id}</option>`).join('')}
                </select>
                <select id="teacher-skill-status" class="px-select" style="min-width:115px;" onchange="App.filterTeacherSkills()">
                  <option value="all"${this.teacherSkillFilterStatus === 'all' ? ' selected' : ''}>ทุกสถานะ</option>
                  <option value="submitted"${this.teacherSkillFilterStatus === 'submitted' ? ' selected' : ''}>รอครูตรวจ</option>
                  <option value="graded"${this.teacherSkillFilterStatus === 'graded' ? ' selected' : ''}>ตรวจแล้ว</option>
                </select>
              </div>
              <div class="teacher-toolbar-group">
                <button type="button" class="px-btn px-btn-sm" onclick="App.reloadTeacherSkillsUI()">🔄 โหลดใบงาน</button>
                <button type="button" class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportSkillScoresCSV()">📥 ส่งออกคะแนนแบบฝึก (.CSV)</button>
              </div>
            </div>
            <div id="teacher-skills-table-wrap" class="teacher-table-scroll"></div>
            <div id="teacher-skill-grader" class="hidden"></div>
          `}
        </div>

        <!-- TAB 3: STUDENT MANAGEMENT -->
        <div id="teacher-pane-students" class="teacher-panel${activeTab === 'students' ? '' : ' hidden'}">
          ${!canManageQuestions ? `
            <div class="teacher-lock-box">
              🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะดูรายชื่อ มอบเหรียญตรา "เกรด4 แน่นอน" และล้างสถิตินักเรียนได้
            </div>
          ` : `
            <div class="teacher-toolbar">
              <div class="teacher-toolbar-group" style="flex:1 1 320px;">
                <input id="teacher-student-search" class="px-input" style="flex:1 1 200px;" value="${this.escHtml(this.teacherStudentFilter || '')}" placeholder="🔍 ค้นหาด้วย รหัสนักศึกษา, ชื่อ หรือ ห้อง..." oninput="App.filterTeacherStudents(this.value)" />
                <select id="teacher-student-room" class="px-select" onchange="App.filterTeacherStudentsRoom(this.value)">
                  <option value="all"${this.teacherStudentRoomFilter === 'all' ? ' selected' : ''}>ทุกห้อง</option>
                  ${studentRooms.map((rm) => `<option value="${this.escHtml(rm)}"${this.teacherStudentRoomFilter === rm ? ' selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                </select>
              </div>
              <div class="teacher-toolbar-group">
                <span id="teacher-grade4-counter" class="grade4-pill">🎓 เกรด4 แน่นอน: 0 คน</span>
                <button type="button" class="px-btn px-btn-sm" onclick="App.reloadTeacherStudentsUI()">🔄 โหลดรายชื่อใหม่</button>
              </div>
            </div>
            <div class="teacher-toolbar" style="padding:8px 12px;">
              <span style="font-size:0.8rem; color:var(--text-muted);">⚡ จัดการแบบกลุ่มตามห้อง/คำค้นหา (ข้ามบัญชีครูอัตโนมัติ):</span>
              <div class="teacher-toolbar-group">
                <button type="button" class="px-btn px-btn-amber px-btn-sm" onclick="App.resetAllStudentsUI('exp')" title="รีเซ็ต EXP นักศึกษาทั้งหมด (ตามห้อง/รายการที่กรอง ไม่รวมบัญชีครู)">🔄 รีเซ็ต EXP ทั้งหมด</button>
                <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.resetAllStudentsUI('coins')" title="รีเซ็ตเหรียญ BitCoins นักศึกษาทั้งหมด (ตามห้อง/รายการที่กรอง ไม่รวมบัญชีครู)">🪙 รีเซ็ตเหรียญทั้งหมด</button>
                <button type="button" id="btn-reset-all-full" class="px-btn px-btn-crimson px-btn-sm" onclick="App.resetAllStudentsUI('full')" title="ล้างสถิติทุกอย่างของนักศึกษาทั้งห้อง/ตามที่กรอง (XP, เลเวล, เหรียญ, อุปกรณ์, ด่าน 1-10, เหรียญตรา, Arcade และใบงานแบบฝึกทักษะ — ไม่รวมบัญชีครู)">🧹 ล้างสถิติทุกอย่าง (ทุกห้อง)</button>
              </div>
            </div>
            <div style="font-size:0.79rem; color:var(--text-muted);">
              กด <b>🎓 +เกรด4</b> เพื่อมอบเหรียญตราพิเศษ • <b>🔑 รีเซ็ตรหัส</b> ตั้งรหัสผ่านใหม่โดยคงสถิติและใบงานเดิมไว้ครบ • <b>🧹 ล้างสถิติ</b> รีเซ็ตคะแนน • <b>🗑️ ลบลงทะเบียน</b> ลบข้อมูลเพื่อให้นักเรียนสมัครใหม่ด้วยรหัสเดิมได้ทันที
            </div>
            <div id="teacher-students-table-wrap" class="teacher-table-scroll"></div>
          `}
        </div>

        <!-- TAB 4: UNIT LOCKS -->
        <div id="teacher-pane-locks" class="teacher-panel${activeTab === 'locks' ? '' : ' hidden'}">
          ${!canManageQuestions ? `
            <div class="teacher-lock-box">
              🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะล็อกหรือปลดล็อกหน่วยการเรียนรู้ได้
            </div>
          ` : `
            <div class="teacher-toolbar">
              <div>
                <b style="color:var(--cyan);">🔒 ล็อก / ปลดล็อกหน่วยการเรียนรู้ (Unit 01 – Unit 10)</b>
                <div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">
                  กดปุ่มเพื่อเปิด/ปิดการเข้าถึงแต่ละหน่วยสำหรับนักศึกษา (ครูผู้สอนยังคงเข้าดูหน่วยที่ล็อกไว้ได้ตามปกติ)
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="px-btn px-btn-emerald px-btn-sm" onclick="App.setAllUnitsLockUI(false)">🔓 ปลดล็อกทั้งหมด</button>
                <button type="button" class="px-btn px-btn-crimson px-btn-sm" onclick="App.setAllUnitsLockUI(true)">🔒 ล็อกทั้งหมด</button>
              </div>
            </div>
            <div id="teacher-unit-locks-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:8px;"></div>
          `}
        </div>

        <!-- TAB 5: QUESTIONS & SETTINGS -->
        <div id="teacher-pane-settings" class="teacher-panel${activeTab === 'settings' ? '' : ' hidden'}">
          <div class="pixel-box ${this.isTeacher ? 'pixel-box-gold' : ''}" style="padding:14px;">
            <h4 style="color:var(--amber); margin-bottom:6px;">🔐 สถานะสิทธิ์บัญชี (Role &amp; Custom Claim)</h4>
            <div style="font-size:0.86rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div>
                บัญชี: <b>${this.escHtml(this.state.profile.studentId || 'ยังไม่เข้าสู่ระบบ')}</b> |
                สิทธิ์: <b style="color:${this.isTeacher ? 'var(--emerald)' : 'var(--cyan)'};">
                  ${this.isTeacher ? '👑 ครูผู้สอน (Custom Claim: teacher=true)' : (isCloud ? '🎓 นักเรียนทั่วไป (ไม่สามารถแก้ไขข้อสอบหรือรีเซ็ตคะแนน)' : '💾 โหมดเครื่องท้องถิ่น')}
                </b>
                ${this.currentUid ? `<div style="font-size:0.78rem; color:var(--text-muted); margin-top:3px;">UID: <code>${this.escHtml(this.currentUid)}</code></div>` : ''}
              </div>
              ${isCloud && this.currentUid ? `<button type="button" class="px-btn px-btn-sm" onclick="App.refreshTeacherClaimUI()">🔄 รีเฟรชสิทธิ์ครู</button>` : ''}
            </div>
          </div>

          <div class="pixel-box" style="padding:14px;">
            <h4 style="color:var(--amber); margin-bottom:8px;">➕ เพิ่มข้อสอบพิเศษเข้าคลังบอส (Custom Teacher Question)</h4>
            <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:10px;">ข้อสอบพิเศษในระบบ: <b>${customList.length} ข้อ</b></p>
            ${!canManageQuestions ? `
              <div class="teacher-lock-box">
                🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — ในโหมด Firebase Cloud เฉพาะบัญชีที่มี Custom Claim <code>teacher: true</code> (เช่น บัญชีครู <code>watdafak</code>) จึงจะเพิ่มหรือลบข้อสอบส่วนกลางได้
                <div style="margin-top:6px; font-size:0.8rem; color:var(--text-muted);">
                  หากเพิ่งตั้งสิทธิ์ครูให้บัญชีนี้ด้วยสคริปต์ <code>scripts/set-teacher-claim.mjs</code> กรุณากดปุ่ม <b>🔄 รีเฟรชสิทธิ์ครู</b> ด้านบน หรือออกจากระบบแล้วล็อกอินใหม่
                </div>
              </div>
            ` : `
              <div style="display:grid; gap:8px;">
                <select id="tq-unit" class="px-select">
                  ${GameData.UNITS.map((u) => `<option value="${u.id}">${this.escHtml(u.code)}: ${this.escHtml(u.title)}</option>`).join('')}
                </select>
                <input id="tq-q" class="px-input" placeholder="คำถาม..." />
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                  <input id="tq-0" class="px-input" placeholder="ตัวเลือก ก" />
                  <input id="tq-1" class="px-input" placeholder="ตัวเลือก ข" />
                  <input id="tq-2" class="px-input" placeholder="ตัวเลือก ค" />
                  <input id="tq-3" class="px-input" placeholder="ตัวเลือก ง" />
                </div>
                <select id="tq-ans" class="px-select">
                  <option value="0">เฉลย: ข้อ ก</option>
                  <option value="1">เฉลย: ข้อ ข</option>
                  <option value="2">เฉลย: ข้อ ค</option>
                  <option value="3">เฉลย: ข้อ ง</option>
                </select>
                <input id="tq-exp" class="px-input" placeholder="คำอธิบายเฉลยสั้นๆ..." />
                <button type="button" class="px-btn px-btn-emerald" onclick="App.saveTeacherQuestion()">💾 บันทึกข้อสอบลงหน่วยที่เลือก</button>
              </div>
            `}
            ${customList.length > 0 ? `
              <div style="margin-top:12px; border-top:2px dashed #334155; padding-top:10px;">
                <div style="font-size:0.85rem; color:var(--cyan); font-weight:700; margin-bottom:6px;">📋 รายการข้อสอบพิเศษปัจจุบัน:</div>
                <div style="display:flex; flex-direction:column; gap:6px; max-height:180px; overflow-y:auto;">
                  ${customList.map((item, idx) => `
                    <div class="custom-q-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#0b1224; border:1px solid #334155; padding:6px 8px; font-size:0.82rem;">
                      <span><b>[U${this.escHtml(item.unitId)}]</b> ${this.escHtml(item.q)}</span>
                      ${canManageQuestions ? `<button type="button" class="px-btn px-btn-crimson px-btn-sm" onclick="App.deleteTeacherQuestion('${this.escHtml(String(item.id || '').replace(/\\/g, ''))}', ${idx})">🗑️</button>` : ''}
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>

          <div class="pixel-box pixel-box-cyan" style="padding:14px;">
            <h4 style="color:var(--cyan); margin-bottom:8px;">☁️ ตั้งค่าฐานข้อมูล Firebase (Auth + Cloud Firestore)</h4>
            <div style="font-size:0.86rem; margin-bottom:8px;">
              สถานะปัจจุบัน:
              <b style="color:${fbInfo.mode === 'firebase' ? 'var(--emerald)' : 'var(--amber)'};">
                ${fbInfo.mode === 'firebase' ? `☁️ เชื่อมต่อ Firebase Cloud แล้ว (Project: ${this.escHtml(fbInfo.projectId)})` : '💾 โหมดเครื่องท้องถิ่น (Local Mode - ยังไม่ได้วางค่า firebaseConfig)'}
              </b>
            </div>
            <p style="font-size:0.82rem; color:var(--text-muted); margin-bottom:8px;">
              วางโค้ด <code>firebaseConfig</code> ที่คัดลอกจาก Firebase Console → Project Settings → Web App ลงในช่องด้านล่าง (หรือวางในไฟล์ <code>js/firebase-config.js</code>)
            </p>
            <textarea id="tf-config-input" class="px-textarea" placeholder='วาง { apiKey: "...", authDomain: "...", projectId: "...", ... } ที่นี่...'></textarea>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
              <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.saveFirebaseConfigUI()">💾 บันทึกและเชื่อมต่อ Firebase</button>
              <button type="button" class="px-btn px-btn-sm" onclick="App.resetFirebaseConfigUI()">🔄 รีเซ็ต Config ในเบราว์เซอร์</button>
            </div>
          </div>

          <div class="pixel-box" style="padding:14px;">
            <h4 style="color:var(--cyan); margin-bottom:8px;">⚙️ จัดการห้องเรียนและข้อมูลผู้เล่น</h4>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <button type="button" class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportCSV()">📥 ส่งออกคะแนนอันดับเดิม (.CSV)</button>
              <button type="button" class="px-btn px-btn-amber px-btn-sm" onclick="App.switchNewStudent()">👤 ออกจากระบบ / สลับนักศึกษาคนถัดไป</button>
            </div>
          </div>
        </div>
      `;

      this.renderTeacherKpiStrip();
      if (canManageQuestions) {
        this.renderTeacherReportTable();
        this.renderTeacherSkillsTable();
        this.renderTeacherUnitLocks();
        this.renderTeacherStudentsTable();
      }
      document.getElementById('modal-teacher').classList.remove('hidden');
    },

    filterTeacherSkills() {
      this.teacherSkillSearch = document.getElementById('teacher-skill-search')?.value || '';
      this.teacherSkillFilterRoom = document.getElementById('teacher-skill-room')?.value || 'all';
      this.teacherSkillFilterUnit = document.getElementById('teacher-skill-unit')?.value || 'all';
      this.teacherSkillFilterStatus = document.getElementById('teacher-skill-status')?.value || 'all';
      this.renderTeacherSkillsTable();
    },

    getFilteredTeacherSkills() {
      const q = (this.teacherSkillSearch || '').trim().toLowerCase();
      const rFilter = this.teacherSkillFilterRoom || 'all';
      const uFilter = this.teacherSkillFilterUnit || 'all';
      const sFilter = this.teacherSkillFilterStatus || 'all';
      return (this.teacherSkillSubmissions || []).filter((s) => {
        if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
        if (uFilter !== 'all' && String(s.unitId) !== String(uFilter)) return false;
        if (sFilter !== 'all' && s.status !== sFilter) return false;
        if (q) {
          return String(s.studentId || '').toLowerCase().includes(q)
            || String(s.name || '').toLowerCase().includes(q)
            || String(s.classRoom || '').toLowerCase().includes(q);
        }
        return true;
      });
    },

    async reloadTeacherSkillsUI() {
      soundFX.playSelect();
      if (global.FirebaseService) {
        this.teacherSkillSubmissions = await FirebaseService.fetchAllSkillSubmissionsForTeacher();
        this.renderTeacherSkillsTable();
        this.refreshTeacherDerivedViews();
        this.toast('🔄 โหลดใบงานแบบฝึกทักษะล่าสุดแล้ว');
      }
    },

    renderTeacherSkillsTable() {
      const wrap = document.getElementById('teacher-skills-table-wrap');
      if (!wrap) return;
      const filtered = this.getFilteredTeacherSkills();

      if (filtered.length === 0) {
        wrap.innerHTML = `<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:0.84rem;">ยังไม่มีใบงานแบบฝึกทักษะที่ส่งเข้ามาตามเงื่อนไขนี้</div>`;
        return;
      }

      wrap.innerHTML = `
        <table class="pixel-table" style="font-size:0.8rem;">
          <thead>
            <tr><th>รหัส</th><th>ชื่อ-นามสกุล</th><th>ห้อง</th><th>บท</th><th>Auto (แนะนำ)</th><th>คะแนนครู</th><th>สถานะ</th><th>ตรวจ</th></tr>
          </thead>
          <tbody>
            ${filtered.map((s) => {
              const auto10 = Math.round((s.autoScore || 0) / 10);
              const graded = s.status === 'graded' && s.teacherScore >= 0;
              const safeId = this.escHtml(String(s.id || '').replace(/\\/g, ''));
              return `
                <tr>
                  <td><code>${this.escHtml(s.studentId)}</code></td>
                  <td>${this.escHtml(s.name)}</td>
                  <td>${this.escHtml(s.classRoom)}</td>
                  <td><b>U${this.escHtml(s.unitId)}</b></td>
                  <td><span style="color:var(--cyan);">${auto10}/10 (${s.autoScore || 0}%)</span></td>
                  <td><b>${graded ? `${s.teacherScore}/10` : '-'}</b></td>
                  <td>${graded ? '<span class="score-cell-ok">✔ ตรวจแล้ว</span>' : '<span class="score-cell-pending">⏳ รอตรวจ</span>'}</td>
                  <td><button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.openTeacherSkillGrader('${safeId}')">📝 ตรวจงาน</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    openTeacherSkillGrader(docId) {
      soundFX.playSelect();
      const sub = (this.teacherSkillSubmissions || []).find((x) => x.id === docId);
      const box = document.getElementById('teacher-skill-grader');
      if (!sub || !box) return;
      this.activeGradingDocId = docId;
      const ex = GameData.SKILL_EXERCISES && GameData.SKILL_EXERCISES[sub.unitId];
      if (!ex) return;

      const evalRes = this.evaluateSkillAnswers(sub.unitId, sub.answers);
      const defaultScore = sub.status === 'graded' && sub.teacherScore >= 0 ? sub.teacherScore : evalRes.suggestedScore10;
      const esc = (v) => this.escHtml(v || '-');
      const safeDocId = this.escHtml(String(sub.id || '').replace(/\\/g, ''));

      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="pixel-box pixel-box-gold" style="padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
              <b style="color:var(--amber);">📝 ตรวจใบงานบทที่ ${this.escHtml(sub.unitId)}: ${esc(sub.name)} (${esc(sub.studentId)} / ${esc(sub.classRoom)})</b>
              <div style="font-size:0.78rem; color:var(--text-muted);">ส่งเมื่อ: ${esc(sub.submittedAt)} | 🤖 Auto-Check ตรงคำสำคัญ ${evalRes.writtenMatched}/${evalRes.writtenTotal} ช่อง → แนะนำ <b>${evalRes.suggestedScore10}/10</b></div>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.printTeacherSubmissionPDF('${safeDocId}')">🖨️ พิมพ์ใบงาน (PDF)</button>
              <button type="button" class="px-btn px-btn-sm" onclick="document.getElementById('teacher-skill-grader').classList.add('hidden')">✖ ปิดหน้าตรวจ</button>
            </div>
          </div>

          <div style="max-height:260px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
            ${ex.writtenSections.map((sec) => `
              <div class="grader-ans-card" style="padding:8px 10px; background:#0f172a; border:1px solid #334155; font-size:0.82rem;">
                <b style="color:var(--cyan);">${sec.no}. ${sec.prompt}</b>
                ${sec.items.map((it) => {
                  const ir = evalRes.itemResults[it.id] || { matched: false };
                  return `
                    <div style="margin-top:6px; padding-left:8px; border-left:3px solid ${ir.matched ? '#22c55e' : '#f59e0b'};">
                      <div><b>${it.label}</b> ${esc(sub.answers[it.id] || '(ว่าง)')} <span style="font-size:0.74rem; color:${ir.matched ? 'var(--emerald)' : 'var(--amber)'};">${ir.matched ? '🟢 ตรงคำสำคัญ' : '🟡 ควรตรวจเพิ่ม'}</span></div>
                      <div style="font-size:0.75rem; color:var(--text-muted);">💡 เฉลย: ${it.model}</div>
                    </div>
                  `;
                }).join('')}
              </div>
            `).join('')}
            ${ex.connectorPart ? `
              <div class="grader-ans-card" style="padding:8px 10px; background:#0f172a; border:1px solid #334155; font-size:0.82rem;">
                <b style="color:var(--amber);">ตอนที่ 2 (รูปภาพหัวต่อ 6 ข้อ): ถูก ${evalRes.part2Correct}/${evalRes.part2Total}</b>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:6px; margin-top:6px;">
                  ${ex.connectorPart.rows.map((row) => {
                    const nVal = sub.answers[`u2_p2_n_${row.no}`] || '-';
                    const cVal = sub.answers[`u2_p2_c_${row.no}`] || '-';
                    const ok = nVal === row.ansName && cVal === row.ansCable;
                    return `<div style="padding:4px 6px; border:1px solid ${ok ? '#22c55e' : '#ef4444'};">${ok ? '✔' : '✖'} ข้อ ${row.no}: ${esc(nVal)} / ${esc(cVal)}</div>`;
                  }).join('')}
                </div>
              </div>
            ` : ''}
            ${Array.isArray(ex.matchingParts) ? ex.matchingParts.map((mp) => `
              <div class="grader-ans-card" style="padding:8px 10px; background:#0f172a; border:1px solid #334155; font-size:0.82rem;">
                <b style="color:var(--amber);">${mp.title}</b>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:6px; margin-top:6px;">
                  ${mp.rows.map((row) => {
                    const val = sub.answers[row.id] || '-';
                    const ok = val === row.ans;
                    return `<div style="padding:4px 6px; border:1px solid ${ok ? '#22c55e' : '#ef4444'};">${ok ? '✔' : '✖'} ข้อ ${row.no}: ${esc(val)} <span style="color:var(--text-muted);">(เฉลย: ${row.ans})</span></div>`;
                  }).join('')}
                </div>
              </div>
            `).join('') : ''}
          </div>

          <div style="display:grid; grid-template-columns:130px 1fr auto; gap:8px; align-items:end;">
            <div>
              <label style="font-size:0.78rem; color:var(--amber);">คะแนนครู (0–10):</label>
              <input id="tg-score" type="number" min="0" max="10" class="px-input" value="${defaultScore}" />
            </div>
            <div>
              <label style="font-size:0.78rem; color:var(--cyan);">ความเห็นครูผู้สอน (ส่งกลับนักศึกษา):</label>
              <input id="tg-comment" class="px-input" value="${this.escHtml(sub.teacherComment || '')}" placeholder="เช่น ตอบครบถ้วนดีมาก / ทบทวนข้อ 4 เพิ่มเติม..." />
            </div>
            <button type="button" class="px-btn px-btn-emerald" onclick="App.saveTeacherSkillGrade('${safeDocId}')">✅ บันทึกคะแนน</button>
          </div>
        </div>
      `;
    },

    printTeacherSubmissionPDF(docId) {
      const sub = (this.teacherSkillSubmissions || []).find((x) => x.id === docId);
      if (sub) this.printSkillWorksheet(sub.unitId, sub);
    },

    async saveTeacherSkillGrade(docId) {
      const score = Number(document.getElementById('tg-score')?.value || 0);
      const comment = document.getElementById('tg-comment')?.value || '';
      const res = await FirebaseService.gradeSkillSubmission(docId, { teacherScore: score, teacherComment: comment });
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถบันทึกคะแนนได้');
        return;
      }
      const idx = (this.teacherSkillSubmissions || []).findIndex((x) => x.id === docId);
      if (idx >= 0) {
        this.teacherSkillSubmissions[idx].status = 'graded';
        this.teacherSkillSubmissions[idx].teacherScore = res.teacherScore;
        this.teacherSkillSubmissions[idx].teacherComment = res.teacherComment;
      }
      this.renderTeacherSkillsTable();
      this.refreshTeacherDerivedViews();
      soundFX.playPowerUp();
      this.toast(`✅ บันทึกคะแนน ${res.teacherScore}/10 เรียบร้อยและส่งกลับหน้าแบบฝึกทักษะนักศึกษาแล้ว!`);
    },

    exportSkillScoresCSV() {
      const list = this.getFilteredTeacherSkills();
      const roomLabel = this.teacherSkillFilterRoom && this.teacherSkillFilterRoom !== 'all'
        ? this.teacherSkillFilterRoom
        : 'ทุกห้อง';
      if (list.length === 0) {
        alert(`ยังไม่มีข้อมูลใบงานแบบฝึกทักษะสำหรับส่งออก (${roomLabel})`);
        return;
      }
      const header = ['StudentID', 'Name', 'ClassRoom', 'Unit', 'AutoScorePct', 'Part2Score', 'TeacherScore', 'Status', 'TeacherComment', 'SubmittedAt'];
      const rows = list.map((s) => [
        s.studentId, `"${String(s.name || '').replace(/"/g, '""')}"`, `"${String(s.classRoom || '').replace(/"/g, '""')}"`, `UNIT ${s.unitId}`,
        `${s.autoScore || 0}%`, s.part2Total ? `${s.part2Score}/${s.part2Total}` : '-',
        s.status === 'graded' && s.teacherScore >= 0 ? `${s.teacherScore}/10` : 'รอตรวจ',
        s.status, `"${String(s.teacherComment || '').replace(/"/g, '""')}"`, s.submittedAt || ''
      ].join(','));
      const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeRoom = roomLabel.replace(/[\\/:*?"<>|\s]+/g, '-');
      a.download = `NetQuest_SkillExercises_${safeRoom}_${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      this.toast(`📥 ส่งออกคะแนนแบบฝึกทักษะ (${roomLabel}: ${list.length} รายการ) เรียบร้อย!`);
    },

    renderTeacherUnitLocks() {
      const wrap = document.getElementById('teacher-unit-locks-grid');
      if (!wrap) return;
      wrap.innerHTML = GameData.UNITS.map((u) => {
        const locked = this.isUnitLocked(u.id);
        return `
          <div class="teacher-unit-lock-card ${locked ? 'is-locked' : ''}">
            <div class="tul-info">
              <b class="tul-code">${this.escHtml(u.code)}</b>: <span class="tul-title">${this.escHtml(u.title)}</span>
              <div class="tul-status">${locked ? '🔒 ล็อกอยู่ (นักศึกษาเข้าไม่ได้)' : '🔓 เปิดให้เรียนปกติ'}</div>
            </div>
            <button type="button" class="px-btn ${locked ? 'px-btn-emerald' : 'px-btn-crimson'} px-btn-sm" style="white-space:nowrap;" onclick="App.toggleUnitLockUI(${u.id})">
              ${locked ? '🔓 ปลดล็อก' : '🔒 ล็อก'}
            </button>
          </div>
        `;
      }).join('');
    },

    async toggleUnitLockUI(unitId) {
      const next = new Set(this.lockedUnits || []);
      const willLock = !next.has(unitId);
      if (willLock) next.add(unitId);
      else next.delete(unitId);
      const res = await FirebaseService.saveLockedUnits([...next]);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถบันทึกสถานะการล็อกหน่วยได้');
        return;
      }
      this.lockedUnits = res.lockedUnits;
      this.renderTeacherUnitLocks();
      this.renderTeacherKpiStrip();
      this.renderDashboard();
      soundFX.playSelect();
      this.toast(willLock ? `🔒 ล็อกหน่วยที่ ${unitId} เรียบร้อยแล้ว` : `🔓 ปลดล็อกหน่วยที่ ${unitId} เรียบร้อยแล้ว`);
    },

    async setAllUnitsLockUI(lockAll) {
      const target = lockAll ? GameData.UNITS.map((u) => u.id) : [];
      const res = await FirebaseService.saveLockedUnits(target);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถอัปเดตสถานะการล็อกหน่วยได้');
        return;
      }
      this.lockedUnits = res.lockedUnits;
      this.renderTeacherUnitLocks();
      this.renderTeacherKpiStrip();
      this.renderDashboard();
      soundFX.playPowerUp();
      this.toast(lockAll ? '🔒 ล็อกหน่วยการเรียนรู้ทั้งหมด 10 หน่วยแล้ว' : '🔓 ปลดล็อกหน่วยการเรียนรู้ทั้งหมด 10 หน่วยแล้ว');
    },

    filterTeacherStudents(query) {
      this.teacherStudentFilter = query || '';
      this.renderTeacherStudentsTable();
    },

    filterTeacherStudentsRoom(room) {
      this.teacherStudentRoomFilter = room || 'all';
      this.renderTeacherStudentsTable();
    },

    studentHasBadge(studentDoc, badgeId) {
      return Boolean(studentDoc && studentDoc.state && Array.isArray(studentDoc.state.badges) && studentDoc.state.badges.includes(badgeId));
    },

    renderTeacherStudentsTable() {
      const wrap = document.getElementById('teacher-students-table-wrap');
      if (!wrap) return;
      const allList = this.teacherStudentsList || [];
      const nonTeacherList = allList.filter((s) => s && !this.isTeacherRow(s));
      const grade4Count = nonTeacherList.filter((s) => this.studentHasBadge(s, 'grade4_sure')).length;
      const counterEl = document.getElementById('teacher-grade4-counter');
      if (counterEl) {
        counterEl.textContent = `🎓 เกรด4 แน่นอน: ${grade4Count} / ${nonTeacherList.length} คน`;
      }

      const q = (this.teacherStudentFilter || '').trim().toLowerCase();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const resetAllFullBtn = document.getElementById('btn-reset-all-full');
      if (resetAllFullBtn) {
        if (rFilter !== 'all') {
          resetAllFullBtn.textContent = `🧹 ล้างสถิติทุกอย่าง (${rFilter})`;
        } else if (q) {
          resetAllFullBtn.textContent = '🧹 ล้างสถิติทุกอย่าง (ตามที่ค้นหา)';
        } else {
          resetAllFullBtn.textContent = '🧹 ล้างสถิติทุกอย่าง (ทุกห้อง)';
        }
      }
      const filtered = allList.filter((s) => {
        if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
        if (!q) return true;
        return String(s.studentId || '').toLowerCase().includes(q)
          || String(s.name || '').toLowerCase().includes(q)
          || String(s.classRoom || '').toLowerCase().includes(q);
      });

      if (filtered.length === 0) {
        wrap.innerHTML = `<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:0.85rem;">ไม่พบรายชื่อนักศึกษาที่ค้นหา</div>`;
        return;
      }

      wrap.innerHTML = `
        <table class="pixel-table" style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>รหัส</th>
              <th>ชื่อ-นามสกุล</th>
              <th>ห้อง</th>
              <th>LV / XP / เหรียญ</th>
              <th>เหรียญตรา</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((s) => {
              const coins = (s.state && typeof s.state.coins === 'number') ? s.state.coins : 0;
              const hasG4 = this.studentHasBadge(s, 'grade4_sure');
              const safeUid = this.escHtml(String(s.uid || '').replace(/\\/g, ''));
              const safeSid = this.escHtml(s.studentId);
              return `
              <tr>
                <td><code>${safeSid}</code></td>
                <td>${this.escHtml(s.name)}</td>
                <td>${this.escHtml(s.classRoom)}</td>
                <td><b>LV.${s.level || 1}</b> (${s.xp || 0} XP) • <span style="color:var(--amber);">🪙 ${coins}</span></td>
                <td style="white-space:nowrap;">
                  🏅 ${s.badgeCount || 0}/${GameData.BADGES.length}
                  ${hasG4 ? '<div style="margin-top:3px;"><span class="grade4-pill">🎓 เกรด4 แน่นอน</span></div>' : ''}
                </td>
                <td>
                  <div class="teacher-action-group">
                    ${hasG4
                      ? `<button type="button" class="px-btn px-btn-violet px-btn-sm" onclick="App.toggleStudentGrade4BadgeUI('${safeUid}', false)" title="คลิกเพื่อถอนเหรียญตรา เกรด4 แน่นอน">🎓 ถอนเกรด4</button>`
                      : `<button type="button" class="px-btn px-btn-emerald px-btn-sm" onclick="App.toggleStudentGrade4BadgeUI('${safeUid}', true)" title="มอบเหรียญตรา เกรด4 แน่นอน ให้นักศึกษาคนนี้">🎓 +เกรด4</button>`
                    }
                    ${s.uid !== this.currentUid ? `<button type="button" class="px-btn px-btn-violet px-btn-sm" onclick="App.resetStudentPasswordUI('${safeUid}')" title="ตั้งรหัสผ่านใหม่ให้นักเรียน (คงข้อมูล EXP และใบงานเดิมไว้ครบ)">🔑 รีเซ็ตรหัส</button>` : ''}
                    <button type="button" class="px-btn px-btn-amber px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'exp')" title="รีเซ็ตเฉพาะ EXP เป็น 0">🔄 EXP</button>
                    <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'coins')" title="รีเซ็ตเฉพาะเหรียญ BitCoins เป็น 0">🪙 เหรียญ</button>
                    <button type="button" class="px-btn px-btn-crimson px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'full')" title="ล้างสถิติทุกอย่างของนักศึกษาคนนี้ (XP, เลเวล, เหรียญ 0, อุปกรณ์, ด่าน 1-10, เหรียญตรา, Arcade และใบงานแบบฝึกทักษะ)">🧹 ล้างสถิติ</button>
                    ${s.uid !== this.currentUid ? `<button type="button" class="px-btn px-btn-crimson px-btn-sm" onclick="App.deleteStudentRegistrationUI('${safeUid}')" title="ลบการลงทะเบียนและข้อมูลนักเรียน เพื่อให้ลงทะเบียนใหม่ด้วยรหัสเดิมได้">🗑️ ลบลงทะเบียน</button>` : ''}
                  </div>
                </td>
              </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    syncLocalLeaderboardAfterTeacherEdit(updatedDocs = [], deletedStudentId = null) {
      try {
        let list = this.getLeaderboardData();
        if (deletedStudentId) {
          const delLower = String(deletedStudentId).toLowerCase();
          list = list.filter((x) => String(x.studentId || '').toLowerCase() !== delLower);
        }
        (Array.isArray(updatedDocs) ? updatedDocs : []).forEach((doc) => {
          if (!doc || !doc.studentId) return;
          const sidLower = String(doc.studentId).toLowerCase();
          const idx = list.findIndex((x) => String(x.studentId || '').toLowerCase() === sidLower);
          if (idx >= 0) {
            const badgesArr = (doc.state && Array.isArray(doc.state.badges)) ? doc.state.badges : [];
            list[idx] = {
              ...list[idx],
              name: doc.name || list[idx].name,
              studentId: doc.studentId,
              classRoom: doc.classRoom || list[idx].classRoom,
              heroClass: doc.heroClass || list[idx].heroClass,
              level: doc.level || 1,
              xp: doc.xp || 0,
              unitsCleared: doc.unitsCleared || 0,
              badgeCount: typeof doc.badgeCount === 'number' ? doc.badgeCount : badgesArr.length,
              hasGrade4Badge: badgesArr.includes('grade4_sure'),
              arcadeHighScore: doc.arcadeHighScore || 0,
              updatedAt: doc.updatedAt || todayKey()
            };
          }
        });
        localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(list));
      } catch (e) { /* ignore */ }
    },

    async toggleStudentGrade4BadgeUI(uid, grant) {
      const target = (this.teacherStudentsList || []).find((s) => s.uid === uid);
      if (!target) return;
      const shouldGrant = Boolean(grant);
      const confirmMsg = shouldGrant
        ? `ยืนยันมอบเหรียญตรา "🎓 เกรด4 แน่นอน" ให้กับ "${target.name}" (${target.studentId}) หรือไม่?`
        : `ยืนยันถอนเหรียญตรา "🎓 เกรด4 แน่นอน" ออกจาก "${target.name}" (${target.studentId}) หรือไม่?`;
      if (!confirm(confirmMsg)) return;

      const res = await FirebaseService.setStudentBadge(target, 'grade4_sure', shouldGrant, createDefaultState());
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถอัปเดตเหรียญตราได้');
        return;
      }

      const idx = this.teacherStudentsList.findIndex((s) => s.uid === uid);
      if (idx >= 0) this.teacherStudentsList[idx] = res.updatedDoc;
      this.syncLocalLeaderboardAfterTeacherEdit([res.updatedDoc]);
      if (uid === this.currentUid) {
        this.applyLoadedState(res.updatedDoc.state, res.updatedDoc.studentId);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (e) { /* ignore */ }
        this.renderHUD();
        this.renderDashboard();
      }
      this.renderTeacherStudentsTable();
      this.refreshTeacherDerivedViews();
      if (shouldGrant) {
        soundFX.playLevelUp();
        this.toast(`🎓 มอบเหรียญตรา "เกรด4 แน่นอน" ให้ ${target.name} (${target.studentId}) เรียบร้อย!`);
      } else {
        soundFX.playSelect();
        this.toast(`↩️ ถอนเหรียญตรา "เกรด4 แน่นอน" จาก ${target.name} (${target.studentId}) แล้ว`);
      }
    },

    async reloadTeacherStudentsUI() {
      soundFX.playSelect();
      if (global.FirebaseService) {
        this.teacherStudentsList = await FirebaseService.fetchAllStudentsForTeacher();
        this.renderTeacherStudentsTable();
        this.refreshTeacherDerivedViews();
        this.toast('🔄 โหลดรายชื่อและ EXP นักศึกษาล่าสุดแล้ว');
      }
    },

    async resetStudentExpUI(uid, mode = 'exp') {
      const target = (this.teacherStudentsList || []).find((s) => s.uid === uid);
      if (!target) return;
      const curCoins = (target.state && typeof target.state.coins === 'number') ? target.state.coins : 0;
      const label = mode === 'full'
        ? `⚠️ ยืนยันล้างสถิติทุกอย่างของ "${target.name}" (${target.studentId})?\n\nจะถูกล้างทั้งหมด:\n• XP เป็น 0 และเลเวลกลับเป็น LV.1\n• เหรียญ BitCoins เป็น 0 🪙 และอุปกรณ์สวมใส่ทั้งหมด\n• ความคืบหน้า Lab / Boss / ดาว ทั้ง 10 หน่วย\n• เหรียญตราทั้งหมด (0/${GameData.BADGES.length}) รวมถึงเกรด4 แน่นอน\n• สถิติ Arcade และใบงานแบบฝึกทักษะที่ส่งไว้ทั้งหมด\n\n(บัญชีเข้าสู่ระบบ ชื่อ-นามสกุล และห้องเรียนจะยังคงอยู่)`
        : (mode === 'coins'
          ? `รีเซ็ตเหรียญ BitCoins ของ "${target.name}" (${target.studentId}) จาก ${curCoins} 🪙 ให้กลับเป็น 0 🪙 หรือไม่?`
          : `รีเซ็ต EXP ของ "${target.name}" (${target.studentId}) จาก ${target.xp || 0} XP ให้กลับเป็น 0 XP (LV.1) หรือไม่?`);
      if (!confirm(label)) return;

      const res = await FirebaseService.resetStudentProgress(target, mode, createDefaultState());
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถรีเซ็ตข้อมูลนักศึกษาได้');
        return;
      }

      const idx = this.teacherStudentsList.findIndex((s) => s.uid === uid);
      if (idx >= 0) this.teacherStudentsList[idx] = res.updatedDoc;
      this.syncLocalLeaderboardAfterTeacherEdit([res.updatedDoc]);
      if (mode === 'full') {
        this.teacherSkillSubmissions = (this.teacherSkillSubmissions || []).filter((sub) => sub.uid !== uid);
        if (this.activeGradingDocId && String(this.activeGradingDocId).startsWith(`${uid}_u`)) {
          this.activeGradingDocId = null;
          const graderBox = document.getElementById('teacher-skill-grader');
          if (graderBox) graderBox.classList.add('hidden');
        }
        this.renderTeacherSkillsTable();
      }
      if (uid === this.currentUid) {
        this.applyLoadedState(res.updatedDoc.state, res.updatedDoc.studentId);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (e) { /* ignore */ }
        this.renderHUD();
        this.renderDashboard();
      }
      this.renderTeacherStudentsTable();
      this.refreshTeacherDerivedViews();
      soundFX.playPowerUp();
      this.toast(mode === 'full'
        ? `🧹 ล้างสถิติทุกอย่างของ ${target.name} (${target.studentId}) เรียบร้อย!`
        : (mode === 'coins'
          ? `🪙 รีเซ็ตเหรียญของ ${target.name} (${target.studentId}) เป็น 0 🪙 เรียบร้อย!`
          : `🔄 รีเซ็ต EXP ของ ${target.name} (${target.studentId}) เป็น 0 XP (LV.1) เรียบร้อย!`));
    },

    async resetAllStudentsUI(mode = 'exp') {
      const q = (this.teacherStudentFilter || '').trim().toLowerCase();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const targets = (this.teacherStudentsList || []).filter((s) => {
        // Always skip current teacher account & known teacher IDs to prevent accidental self-wipe
        if (s.uid === this.currentUid || this.isTeacherRow(s)) return false;
        if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
        if (!q) return true;
        return String(s.studentId || '').toLowerCase().includes(q)
          || String(s.name || '').toLowerCase().includes(q)
          || String(s.classRoom || '').toLowerCase().includes(q);
      });

      if (targets.length === 0) {
        alert('ไม่พบรายชื่อนักศึกษาที่จะล้างข้อมูล (ระบบข้ามบัญชีครูโดยอัตโนมัติ)');
        return;
      }

      const scopeParts = [];
      if (rFilter !== 'all') scopeParts.push(`ห้อง "${rFilter}"`);
      if (q) scopeParts.push(`ที่ตรงกับคำค้นหา "${this.teacherStudentFilter.trim()}"`);
      const scopeText = scopeParts.length > 0 ? scopeParts.join(' ') : 'ทั้งหมดทุกห้องในระบบ';
      const actionText = mode === 'full'
        ? 'ล้างสถิติทุกอย่าง (XP/LV.1, เหรียญ 0, อุปกรณ์, ด่าน 1-10, เหรียญตราทั้งหมด, สถิติ Arcade และใบงานแบบฝึกทักษะ)'
        : (mode === 'coins'
          ? 'รีเซ็ตเหรียญ BitCoins เป็น 0 🪙'
          : 'รีเซ็ต EXP เป็น 0 XP (LV.1)');

      if (!confirm(`⚠️ ยืนยันการ${actionText}\nสำหรับนักศึกษา${scopeText} จำนวน ${targets.length} คน หรือไม่?\n(บัญชีเข้าสู่ระบบและชื่อ-ห้องจะยังคงอยู่ และข้ามบัญชีครูผู้สอนอัตโนมัติ)`)) {
        return;
      }
      if (!confirm(`⚠️ ยืนยันครั้งที่ 2: การ${actionText} ให้ทั้ง ${targets.length} คน ไม่สามารถย้อนกลับได้ กด "ตกลง" เพื่อดำเนินการ`)) {
        return;
      }

      this.toast(`⏳ กำลัง${mode === 'full' ? 'ล้างสถิติทุกอย่าง' : actionText} ให้นักศึกษา ${targets.length} คน...`);
      const res = await FirebaseService.resetAllStudentsProgress(targets, mode, () => createDefaultState());
      this.teacherStudentsList = (this.teacherStudentsList || []).map((s) => res.updatedMap[s.uid] || s);
      this.syncLocalLeaderboardAfterTeacherEdit(Object.values(res.updatedMap || {}));
      if (mode === 'full') {
        const wipedUids = new Set(Object.keys(res.updatedMap || {}));
        this.teacherSkillSubmissions = (this.teacherSkillSubmissions || []).filter((sub) => !wipedUids.has(sub.uid));
        const graderBox = document.getElementById('teacher-skill-grader');
        if (graderBox) graderBox.classList.add('hidden');
        this.activeGradingDocId = null;
        this.renderTeacherSkillsTable();
      }
      this.renderTeacherStudentsTable();
      this.refreshTeacherDerivedViews();

      if (res.failCount === 0) {
        soundFX.playPowerUp();
        this.toast(`✅ ${mode === 'full' ? 'ล้างสถิติทุกอย่าง' : actionText} เรียบร้อยแล้ว ${res.successCount}/${targets.length} คน!`);
      } else {
        soundFX.playPlayerHurt();
        alert(`ดำเนินการสำเร็จ ${res.successCount} คน, ไม่สำเร็จ ${res.failCount} คน กรุณากดโหลดรายชื่อใหม่แล้วลองอีกครั้ง`);
      }
    },

    async resetStudentPasswordUI(uid) {
      if (!uid || uid === this.currentUid) {
        soundFX.playPlayerHurt();
        alert('ไม่สามารถรีเซ็ตรหัสผ่านบัญชีครูที่กำลังใช้งานอยู่ได้');
        return;
      }
      const target = (this.teacherStudentsList || []).find((s) => s.uid === uid);
      if (!target || target.uid === this.currentUid) return;

      const rawPass = prompt(
        `ตั้งรหัสผ่านใหม่ให้ "${target.name}" (${target.studentId})\nกรอกรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร เช่น 123456):\n(ข้อมูล EXP, เหรียญ, ด่านที่ผ่าน และใบงานเดิมจะอยู่ครบ)`,
        '123456'
      );
      if (rawPass === null) return;
      const newPass = rawPass.trim();
      if (!newPass) return;
      if (newPass.length < 6) {
        soundFX.playPlayerHurt();
        alert('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
        return;
      }

      if (!confirm(`ยืนยันตั้งรหัสผ่านใหม่ให้ "${target.name}" (${target.studentId}) เป็น "${newPass}" หรือไม่?\n(ข้อมูล EXP, เหรียญ, ด่านที่ผ่าน และใบงานเดิมจะอยู่ครบ)`)) {
        return;
      }

      const res = await FirebaseService.resetStudentPasswordByTeacher(target, newPass);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถรีเซ็ตรหัสผ่านได้');
        return;
      }

      const updatedDoc = res.updatedDoc || { ...target, uid: res.newUid || target.uid };
      const idx = (this.teacherStudentsList || []).findIndex((s) => s.uid === uid);
      if (idx >= 0) this.teacherStudentsList[idx] = updatedDoc;
      this.syncLocalLeaderboardAfterTeacherEdit([updatedDoc]);
      this.renderTeacherStudentsTable();

      if (global.FirebaseService && Array.isArray(this.teacherSkillSubmissions)) {
        try {
          this.teacherSkillSubmissions = await FirebaseService.fetchAllSkillSubmissionsForTeacher();
          this.renderTeacherSkillsTable();
          if (this.activeGradingDocId && String(this.activeGradingDocId).startsWith(`${uid}_`)) {
            this.activeGradingDocId = null;
            const graderBox = document.getElementById('teacher-skill-grader');
            if (graderBox) graderBox.classList.add('hidden');
          }
        } catch (e) { /* keep existing submissions list */ }
      }
      this.refreshTeacherDerivedViews();

      soundFX.playPowerUp();
      const doneMsg = `✅ รีเซ็ตรหัสผ่านให้ ${target.name} (${target.studentId}) เป็น "${newPass}" เรียบร้อยแล้ว!\nนักเรียนสามารถใช้รหัสนักศึกษาเดิมและรหัสผ่านใหม่เข้าสู่ระบบได้ทันที`;
      this.toast(`✅ รีเซ็ตรหัสผ่านให้ ${target.name} (${target.studentId}) เป็น "${newPass}" เรียบร้อยแล้ว!`);
      alert(doneMsg);
    },

    async deleteStudentRegistrationUI(uid) {
      if (!uid || uid === this.currentUid) {
        soundFX.playPlayerHurt();
        alert('ไม่สามารถลบการลงทะเบียนบัญชีครูที่กำลังใช้งานอยู่ได้');
        return;
      }
      const target = (this.teacherStudentsList || []).find((s) => s.uid === uid);
      if (!target || target.uid === this.currentUid) return;

      if (!confirm(
        `⚠️ ต้องการ "ลบการลงทะเบียน" ของ "${target.name}" (${target.studentId}) หรือไม่?\n`
        + `• ข้อมูลโปรไฟล์, EXP, เหรียญ และใบงานแบบฝึกทักษะของนักเรียนคนนี้จะถูกลบทั้งหมด\n`
        + `• หลังจากลบแล้ว นักเรียนสามารถกดลงทะเบียนใหม่ด้วยรหัสนักศึกษาเดิม (${target.studentId}) ได้ทันที`
      )) {
        return;
      }
      if (!confirm(
        `⚠️ ยืนยันครั้งที่ 2: ต้องการลบการลงทะเบียนและข้อมูลทั้งหมดของ "${target.name}" (${target.studentId}) ถาวรหรือไม่?\nกด "ตกลง" เพื่อดำเนินการ (ไม่สามารถย้อนกลับได้)`
      )) {
        return;
      }

      const res = await FirebaseService.deleteStudentRegistrationByTeacher(target);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถลบการลงทะเบียนได้');
        return;
      }

      this.teacherStudentsList = (this.teacherStudentsList || []).filter((s) => s.uid !== uid);
      this.syncLocalLeaderboardAfterTeacherEdit([], target.studentId);
      if (Array.isArray(this.teacherSkillSubmissions)) {
        this.teacherSkillSubmissions = this.teacherSkillSubmissions.filter(
          (sub) => sub.uid !== uid && !String(sub.id || '').startsWith(`${uid}_`)
        );
      }
      if (this.activeGradingDocId && String(this.activeGradingDocId).startsWith(`${uid}_`)) {
        this.activeGradingDocId = null;
        const graderBox = document.getElementById('teacher-skill-grader');
        if (graderBox) graderBox.classList.add('hidden');
      }
      this.renderTeacherStudentsTable();
      this.renderTeacherSkillsTable();
      this.refreshTeacherDerivedViews();
      soundFX.playPowerUp();
      this.toast(`🗑️ ลบการลงทะเบียนของ ${target.name} (${target.studentId}) เรียบร้อยแล้ว (สามารถลงทะเบียนใหม่ได้ทันที)`);
    },

    async deleteStudentRecordUI(uid, studentId) {
      return this.deleteStudentRegistrationUI(uid);
    },

    async refreshTeacherClaimUI() {
      if (!global.FirebaseService) return;
      const ok = await FirebaseService.refreshTeacherClaim();
      this.isTeacher = ok;
      if (ok) {
        this.ensureTeacherDefaultProfile(this.state.profile.studentId);
      }
      this.renderHUD();
      this.renderDashboard();
      if (ok) {
        soundFX.playPowerUp();
        this.toast('👑 ยืนยันสิทธิ์ครูผู้สอน (teacher: true) สำเร็จ! ปลดล็อกเลเวลและเหรียญตราทั้งหมดแล้ว');
      } else {
        soundFX.playSelect();
        this.toast('ℹ️ บัญชีนี้ยังไม่มีสิทธิ์ teacher: true');
      }
      this.openTeacherModal();
    },

    saveFirebaseConfigUI() {
      const raw = document.getElementById('tf-config-input').value;
      const res = FirebaseService.saveRuntimeConfig(raw);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error);
        return;
      }
      soundFX.playPowerUp();
      this.toast(`☁️ บันทึก Config (${res.config.projectId}) แล้ว! กำลังรีโหลดเพื่อเชื่อมต่อ Firebase...`);
      setTimeout(() => location.reload(), 900);
    },

    resetFirebaseConfigUI() {
      FirebaseService.clearRuntimeConfig();
      soundFX.playSelect();
      this.toast('🔄 ล้าง Firebase Config ที่บันทึกในเบราว์เซอร์แล้ว กำลังรีโหลด...');
      setTimeout(() => location.reload(), 700);
    },

    async saveTeacherQuestion() {
      const unitId = Number(document.getElementById('tq-unit').value);
      const q = document.getElementById('tq-q').value.trim();
      const opts = [0, 1, 2, 3].map((i) => document.getElementById(`tq-${i}`).value.trim());
      const ans = Number(document.getElementById('tq-ans').value);
      const exp = document.getElementById('tq-exp').value.trim() || 'เพิ่มโดยครูผู้สอน';
      if (!q || opts.some((x) => !x)) {
        alert('กรุณากรอกคำถามและตัวเลือกให้ครบทั้ง 4 ข้อ');
        return;
      }
      const qObj = { unitId, q, options: opts, ans, exp };
      const res = global.FirebaseService
        ? await FirebaseService.addCustomQuestion(qObj)
        : { ok: true, synced: false };

      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่มีสิทธิ์เพิ่มข้อสอบส่วนกลาง');
        return;
      }

      if (res.id) qObj.id = res.id;
      if (!this.cloudQuestions) this.cloudQuestions = [];
      this.cloudQuestions.push(qObj);
      soundFX.playPowerUp();
      this.toast(res.synced
        ? `✔ เพิ่มข้อสอบใหม่เข้าหน่วยที่ ${unitId} และซิงก์ขึ้น Cloud Firestore แล้ว!`
        : `✔ เพิ่มข้อสอบใหม่เข้าหน่วยที่ ${unitId} บนเครื่องนี้แล้ว!`);
      this.openTeacherModal();
    },

    async deleteTeacherQuestion(docId, idx) {
      if (!confirm('ต้องการลบข้อสอบพิเศษข้อนี้หรือไม่?')) return;
      const res = global.FirebaseService
        ? await FirebaseService.deleteCustomQuestion(docId, idx)
        : { ok: false, error: 'ไม่พบบริการฐานข้อมูล' };
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ลบข้อสอบไม่สำเร็จ');
        return;
      }
      if (docId && this.cloudQuestions) {
        this.cloudQuestions = this.cloudQuestions.filter((x) => x.id !== docId);
      } else if (this.cloudQuestions && idx >= 0) {
        this.cloudQuestions.splice(idx, 1);
      }
      soundFX.playSelect();
      this.toast('🗑️ ลบข้อสอบพิเศษเรียบร้อยแล้ว');
      this.openTeacherModal();
    },

    switchNewStudent() {
      this.logoutStudent();
    }
  };

  global.App = App;
  window.addEventListener('DOMContentLoaded', () => App.init());
})(window);
