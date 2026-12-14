/**
 * NetQuest 16-Bit: Main Game Engine & Interactive Lab Controller
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'netquest_16bit_state_v1';
  const LEADERBOARD_KEY = 'netquest_16bit_leaderboard_v1';
  const CUSTOM_Q_KEY = 'netquest_16bit_custom_q_v1';
  const TEACHER_GRADE_CFG_KEY = 'netquest_teacher_grade_cfg_v1';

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
    finalExamLocked: false,
    courseDataReady: false,
    teacherStudentsList: [],
    teacherSkillSubmissions: [],
    teacherAccountDirectory: [],
    teacherStudentsLoadError: '',
    teacherSkillFilterUnit: 'all',
    teacherSkillFilterRoom: 'all',
    teacherSkillFilterStatus: 'all',
    teacherSkillSearch: '',
    activeGradingDocId: null,
    teacherActiveTab: 'students',
    teacherAdminCmdText: '',
    teacherStudentFilter: '',
    teacherStudentRoomFilter: 'all',
    teacherUnitScoreSearch: '',
    teacherUnitScoreRoom: 'all',
    teacherUnitScoreUnit: 'all',
    teacherGradeCfg: {
      mode: 'raw80_plus_aff20',
      includePendingAuto: true,
      bulkAffective: 20,
      weights: { skill: 20, lab: 20, boss: 15, final: 25, affective: 20 }
    },
    finalExamSession: null,
    finalExamTimerId: null,
    currentUnitId: 1,
    currentTab: 'codex',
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
      this.loadTeacherGradeConfig();
      if (global.FirebaseService) {
        FirebaseService.init();
      }
      this.updateCloudBadge();
      this.renderHUD();
      this.renderDashboard();
      this.startHpRegenTimer();

      // Hydrate last-known lockedUnits & finalExamLocked synchronously so refresh never flashes locked items as open
      try {
        const cachedLocks = JSON.parse(localStorage.getItem('netquest_locked_units_cache_v1') || 'null');
        if (Array.isArray(cachedLocks)) this.lockedUnits = cachedLocks;
        const cachedFeLock = localStorage.getItem('netquest_final_exam_locked_cache_v1');
        if (cachedFeLock !== null) this.finalExamLocked = cachedFeLock === '1';
      } catch (e) { /* ignore */ }
      this.updateFinalExamLockUI();

      // Always show Login screen immediately when opening a fresh link/tab
      let tabAuthed = false;
      try { tabAuthed = sessionStorage.getItem('netquest_tab_authed_v1') === '1'; } catch (e) { /* ignore */ }
      if (!tabAuthed) {
        this.openAuthModal('login');
      }

      if (global.FirebaseService) {
        FirebaseService.onAuthReady(async (session) => {
          if (!session) {
            this.stopFinalExamTimer();
            this.finalExamSession = null;
            this.currentUid = null;
            this.isTeacher = false;
            this.courseDataReady = false;
            this.state = createDefaultState();
            document.body.classList.remove('crt-active');
            document.getElementById('modal-final-exam')?.classList.add('hidden');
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
      try {
        if (typeof FirebaseService.fetchFinalExamLocked === 'function') {
          this.finalExamLocked = Boolean(await FirebaseService.fetchFinalExamLocked());
          try { localStorage.setItem('netquest_final_exam_locked_cache_v1', this.finalExamLocked ? '1' : '0'); } catch (e2) { /* ignore */ }
          this.updateFinalExamLockUI();
        }
      } catch (e) {
        // Keep cached finalExamLocked on transient failure
      }
      if (typeof FirebaseService.subscribeFinalExamLock === 'function') {
        FirebaseService.subscribeFinalExamLock((locked) => {
          this.finalExamLocked = Boolean(locked);
          try { localStorage.setItem('netquest_final_exam_locked_cache_v1', this.finalExamLocked ? '1' : '0'); } catch (e2) { /* ignore */ }
          this.updateFinalExamLockUI();
          const feModal = document.getElementById('modal-final-exam');
          if (!this.canBypassUnitLocks() && this.finalExamLocked && feModal && !feModal.classList.contains('hidden')) {
            this.stopFinalExamTimer();
            this.finalExamSession = null;
            feModal.classList.add('hidden');
            soundFX.playPlayerHurt();
            this.toast('🔒 ข้อสอบปลายภาค (Final Exam) ถูกล็อกโดยครูผู้สอนชั่วคราว (รอครูเปิดสอบ)');
          }
          if (!document.getElementById('modal-teacher')?.classList.contains('hidden')) {
            this.renderTeacherUnitLocks();
          }
        });
      }
      if (this.currentUid && typeof FirebaseService.subscribeStudentDoc === 'function') {
        FirebaseService.subscribeStudentDoc(this.currentUid, (docData) => {
          if (this.isTeacher) return;
          let localDirty = false;
          const remoteUp10 = docData?.state?.unitProgress?.[10] || docData?.state?.unitProgress?.['10'];
          const remoteAff = remoteUp10 && typeof remoteUp10.affectiveScore === 'number'
            ? Math.round(Math.max(0, Math.min(20, remoteUp10.affectiveScore)) * 100) / 100
            : undefined;
          if (typeof remoteAff === 'number') {
            if (!this.state.unitProgress[10]) {
              this.state.unitProgress[10] = { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 };
            }
            if (this.state.unitProgress[10].affectiveScore !== remoteAff) {
              this.state.unitProgress[10].affectiveScore = remoteAff;
              localDirty = true;
            }
          }
          if (localDirty) {
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (e) { /* ignore */ }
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

      // 4. ปลดล็อกคะแนนสอบปลายภาคไฟนอล 50/50 และคะแนนจิตพิสัย 20/20 สำหรับบัญชีครูผู้สอน
      const up10 = this.state.unitProgress[10] || { labCleared: true, bossCleared: true, bestScore: 100, stars: 3 };
      const curFe = up10.finalExam;
      const needFe = !curFe || !curFe.taken || Number(curFe.bestCorrect) < 50 || Number(curFe.lastCorrect) < 50 || Number(curFe.pct) < 100;
      const needAff = Number(up10.affectiveScore) < 20;
      if (needFe || needAff) {
        this.state.unitProgress[10] = {
          ...up10,
          affectiveScore: 20,
          finalExam: needFe ? {
            taken: true,
            bestCorrect: 50,
            lastCorrect: 50,
            total: 50,
            pct: 100,
            attempts: 1,
            updatedAt: todayKey()
          } : curFe
        };
        changed = true;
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

    sanitizeBadges(badgesArr) {
      if (!Array.isArray(badgesArr)) return [];
      const validIds = new Set((global.GameData && Array.isArray(GameData.BADGES) ? GameData.BADGES : []).map((b) => b.id));
      if (validIds.size === 0) return [...new Set(badgesArr)];
      return [...new Set(badgesArr.filter((id) => validIds.has(id)))];
    },

    applyLoadedState(loadedState, fallbackStudentId = '', fallbackProfileMeta = null) {
      const def = createDefaultState();
      if (loadedState && typeof loadedState === 'object') {
        const mergedUnits = { ...def.unitProgress };
        if (loadedState.unitProgress && typeof loadedState.unitProgress === 'object') {
          for (let i = 1; i <= 10; i++) {
            const rawU = loadedState.unitProgress[i] || loadedState.unitProgress[String(i)];
            if (rawU && typeof rawU === 'object') {
              mergedUnits[i] = { ...def.unitProgress[i], ...rawU };
            }
          }
        }
        this.state = {
          profile: { ...def.profile, ...(loadedState.profile || {}) },
          xp: loadedState.xp,
          coins: loadedState.coins,
          hp: loadedState.hp,
          inventory: {
            potion: Number(loadedState.inventory?.potion ?? def.inventory.potion),
            analyzer: Number(loadedState.inventory?.analyzer ?? def.inventory.analyzer),
            clock: Number(loadedState.inventory?.clock ?? def.inventory.clock),
            shield: Number(loadedState.inventory?.shield ?? def.inventory.shield)
          },
          equipment: Array.isArray(loadedState.equipment) ? [...loadedState.equipment] : [],
          badges: this.sanitizeBadges(loadedState.badges),
          unitProgress: mergedUnits,
          daily: { ...def.daily, ...(loadedState.daily || {}) },
          arcadeHighScore: loadedState.arcadeHighScore,
          crt: Boolean(loadedState.crt)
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
        badgeCount: this.sanitizeBadges(this.state.badges).length,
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
      this.updateFinalExamLockUI();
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
      this.stopFinalExamTimer();
      this.finalExamSession = null;
      this.saveState(true);
      if (global.FirebaseService) {
        if (typeof FirebaseService.unsubscribeLockedUnits === 'function') {
          FirebaseService.unsubscribeLockedUnits();
        }
        if (typeof FirebaseService.unsubscribeFinalExamLock === 'function') {
          FirebaseService.unsubscribeFinalExamLock();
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
      this.finalExamLocked = false;
      this.teacherActiveTab = 'students';
      this.teacherUnitScoreSearch = '';
      this.teacherUnitScoreRoom = 'all';
      this.teacherUnitScoreUnit = 'all';
      this.state = createDefaultState();
      this.closeModal('modal-profile');
      this.closeModal('modal-teacher');
      document.getElementById('modal-final-exam')?.classList.add('hidden');
      this.showWorldMap();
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

    isFinalExamLocked() {
      return Boolean(this.finalExamLocked);
    },

    updateFinalExamLockUI() {
      const locked = !this.isDemoAccount() && this.isFinalExamLocked();
      const hudBtn = document.getElementById('btn-hud-final-exam');
      const heroBtn = document.getElementById('btn-hero-final-exam');
      if (hudBtn) {
        if (locked) {
          hudBtn.textContent = this.isTeacher ? '🔒 สอบไฟนอล' : '🔒 สอบไฟนอล';
          hudBtn.title = this.isTeacher
            ? 'ข้อสอบปลายภาคถูกล็อกสำหรับนักศึกษา (ครูผู้สอนเข้าดูได้)'
            : 'ข้อสอบปลายภาคถูกล็อกโดยครูผู้สอนชั่วคราว (รอครูเปิดสอบ)';
        } else {
          hudBtn.textContent = '🎓 สอบไฟนอล';
          hudBtn.title = 'สอบปลายภาค 50 ข้อ (รวมคิดเกรดรายวิชา)';
        }
      }
      if (heroBtn) {
        if (locked) {
          heroBtn.textContent = this.isTeacher ? '🔒 สอบไฟนอล (ล็อก • ครูเข้าดูได้)' : '🔒 สอบไฟนอล (รอครูเปิดสอบ)';
        } else {
          heroBtn.textContent = '🎓 สอบไฟนอล (50 ข้อ)';
        }
      }
      const quickFeBtn = document.getElementById('btn-teacher-quick-fe-lock');
      if (quickFeBtn) {
        const feLocked = this.isFinalExamLocked();
        quickFeBtn.className = `px-btn ${feLocked ? 'px-btn-crimson' : 'px-btn-emerald'} px-btn-sm`;
        quickFeBtn.textContent = feLocked
          ? '🔒 ไฟนอล: ล็อกอยู่ (กดปลดล็อก)'
          : '🔓 ไฟนอล: เปิดสอบอยู่ (กดล็อก)';
        quickFeBtn.title = feLocked
          ? 'ขณะนี้ข้อสอบปลายภาค 50 ข้อถูกล็อกอยู่สำหรับนักศึกษา — คลิกเพื่อปลดล็อกเปิดสอบ'
          : 'ขณะนี้ข้อสอบปลายภาค 50 ข้อเปิดสอบอยู่ — คลิกเพื่อล็อกข้อสอบปลายภาคทันที';
      }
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
          <div class="pixel-box pixel-box-gold" style="margin-top:16px; padding:16px; background:rgba(245,158,11,0.07);">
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
                  <td>${this.escHtml(r.name)}</td>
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
        badgeCount: this.sanitizeBadges(this.state.badges).length,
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
                  <td>${this.escHtml(r.name)}</td>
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

    /* ---------------- 50-QUESTION FINAL EXAM & 100-PT AUTO-GRADING ENGINE ---------------- */
    formatScoreNum(val) {
      const n = Math.round((Number(val) || 0) * 100) / 100;
      return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
    },

    loadTeacherGradeConfig() {
      const def = {
        mode: 'raw80_plus_aff20',
        includePendingAuto: true,
        bulkAffective: 20,
        weights: { skill: 20, lab: 20, boss: 15, final: 25, affective: 20 }
      };
      try {
        const raw = localStorage.getItem(TEACHER_GRADE_CFG_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const mode = parsed.mode === 'weighted100' ? 'weighted100' : 'raw80_plus_aff20';
            const w = parsed.weights && typeof parsed.weights === 'object' ? parsed.weights : {};
            this.teacherGradeCfg = {
              mode,
              includePendingAuto: parsed.includePendingAuto !== false,
              bulkAffective: Number.isFinite(Number(parsed.bulkAffective))
                ? Math.round(Math.max(0, Math.min(20, Number(parsed.bulkAffective))) * 100) / 100
                : 20,
              weights: {
                skill: Math.max(0, Number(w.skill ?? def.weights.skill) || 0),
                lab: Math.max(0, Number(w.lab ?? def.weights.lab) || 0),
                boss: Math.max(0, Number(w.boss ?? def.weights.boss) || 0),
                final: Math.max(0, Number(w.final ?? def.weights.final) || 0),
                affective: Math.max(0, Number(w.affective ?? def.weights.affective) || 0)
              }
            };
            return this.teacherGradeCfg;
          }
        }
      } catch (e) { /* ignore */ }
      this.teacherGradeCfg = def;
      return this.teacherGradeCfg;
    },

    saveTeacherGradeConfig() {
      try {
        localStorage.setItem(TEACHER_GRADE_CFG_KEY, JSON.stringify(this.teacherGradeCfg));
      } catch (e) { /* ignore */ }
    },

    getGradeFormulaText(customCfg = null) {
      const cfg = customCfg || this.teacherGradeCfg || this.loadTeacherGradeConfig();
      if (cfg.mode === 'weighted100') {
        const w = cfg.weights || {};
        return `กำหนดสัดส่วนรวม 100 คะแนน (แบบฝึก ${w.skill ?? 20}% + Lab ${w.lab ?? 20}% + Boss ${w.boss ?? 15}% + ไฟนอล ${w.final ?? 25}% + จิตพิสัย ${w.affective ?? 20}%)`;
      }
      return 'ภาควิชาการ 80 คะแนน [(แบบฝึก 100 + Lab 100 + Boss 100 + ไฟนอล 50 = 350) ÷ 350 × 80] + คะแนนจิตพิสัย 20 คะแนน = รวมสุทธิ 100 คะแนน';
    },

    calculateCourseGrade(score100) {
      const s = Math.round((Number(score100) || 0) * 100) / 100;
      if (s >= 80) return { grade: '4', num: 4, cls: 'grade-4', label: 'ดีเยี่ยม' };
      if (s >= 75) return { grade: '3.5', num: 3.5, cls: 'grade-35', label: 'ดีมาก' };
      if (s >= 70) return { grade: '3', num: 3, cls: 'grade-3', label: 'ดี' };
      if (s >= 65) return { grade: '2.5', num: 2.5, cls: 'grade-25', label: 'ค่อนข้างดี' };
      if (s >= 60) return { grade: '2', num: 2, cls: 'grade-2', label: 'พอใช้' };
      if (s >= 55) return { grade: '1.5', num: 1.5, cls: 'grade-15', label: 'ผ่าน' };
      if (s >= 50) return { grade: '1', num: 1, cls: 'grade-1', label: 'ผ่านเกณฑ์ขั้นต่ำ' };
      return { grade: '0', num: 0, cls: 'grade-0', label: 'ไม่ผ่าน' };
    },

    computeStudentGradeBreakdown(studentDoc, submissionsList, customCfg = null) {
      const cfg = customCfg || this.teacherGradeCfg || this.loadTeacherGradeConfig();
      const stState = (studentDoc && studentDoc.state && typeof studentDoc.state === 'object') ? studentDoc.state : {};
      const upMap = (stState.unitProgress && typeof stState.unitProgress === 'object') ? stState.unitProgress : {};
      const uid = String((studentDoc && studentDoc.uid) || '').trim();
      const sidLower = String((studentDoc && (studentDoc.studentId || (stState.profile && stState.profile.studentId))) || '').trim().toLowerCase();
      const subs = Array.isArray(submissionsList) ? submissionsList : (this.teacherSkillSubmissions || []);
      const forceFull = Boolean(studentDoc && studentDoc._forceFullSkill);

      const units = GameData.UNITS.map((u) => {
        let sub = null;
        if (uid) {
          sub = subs.find((s) => s && Number(s.unitId) === Number(u.id) && String(s.uid || '') === uid) || null;
        }
        if (!sub && sidLower) {
          sub = subs.find((s) => s && Number(s.unitId) === Number(u.id) && String(s.studentId || '').trim().toLowerCase() === sidLower) || null;
        }

        let skillScore = 0;
        let skillStatus = 'missing';
        if (forceFull) {
          skillScore = 10;
          skillStatus = 'graded';
        } else if (sub && sub.status === 'graded' && typeof sub.teacherScore === 'number' && sub.teacherScore >= 0) {
          skillScore = Math.max(0, Math.min(10, Math.round(Number(sub.teacherScore) || 0)));
          skillStatus = 'graded';
        } else if (sub && sub.status === 'submitted') {
          if (cfg.includePendingAuto !== false) {
            skillScore = Math.max(0, Math.min(10, Math.round((Number(sub.autoScore) || 0) / 10)));
            skillStatus = 'pending_auto';
          } else {
            skillScore = 0;
            skillStatus = 'pending_zero';
          }
        }

        const up = upMap[u.id] || upMap[String(u.id)] || {};
        const labCleared = Boolean(up.labCleared);
        const labScore = labCleared ? 10 : 0;
        const bossCleared = Boolean(up.bossCleared);
        const bossBestPct = Math.max(0, Math.min(100, Number(up.bestScore) || 0));
        const bossScore = Math.round(bossBestPct * 10) / 100;
        const stars = Math.max(0, Math.min(3, Math.round(Number(up.stars) || 0)));

        return {
          unitId: u.id,
          code: u.code,
          title: u.title,
          skillScore,
          skillStatus,
          labCleared,
          labScore,
          bossCleared,
          bossBestPct,
          bossScore,
          stars
        };
      });

      const skillRaw100 = Math.round(units.reduce((sum, x) => sum + x.skillScore, 0) * 100) / 100;
      const labRaw100 = Math.round(units.reduce((sum, x) => sum + x.labScore, 0) * 100) / 100;
      const bossRaw100 = Math.round(units.reduce((sum, x) => sum + x.bossScore, 0) * 100) / 100;

      const up10 = upMap[10] || upMap['10'] || {};
      const fe = (up10 && up10.finalExam && typeof up10.finalExam === 'object') ? up10.finalExam : null;
      const finalTaken = Boolean(fe && fe.taken);
      const finalTotal = (fe && Number(fe.total) > 0) ? Number(fe.total) : 50;
      const finalRaw50 = finalTaken ? Math.max(0, Math.min(50, Math.round(Number(fe.bestCorrect) || 0))) : 0;
      const finalPct100 = Math.round(((finalRaw50 / 50) * 100) * 100) / 100;
      const finalAttempts = finalTaken ? Math.max(1, Math.round(Number(fe.attempts) || 1)) : 0;

      const rawAff = (typeof up10.affectiveScore === 'number' && Number.isFinite(up10.affectiveScore))
        ? up10.affectiveScore
        : (forceFull ? 20 : 0);
      const affective20 = Math.round(Math.max(0, Math.min(20, Number(rawAff) || 0)) * 100) / 100;

      const academicRaw350 = Math.round((skillRaw100 + labRaw100 + bossRaw100 + finalRaw50) * 100) / 100;

      let academicNet = 0;
      let affectiveNet = 0;
      let academicMaxNet = 80;
      let affectiveMaxNet = 20;
      let netScore100 = 0;

      if (cfg.mode === 'weighted100') {
        const w = cfg.weights || {};
        const wSkill = Math.max(0, Number(w.skill ?? 20) || 0);
        const wLab = Math.max(0, Number(w.lab ?? 20) || 0);
        const wBoss = Math.max(0, Number(w.boss ?? 15) || 0);
        const wFinal = Math.max(0, Number(w.final ?? 25) || 0);
        const wAff = Math.max(0, Number(w.affective ?? 20) || 0);
        const wSum = Math.max(1, wSkill + wLab + wBoss + wFinal + wAff);
        const scale = 100 / wSum;

        const acadUnrounded = ((skillRaw100 / 100) * wSkill + (labRaw100 / 100) * wLab + (bossRaw100 / 100) * wBoss + (finalRaw50 / 50) * wFinal) * scale;
        const affUnrounded = ((affective20 / 20) * wAff) * scale;
        academicNet = Math.round(acadUnrounded * 100) / 100;
        affectiveNet = Math.round(affUnrounded * 100) / 100;
        academicMaxNet = Math.round(((wSkill + wLab + wBoss + wFinal) * scale) * 100) / 100;
        affectiveMaxNet = Math.round((wAff * scale) * 100) / 100;
        netScore100 = Math.round((acadUnrounded + affUnrounded) * 100) / 100;
      } else {
        const academic80Unrounded = (academicRaw350 / 350) * 80;
        academicNet = Math.round(academic80Unrounded * 100) / 100;
        affectiveNet = affective20;
        academicMaxNet = 80;
        affectiveMaxNet = 20;
        netScore100 = Math.round((academic80Unrounded + affective20) * 100) / 100;
      }

      netScore100 = Math.max(0, Math.min(100, netScore100));
      const gradeInfo = this.calculateCourseGrade(netScore100);

      return {
        units,
        skillRaw100,
        labRaw100,
        bossRaw100,
        finalRaw50,
        finalTotal,
        finalPct100,
        finalTaken,
        finalAttempts,
        academicRaw350,
        academicNet,
        academicMaxNet,
        affective20,
        affectiveNet,
        affectiveMaxNet,
        netScore100,
        gradeInfo,
        mode: cfg.mode
      };
    },

    getFinalExamQuestions() {
      if (Array.isArray(GameData.FINAL_EXAM) && GameData.FINAL_EXAM.length > 0) {
        return GameData.FINAL_EXAM.map((item, idx) => ({
          id: Number(item.id) || (idx + 1),
          unitId: Number(item.unitId) || ((idx % 10) + 1),
          q: String(item.q || ''),
          options: Array.isArray(item.options) ? item.options.slice(0, 4).map(String) : [],
          ans: Number(item.ans) || 0,
          exp: String(item.exp || '')
        }));
      }
      // Graceful fallback if FINAL_EXAM is empty
      const fallback = [];
      (GameData.UNITS || []).forEach((u) => {
        (u.quiz || []).slice(0, 5).forEach((q) => {
          if (fallback.length < 50) {
            fallback.push({
              id: fallback.length + 1,
              unitId: u.id,
              q: String(q.q || ''),
              options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : [],
              ans: Number(q.ans) || 0,
              exp: String(q.exp || '')
            });
          }
        });
      });
      return fallback;
    },

    getFinalExamRecord(unitProgressObj = null) {
      const upMap = unitProgressObj || (this.state && this.state.unitProgress) || {};
      const up10 = upMap[10] || upMap['10'] || {};
      const fe = up10 && up10.finalExam && typeof up10.finalExam === 'object' ? up10.finalExam : null;
      if (fe && fe.taken) {
        const total = Number(fe.total) > 0 ? Number(fe.total) : 50;
        const bestCorrect = Math.max(0, Math.min(total, Math.round(Number(fe.bestCorrect) || 0)));
        const lastCorrect = Math.max(0, Math.min(total, Math.round(Number(fe.lastCorrect) || 0)));
        const pct = Math.max(0, Math.min(100, Math.round((bestCorrect / total) * 100)));
        return {
          taken: true,
          bestCorrect,
          lastCorrect,
          total,
          pct,
          attempts: Math.max(1, Math.round(Number(fe.attempts) || 1)),
          updatedAt: String(fe.updatedAt || '')
        };
      }
      return { taken: false, bestCorrect: 0, lastCorrect: 0, total: 50, pct: 0, attempts: 0, updatedAt: '' };
    },

    stopFinalExamTimer() {
      if (this.finalExamTimerId) {
        clearInterval(this.finalExamTimerId);
        this.finalExamTimerId = null;
      }
    },

    formatExamTime(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return `${mm}:${ss}`;
    },

    openFinalExamModal() {
      if (!this.canBypassUnitLocks() && !this.courseDataReady) {
        this.toast('⏳ กำลังซิงก์สถานะข้อสอบจากระบบ กรุณารอสักครู่...');
        return;
      }
      if (!this.canBypassUnitLocks() && this.isFinalExamLocked()) {
        this.stopFinalExamTimer();
        this.finalExamSession = null;
        document.getElementById('modal-final-exam')?.classList.add('hidden');
        soundFX.playPlayerHurt();
        this.toast('🔒 ข้อสอบปลายภาค (Final Exam) ถูกล็อกโดยครูผู้สอนชั่วคราว (รอครูเปิดสอบ)');
        return;
      }
      soundFX.playSelect();
      const modal = document.getElementById('modal-final-exam');
      if (!modal) return;
      if (!this.finalExamSession || this.finalExamSession.phase !== 'active') {
        this.stopFinalExamTimer();
        this.finalExamSession = null;
        this.renderFinalExamLobby();
      } else {
        this.renderFinalExamActive();
      }
      modal.classList.remove('hidden');
    },

    closeFinalExamModal(force = false) {
      if (!force && this.finalExamSession && this.finalExamSession.phase === 'active') {
        const answeredCount = this.finalExamSession.answers.filter((a) => a !== null).length;
        if (!confirm(`⚠️ กำลังทำข้อสอบปลายภาคอยู่ (ตอบแล้ว ${answeredCount}/${this.finalExamSession.questions.length} ข้อ)\nหากปิดหน้าต่างตอนนี้ ระบบจะยกเลิกรอบการสอบปัจจุบันและไม่บันทึกคะแนนรอบนี้\nต้องการปิดหน้าต่างสอบไฟนอลหรือไม่?`)) {
          return;
        }
      }
      soundFX.playSelect();
      this.stopFinalExamTimer();
      this.finalExamSession = null;
      document.getElementById('modal-final-exam')?.classList.add('hidden');
    },

    renderFinalExamLobby() {
      const body = document.getElementById('final-exam-body');
      if (!body) return;
      const questions = this.getFinalExamQuestions();
      const totalQ = questions.length || 50;
      const rec = this.getFinalExamRecord();
      const examGrade = this.calculateCourseGrade(rec.pct);

      body.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="fe-summary-card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
              <div>
                <div class="unit-code" style="color:var(--amber);">FINAL EXAMINATION // COMPUTER NETWORKS</div>
                <h3 style="margin-top:4px; font-size:1.2rem; color:var(--cyan);">🎓 การสอบปลายภาครายวิชาระบบเครือข่ายคอมพิวเตอร์ (${totalQ} ข้อ)</h3>
                <p style="font-size:0.88rem; color:var(--text-muted); margin-top:6px; line-height:1.5;">
                  แบบทดสอบวัดผลสัมฤทธิ์ปลายภาคเรียน ครอบคลุมเนื้อหาครบทั้ง <b>10 หน่วยการเรียนรู้</b> (หน่วยละ 5 ข้อ รวม ${totalQ} ข้อ)
                  เพื่อนำไปคำนวณคะแนนรวมรายวิชาและตัดเกรดอัตโนมัติ 8 ระดับ (เกรด 0 – 4)
                </p>
              </div>
              <div style="text-align:right; font-size:0.84rem;">
                <div>ผู้เข้าสอบ: <b>${this.escHtml(this.state.profile.name || 'ผู้เรียน')}</b></div>
                <div>รหัส: <code>${this.escHtml(this.state.profile.studentId || '-')}</code> | ห้อง: <b>${this.escHtml(this.state.profile.classRoom || '-')}</b></div>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px; margin-top:14px;">
              <div class="pixel-box" style="padding:10px 12px;">
                <div style="font-size:0.78rem; color:var(--text-muted);">📚 โครงสร้างข้อสอบ</div>
                <div style="font-weight:700; color:var(--cyan); margin-top:2px;">${totalQ} ข้อ (ปรนัย 4 ตัวเลือก)</div>
                <div style="font-size:0.76rem; color:var(--text-muted);">ครบทั้ง Unit 01 – Unit 10 (สุ่มลำดับข้อทุกครั้ง)</div>
              </div>
              <div class="pixel-box" style="padding:10px 12px;">
                <div style="font-size:0.78rem; color:var(--text-muted);">⏱️ เวลาในการทำข้อสอบ</div>
                <div style="font-weight:700; color:var(--amber); margin-top:2px;">45 นาที (2,700 วินาที)</div>
                <div style="font-size:0.76rem; color:var(--text-muted);">ส่งกระดาษคำตอบอัตโนมัติเมื่อหมดเวลา</div>
              </div>
              <div class="pixel-box" style="padding:10px 12px;">
                <div style="font-size:0.78rem; color:var(--text-muted);">📊 การคิดคะแนนรวมรายวิชา</div>
                <div style="font-weight:700; color:var(--emerald); margin-top:2px;">ใช้คะแนนสูงสุด (Best Score / ${totalQ})</div>
                <div style="font-size:0.76rem; color:var(--text-muted);">รวมภาควิชาการ 80 + จิตพิสัย 20 = 100 คะแนน</div>
              </div>
              <div class="pixel-box" style="padding:10px 12px;">
                <div style="font-size:0.78rem; color:var(--text-muted);">🎁 โบนัสพิชิตข้อสอบไฟนอล</div>
                <div style="font-weight:700; color:var(--violet); margin-top:2px;">สูงสุด +300 XP / +100 🪙</div>
                <div style="font-size:0.76rem; color:var(--text-muted);">รับเมื่อสอบครั้งแรก และรับเพิ่มเมื่อทำลายสถิติเดิม</div>
              </div>
            </div>
          </div>

          <div class="pixel-box ${rec.taken ? 'pixel-box-gold' : 'pixel-box-cyan'}" style="padding:16px;">
            ${rec.taken ? `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                <div>
                  <div style="font-size:0.84rem; color:var(--amber); font-weight:700;">🏆 สถิติคะแนนสอบปลายภาคสูงสุดของคุณ (นำไปใช้คิดเกรดรายวิชา)</div>
                  <div style="font-size:1.45rem; font-weight:700; margin-top:4px;">
                    <span style="color:var(--emerald);">${rec.bestCorrect} / ${rec.total} ข้อ</span>
                    <span style="font-size:1rem; color:var(--cyan); margin-left:6px;">(${rec.pct}%)</span>
                    <span class="grade-pill ${examGrade.cls}" style="margin-left:8px;">ระดับคะแนนสอบ: เกรด ${examGrade.grade} (${examGrade.label})</span>
                  </div>
                  <div style="font-size:0.82rem; color:var(--text-muted); margin-top:4px;">
                    คะแนนสอบรอบล่าสุด: <b>${rec.lastCorrect} / ${rec.total} ข้อ</b> &nbsp;|&nbsp;
                    เข้าสอบแล้ว: <b>${rec.attempts} ครั้ง</b> &nbsp;|&nbsp;
                    อัปเดตล่าสุด: <b>${this.escHtml(rec.updatedAt || '-')}</b>
                  </div>
                </div>
              </div>
            ` : `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                  <div style="font-weight:700; color:var(--cyan); font-size:1rem;">📌 สถานะปัจจุบัน: ยังไม่ได้เข้าทำข้อสอบปลายภาค (0 / ${totalQ} ข้อ)</div>
                  <div style="font-size:0.84rem; color:var(--text-muted); margin-top:4px;">
                    สามารถย้อนกลับไปทบทวนหรือเปลี่ยนคำตอบได้ทุกข้อผ่านแผงหมายเลขข้อสอบ 1–${totalQ} ก่อนกดส่งกระดาษคำตอบ
                  </div>
                </div>
              </div>
            `}
          </div>

          <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap; padding:6px 0;">
            ${questions.length > 0 ? `
              <button class="px-btn px-btn-amber" style="font-size:1.02rem; padding:12px 26px;" onclick="App.startFinalExam()">
                🚀 เริ่มทำข้อสอบปลายภาค (${totalQ} ข้อ)
              </button>
            ` : `
              <div style="color:var(--crimson); font-weight:700;">⚠️ ยังไม่พบชุดข้อสอบปลายภาคในระบบ กรุณารีเฟรชหน้าเว็บอีกครั้ง</div>
            `}
          </div>
        </div>
      `;
    },

    startFinalExam() {
      if (!this.canBypassUnitLocks() && !this.courseDataReady) {
        this.toast('⏳ กำลังซิงก์สถานะข้อสอบจากระบบ กรุณารอสักครู่...');
        return;
      }
      if (!this.canBypassUnitLocks() && this.isFinalExamLocked()) {
        this.stopFinalExamTimer();
        this.finalExamSession = null;
        document.getElementById('modal-final-exam')?.classList.add('hidden');
        soundFX.playPlayerHurt();
        this.toast('🔒 ข้อสอบปลายภาค (Final Exam) ถูกล็อกโดยครูผู้สอนชั่วคราว (รอครูเปิดสอบ)');
        return;
      }
      const rawQuestions = this.getFinalExamQuestions();
      if (!rawQuestions || rawQuestions.length === 0) {
        this.toast('⚠️ ไม่พบคลังข้อสอบปลายภาคในขณะนี้');
        return;
      }
      soundFX.playPowerUp();
      this.stopFinalExamTimer();

      // Shallow copy & Fisher-Yates shuffle per attempt
      const shuffled = rawQuestions.map((q) => ({ ...q, options: [...(q.options || [])] }));
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      this.finalExamSession = {
        phase: 'active',
        questions: shuffled,
        answers: new Array(shuffled.length).fill(null),
        currentIndex: 0,
        remainingSec: 2700,
        totalSec: 2700,
        startedAt: Date.now(),
        reviewFilter: 'wrong',
        resultSummary: null
      };

      this.finalExamTimerId = setInterval(() => {
        const sess = this.finalExamSession;
        if (!sess || sess.phase !== 'active') {
          this.stopFinalExamTimer();
          return;
        }
        sess.remainingSec = Math.max(0, sess.remainingSec - 1);
        const timerEl = document.getElementById('fe-timer-text');
        if (timerEl) {
          timerEl.textContent = this.formatExamTime(sess.remainingSec);
          timerEl.style.color = sess.remainingSec <= 300 ? 'var(--crimson)' : 'var(--amber)';
        }
        if (sess.remainingSec <= 0) {
          this.stopFinalExamTimer();
          this.submitFinalExam(true);
        }
      }, 1000);

      this.renderFinalExamActive();
    },

    renderFinalExamActive() {
      const body = document.getElementById('final-exam-body');
      const sess = this.finalExamSession;
      if (!body || !sess || sess.phase !== 'active') return;

      const total = sess.questions.length;
      const idx = Math.max(0, Math.min(total - 1, sess.currentIndex));
      sess.currentIndex = idx;
      const q = sess.questions[idx];
      const selected = sess.answers[idx];
      const answeredCount = sess.answers.filter((a) => a !== null).length;
      const unitObj = (GameData.UNITS || []).find((u) => Number(u.id) === Number(q.unitId));
      const unitLabel = unitObj ? `${unitObj.code}: ${unitObj.title}` : `UNIT ${String(q.unitId).padStart(2, '0')}`;
      const choiceLabels = ['ก', 'ข', 'ค', 'ง'];

      body.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="fe-top-bar">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="res-pill" style="font-weight:700; color:var(--cyan);">📝 ข้อที่ ${idx + 1} / ${total}</span>
              <span class="res-pill">ตอบแล้ว <b style="color:var(--emerald);">${answeredCount}</b> / ${total} ข้อ</span>
            </div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <span class="res-pill">⏱️ เวลาที่เหลือ: <b id="fe-timer-text" style="font-family:var(--font-mono); color:${sess.remainingSec <= 300 ? 'var(--crimson)' : 'var(--amber)'};">${this.formatExamTime(sess.remainingSec)}</b></span>
              <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.submitFinalExam(false)">✅ ส่งกระดาษคำตอบไฟนอล</button>
            </div>
          </div>

          <div class="pixel-box" style="padding:10px 12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px; font-size:0.78rem; color:var(--text-muted);">
              <span>🧭 แผงนำทางข้อสอบ (คลิกหมายเลขข้อเพื่อข้ามไปทำข้อใดก็ได้):</span>
              <span>⬜ ยังไม่ตอบ &nbsp;|&nbsp; 🟦 ข้อปัจจุบัน &nbsp;|&nbsp; 🟩 ตอบแล้ว</span>
            </div>
            <div class="fe-nav-grid">
              ${sess.questions.map((_, i) => {
                const clsList = ['fe-nav-dot'];
                if (i === idx) clsList.push('current');
                if (sess.answers[i] !== null) clsList.push('answered');
                return `<button type="button" class="${clsList.join(' ')}" onclick="App.goToFinalExamQuestion(${i})">${i + 1}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="pixel-box pixel-box-cyan" style="padding:18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
              <span class="unit-code" style="color:var(--amber);">${this.escHtml(unitLabel)}</span>
              <span style="font-size:0.78rem; color:var(--text-muted);">รหัสข้อสอบ #FE-${String(q.id).padStart(2, '0')}</span>
            </div>
            <h3 style="font-size:1.08rem; line-height:1.5; margin-bottom:14px;">
              ข้อที่ ${idx + 1}. ${this.escHtml(q.q)}
            </h3>
            <div style="display:grid; gap:10px;">
              ${(q.options || []).map((opt, optIdx) => `
                <button type="button" class="fe-option-btn ${selected === optIdx ? 'selected' : ''}" onclick="App.selectFinalExamOption(${optIdx})">
                  <b>${choiceLabels[optIdx] || (optIdx + 1)}.</b> ${this.escHtml(opt)}
                </button>
              `).join('')}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; gap:8px;">
              <button type="button" class="px-btn px-btn-sm" ${idx === 0 ? 'disabled' : ''} onclick="App.prevFinalExamQuestion()">⬅️ ข้อก่อนหน้า</button>
              <button type="button" class="px-btn px-btn-cyan px-btn-sm" ${idx >= total - 1 ? 'disabled' : ''} onclick="App.nextFinalExamQuestion()">ข้อถัดไป ➡️</button>
            </div>
            <button type="button" class="px-btn px-btn-emerald" onclick="App.submitFinalExam(false)">
              ✅ ส่งกระดาษคำตอบไฟนอล (${answeredCount}/${total})
            </button>
          </div>
        </div>
      `;
    },

    selectFinalExamOption(optIdx) {
      const sess = this.finalExamSession;
      if (!sess || sess.phase !== 'active') return;
      soundFX.playSelect();
      sess.answers[sess.currentIndex] = Number(optIdx);
      this.renderFinalExamActive();
    },

    goToFinalExamQuestion(idx) {
      const sess = this.finalExamSession;
      if (!sess || sess.phase !== 'active') return;
      soundFX.playSelect();
      sess.currentIndex = Math.max(0, Math.min(sess.questions.length - 1, Number(idx) || 0));
      this.renderFinalExamActive();
    },

    prevFinalExamQuestion() {
      const sess = this.finalExamSession;
      if (!sess || sess.phase !== 'active' || sess.currentIndex <= 0) return;
      soundFX.playSelect();
      sess.currentIndex -= 1;
      this.renderFinalExamActive();
    },

    nextFinalExamQuestion() {
      const sess = this.finalExamSession;
      if (!sess || sess.phase !== 'active' || sess.currentIndex >= sess.questions.length - 1) return;
      soundFX.playSelect();
      sess.currentIndex += 1;
      this.renderFinalExamActive();
    },

    submitFinalExam(isAutoTimeout = false) {
      const sess = this.finalExamSession;
      if (!sess || sess.phase !== 'active') return;
      const total = sess.questions.length;
      const unanswered = sess.answers.filter((a) => a === null).length;

      if (!isAutoTimeout && unanswered > 0) {
        if (!confirm(`⚠️ คุณยังไม่ได้ตอบข้อสอบอีก ${unanswered} ข้อ (ตอบแล้ว ${total - unanswered} / ${total} ข้อ)\nข้อที่ไม่ได้ตอบจะถูกนับเป็น 0 คะแนน ต้องการยืนยันส่งกระดาษคำตอบไฟนอลทันทีหรือไม่?`)) {
          return;
        }
      } else if (!isAutoTimeout) {
        if (!confirm(`ยืนยันการส่งกระดาษคำตอบสอบปลายภาคครบทั้ง ${total} ข้อหรือไม่?`)) {
          return;
        }
      }

      this.stopFinalExamTimer();
      sess.phase = 'result';

      const unitStats = {};
      (GameData.UNITS || []).forEach((u) => {
        unitStats[u.id] = { unitId: u.id, code: u.code, title: u.title, correct: 0, total: 0 };
      });

      let correct = 0;
      sess.questions.forEach((q, i) => {
        const uKey = Number(q.unitId) || 1;
        if (!unitStats[uKey]) {
          unitStats[uKey] = { unitId: uKey, code: `UNIT ${String(uKey).padStart(2, '0')}`, title: '', correct: 0, total: 0 };
        }
        unitStats[uKey].total += 1;
        if (sess.answers[i] === q.ans) {
          correct += 1;
          unitStats[uKey].correct += 1;
        }
      });

      const pct = Math.round((correct / total) * 100);
      const prevRec = this.getFinalExamRecord();
      const prevBest = prevRec.taken ? prevRec.bestCorrect : 0;
      const isFirstAttempt = !prevRec.taken;
      const bestCorrect = Math.max(prevBest, correct);
      const bestPct = Math.round((bestCorrect / total) * 100);
      const attempts = (prevRec.attempts || 0) + 1;

      if (!this.state.unitProgress[10]) {
        this.state.unitProgress[10] = { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 };
      }
      this.state.unitProgress[10] = {
        ...this.state.unitProgress[10],
        finalExam: {
          taken: true,
          bestCorrect,
          lastCorrect: correct,
          total,
          pct: bestPct,
          attempts,
          updatedAt: todayKey()
        }
      };

      if (isAutoTimeout) {
        this.toast('⏰ หมดเวลาทำข้อสอบ 45 นาที ระบบส่งกระดาษคำตอบอัตโนมัติแล้ว');
      }

      if (isFirstAttempt) {
        this.addRewards(correct * 6, correct * 2, `สอบปลายภาคไฟนอลสำเร็จครั้งแรก (${correct}/${total} ข้อ)`);
      } else if (correct > prevBest) {
        const diff = correct - prevBest;
        this.addRewards(diff * 6, diff * 2, `ทำลายสถิติข้อสอบไฟนอลใหม่! (${correct}/${total} ข้อ)`);
      } else {
        soundFX.playPowerUp();
        this.saveState(true);
        this.renderHUD();
        this.renderDashboard();
        this.toast(`✅ ส่งข้อสอบปลายภาคแล้ว: รอบนี้ได้ ${correct}/${total} ข้อ (สถิติสูงสุด ${bestCorrect}/${total} ข้อ)`);
      }

      sess.reviewFilter = correct === total ? 'all' : 'wrong';
      sess.resultSummary = {
        correct,
        total,
        pct,
        bestCorrect,
        bestPct,
        attempts,
        isFirstAttempt,
        improved: !isFirstAttempt && correct > prevBest,
        autoSubmitted: Boolean(isAutoTimeout),
        elapsedSec: Math.max(1, sess.totalSec - sess.remainingSec),
        unitStats: Object.values(unitStats).sort((a, b) => a.unitId - b.unitId)
      };

      this.renderFinalExamResult();
    },

    setFinalExamReviewFilter(filter) {
      if (!this.finalExamSession || this.finalExamSession.phase !== 'result') return;
      soundFX.playSelect();
      this.finalExamSession.reviewFilter = filter;
      this.renderFinalExamResult();
    },

    renderFinalExamResult() {
      const body = document.getElementById('final-exam-body');
      const sess = this.finalExamSession;
      if (!body || !sess || sess.phase !== 'result' || !sess.resultSummary) return;

      const res = sess.resultSummary;
      const roundGrade = this.calculateCourseGrade(res.pct);
      const bestGrade = this.calculateCourseGrade(res.bestPct);
      const wrongCount = res.total - res.correct;
      const choiceLabels = ['ก', 'ข', 'ค', 'ง'];

      const reviewItems = sess.questions
        .map((q, idx) => ({ q, idx, userAns: sess.answers[idx], isCorrect: sess.answers[idx] === q.ans }))
        .filter((item) => {
          if (sess.reviewFilter === 'none') return false;
          if (sess.reviewFilter === 'wrong') return !item.isCorrect;
          return true;
        });

      body.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="fe-summary-card">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
              <div>
                <div class="unit-code" style="color:var(--amber);">FINAL EXAM RESULT // SUMMARY</div>
                <h3 style="margin-top:4px; font-size:1.3rem; color:var(--emerald);">
                  🎉 สรุปผลคะแนนสอบปลายภาค (ครั้งที่ ${res.attempts})
                </h3>
                <div style="font-size:0.84rem; color:var(--text-muted); margin-top:2px;">
                  ใช้เวลาทำข้อสอบ: <b>${this.formatExamTime(res.elapsedSec)}</b> นาที
                  ${res.autoSubmitted ? ' <span style="color:var(--crimson);">(ส่งอัตโนมัติเมื่อหมดเวลา)</span>' : ''}
                </div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="px-btn px-btn-amber px-btn-sm" onclick="App.startFinalExam()">🔁 สอบใหม่อีกครั้ง</button>
                <button class="px-btn px-btn-sm" onclick="App.closeFinalExamModal(true)">🏠 กลับหน้าหลัก</button>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px; margin-top:14px;">
              <div class="pixel-box" style="padding:12px 14px;">
                <div style="font-size:0.82rem; color:var(--text-muted);">📝 ได้คะแนนรอบนี้</div>
                <div style="font-size:1.5rem; font-weight:700; color:var(--cyan); margin-top:4px;">
                  ${res.correct} / ${res.total} ข้อ <span style="font-size:1rem;">(${res.pct}%)</span>
                </div>
                <div style="margin-top:6px;">
                  <span class="grade-pill ${roundGrade.cls}">ระดับคะแนนรอบนี้: เกรด ${roundGrade.grade} (${roundGrade.label})</span>
                </div>
              </div>
              <div class="pixel-box pixel-box-gold" style="padding:12px 14px;">
                <div style="font-size:0.82rem; color:var(--amber); font-weight:700;">🏆 คะแนนสูงสุดที่ใช้คิดเกรดรายวิชา</div>
                <div style="font-size:1.5rem; font-weight:700; color:var(--emerald); margin-top:4px;">
                  ${res.bestCorrect} / ${res.total} ข้อ <span style="font-size:1rem;">(${res.bestPct}%)</span>
                </div>
                <div style="margin-top:6px;">
                  <span class="grade-pill ${bestGrade.cls}">ระดับคะแนนสูงสุด: เกรด ${bestGrade.grade} (${bestGrade.label})</span>
                </div>
              </div>
            </div>

            <div style="margin-top:14px;">
              <div style="font-size:0.86rem; font-weight:700; color:var(--cyan); margin-bottom:8px;">📊 วิเคราะห์คะแนนรายหน่วยการเรียนรู้ (Unit 01 – Unit 10):</div>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(185px, 1fr)); gap:8px;">
                ${res.unitStats.map((u) => {
                  const full = u.total > 0 && u.correct === u.total;
                  const low = u.total > 0 && (u.correct / u.total) < 0.5;
                  return `
                    <div class="pixel-box" style="padding:8px 10px; font-size:0.8rem;">
                      <div style="display:flex; justify-content:space-between; align-items:center;">
                        <b style="color:var(--amber);">${this.escHtml(u.code)}</b>
                        <b style="color:${full ? 'var(--emerald)' : (low ? 'var(--crimson)' : 'var(--cyan)')};">${u.correct}/${u.total} ข้อ</b>
                      </div>
                      <div style="font-size:0.75rem; color:var(--text-muted); margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${this.escHtml(u.title)}">
                        ${this.escHtml(u.title)}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <div class="pixel-box" style="padding:12px 14px;">
            <div style="font-size:0.82rem; font-weight:700; margin-bottom:8px;">🔎 ภาพรวมกระดาษคำตอบทั้ง ${res.total} ข้อ (🟩 ตอบถูก ${res.correct} ข้อ | 🟥 ตอบผิด/ไม่ตอบ ${wrongCount} ข้อ):</div>
            <div class="fe-nav-grid">
              ${sess.questions.map((q, i) => {
                const ok = sess.answers[i] === q.ans;
                return `<span class="fe-nav-dot ${ok ? 'correct' : 'wrong'}" title="ข้อที่ ${i + 1}: ${ok ? 'ตอบถูก' : 'ตอบผิด'}">${i + 1}</span>`;
              }).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
              <button class="px-btn ${sess.reviewFilter === 'wrong' ? 'px-btn-crimson' : ''} px-btn-sm" onclick="App.setFinalExamReviewFilter('wrong')">
                ❌ ดูเฉพาะข้อที่ตอบผิด / ไม่ได้ตอบ (${wrongCount} ข้อ)
              </button>
              <button class="px-btn ${sess.reviewFilter === 'all' ? 'px-btn-cyan' : ''} px-btn-sm" onclick="App.setFinalExamReviewFilter('all')">
                📋 ดูเฉลยละเอียดทั้งหมด (${res.total} ข้อ)
              </button>
              <button class="px-btn ${sess.reviewFilter === 'none' ? 'px-btn-amber' : ''} px-btn-sm" onclick="App.setFinalExamReviewFilter('none')">
                🙈 ซ่อนเฉลย
              </button>
            </div>
          </div>

          ${sess.reviewFilter !== 'none' ? `
            <div style="display:flex; flex-direction:column; gap:10px;">
              ${reviewItems.length === 0 ? `
                <div class="pixel-box" style="padding:16px; text-align:center; color:var(--emerald); font-weight:700;">
                  🏆 ยอดเยี่ยมมาก! คุณตอบถูกครบทุกข้อ ไม่มีข้อที่ตอบผิดเลย!
                </div>
              ` : reviewItems.map(({ q, idx, userAns, isCorrect }) => `
                <div class="pixel-box" style="padding:14px; border-color:${isCorrect ? 'var(--emerald)' : 'var(--crimson)'};">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px; font-size:0.8rem;">
                    <b style="color:${isCorrect ? 'var(--emerald)' : 'var(--crimson)'};">
                      ${isCorrect ? '✔ ตอบถูก' : '✖ ตอบผิด'} — ข้อที่ ${idx + 1} (UNIT ${String(q.unitId).padStart(2, '0')})
                    </b>
                    <span style="color:var(--text-muted);">คำตอบของคุณ: <b>${userAns !== null ? `${choiceLabels[userAns]}. ${this.escHtml(q.options[userAns] || '')}` : 'ไม่ได้เลือกคำตอบ'}</b></span>
                  </div>
                  <div style="font-weight:700; font-size:0.95rem; margin-bottom:10px;">${this.escHtml(q.q)}</div>
                  <div style="display:grid; gap:6px;">
                    ${(q.options || []).map((opt, optIdx) => {
                      let stateCls = '';
                      if (optIdx === q.ans) stateCls = 'correct';
                      else if (userAns === optIdx && userAns !== q.ans) stateCls = 'wrong';
                      return `
                        <div class="fe-option-btn ${stateCls}" style="cursor:default; padding:8px 12px; font-size:0.86rem;">
                          <b>${choiceLabels[optIdx]}.</b> ${this.escHtml(opt)}
                          ${optIdx === q.ans ? ' <b style="color:var(--emerald); margin-left:6px;">(✔ เฉลยที่ถูกต้อง)</b>' : ''}
                          ${userAns === optIdx && userAns !== q.ans ? ' <b style="color:var(--crimson); margin-left:6px;">(✖ ที่คุณเลือก)</b>' : ''}
                        </div>
                      `;
                    }).join('')}
                  </div>
                  <div style="margin-top:10px; padding:8px 12px; background:rgba(16,185,129,0.12); border-left:3px solid var(--emerald); font-size:0.84rem;">
                    💡 <b>คำอธิบายเฉลย:</b> ${this.escHtml(q.exp)}
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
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
      if (global.FirebaseService && typeof FirebaseService.fetchFinalExamLocked === 'function') {
        try {
          this.finalExamLocked = Boolean(await FirebaseService.fetchFinalExamLocked());
          try { localStorage.setItem('netquest_final_exam_locked_cache_v1', this.finalExamLocked ? '1' : '0'); } catch (e2) { /* ignore */ }
        } catch (e) { /* keep existing */ }
      }
      if (global.FirebaseService && canManageQuestions) {
        const [stuRes, skillRes, dirRes] = await Promise.allSettled([
          FirebaseService.fetchAllStudentsForTeacher(),
          FirebaseService.fetchAllSkillSubmissionsForTeacher(),
          typeof FirebaseService.fetchAccountDirectoryForTeacher === 'function'
            ? FirebaseService.fetchAccountDirectoryForTeacher()
            : Promise.resolve([])
        ]);
        this.teacherStudentsList = stuRes.status === 'fulfilled' && Array.isArray(stuRes.value) ? stuRes.value : [];
        this.teacherSkillSubmissions = skillRes.status === 'fulfilled' && Array.isArray(skillRes.value) ? skillRes.value : [];
        this.teacherAccountDirectory = dirRes.status === 'fulfilled' && Array.isArray(dirRes.value) ? dirRes.value : [];
        this.teacherStudentsLoadError = FirebaseService.lastFetchStudentsError || (stuRes.status === 'rejected' ? String(stuRes.reason || 'โหลดรายชื่อไม่สำเร็จ') : '');
      } else {
        this.teacherStudentsList = [];
        this.teacherSkillSubmissions = [];
        this.teacherAccountDirectory = [];
        this.teacherStudentsLoadError = '';
      }
      const customList = isCloud
        ? (this.cloudQuestions || [])
        : (() => {
            try { return JSON.parse(localStorage.getItem(CUSTOM_Q_KEY) || '[]'); } catch (e) { return []; }
          })();

      const fbInfo = global.FirebaseService
        ? FirebaseService.getActiveConfigInfo()
        : { mode: 'local', projectId: '', source: 'none' };

      const validTabs = ['students', 'units', 'skills', 'locks', 'questions', 'settings'];
      const activeTab = validTabs.includes(this.teacherActiveTab) ? this.teacherActiveTab : 'students';
      this.teacherActiveTab = activeTab;
      const pendingSkillCount = (this.teacherSkillSubmissions || []).filter((s) => s && s.status === 'submitted').length;

      document.getElementById('teacher-body').innerHTML = `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="teacher-top-status">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; font-size:0.84rem;">
              <span>บัญชี: <b>${this.escHtml(this.state.profile.studentId || 'ยังไม่เข้าสู่ระบบ')}</b></span>
              <span>|</span>
              <span style="color:${this.isTeacher ? 'var(--emerald)' : 'var(--cyan)'}; font-weight:700;">
                ${this.isTeacher ? '👑 ครูผู้สอน (teacher=true)' : (isCloud ? '🎓 นักเรียนทั่วไป' : '💾 โหมดเครื่องท้องถิ่น')}
              </span>
              ${this.currentUid ? `<span style="font-size:0.76rem; color:var(--text-muted);">UID: <code>${this.escHtml(this.currentUid)}</code></span>` : ''}
            </div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
              ${canManageQuestions ? `
                <button id="btn-teacher-quick-fe-lock" type="button" class="px-btn ${this.isFinalExamLocked() ? 'px-btn-crimson' : 'px-btn-emerald'} px-btn-sm" onclick="App.toggleFinalExamLockUI()">
                  ${this.isFinalExamLocked() ? '🔒 ไฟนอล: ล็อกอยู่ (กดปลดล็อก)' : '🔓 ไฟนอล: เปิดสอบอยู่ (กดล็อก)'}
                </button>
              ` : ''}
              ${isCloud && this.currentUid ? `<button class="px-btn px-btn-sm" onclick="App.refreshTeacherClaimUI()">🔄 รีเฟรชสิทธิ์ครู</button>` : ''}
            </div>
          </div>

          <div class="teacher-tabs-bar" role="tablist">
            <button id="teacher-tab-btn-students" type="button" class="teacher-tab-btn ${activeTab === 'students' ? 'active' : ''}" onclick="App.switchTeacherTab('students')">
              👥 นักเรียน &amp; ตัดเกรด
            </button>
            <button id="teacher-tab-btn-units" type="button" class="teacher-tab-btn ${activeTab === 'units' ? 'active' : ''}" onclick="App.switchTeacherTab('units')">
              📊 คะแนนรายหน่วย
            </button>
            <button id="teacher-tab-btn-skills" type="button" class="teacher-tab-btn ${activeTab === 'skills' ? 'active' : ''}" onclick="App.switchTeacherTab('skills')">
              📋 ตรวจใบงาน <span id="teacher-tab-badge-skills" class="teacher-tab-badge ${pendingSkillCount > 0 ? '' : 'hidden'}">${pendingSkillCount}</span>
            </button>
            <button id="teacher-tab-btn-locks" type="button" class="teacher-tab-btn ${activeTab === 'locks' ? 'active' : ''}" onclick="App.switchTeacherTab('locks')">
              🔒 ล็อกบทเรียน &amp; ไฟนอล
            </button>
            <button id="teacher-tab-btn-questions" type="button" class="teacher-tab-btn ${activeTab === 'questions' ? 'active' : ''}" onclick="App.switchTeacherTab('questions')">
              ➕ เพิ่มข้อสอบ ${customList.length > 0 ? `<span class="teacher-tab-badge">${customList.length}</span>` : ''}
            </button>
            <button id="teacher-tab-btn-settings" type="button" class="teacher-tab-btn ${activeTab === 'settings' ? 'active' : ''}" onclick="App.switchTeacherTab('settings')">
              ⚙️ ตั้งค่า &amp; ส่งออก
            </button>
          </div>

          <!-- TAB 1: STUDENTS & GRADING -->
          <div id="teacher-panel-students" class="teacher-tab-panel ${activeTab === 'students' ? '' : 'hidden'}">
            <div class="pixel-box pixel-box-gold" style="padding:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                <h4 style="color:var(--amber); margin:0;">👥 จัดการนักเรียน, ตัดเกรด 100 คะแนน, จิตพิสัย 20 คะแนน และล้างสถิติ</h4>
                ${canManageQuestions ? `
                  <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                    <button class="px-btn px-btn-amber px-btn-sm" onclick="App.resetAllStudentsUI('exp')" title="รีเซ็ต EXP นักศึกษาทั้งหมด (ตามห้อง/รายการที่กรอง ไม่รวมบัญชีครู)">🔄 รีเซ็ต EXP ทั้งหมด</button>
                    <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.resetAllStudentsUI('coins')" title="รีเซ็ตเหรียญ BitCoins นักศึกษาทั้งหมด (ตามห้อง/รายการที่กรอง ไม่รวมบัญชีครู)">🪙 รีเซ็ตเหรียญทั้งหมด</button>
                    <button id="btn-reset-all-full" class="px-btn px-btn-crimson px-btn-sm" onclick="App.resetAllStudentsUI('full')" title="ล้างสถิติทุกอย่างของนักศึกษาทั้งห้อง/ตามที่กรอง (XP, เลเวล, เหรียญ, อุปกรณ์, ด่าน 1-10, ไฟนอล, จิตพิสัย, เหรียญตรา, Arcade และใบงานแบบฝึกทักษะ — ไม่รวมบัญชีครู)">🧹 ล้างสถิติทุกอย่าง (ทุกห้อง)</button>
                    <button class="px-btn px-btn-sm" onclick="App.reloadTeacherStudentsUI()">🔄 โหลดรายชื่อใหม่</button>
                  </div>
                ` : ''}
              </div>
              ${!canManageQuestions ? `
                <div class="teacher-lock-box">
                  🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะดูรายชื่อ ตัดเกรด มอบเหรียญตรา และล้างสถิตินักเรียนได้
                </div>
              ` : `
                <p style="font-size:0.82rem; color:var(--text-muted); margin-bottom:8px;">
                  ระบบคำนวณคะแนนรวม 100 คะแนน (ภาควิชาการ 80 + คะแนนจิตพิสัย 20) พร้อมตัดเกรดอัตโนมัติ 8 ระดับ • กรอกคะแนนจิตพิสัย (0–20) รายคนหรือกดให้ทั้งห้อง • กด <b>🖨️ ใบเกรด</b> เพื่อพิมพ์รายคน หรือพิมพ์ใบสรุปคะแนนตัดเกรดทั้งห้องเป็น PDF ได้ทันที
                </p>
                <div style="display:grid; grid-template-columns:1fr 140px; gap:8px; margin-bottom:10px;">
                  <input id="teacher-student-search" class="px-input" value="${this.escHtml(this.teacherStudentFilter || '')}" placeholder="🔍 ค้นหาด้วย รหัสนักศึกษา, ชื่อ หรือ ห้อง..." oninput="App.filterTeacherStudents(this.value)" />
                  <select id="teacher-student-room" class="px-select" onchange="App.filterTeacherStudentsRoom(this.value)">
                    <option value="all" ${this.teacherStudentRoomFilter === 'all' ? 'selected' : ''}>ทุกห้อง</option>
                    ${[...new Set((this.teacherStudentsList || []).map((s) => s.classRoom).filter(Boolean))].sort().map((rm) => `<option value="${this.escHtml(rm)}" ${this.teacherStudentRoomFilter === rm ? 'selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                  </select>
                </div>
                <div class="teacher-grade-summary-bar" style="margin-bottom:10px;">
                  <div id="teacher-grade-controls-wrap"></div>
                  <div id="teacher-grade-live-stats"></div>
                </div>
                <div id="teacher-admin-cmd-box" class="hidden" style="margin-bottom:10px;"></div>
                <div class="pixel-box" style="padding:10px 12px; margin-bottom:10px; background:rgba(15,23,42,0.55); border-color:rgba(250,204,21,0.45);">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="font-size:0.8rem;">
                      <b style="color:var(--amber);">🔓 ปลดล็อกรหัสนักศึกษาที่ค้างในระบบ</b>
                      <span style="color:var(--text-muted);"> — สำหรับกรณีนักศึกษาลืมรหัส สมัครใหม่แล้วขึ้นว่า "มีในระบบแล้ว" แต่ไม่มีชื่อในตารางด้านล่าง</span>
                    </div>
                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                      <input id="teacher-unlock-sid" class="px-input" style="width:190px; padding:5px 8px; font-size:0.8rem;" placeholder="กรอกรหัสนักศึกษา เช่น 6720901005" onkeydown="if(event.key==='Enter') App.unlockOrphanStudentIdUI()" />
                      <button type="button" class="px-btn px-btn-amber px-btn-sm" onclick="App.unlockOrphanStudentIdUI()">🔓 ปลดล็อกให้สมัครใหม่</button>
                    </div>
                  </div>
                  <div id="teacher-orphan-directory-wrap" style="margin-top:6px;"></div>
                </div>
                <div id="teacher-students-table-wrap" style="max-height:55vh; overflow:auto;"></div>
              `}
            </div>
          </div>

          <!-- TAB 2: PER-UNIT SCORE BREAKDOWN -->
          <div id="teacher-panel-units" class="teacher-tab-panel ${activeTab === 'units' ? '' : 'hidden'}">
            <div class="pixel-box pixel-box-cyan" style="padding:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                <h4 style="color:var(--cyan); margin:0;">📊 คะแนนนักศึกษาแยกรายหน่วย (Unit 01 – Unit 10)</h4>
                ${canManageQuestions ? `
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button class="px-btn px-btn-sm" onclick="App.reloadTeacherStudentsUI()">🔄 โหลดใหม่</button>
                    <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportTeacherUnitScoresCSV()">📥 ส่งออกคะแนนรายหน่วย (.CSV)</button>
                  </div>
                ` : ''}
              </div>
              ${!canManageQuestions ? `
                <div class="teacher-lock-box">
                  🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะดูคะแนนนักศึกษาแยกรายหน่วยได้
                </div>
              ` : `
                <div style="display:grid; grid-template-columns:1fr 140px 230px; gap:8px; margin-bottom:10px;">
                  <input id="teacher-unit-search" class="px-input" value="${this.escHtml(this.teacherUnitScoreSearch || '')}" placeholder="🔍 ค้นหา รหัสนักศึกษา / ชื่อ / ห้อง..." oninput="App.filterTeacherUnitScores()" />
                  <select id="teacher-unit-room" class="px-select" onchange="App.filterTeacherUnitScores()">
                    <option value="all" ${this.teacherUnitScoreRoom === 'all' ? 'selected' : ''}>ทุกห้อง</option>
                    ${[...new Set((this.teacherStudentsList || []).map((s) => s.classRoom).filter(Boolean))].sort().map((rm) => `<option value="${this.escHtml(rm)}" ${this.teacherUnitScoreRoom === rm ? 'selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                  </select>
                  <select id="teacher-unit-select" class="px-select" onchange="App.filterTeacherUnitScores()">
                    <option value="all" ${this.teacherUnitScoreUnit === 'all' ? 'selected' : ''}>ภาพรวมทุกหน่วย (U01–U10)</option>
                    ${GameData.UNITS.map((u) => `<option value="${u.id}" ${String(this.teacherUnitScoreUnit) === String(u.id) ? 'selected' : ''}>บทที่ ${u.id}: ${this.escHtml(u.title)}</option>`).join('')}
                  </select>
                </div>
                <div id="teacher-unit-summary" class="unit-summary-strip" style="margin-bottom:10px;"></div>
                <div id="teacher-unit-scores-wrap" style="max-height:55vh; overflow:auto;"></div>
              `}
            </div>
          </div>

          <!-- TAB 3: SKILL WORKSHEETS -->
          <div id="teacher-panel-skills" class="teacher-tab-panel ${activeTab === 'skills' ? '' : 'hidden'}">
            <div class="pixel-box pixel-box-cyan" style="padding:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                <h4 style="color:var(--emerald); margin:0;">📋 ตรวจแบบฝึกทักษะนักศึกษา (Cloud + Auto-Check + PDF/CSV)</h4>
                ${canManageQuestions ? `
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button class="px-btn px-btn-sm" onclick="App.reloadTeacherSkillsUI()">🔄 โหลดใบงาน</button>
                    <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportSkillScoresCSV()">📥 ส่งออกคะแนนแบบฝึก (.CSV)</button>
                  </div>
                ` : ''}
              </div>
              ${!canManageQuestions ? `
                <div class="teacher-lock-box">
                  🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะตรวจและให้คะแนนแบบฝึกทักษะนักศึกษาได้
                </div>
              ` : `
                <div style="display:grid; grid-template-columns:1fr 125px 125px 125px; gap:8px; margin-bottom:10px;">
                  <input id="teacher-skill-search" class="px-input" value="${this.escHtml(this.teacherSkillSearch || '')}" placeholder="🔍 ค้นหา รหัส / ชื่อ / ห้อง..." oninput="App.filterTeacherSkills()" />
                  <select id="teacher-skill-room" class="px-select" onchange="App.filterTeacherSkills()">
                    <option value="all" ${this.teacherSkillFilterRoom === 'all' ? 'selected' : ''}>ทุกห้อง</option>
                    ${[...new Set([
                      ...(this.teacherSkillSubmissions || []).map((s) => s.classRoom),
                      ...(this.teacherStudentsList || []).map((s) => s.classRoom)
                    ].filter(Boolean))].sort().map((rm) => `<option value="${this.escHtml(rm)}" ${this.teacherSkillFilterRoom === rm ? 'selected' : ''}>${this.escHtml(rm)}</option>`).join('')}
                  </select>
                  <select id="teacher-skill-unit" class="px-select" onchange="App.filterTeacherSkills()">
                    <option value="all" ${this.teacherSkillFilterUnit === 'all' ? 'selected' : ''}>ทุกบทเรียน</option>
                    ${GameData.UNITS.map((u) => `<option value="${u.id}" ${String(this.teacherSkillFilterUnit) === String(u.id) ? 'selected' : ''}>บทที่ ${u.id}</option>`).join('')}
                  </select>
                  <select id="teacher-skill-status" class="px-select" onchange="App.filterTeacherSkills()">
                    <option value="all" ${this.teacherSkillFilterStatus === 'all' ? 'selected' : ''}>ทุกสถานะ</option>
                    <option value="submitted" ${this.teacherSkillFilterStatus === 'submitted' ? 'selected' : ''}>รอครูตรวจ</option>
                    <option value="graded" ${this.teacherSkillFilterStatus === 'graded' ? 'selected' : ''}>ตรวจแล้ว</option>
                  </select>
                </div>
                <div id="teacher-skills-table-wrap" style="max-height:48vh; overflow:auto;"></div>
                <div id="teacher-skill-grader" class="hidden" style="margin-top:12px;"></div>
              `}
            </div>
          </div>

          <!-- TAB 3: UNIT & FINAL EXAM LOCKS -->
          <div id="teacher-panel-locks" class="teacher-tab-panel ${activeTab === 'locks' ? '' : 'hidden'}">
            <div class="pixel-box pixel-box-cyan" style="padding:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                <h4 style="color:var(--cyan); margin:0;">🔒 ล็อก / ปลดล็อกข้อสอบปลายภาค &amp; หน่วยการเรียนรู้ (Unit 01 – Unit 10)</h4>
                ${canManageQuestions ? `
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.setAllUnitsLockUI(false)">🔓 ปลดล็อก 10 หน่วยทั้งหมด</button>
                    <button class="px-btn px-btn-crimson px-btn-sm" onclick="App.setAllUnitsLockUI(true)">🔒 ล็อก 10 หน่วยทั้งหมด</button>
                  </div>
                ` : ''}
              </div>
              ${!canManageQuestions ? `
                <div class="teacher-lock-box">
                  🔒 <b>ล็อกสิทธิ์สำหรับครูผู้สอนเท่านั้น</b> — เฉพาะบัญชีครูที่มี Custom Claim <code>teacher: true</code> จึงจะล็อกหรือปลดล็อกบทเรียนและข้อสอบปลายภาคได้
                </div>
              ` : `
                <p style="font-size:0.82rem; color:var(--text-muted); margin-bottom:10px;">
                  กดปุ่มเพื่อเปิด/ปิดการเข้าถึงข้อสอบปลายภาค 50 ข้อ และแต่ละหน่วยการเรียนรู้สำหรับนักศึกษาแบบ Real-time (ครูผู้สอนยังคงเข้าดูได้ตามปกติ)
                </p>
                <div id="teacher-unit-locks-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:8px;"></div>
              `}
            </div>
          </div>

          <!-- TAB 4: CUSTOM QUESTIONS -->
          <div id="teacher-panel-questions" class="teacher-tab-panel ${activeTab === 'questions' ? '' : 'hidden'}">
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
                    ${GameData.UNITS.map((u) => `<option value="${u.id}">${u.code}: ${u.title}</option>`).join('')}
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
                  <button class="px-btn px-btn-emerald" onclick="App.saveTeacherQuestion()">💾 บันทึกข้อสอบลงหน่วยที่เลือก</button>
                </div>
              `}
              ${customList.length > 0 ? `
                <div style="margin-top:12px; border-top:2px dashed #334155; padding-top:10px;">
                  <div style="font-size:0.85rem; color:var(--cyan); font-weight:700; margin-bottom:6px;">📋 รายการข้อสอบพิเศษปัจจุบัน:</div>
                  <div style="display:flex; flex-direction:column; gap:6px; max-height:240px; overflow-y:auto;">
                    ${customList.map((item, idx) => `
                      <div class="custom-q-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#0b1224; border:1px solid #334155; padding:6px 8px; font-size:0.82rem;">
                        <span><b>[U${item.unitId}]</b> ${this.escHtml(item.q)}</span>
                        ${canManageQuestions ? `<button class="px-btn px-btn-crimson px-btn-sm" onclick="App.deleteTeacherQuestion('${this.escHtml(item.id || '')}', ${idx})">🗑️</button>` : ''}
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- TAB 5: SETTINGS & EXPORTS -->
          <div id="teacher-panel-settings" class="teacher-tab-panel ${activeTab === 'settings' ? '' : 'hidden'}">
            <div style="display:flex; flex-direction:column; gap:14px;">
              <div class="pixel-box" style="padding:14px;">
                <h4 style="color:var(--cyan); margin-bottom:8px;">⚙️ จัดการห้องเรียน รายงานผลคะแนน &amp; ตัดเกรด</h4>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                  ${canManageQuestions ? `
                    <button class="px-btn px-btn-amber px-btn-sm" onclick="App.printTeacherGradeReport()">🖨️ พิมพ์ใบสรุปคะแนน &amp; ตัดเกรดทั้งห้อง (PDF)</button>
                    <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportTeacherGradesCSV()">📥 ส่งออกคะแนนรวม &amp; เกรด (.CSV)</button>
                  ` : ''}
                  <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.exportCSV()">📥 ส่งออกตารางอันดับ XP (.CSV)</button>
                  <button class="px-btn px-btn-sm" onclick="App.switchNewStudent()">👤 ออกจากระบบ / สลับนักศึกษาคนถัดไป</button>
                </div>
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
                  <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.saveFirebaseConfigUI()">💾 บันทึกและเชื่อมต่อ Firebase</button>
                  <button class="px-btn px-btn-sm" onclick="App.resetFirebaseConfigUI()">🔄 รีเซ็ต Config ในเบราว์เซอร์</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
      if (canManageQuestions) {
        this.renderTeacherSkillsTable();
        this.renderTeacherUnitLocks();
        this.renderTeacherGradeControls();
        this.renderTeacherStudentsTable();
        this.renderTeacherUnitScoresTable();
      }
      this.updateFinalExamLockUI();
      document.getElementById('modal-teacher').classList.remove('hidden');
    },

    switchTeacherTab(tabId) {
      const validTabs = ['students', 'units', 'skills', 'locks', 'questions', 'settings'];
      const target = validTabs.includes(tabId) ? tabId : 'students';
      soundFX.playSelect();
      this.teacherActiveTab = target;
      validTabs.forEach((t) => {
        const btn = document.getElementById(`teacher-tab-btn-${t}`);
        const panel = document.getElementById(`teacher-panel-${t}`);
        if (btn) btn.classList.toggle('active', t === target);
        if (panel) panel.classList.toggle('hidden', t !== target);
      });
    },

    filterTeacherUnitScores() {
      this.teacherUnitScoreSearch = document.getElementById('teacher-unit-search')?.value || '';
      this.teacherUnitScoreRoom = document.getElementById('teacher-unit-room')?.value || 'all';
      this.teacherUnitScoreUnit = document.getElementById('teacher-unit-select')?.value || 'all';
      this.renderTeacherUnitScoresTable();
    },

    selectTeacherUnitScoreView(unitVal) {
      soundFX.playSelect();
      this.teacherUnitScoreUnit = String(unitVal || 'all');
      const sel = document.getElementById('teacher-unit-select');
      if (sel) sel.value = this.teacherUnitScoreUnit;
      this.renderTeacherUnitScoresTable();
    },

    getFilteredUnitScoreStudents() {
      const q = (this.teacherUnitScoreSearch || '').trim().toLowerCase();
      const rFilter = this.teacherUnitScoreRoom || 'all';
      return (this.teacherStudentsList || [])
        .filter((s) => {
          if (this.isTeacherRow(s)) return false;
          if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
          if (!q) return true;
          return String(s.studentId || '').toLowerCase().includes(q)
            || String(s.name || '').toLowerCase().includes(q)
            || String(s.classRoom || '').toLowerCase().includes(q);
        })
        .sort((a, b) => {
          const rmCmp = String(a.classRoom || '').localeCompare(String(b.classRoom || ''), 'th', { numeric: true });
          if (rmCmp !== 0) return rmCmp;
          return String(a.studentId || '').localeCompare(String(b.studentId || ''), 'en', { numeric: true });
        });
    },

    getStudentUnitBreakdown(student, unitId) {
      const uNum = Number(unitId);
      const stState = (student && student.state && typeof student.state === 'object') ? student.state : null;
      const upMap = (stState && stState.unitProgress && typeof stState.unitProgress === 'object')
        ? stState.unitProgress
        : ((student && student.unitProgress && typeof student.unitProgress === 'object') ? student.unitProgress : {});
      const up = upMap[uNum] || upMap[String(uNum)] || {};

      const labCleared = Boolean(up.labCleared);
      const bossCleared = Boolean(up.bossCleared);
      const bossScore = Math.max(0, Math.min(100, Math.round(Number(up.bestScore) || 0)));
      const stars = Math.max(0, Math.min(3, Math.round(Number(up.stars) || 0)));

      const uid = String((student && student.uid) || '').trim();
      const sidLower = String((student && (student.studentId || (stState && stState.profile && stState.profile.studentId))) || '').trim().toLowerCase();
      const subs = Array.isArray(this.teacherSkillSubmissions) ? this.teacherSkillSubmissions : [];
      let sub = null;
      if (uid) {
        sub = subs.find((s) => s && Number(s.unitId) === uNum && String(s.uid || '') === uid) || null;
      }
      if (!sub && sidLower) {
        sub = subs.find((s) => s && Number(s.unitId) === uNum && String(s.studentId || '').trim().toLowerCase() === sidLower) || null;
      }

      const skillMax = 10;
      let skillStatus = 'none';
      let skillScore = 0;
      if (sub && sub.status === 'graded' && typeof sub.teacherScore === 'number' && sub.teacherScore >= 0) {
        skillStatus = 'graded';
        skillScore = Math.max(0, Math.min(10, Math.round(Number(sub.teacherScore) || 0)));
      } else if (sub && sub.status === 'submitted') {
        skillStatus = 'submitted';
        skillScore = Math.max(0, Math.min(10, Math.round((Number(sub.autoScore) || 0) / 10)));
      }

      const includePending = !this.teacherGradeCfg || this.teacherGradeCfg.includePendingAuto !== false;
      const skillCounted = skillStatus === 'graded' || (skillStatus === 'submitted' && includePending) ? skillScore : 0;
      const labPts = labCleared ? 10 : 0;
      const bossPts = Math.round(bossScore * 10) / 100;
      const unitScore30 = Math.round((labPts + bossPts + skillCounted) * 100) / 100;
      const unitPct = Math.round((unitScore30 / 30) * 100);

      let cellState = 'empty';
      if (labCleared && bossCleared) {
        cellState = 'done';
      } else if (labCleared || bossCleared || bossScore > 0 || skillStatus !== 'none') {
        cellState = 'partial';
      }

      return {
        unitId: uNum,
        labCleared,
        bossCleared,
        bossScore,
        stars,
        skillScore,
        skillMax,
        skillStatus,
        unitScore30,
        unitPct,
        cellState
      };
    },

    renderTeacherUnitScoresTable() {
      const summaryEl = document.getElementById('teacher-unit-summary');
      const wrap = document.getElementById('teacher-unit-scores-wrap');
      if (!wrap) return;

      const students = this.getFilteredUnitScoreStudents();
      const unitFilter = String(this.teacherUnitScoreUnit || 'all');

      if (students.length === 0) {
        if (summaryEl) {
          summaryEl.innerHTML = `<div class="unit-summary-card"><div style="font-size:0.78rem; color:var(--text-muted);">จำนวนนักศึกษา</div><b style="font-size:1.1rem;">0 คน</b></div>`;
        }
        wrap.innerHTML = `<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:0.85rem;">ไม่พบรายชื่อนักศึกษาตามเงื่อนไขที่เลือก (ระบบข้ามบัญชีครูอัตโนมัติ)</div>`;
        return;
      }

      if (unitFilter === 'all') {
        let allClearedStudents = 0;
        let totalLabsCleared = 0;
        let totalBossScoreSum = 0;
        const unitCount = GameData.UNITS.length || 10;

        const matrixRows = students.map((s) => {
          const unitData = GameData.UNITS.map((u) => this.getStudentUnitBreakdown(s, u.id));
          const bossClearedCount = unitData.filter((d) => d.bossCleared).length;
          const labClearedCount = unitData.filter((d) => d.labCleared).length;
          if (bossClearedCount >= unitCount && labClearedCount >= unitCount) allClearedStudents += 1;
          totalLabsCleared += labClearedCount;
          totalBossScoreSum += unitData.reduce((acc, d) => acc + d.bossScore, 0);
          return { student: s, unitData, bossClearedCount };
        });

        const avgLabs = (totalLabsCleared / students.length).toFixed(1);
        const avgBossPct = (totalBossScoreSum / (students.length * unitCount)).toFixed(1);

        if (summaryEl) {
          summaryEl.innerHTML = `
            <div class="unit-summary-card">
              <div style="font-size:0.75rem; color:var(--text-muted);">👥 จำนวนนักศึกษา</div>
              <b style="font-size:1.05rem; color:var(--cyan);">${students.length} คน</b>
            </div>
            <div class="unit-summary-card">
              <div style="font-size:0.75rem; color:var(--text-muted);">🏆 ผ่านครบทุกหน่วย (Lab+Boss)</div>
              <b style="font-size:1.05rem; color:var(--emerald);">${allClearedStudents} คน</b>
            </div>
            <div class="unit-summary-card">
              <div style="font-size:0.75rem; color:var(--text-muted);">🔬 เฉลี่ยผ่านห้อง Lab</div>
              <b style="font-size:1.05rem; color:var(--amber);">${avgLabs} / ${unitCount} หน่วย</b>
            </div>
            <div class="unit-summary-card">
              <div style="font-size:0.75rem; color:var(--text-muted);">⚔️ เฉลี่ยคะแนนดวลบอส</div>
              <b style="font-size:1.05rem; color:var(--violet);">${avgBossPct}%</b>
            </div>
          `;
        }

        wrap.innerHTML = `
          <table class="pixel-table unit-matrix-table" style="font-size:0.76rem;">
            <thead>
              <tr>
                <th>รหัส / ชื่อ-สกุล / ห้อง</th>
                ${GameData.UNITS.map((u) => `
                  <th style="cursor:pointer;" title="คลิกเพื่อดูรายละเอียดบทที่ ${u.id}: ${this.escHtml(u.title)}" onclick="App.selectTeacherUnitScoreView(${u.id})">
                    U${u.id} 🔎
                  </th>
                `).join('')}
                <th>ผ่าน (ด่าน)</th>
              </tr>
            </thead>
            <tbody>
              ${matrixRows.map(({ student, unitData, bossClearedCount }) => `
                <tr>
                  <td style="text-align:left; min-width:170px;">
                    <div><code>${this.escHtml(student.studentId)}</code> <span style="font-size:0.72rem; color:var(--text-muted);">(${this.escHtml(student.classRoom)})</span></div>
                    <div style="font-weight:700;">${this.escHtml(student.name)}</div>
                  </td>
                  ${unitData.map((d) => {
                    const skillMini = d.skillStatus === 'graded'
                      ? ` | 📝${d.skillScore}`
                      : (d.skillStatus === 'submitted' ? ` | 📝${d.skillScore}*` : '');
                    const tip = `U${d.unitId} — Lab: ${d.labCleared ? 'ผ่าน' : 'ยังไม่ผ่าน'} | Boss: ${d.bossScore}% (${d.stars}★) | ใบงาน: ${d.skillStatus === 'graded' ? `${d.skillScore}/10` : (d.skillStatus === 'submitted' ? `รอตรวจ (Auto ${d.skillScore}/10)` : 'ยังไม่ส่ง')} • คลิกเพื่อดูรายละเอียดหน่วยนี้`;
                    return `
                      <td>
                        <button type="button" class="unit-cell-pill unit-cell-${d.cellState}" title="${this.escHtml(tip)}" onclick="App.selectTeacherUnitScoreView(${d.unitId})">
                          <div>${d.labCleared ? '✓' : '–'} ${d.bossScore}%</div>
                          ${skillMini ? `<div style="font-size:0.68rem; opacity:0.9;">${skillMini.slice(3)}</div>` : ''}
                        </button>
                      </td>
                    `;
                  }).join('')}
                  <td style="font-weight:700; white-space:nowrap;">${bossClearedCount}/${unitCount}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div style="font-size:0.74rem; color:var(--text-muted); margin-top:6px;">
            💡 คำอธิบายตาราง: ช่องแต่ละหน่วยแสดง <b>Lab (✓/–) + คะแนน Boss (%)</b> และคะแนนใบงานด้านล่าง (<code>*</code> = รอครูตรวจ) • คลิกที่หัวตาราง <b>U1–U10</b> หรือช่องคะแนนเพื่อดูรายละเอียดเจาะจงหน่วยนั้นได้ทันที
          </div>
        `;
        return;
      }

      // Single-unit detail view ('1'..'10')
      const uId = Number(unitFilter);
      const unitObj = GameData.UNITS.find((u) => Number(u.id) === uId) || { id: uId, code: `UNIT ${String(uId).padStart(2, '0')}`, title: '' };
      const detailRows = students.map((s) => ({ student: s, d: this.getStudentUnitBreakdown(s, uId) }));

      const labPassed = detailRows.filter((r) => r.d.labCleared).length;
      const bossPassed = detailRows.filter((r) => r.d.bossCleared).length;
      const skillSubmitted = detailRows.filter((r) => r.d.skillStatus !== 'none').length;
      const avgBoss = (detailRows.reduce((acc, r) => acc + r.d.bossScore, 0) / detailRows.length).toFixed(1);
      const avgSkill = (detailRows.reduce((acc, r) => acc + (r.d.skillStatus !== 'none' ? r.d.skillScore : 0), 0) / detailRows.length).toFixed(1);

      if (summaryEl) {
        summaryEl.innerHTML = `
          <div class="unit-summary-card">
            <div style="font-size:0.75rem; color:var(--text-muted);">🔬 ผ่านห้อง Lab</div>
            <b style="font-size:1.02rem; color:var(--emerald);">${labPassed} / ${detailRows.length} คน</b>
          </div>
          <div class="unit-summary-card">
            <div style="font-size:0.75rem; color:var(--text-muted);">⚔️ ปราบ Boss แล้ว</div>
            <b style="font-size:1.02rem; color:var(--cyan);">${bossPassed} / ${detailRows.length} คน</b>
          </div>
          <div class="unit-summary-card">
            <div style="font-size:0.75rem; color:var(--text-muted);">📝 ส่งใบงานแบบฝึกทักษะ</div>
            <b style="font-size:1.02rem; color:var(--amber);">${skillSubmitted} / ${detailRows.length} คน</b>
          </div>
          <div class="unit-summary-card">
            <div style="font-size:0.75rem; color:var(--text-muted);">📈 เฉลี่ย Boss / แบบฝึก</div>
            <b style="font-size:1.02rem; color:var(--violet);">Boss ${avgBoss}% | ใบงาน ${avgSkill}/10</b>
          </div>
          <div style="display:flex; align-items:center;">
            <button type="button" class="px-btn px-btn-sm" onclick="App.selectTeacherUnitScoreView('all')">⬅️ กลับภาพรวม 10 หน่วย</button>
          </div>
        `;
      }

      wrap.innerHTML = `
        <div style="font-size:0.84rem; font-weight:700; color:var(--amber); margin-bottom:6px;">
          📌 รายละเอียดคะแนน ${this.escHtml(unitObj.code)}: ${this.escHtml(unitObj.title)}
        </div>
        <table class="pixel-table unit-matrix-table" style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>รหัส</th>
              <th>ชื่อ-สกุล</th>
              <th>ห้อง</th>
              <th>🔬 แล็บ</th>
              <th>⚔️ บอส (%)</th>
              <th>⭐ ดาว</th>
              <th>📝 แบบฝึกทักษะ</th>
              <th>📊 สรุปหน่วยนี้</th>
            </tr>
          </thead>
          <tbody>
            ${detailRows.map(({ student, d }) => {
              const skillText = d.skillStatus === 'graded'
                ? `<b style="color:var(--emerald);">${d.skillScore}/${d.skillMax}</b> <span style="font-size:0.72rem;">(ตรวจแล้ว)</span>`
                : (d.skillStatus === 'submitted'
                  ? `<b style="color:var(--amber);">${d.skillScore}/${d.skillMax}</b> <span style="font-size:0.72rem;">(รอตรวจ Auto)</span>`
                  : `<span style="color:var(--text-muted);">ยังไม่ส่ง (0/10)</span>`);
              return `
                <tr>
                  <td><code>${this.escHtml(student.studentId)}</code></td>
                  <td style="text-align:left; font-weight:700;">${this.escHtml(student.name)}</td>
                  <td>${this.escHtml(student.classRoom)}</td>
                  <td>${d.labCleared ? '<span style="color:var(--emerald); font-weight:700;">✔ ผ่าน (10)</span>' : '<span style="color:var(--text-muted);">– ยังไม่ผ่าน (0)</span>'}</td>
                  <td><b>${d.bossScore}%</b> ${d.bossCleared ? '<span style="color:var(--emerald);">✔</span>' : ''}</td>
                  <td style="color:var(--amber);">${'★'.repeat(d.stars)}${'☆'.repeat(3 - d.stars)}</td>
                  <td>${skillText}</td>
                  <td>
                    <span class="unit-cell-pill unit-cell-${d.cellState}">
                      ${this.formatScoreNum(d.unitScore30)}/30 (${d.unitPct}%)
                    </span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    exportTeacherUnitScoresCSV() {
      const students = this.getFilteredUnitScoreStudents();
      const rFilter = this.teacherUnitScoreRoom || 'all';
      const roomLabel = rFilter !== 'all' ? rFilter : 'ทุกห้อง';
      const unitFilter = String(this.teacherUnitScoreUnit || 'all');

      if (students.length === 0) {
        alert(`ไม่พบข้อมูลนักศึกษาสำหรับส่งออกคะแนนรายหน่วย (${roomLabel})`);
        return;
      }

      let header = [];
      let rows = [];
      let scopeTag = 'AllUnits';

      if (unitFilter === 'all') {
        header = ['No', 'StudentID', 'Name', 'ClassRoom'];
        GameData.UNITS.forEach((u) => {
          header.push(`U${u.id}_Lab`, `U${u.id}_BossPct`, `U${u.id}_Skill10`);
        });
        header.push('UnitsBossCleared');

        rows = students.map((s, idx) => {
          const cols = [
            idx + 1,
            `"${String(s.studentId || '').replace(/"/g, '""')}"`,
            `"${String(s.name || '').replace(/"/g, '""')}"`,
            `"${String(s.classRoom || '').replace(/"/g, '""')}"`
          ];
          let cleared = 0;
          GameData.UNITS.forEach((u) => {
            const d = this.getStudentUnitBreakdown(s, u.id);
            if (d.bossCleared) cleared += 1;
            cols.push(d.labCleared ? 10 : 0, d.bossScore, d.skillStatus === 'none' ? 0 : d.skillScore);
          });
          cols.push(`${cleared}/${GameData.UNITS.length}`);
          return cols.join(',');
        });
      } else {
        const uId = Number(unitFilter);
        scopeTag = `Unit${uId}`;
        header = ['No', 'StudentID', 'Name', 'ClassRoom', 'Unit', 'LabCleared', 'BossCleared', 'BossScorePct', 'Stars', 'SkillScore10', 'SkillStatus', 'UnitTotal30', 'UnitPct'];
        rows = students.map((s, idx) => {
          const d = this.getStudentUnitBreakdown(s, uId);
          return [
            idx + 1,
            `"${String(s.studentId || '').replace(/"/g, '""')}"`,
            `"${String(s.name || '').replace(/"/g, '""')}"`,
            `"${String(s.classRoom || '').replace(/"/g, '""')}"`,
            `UNIT ${uId}`,
            d.labCleared ? 'PASS' : 'PENDING',
            d.bossCleared ? 'PASS' : 'PENDING',
            d.bossScore,
            d.stars,
            d.skillStatus === 'none' ? 0 : d.skillScore,
            d.skillStatus,
            this.formatScoreNum(d.unitScore30),
            `${d.unitPct}%`
          ].join(',');
        });
      }

      const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeRoom = roomLabel.replace(/[\\/:*?"<>|\s]+/g, '-');
      a.download = `NetQuest_UnitScores_${scopeTag}_${safeRoom}_${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      soundFX.playCoin();
      this.toast(`📥 ส่งออกคะแนนรายหน่วย (${scopeTag} • ${roomLabel}: ${students.length} คน) เรียบร้อย!`);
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
        this.renderTeacherStudentsTable();
        this.renderTeacherUnitScoresTable();
        this.toast('🔄 โหลดใบงานแบบฝึกทักษะล่าสุดแล้ว');
      }
    },

    renderTeacherSkillsTable() {
      const pendingBadge = document.getElementById('teacher-tab-badge-skills');
      if (pendingBadge) {
        const pendingCount = (this.teacherSkillSubmissions || []).filter((s) => s && s.status === 'submitted').length;
        pendingBadge.textContent = String(pendingCount);
        pendingBadge.classList.toggle('hidden', pendingCount <= 0);
      }
      const wrap = document.getElementById('teacher-skills-table-wrap');
      if (!wrap) return;
      const filtered = this.getFilteredTeacherSkills();

      if (filtered.length === 0) {
        wrap.innerHTML = `<div style="padding:12px; text-align:center; color:var(--text-muted); font-size:0.84rem;">ยังไม่มีใบงานแบบฝึกทักษะที่ส่งเข้ามาตามเงื่อนไขนี้</div>`;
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
              return `
                <tr>
                  <td><code>${this.escHtml(s.studentId)}</code></td>
                  <td>${this.escHtml(s.name)}</td>
                  <td>${this.escHtml(s.classRoom)}</td>
                  <td><b>U${s.unitId}</b></td>
                  <td><span style="color:var(--cyan);">${auto10}/10 (${s.autoScore || 0}%)</span></td>
                  <td><b>${graded ? `${s.teacherScore}/10` : '-'}</b></td>
                  <td>${graded ? '<span style="color:#4ade80;">✔ ตรวจแล้ว</span>' : '<span style="color:#facc15;">⏳ รอตรวจ</span>'}</td>
                  <td><button class="px-btn px-btn-cyan px-btn-sm" onclick="App.openTeacherSkillGrader('${this.escHtml(s.id)}')">📝 ตรวจงาน</button></td>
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
      const esc = (v) => String(v || '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="pixel-box pixel-box-gold" style="padding:14px; background:#070d1d;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
              <b style="color:var(--amber);">📝 ตรวจใบงานบทที่ ${sub.unitId}: ${esc(sub.name)} (${esc(sub.studentId)} / ${esc(sub.classRoom)})</b>
              <div style="font-size:0.78rem; color:var(--text-muted);">ส่งเมื่อ: ${esc(sub.submittedAt)} | 🤖 Auto-Check ตรงคำสำคัญ ${evalRes.writtenMatched}/${evalRes.writtenTotal} ช่อง → แนะนำ <b>${evalRes.suggestedScore10}/10</b></div>
            </div>
            <div style="display:flex; gap:6px;">
              <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.printTeacherSubmissionPDF('${sub.id}')">🖨️ พิมพ์ใบงาน (PDF)</button>
              <button class="px-btn px-btn-sm" onclick="document.getElementById('teacher-skill-grader').classList.add('hidden')">✖ ปิดหน้าตรวจ</button>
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
                      <div><b>${it.label}</b> ${esc(sub.answers[it.id] || '(ว่าง)')} <span style="font-size:0.74rem; color:${ir.matched ? '#4ade80' : '#facc15'};">${ir.matched ? '🟢 ตรงคำสำคัญ' : '🟡 ควรตรวจเพิ่ม'}</span></div>
                      <div style="font-size:0.75rem; color:#94a3b8;">💡 เฉลย: ${it.model}</div>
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
                    return `<div style="padding:4px 6px; border:1px solid ${ok ? '#22c55e' : '#ef4444'};">${ok ? '✔' : '✖'} ข้อ ${row.no}: ${esc(val)} <span style="color:#94a3b8;">(เฉลย: ${row.ans})</span></div>`;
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
              <input id="tg-comment" class="px-input" value="${esc(sub.teacherComment || '')}" placeholder="เช่น ตอบครบถ้วนดีมาก / ทบทวนข้อ 4 เพิ่มเติม..." />
            </div>
            <button class="px-btn px-btn-emerald" onclick="App.saveTeacherSkillGrade('${sub.id}')">✅ บันทึกคะแนน</button>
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
      this.renderTeacherStudentsTable();
      this.renderTeacherUnitScoresTable();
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
        s.studentId, `"${s.name || ''}"`, `"${s.classRoom || ''}"`, `UNIT ${s.unitId}`,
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
      const feLocked = this.isFinalExamLocked();
      const feCardHtml = `
        <div class="teacher-unit-lock-card ${feLocked ? 'is-locked' : ''}" style="grid-column: 1 / -1; border-width:2px; border-color:${feLocked ? 'var(--crimson)' : 'var(--amber)'};">
          <div class="tul-info">
            <b class="tul-code" style="color:var(--amber);">🎓 FINAL EXAM</b>: <span class="tul-title">ข้อสอบปลายภาค (50 ข้อ)</span>
            <div class="tul-status">${feLocked ? '🔒 ล็อกอยู่ (นักศึกษาเข้าสอบไม่ได้)' : '🔓 เปิดให้นักศึกษาเข้าสอบได้ปกติ'}</div>
          </div>
          <button class="px-btn ${feLocked ? 'px-btn-emerald' : 'px-btn-crimson'} px-btn-sm" style="white-space:nowrap;" onclick="App.toggleFinalExamLockUI()">
            ${feLocked ? '🔓 ปลดล็อกไฟนอล' : '🔒 ล็อกไฟนอล'}
          </button>
        </div>
      `;
      wrap.innerHTML = feCardHtml + GameData.UNITS.map((u) => {
        const locked = this.isUnitLocked(u.id);
        return `
          <div class="teacher-unit-lock-card ${locked ? 'is-locked' : ''}">
            <div class="tul-info">
              <b class="tul-code">${u.code}</b>: <span class="tul-title">${u.title}</span>
              <div class="tul-status">${locked ? '🔒 ล็อกอยู่ (นักศึกษาเข้าไม่ได้)' : '🔓 เปิดให้เรียนปกติ'}</div>
            </div>
            <button class="px-btn ${locked ? 'px-btn-emerald' : 'px-btn-crimson'} px-btn-sm" style="white-space:nowrap;" onclick="App.toggleUnitLockUI(${u.id})">
              ${locked ? '🔓 ปลดล็อก' : '🔒 ล็อก'}
            </button>
          </div>
        `;
      }).join('');
    },

    async toggleFinalExamLockUI() {
      if (!global.FirebaseService) return;
      const willLock = !this.isFinalExamLocked();
      const res = await FirebaseService.saveFinalExamLocked(willLock);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถบันทึกสถานะการล็อกข้อสอบปลายภาคได้');
        return;
      }
      this.finalExamLocked = Boolean(res.locked);
      try { localStorage.setItem('netquest_final_exam_locked_cache_v1', this.finalExamLocked ? '1' : '0'); } catch (e) { /* ignore */ }
      this.renderTeacherUnitLocks();
      this.updateFinalExamLockUI();
      soundFX.playSelect();
      this.toast(willLock
        ? '🔒 ล็อกข้อสอบปลายภาค (Final Exam 50 ข้อ) เรียบร้อยแล้ว'
        : '🔓 ปลดล็อกข้อสอบปลายภาค (Final Exam 50 ข้อ) ให้นักศึกษาเข้าสอบได้แล้ว');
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

    renderTeacherGradeControls() {
      const wrap = document.getElementById('teacher-grade-controls-wrap');
      if (!wrap) return;
      const cfg = this.teacherGradeCfg || this.loadTeacherGradeConfig();
      const w = cfg.weights || { skill: 20, lab: 20, boss: 15, final: 25, affective: 20 };
      const wSum = (Number(w.skill) || 0) + (Number(w.lab) || 0) + (Number(w.boss) || 0) + (Number(w.final) || 0) + (Number(w.affective) || 0);

      wrap.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:8px; width:100%;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <b style="color:var(--amber); font-size:0.84rem;">📐 สูตรคิดคะแนน 100 คะแนน:</b>
              <select class="px-select" style="width:auto; min-width:270px; padding:5px 8px; font-size:0.8rem;" onchange="App.updateTeacherGradeMode(this.value)">
                <option value="raw80_plus_aff20" ${cfg.mode !== 'weighted100' ? 'selected' : ''}>ภาควิชาการ 80 (รวมดิบ 350➜80) + จิตพิสัย 20 = 100 คะแนน</option>
                <option value="weighted100" ${cfg.mode === 'weighted100' ? 'selected' : ''}>กำหนดสัดส่วนคะแนนเอง 100% (5 องค์ประกอบ)</option>
              </select>
              <label style="display:inline-flex; align-items:center; gap:5px; font-size:0.8rem; cursor:pointer;">
                <input type="checkbox" ${cfg.includePendingAuto !== false ? 'checked' : ''} onchange="App.updateTeacherGradePendingAuto(this.checked)" />
                <span>นับคะแนน Auto-Check ใบงานที่รอตรวจ</span>
              </label>
            </div>

            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span style="font-size:0.8rem; color:var(--cyan); font-weight:700;">💖 ตั้งจิตพิสัย (0–20):</span>
              <input id="tg-bulk-affective" type="number" min="0" max="20" step="0.5" class="px-input affective-input" value="${cfg.bulkAffective ?? 20}" oninput="App.updateTeacherBulkAffectiveInput(this.value)" />
              <button id="btn-bulk-affective" class="px-btn px-btn-cyan px-btn-sm" onclick="App.applyBulkAffectiveScoreUI()">✅ ให้จิตพิสัยทั้งห้อง</button>
            </div>
          </div>

          ${cfg.mode === 'weighted100' ? `
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:0.78rem; padding-top:4px; border-top:1px dashed var(--border-dim);">
              <span style="color:var(--amber); font-weight:700;">⚖️ สัดส่วนคะแนน (%):</span>
              <label>แบบฝึก <input type="number" min="0" max="100" step="1" class="px-input affective-input" value="${w.skill ?? 20}" onchange="App.updateTeacherGradeWeight('skill', this.value)" /></label>
              <label>Lab <input type="number" min="0" max="100" step="1" class="px-input affective-input" value="${w.lab ?? 20}" onchange="App.updateTeacherGradeWeight('lab', this.value)" /></label>
              <label>Boss <input type="number" min="0" max="100" step="1" class="px-input affective-input" value="${w.boss ?? 15}" onchange="App.updateTeacherGradeWeight('boss', this.value)" /></label>
              <label>ไฟนอล <input type="number" min="0" max="100" step="1" class="px-input affective-input" value="${w.final ?? 25}" onchange="App.updateTeacherGradeWeight('final', this.value)" /></label>
              <label>จิตพิสัย <input type="number" min="0" max="100" step="1" class="px-input affective-input" value="${w.affective ?? 20}" onchange="App.updateTeacherGradeWeight('affective', this.value)" /></label>
              <span style="color:${wSum === 100 ? 'var(--emerald)' : 'var(--amber)'}; font-weight:700;">
                (รวม ${wSum}% ${wSum === 100 ? '✔ พอดี 100%' : '➜ ระบบปรับเทียบเป็น 100 คะแนนอัตโนมัติ'})
              </span>
            </div>
          ` : ''}
        </div>
      `;
    },

    updateTeacherGradeMode(mode) {
      soundFX.playSelect();
      this.teacherGradeCfg.mode = mode === 'weighted100' ? 'weighted100' : 'raw80_plus_aff20';
      this.saveTeacherGradeConfig();
      this.renderTeacherGradeControls();
      this.renderTeacherStudentsTable();
    },

    updateTeacherGradePendingAuto(checked) {
      soundFX.playSelect();
      this.teacherGradeCfg.includePendingAuto = Boolean(checked);
      this.saveTeacherGradeConfig();
      this.renderTeacherStudentsTable();
    },

    updateTeacherGradeWeight(key, val) {
      if (!this.teacherGradeCfg.weights) {
        this.teacherGradeCfg.weights = { skill: 20, lab: 20, boss: 15, final: 25, affective: 20 };
      }
      const clean = Math.max(0, Math.min(100, Number(val) || 0));
      this.teacherGradeCfg.weights[key] = clean;
      this.saveTeacherGradeConfig();
      this.renderTeacherGradeControls();
      this.renderTeacherStudentsTable();
    },

    updateTeacherBulkAffectiveInput(val) {
      const n = Number(val);
      if (Number.isFinite(n)) {
        this.teacherGradeCfg.bulkAffective = Math.round(Math.max(0, Math.min(20, n)) * 100) / 100;
        this.saveTeacherGradeConfig();
      }
    },

    async saveStudentAffectiveScoreUI(uid, rawVal) {
      const target = (this.teacherStudentsList || []).find((s) => String(s.uid) === String(uid));
      if (!target || !global.FirebaseService) return;
      const numVal = Number(rawVal);
      const cleanScore = Number.isFinite(numVal)
        ? Math.round(Math.max(0, Math.min(20, numVal)) * 100) / 100
        : 0;

      const dedupKey = `${target.uid}:${cleanScore}`;
      const now = Date.now();
      if (this._lastSavedAffKey === dedupKey && (now - (this._lastSavedAffTs || 0)) < 900) {
        return;
      }
      this._lastSavedAffKey = dedupKey;
      this._lastSavedAffTs = now;

      const res = await FirebaseService.setStudentAffectiveScore(target, cleanScore, createDefaultState());
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถบันทึกคะแนนจิตพิสัยได้');
        return;
      }

      const idx = this.teacherStudentsList.findIndex((s) => String(s.uid) === String(uid));
      if (idx >= 0) this.teacherStudentsList[idx] = res.updatedDoc;
      if (target.uid === this.currentUid) {
        if (!this.state.unitProgress[10]) {
          this.state.unitProgress[10] = { labCleared: false, bossCleared: false, bestScore: 0, stars: 0 };
        }
        this.state.unitProgress[10].affectiveScore = res.score;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (e) { /* ignore */ }
      }
      this.renderTeacherStudentsTable();
      soundFX.playCoin();
      this.toast(`💖 บันทึกคะแนนจิตพิสัย ${target.name} (${target.studentId}): ${res.score}/20 คะแนน`);
    },

    async applyBulkAffectiveScoreUI() {
      if (!global.FirebaseService) return;
      const inpEl = document.getElementById('tg-bulk-affective');
      const rawVal = inpEl ? inpEl.value : (this.teacherGradeCfg.bulkAffective ?? 20);
      const numVal = Number(rawVal);
      if (!Number.isFinite(numVal) || numVal < 0 || numVal > 20) {
        alert('กรุณากรอกคะแนนจิตพิสัยระหว่าง 0 ถึง 20 คะแนน');
        return;
      }
      const cleanScore = Math.round(Math.max(0, Math.min(20, numVal)) * 100) / 100;
      const targets = this.getFilteredNonTeacherStudents();
      if (targets.length === 0) {
        alert('ไม่พบรายชื่อนักศึกษาตามเงื่อนไขที่กรอง (ระบบข้ามบัญชีครูอัตโนมัติ)');
        return;
      }
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const roomLabel = rFilter !== 'all' ? rFilter : 'ทุกห้อง';
      if (!confirm(`ยืนยันการตั้งคะแนนจิตพิสัย ${cleanScore} / 20 คะแนน\nให้กับนักศึกษา (${roomLabel}) จำนวน ${targets.length} คน หรือไม่?`)) {
        return;
      }

      this.toast(`⏳ กำลังบันทึกคะแนนจิตพิสัย ${cleanScore}/20 ให้ ${targets.length} คน...`);
      const res = await FirebaseService.setAllStudentsAffectiveScore(targets, cleanScore, () => createDefaultState());
      this.teacherStudentsList = (this.teacherStudentsList || []).map((s) => res.updatedMap[s.uid] || s);
      this.renderTeacherStudentsTable();
      if (res.failCount === 0) {
        soundFX.playPowerUp();
        this.toast(`✅ บันทึกคะแนนจิตพิสัย ${cleanScore}/20 ครบทั้ง ${res.successCount} คน (${roomLabel}) เรียบร้อย!`);
      } else {
        soundFX.playPlayerHurt();
        alert(`บันทึกสำเร็จ ${res.successCount} คน, ไม่สำเร็จ ${res.failCount} คน`);
      }
    },

    getFilteredNonTeacherStudents() {
      const q = (this.teacherStudentFilter || '').trim().toLowerCase();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      return (this.teacherStudentsList || [])
        .filter((s) => {
          if (this.isTeacherRow(s)) return false;
          if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
          if (!q) return true;
          return String(s.studentId || '').toLowerCase().includes(q)
            || String(s.name || '').toLowerCase().includes(q)
            || String(s.classRoom || '').toLowerCase().includes(q);
        })
        .sort((a, b) => {
          const rmCmp = String(a.classRoom || '').localeCompare(String(b.classRoom || ''), 'th', { numeric: true });
          if (rmCmp !== 0) return rmCmp;
          return String(a.studentId || '').localeCompare(String(b.studentId || ''), 'en', { numeric: true });
        });
    },

    renderTeacherStudentsTable() {
      const wrap = document.getElementById('teacher-students-table-wrap');
      if (!wrap) return;
      if (document.getElementById('teacher-grade-controls-wrap') && !document.getElementById('teacher-grade-controls-wrap').innerHTML.trim()) {
        this.renderTeacherGradeControls();
      }

      const allList = this.teacherStudentsList || [];
      const q = (this.teacherStudentFilter || '').trim().toLowerCase();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const roomScopeLabel = rFilter !== 'all' ? rFilter : (q ? 'ตามที่ค้นหา' : 'ทุกห้อง');

      const resetAllFullBtn = document.getElementById('btn-reset-all-full');
      if (resetAllFullBtn) {
        resetAllFullBtn.textContent = `🧹 ล้างสถิติทุกอย่าง (${roomScopeLabel})`;
      }
      const bulkAffBtn = document.getElementById('btn-bulk-affective');
      if (bulkAffBtn) {
        bulkAffBtn.textContent = `✅ ให้จิตพิสัยทั้งห้อง (${roomScopeLabel})`;
      }

      const filtered = allList.filter((s) => {
        if (rFilter !== 'all' && String(s.classRoom || '') !== String(rFilter)) return false;
        if (!q) return true;
        return String(s.studentId || '').toLowerCase().includes(q)
          || String(s.name || '').toLowerCase().includes(q)
          || String(s.classRoom || '').toLowerCase().includes(q);
      });

      // Compute live grade stats across non-teacher students in the current filter
      const studentOnlyRows = filtered
        .filter((s) => !this.isTeacherRow(s))
        .map((s) => ({ doc: s, bd: this.computeStudentGradeBreakdown(s, this.teacherSkillSubmissions) }));

      const gradeOrder = [
        { g: '4', cls: 'grade-4' },
        { g: '3.5', cls: 'grade-35' },
        { g: '3', cls: 'grade-3' },
        { g: '2.5', cls: 'grade-25' },
        { g: '2', cls: 'grade-2' },
        { g: '1.5', cls: 'grade-15' },
        { g: '1', cls: 'grade-1' },
        { g: '0', cls: 'grade-0' }
      ];
      const gradeCounts = { '4': 0, '3.5': 0, '3': 0, '2.5': 0, '2': 0, '1.5': 0, '1': 0, '0': 0 };
      let netSum = 0;
      studentOnlyRows.forEach(({ bd }) => {
        netSum += bd.netScore100;
        gradeCounts[bd.gradeInfo.grade] = (gradeCounts[bd.gradeInfo.grade] || 0) + 1;
      });
      const avgNet = studentOnlyRows.length > 0 ? (netSum / studentOnlyRows.length).toFixed(2) : '0.00';

      const liveStatsEl = document.getElementById('teacher-grade-live-stats');
      if (liveStatsEl) {
        liveStatsEl.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; width:100%; padding-top:8px; border-top:1px dashed var(--border-dim);">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:0.8rem;">
              <span>📊 นักศึกษา (${this.escHtml(roomScopeLabel)}): <b>${studentOnlyRows.length} คน</b></span>
              <span>| เฉลี่ยสุทธิ: <b style="color:var(--cyan);">${avgNet}/100</b></span>
              <span>| สรุปเกรด:</span>
              ${gradeOrder.map((it) => `<span class="grade-pill ${it.cls}">เกรด ${it.g}: ${gradeCounts[it.g] || 0}</span>`).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="px-btn px-btn-amber px-btn-sm" onclick="App.printTeacherGradeReport()">
                🖨️ พิมพ์ใบสรุปคะแนน &amp; ตัดเกรด (PDF) (${this.escHtml(roomScopeLabel)})
              </button>
              <button class="px-btn px-btn-emerald px-btn-sm" onclick="App.exportTeacherGradesCSV()">
                📥 ส่งออกคะแนนรวม &amp; เกรด (.CSV)
              </button>
            </div>
          </div>
        `;
      }

      this.renderTeacherOrphanDirectory();

      if (filtered.length === 0) {
        if (this.teacherStudentsLoadError && allList.length === 0) {
          wrap.innerHTML = `<div style="padding:14px; text-align:center; color:#f87171; font-size:0.85rem;">⚠️ โหลดรายชื่อนักศึกษาจากฐานข้อมูลไม่สำเร็จ: ${this.escHtml(this.teacherStudentsLoadError)} <button class="px-btn px-btn-sm" style="margin-left:8px;" onclick="App.reloadTeacherStudentsUI()">🔄 ลองใหม่</button></div>`;
        } else {
          wrap.innerHTML = `<div style="padding:12px; text-align:center; color:var(--text-muted); font-size:0.85rem;">ไม่พบรายชื่อนักศึกษาที่ค้นหา</div>`;
        }
        return;
      }

      const sampleCfgBd = this.computeStudentGradeBreakdown({ state: {} }, []);
      const acadMaxText = this.formatScoreNum(sampleCfgBd.academicMaxNet);
      const affMaxText = this.formatScoreNum(sampleCfgBd.affectiveMaxNet);

      wrap.innerHTML = `
        <table class="pixel-table" style="font-size:0.78rem;">
          <thead>
            <tr>
              <th>รหัส</th>
              <th>ชื่อ-นามสกุล</th>
              <th>ห้อง</th>
              <th>แบบฝึก (100)</th>
              <th>Lab (100)</th>
              <th>Boss (100)</th>
              <th>ไฟนอล (50)</th>
              <th>วิชาการ (${acadMaxText})</th>
              <th>จิตพิสัย (20)</th>
              <th>รวมสุทธิ (100)</th>
              <th>เกรด</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((s) => {
              const coins = (s.state && typeof s.state.coins === 'number') ? s.state.coins : 0;
              const isRowT = this.isTeacherRow(s);
              const cleanBadgeCount = (s.state && Array.isArray(s.state.badges))
                ? this.sanitizeBadges(s.state.badges).length
                : Math.min(GameData.BADGES.length, Number(s.badgeCount) || 0);
              const safeUid = this.escHtml(String(s.uid || '').replace(/['"\\]/g, ''));
              const safeSid = this.escHtml(String(s.studentId || '').replace(/['"\\]/g, ''));
              const safeName = this.escHtml(String(s.name || '').replace(/['"\\]/g, ''));
              const bd = this.computeStudentGradeBreakdown(
                isRowT ? { ...s, _forceFullSkill: true } : s,
                this.teacherSkillSubmissions
              );
              return `
              <tr>
                <td><code>${safeSid}</code></td>
                <td style="text-align:left; min-width:150px;">
                  <div style="font-weight:700;">${this.escHtml(s.name)} ${isRowT ? '<span class="teacher-badge">👑 ครู</span>' : ''}</div>
                  <div style="font-size:0.72rem; color:var(--text-muted);">
                    LV.${s.level || 1} (${s.xp || 0} XP) • 🪙 ${coins} • 🏅 ${cleanBadgeCount}/${GameData.BADGES.length}
                  </div>
                </td>
                <td style="white-space:nowrap;">${this.escHtml(s.classRoom)}</td>
                <td><b>${this.formatScoreNum(bd.skillRaw100)}</b>/100</td>
                <td><b>${this.formatScoreNum(bd.labRaw100)}</b>/100</td>
                <td><b>${this.formatScoreNum(bd.bossRaw100)}</b>/100</td>
                <td style="white-space:nowrap;">
                  ${bd.finalTaken
                    ? `<b style="color:var(--emerald);">${bd.finalRaw50}</b>/50`
                    : `<span style="color:var(--text-muted);">0/50 (รอสอบ)</span>`}
                </td>
                <td><b style="color:var(--cyan);">${bd.academicNet.toFixed(2)}</b>/${acadMaxText}</td>
                <td style="white-space:nowrap;">
                  <div style="display:inline-flex; align-items:center; gap:4px;">
                    <input type="number" min="0" max="20" step="0.5" class="px-input affective-input" value="${bd.affective20}" title="กรอกคะแนนจิตพิสัย (0–20 คะแนน)" onchange="App.saveStudentAffectiveScoreUI('${safeUid}', this.value)" />
                    <button type="button" class="px-btn px-btn-cyan px-btn-sm" style="padding:3px 6px;" title="บันทึกคะแนนจิตพิสัย (${affMaxText} คะแนนสุทธิ)" onclick="App.saveStudentAffectiveScoreUI('${safeUid}', this.previousElementSibling.value)">💾</button>
                  </div>
                </td>
                <td><b style="font-size:0.9rem; color:var(--amber);">${bd.netScore100.toFixed(2)}</b></td>
                <td><span class="grade-pill ${bd.gradeInfo.cls}" title="${bd.gradeInfo.label}">${bd.gradeInfo.grade}</span></td>
                <td style="white-space:nowrap;">
                  <button class="px-btn px-btn-amber px-btn-sm" onclick="App.printIndividualStudentGradeReport('${safeUid}')" title="พิมพ์ใบรายงานผลคะแนนและเกรดรายบุคคล (PDF A4)">🖨️ ใบเกรด</button>
                  <button class="px-btn px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'exp')" title="รีเซ็ตเฉพาะ EXP เป็น 0">🔄 EXP</button>
                  <button class="px-btn px-btn-cyan px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'coins')" title="รีเซ็ตเฉพาะเหรียญ BitCoins เป็น 0">🪙 เหรียญ</button>
                  <button class="px-btn px-btn-crimson px-btn-sm" onclick="App.resetStudentExpUI('${safeUid}', 'full')" title="ล้างสถิติทุกอย่างของนักศึกษาคนนี้ (XP, เลเวล, เหรียญ 0, อุปกรณ์, ด่าน 1-10, ไฟนอล, จิตพิสัย, เหรียญตรา, Arcade และใบงาน)">🧹 ล้างสถิติ</button>
                  ${s.uid !== this.currentUid && !isRowT ? `
                    <button class="px-btn px-btn-amber px-btn-sm" onclick="App.resetStudentPasswordUI('${safeUid}', '${safeSid}', '${safeName}')" title="รีเซ็ตรหัสผ่านของนักศึกษา">🔑 รหัสผ่าน</button>
                    <button class="px-btn px-btn-crimson px-btn-sm" onclick="App.deleteStudentRecordUI('${safeUid}', '${safeSid}', '${safeName}')" title="ลบข้อมูลการลงทะเบียน คะแนน และใบงานของนักศึกษารายนี้">🗑️ ลบลงทะเบียน</button>
                  ` : ''}
                </td>
              </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    },

    triggerGradePrintArea(htmlContent) {
      const printEl = document.getElementById('skill-print-area');
      if (!printEl) return;
      printEl.innerHTML = htmlContent;
      document.body.classList.add('printing-skill');
      const cleanupPrint = () => {
        document.body.classList.remove('printing-skill');
        window.removeEventListener('afterprint', cleanupPrint);
      };
      window.addEventListener('afterprint', cleanupPrint, { once: true });
      setTimeout(() => {
        window.print();
        setTimeout(cleanupPrint, 2500);
      }, 80);
    },

    printTeacherGradeReport() {
      const students = this.getFilteredNonTeacherStudents();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const q = (this.teacherStudentFilter || '').trim();
      const roomLabel = rFilter !== 'all' ? rFilter : (q ? `ผลการค้นหา "${q}"` : 'ทุกห้องเรียน');

      if (students.length === 0) {
        alert(`ไม่พบรายชื่อนักศึกษาสำหรับพิมพ์ใบสรุปคะแนน (${roomLabel}) — ระบบข้ามบัญชีครูผู้สอนอัตโนมัติ`);
        return;
      }

      const cfg = this.teacherGradeCfg || this.loadTeacherGradeConfig();
      const rows = students.map((s) => ({
        doc: s,
        bd: this.computeStudentGradeBreakdown(s, this.teacherSkillSubmissions, cfg)
      }));

      const gradeKeys = ['4', '3.5', '3', '2.5', '2', '1.5', '1', '0'];
      const dist = { '4': 0, '3.5': 0, '3': 0, '2.5': 0, '2': 0, '1.5': 0, '1': 0, '0': 0 };
      let sumNet = 0;
      let maxNet = 0;
      let minNet = 100;
      rows.forEach(({ bd }) => {
        sumNet += bd.netScore100;
        if (bd.netScore100 > maxNet) maxNet = bd.netScore100;
        if (bd.netScore100 < minNet) minNet = bd.netScore100;
        dist[bd.gradeInfo.grade] = (dist[bd.gradeInfo.grade] || 0) + 1;
      });
      const avgNet = (sumNet / rows.length).toFixed(2);
      const acadMaxText = this.formatScoreNum(rows[0].bd.academicMaxNet);
      const affMaxText = this.formatScoreNum(rows[0].bd.affectiveMaxNet);

      const html = `
        <div class="grade-report-sheet" style="border:2px solid #0f172a; padding:18px; color:#0f172a; background:#fff; font-size:12.5px; line-height:1.45;">
          <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:10px;">
            <div style="font-size:15px; font-weight:700;">ใบรายงานผลคะแนนรวมและผลการตัดเกรด รายวิชาระบบเครือข่ายคอมพิวเตอร์ — วิทยาลัยเทคนิคจันทบุรี</div>
            <div style="margin-top:4px; font-size:13px;">
              กลุ่มเรียน / ห้อง: <b>${this.escHtml(roomLabel)}</b> &nbsp;|&nbsp;
              จำนวนนักศึกษา: <b>${rows.length} คน</b> &nbsp;|&nbsp;
              คะแนนเฉลี่ยสุทธิ: <b>${avgNet} / 100</b> (สูงสุด ${maxNet.toFixed(2)} / ต่ำสุด ${minNet.toFixed(2)}) &nbsp;|&nbsp;
              วันที่พิมพ์: <b>${todayKey()}</b>
            </div>
            <div style="margin-top:3px; font-size:11.5px; color:#334155;">
              สูตรคำนวณคะแนน: ${this.escHtml(this.getGradeFormulaText(cfg))} (${cfg.includePendingAuto !== false ? 'รวมคะแนน Auto-Check ใบงานที่รอตรวจ' : 'นับเฉพาะใบงานที่ครูตรวจแล้ว'})
            </div>
          </div>

          <div style="margin-bottom:10px; padding:6px 10px; background:#f1f5f9; border:1px solid #475569; font-size:11.5px; text-align:center;">
            <b>เกณฑ์การตัดเกรด 8 ระดับ:</b>
            80–100 = <b>4</b> &nbsp;|&nbsp;
            75–79.99 = <b>3.5</b> &nbsp;|&nbsp;
            70–74.99 = <b>3</b> &nbsp;|&nbsp;
            65–69.99 = <b>2.5</b> &nbsp;|&nbsp;
            60–64.99 = <b>2</b> &nbsp;|&nbsp;
            55–59.99 = <b>1.5</b> &nbsp;|&nbsp;
            50–54.99 = <b>1</b> &nbsp;|&nbsp;
            ต่ำกว่า 50 = <b>0</b>
          </div>

          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#e2e8f0;">
                <th style="border:1px solid #0f172a; padding:5px 4px; width:38px;">ลำดับ</th>
                <th style="border:1px solid #0f172a; padding:5px 6px; width:96px;">รหัสนักศึกษา</th>
                <th style="border:1px solid #0f172a; padding:5px 6px; text-align:left;">ชื่อ-นามสกุล</th>
                <th style="border:1px solid #0f172a; padding:5px 6px; width:74px;">ห้อง</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:64px;">แบบฝึก<br/>(100)</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:56px;">Lab<br/>(100)</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:58px;">Boss<br/>(100)</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:58px;">ไฟนอล<br/>(50)</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:68px;">วิชาการ<br/>(${acadMaxText})</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:62px;">จิตพิสัย<br/>(${affMaxText})</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:74px;">คะแนนสุทธิ<br/>(100)</th>
                <th style="border:1px solid #0f172a; padding:5px 4px; width:50px;">เกรด</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(({ doc, bd }, i) => `
                <tr>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${i + 1}</td>
                  <td style="border:1px solid #0f172a; padding:4px 6px; text-align:center; font-family:monospace;">${this.escHtml(doc.studentId)}</td>
                  <td style="border:1px solid #0f172a; padding:4px 6px; text-align:left;">${this.escHtml(doc.name)}</td>
                  <td style="border:1px solid #0f172a; padding:4px 6px; text-align:center;">${this.escHtml(doc.classRoom)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${this.formatScoreNum(bd.skillRaw100)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${this.formatScoreNum(bd.labRaw100)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${this.formatScoreNum(bd.bossRaw100)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${bd.finalTaken ? bd.finalRaw50 : '0*'}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${bd.academicNet.toFixed(2)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center;">${this.formatScoreNum(bd.affectiveNet)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center; font-weight:700;">${bd.netScore100.toFixed(2)}</td>
                  <td style="border:1px solid #0f172a; padding:4px; text-align:center; font-weight:700;">${bd.gradeInfo.grade}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div style="font-size:11px; color:#475569; margin-top:4px;">หมายเหตุ: 0* ในช่องไฟนอล หมายถึงนักศึกษายังไม่ได้เข้าทำข้อสอบปลายภาค</div>

          <div class="grade-report-sign" style="margin-top:14px; padding-top:10px; border-top:2px solid #0f172a; display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px;">
            <div style="flex:1; min-width:300px;">
              <div style="font-weight:700; margin-bottom:4px;">สรุปจำนวนผู้เรียนแยกตามระดับผลการเรียน (รวม ${rows.length} คน):</div>
              <div style="display:flex; flex-wrap:wrap; gap:8px; font-size:12px;">
                ${gradeKeys.map((g) => `<span style="border:1px solid #334155; padding:2px 8px; background:#f8fafc;">เกรด <b>${g}</b>: <b>${dist[g] || 0}</b> คน</span>`).join('')}
              </div>
            </div>
            <div style="text-align:center; min-width:240px; margin-top:6px;">
              <div>ลงชื่อ .................................................... ครูผู้สอนรายวิชา</div>
              <div style="margin-top:4px; font-weight:700;">( นายวัชรพงษ์  สุขแช่ม )</div>
              <div style="font-size:11.5px; color:#334155;">ครูวิทยาลัยเทคนิคจันทบุรี</div>
            </div>
          </div>
        </div>
      `;

      this.triggerGradePrintArea(html);
    },

    printIndividualStudentGradeReport(uid) {
      let studentDoc = (this.teacherStudentsList || []).find((s) => String(s.uid) === String(uid));
      if (!studentDoc && String(uid) === String(this.currentUid)) {
        studentDoc = {
          uid: this.currentUid,
          studentId: this.state.profile.studentId || '-',
          name: this.state.profile.name || 'ผู้เรียน',
          classRoom: this.state.profile.classRoom || '-',
          level: this.getRankInfo(this.state.xp).current.level,
          xp: this.state.xp,
          state: this.state,
          _forceFullSkill: Boolean(this.isTeacher)
        };
      }
      if (!studentDoc) {
        alert('ไม่พบข้อมูลนักศึกษารายนี้');
        return;
      }

      const isRowT = this.isTeacherRow(studentDoc);
      const cfg = this.teacherGradeCfg || this.loadTeacherGradeConfig();
      const bd = this.computeStudentGradeBreakdown(
        isRowT ? { ...studentDoc, _forceFullSkill: true } : studentDoc,
        this.teacherSkillSubmissions,
        cfg
      );
      const acadMaxText = this.formatScoreNum(bd.academicMaxNet);
      const affMaxText = this.formatScoreNum(bd.affectiveMaxNet);

      const html = `
        <div class="grade-report-sheet" style="border:2px solid #0f172a; padding:20px; color:#0f172a; background:#fff; font-size:13px; line-height:1.5;">
          <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:12px;">
            <div style="font-size:15.5px; font-weight:700;">ใบรายงานผลคะแนนรายบุคคลและผลการตัดเกรด รายวิชาระบบเครือข่ายคอมพิวเตอร์</div>
            <div style="font-size:13.5px; font-weight:700; color:#1e3a8a; margin-top:2px;">วิทยาลัยเทคนิคจันทบุรี — NetQuest 16-Bit Cyber Network Academy</div>
            <div style="margin-top:6px; font-size:13px;">
              ชื่อ-นามสกุล: <b>${this.escHtml(studentDoc.name)}</b> &nbsp;|&nbsp;
              รหัสนักศึกษา: <b>${this.escHtml(studentDoc.studentId)}</b> &nbsp;|&nbsp;
              ห้อง: <b>${this.escHtml(studentDoc.classRoom)}</b> &nbsp;|&nbsp;
              วันที่พิมพ์: <b>${todayKey()}</b>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 14px; background:#f8fafc; border:2px solid #0f172a; margin-bottom:12px;">
            <div>
              <div>คะแนนเก็บ 10 หน่วย: แบบฝึก <b>${this.formatScoreNum(bd.skillRaw100)}/100</b> | Lab <b>${this.formatScoreNum(bd.labRaw100)}/100</b> | Boss <b>${this.formatScoreNum(bd.bossRaw100)}/100</b></div>
              <div>สอบปลายภาค 50 ข้อ: <b>${bd.finalTaken ? `${bd.finalRaw50} / 50 คะแนน (${bd.finalPct100}%)` : 'ยังไม่ได้สอบ (0 / 50)'}</b></div>
              <div>ภาควิชาการสุทธิ: <b>${bd.academicNet.toFixed(2)} / ${acadMaxText}</b> &nbsp;+&nbsp; คะแนนจิตพิสัย: <b>${this.formatScoreNum(bd.affectiveNet)} / ${affMaxText}</b> (กรอก ${this.formatScoreNum(bd.affective20)}/20)</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:12px; color:#334155;">คะแนนรวมสุทธิ / ผลการเรียน</div>
              <div style="font-size:18px; font-weight:700; color:#0f172a;">
                ${bd.netScore100.toFixed(2)} / 100 คะแนน ➜ เกรด ${bd.gradeInfo.grade} (${bd.gradeInfo.label})
              </div>
            </div>
          </div>

          <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
            <thead>
              <tr style="background:#e2e8f0;">
                <th style="border:1px solid #0f172a; padding:6px; text-align:left;">หน่วยการเรียนรู้ (Unit 01 – Unit 10)</th>
                <th style="border:1px solid #0f172a; padding:6px; width:105px;">แบบฝึกทักษะ (10)</th>
                <th style="border:1px solid #0f172a; padding:6px; width:95px;">สถานะใบงาน</th>
                <th style="border:1px solid #0f172a; padding:6px; width:95px;">ห้อง Lab (10)</th>
                <th style="border:1px solid #0f172a; padding:6px; width:110px;">ศึกดวลบอส (10)</th>
                <th style="border:1px solid #0f172a; padding:6px; width:88px;">รวมหน่วย (30)</th>
              </tr>
            </thead>
            <tbody>
              ${bd.units.map((u) => {
                const stText = u.skillStatus === 'graded'
                  ? 'ครูตรวจแล้ว'
                  : (u.skillStatus === 'pending_auto' ? 'รอตรวจ (Auto)' : (u.skillStatus === 'pending_zero' ? 'รอครูตรวจ' : 'ยังไม่ส่ง'));
                const unitSum30 = Math.round((u.skillScore + u.labScore + u.bossScore) * 100) / 100;
                return `
                  <tr>
                    <td style="border:1px solid #0f172a; padding:5px 8px; text-align:left;"><b>${this.escHtml(u.code)}</b>: ${this.escHtml(u.title)}</td>
                    <td style="border:1px solid #0f172a; padding:5px; text-align:center;">${u.skillScore} / 10</td>
                    <td style="border:1px solid #0f172a; padding:5px; text-align:center; font-size:11.5px;">${stText}</td>
                    <td style="border:1px solid #0f172a; padding:5px; text-align:center;">${u.labScore} / 10</td>
                    <td style="border:1px solid #0f172a; padding:5px; text-align:center;">${this.formatScoreNum(u.bossScore)} / 10 (${u.bossBestPct}%)</td>
                    <td style="border:1px solid #0f172a; padding:5px; text-align:center; font-weight:700;">${this.formatScoreNum(unitSum30)} / 30</td>
                  </tr>
                `;
              }).join('')}
              <tr style="background:#f1f5f9; font-weight:700;">
                <td style="border:1px solid #0f172a; padding:6px 8px; text-align:left;">รวมคะแนนเก็บรายหน่วย (Units 1–10)</td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${this.formatScoreNum(bd.skillRaw100)} / 100</td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">-</td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${this.formatScoreNum(bd.labRaw100)} / 100</td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${this.formatScoreNum(bd.bossRaw100)} / 100</td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${this.formatScoreNum(bd.skillRaw100 + bd.labRaw100 + bd.bossRaw100)} / 300</td>
              </tr>
              <tr style="background:#eff6ff; font-weight:700;">
                <td style="border:1px solid #0f172a; padding:6px 8px; text-align:left;">ข้อสอบปลายภาค (Final Exam 50 ข้อ)</td>
                <td colspan="4" style="border:1px solid #0f172a; padding:6px; text-align:center;">
                  ${bd.finalTaken ? `เข้าสอบแล้ว ${bd.finalAttempts} ครั้ง — คะแนนสูงสุด ${bd.finalRaw50} / 50 ข้อ (${bd.finalPct100}%)` : 'ยังไม่ได้เข้าสอบปลายภาค (0 / 50 ข้อ)'}
                </td>
                <td style="border:1px solid #0f172a; padding:6px; text-align:center;">${bd.finalRaw50} / 50</td>
              </tr>
              <tr style="background:#fefce8; font-weight:700;">
                <td style="border:1px solid #0f172a; padding:6px 8px; text-align:left;">สรุปคะแนนภาควิชาการ (${acadMaxText}) + คะแนนจิตพิสัย (${affMaxText})</td>
                <td colspan="3" style="border:1px solid #0f172a; padding:6px; text-align:center;">ภาควิชาการสุทธิ: ${bd.academicNet.toFixed(2)} / ${acadMaxText} (ดิบ ${this.formatScoreNum(bd.academicRaw350)}/350)</td>
                <td colspan="2" style="border:1px solid #0f172a; padding:6px; text-align:center;">จิตพิสัยสุทธิ: ${this.formatScoreNum(bd.affectiveNet)} / ${affMaxText}</td>
              </tr>
              <tr style="background:#dcfce7; font-weight:700; font-size:13.5px;">
                <td style="border:1px solid #0f172a; padding:7px 8px; text-align:left;">คะแนนรวมสุทธิรายวิชา (100 คะแนน) และระดับผลการเรียน</td>
                <td colspan="3" style="border:1px solid #0f172a; padding:7px; text-align:center;">คะแนนรวมสุทธิ: ${bd.netScore100.toFixed(2)} / 100 คะแนน</td>
                <td colspan="2" style="border:1px solid #0f172a; padding:7px; text-align:center;">เกรด ${bd.gradeInfo.grade} (${bd.gradeInfo.label})</td>
              </tr>
            </tbody>
          </table>

          <div style="margin-top:10px; font-size:11.5px; color:#334155;">
            <b>เกณฑ์การตัดเกรด:</b> 80–100 = 4 | 75–79.99 = 3.5 | 70–74.99 = 3 | 65–69.99 = 2.5 | 60–64.99 = 2 | 55–59.99 = 1.5 | 50–54.99 = 1 | ต่ำกว่า 50 = 0
          </div>

          <div class="grade-report-sign" style="margin-top:22px; display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:20px;">
            <div style="text-align:center; min-width:220px;">
              <div>ลงชื่อ .................................................... นักศึกษา</div>
              <div style="margin-top:4px;">( ${this.escHtml(studentDoc.name)} )</div>
            </div>
            <div style="text-align:center; min-width:240px;">
              <div>ลงชื่อ .................................................... ครูผู้สอนรายวิชา</div>
              <div style="margin-top:4px; font-weight:700;">( นายวัชรพงษ์  สุขแช่ม )</div>
              <div style="font-size:11.5px; color:#334155;">ครูวิทยาลัยเทคนิคจันทบุรี</div>
            </div>
          </div>
        </div>
      `;

      this.triggerGradePrintArea(html);
    },

    exportTeacherGradesCSV() {
      const students = this.getFilteredNonTeacherStudents();
      const rFilter = this.teacherStudentRoomFilter || 'all';
      const roomLabel = rFilter !== 'all' ? rFilter : 'ทุกห้อง';
      if (students.length === 0) {
        alert(`ไม่พบข้อมูลนักศึกษาสำหรับส่งออกคะแนนและเกรด (${roomLabel})`);
        return;
      }
      const cfg = this.teacherGradeCfg || this.loadTeacherGradeConfig();
      const header = [
        'No', 'StudentID', 'Name', 'ClassRoom',
        'Skill_100', 'Lab_100', 'Boss_100', 'Final_50',
        'AcademicRaw_350', 'AcademicNet', 'Affective_20', 'AffectiveNet',
        'NetScore_100', 'Grade', 'GradeLabel', 'FormulaMode', 'UpdatedAt'
      ];
      const rows = students.map((s, idx) => {
        const bd = this.computeStudentGradeBreakdown(s, this.teacherSkillSubmissions, cfg);
        return [
          idx + 1,
          `"${String(s.studentId || '').replace(/"/g, '""')}"`,
          `"${String(s.name || '').replace(/"/g, '""')}"`,
          `"${String(s.classRoom || '').replace(/"/g, '""')}"`,
          this.formatScoreNum(bd.skillRaw100),
          this.formatScoreNum(bd.labRaw100),
          this.formatScoreNum(bd.bossRaw100),
          bd.finalRaw50,
          this.formatScoreNum(bd.academicRaw350),
          bd.academicNet.toFixed(2),
          this.formatScoreNum(bd.affective20),
          this.formatScoreNum(bd.affectiveNet),
          bd.netScore100.toFixed(2),
          bd.gradeInfo.grade,
          `"${bd.gradeInfo.label}"`,
          cfg.mode,
          s.updatedAt || todayKey()
        ].join(',');
      });

      const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeRoom = roomLabel.replace(/[\\/:*?"<>|\s]+/g, '-');
      a.download = `NetQuest_CourseGrades_${safeRoom}_${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      soundFX.playCoin();
      this.toast(`📥 ส่งออกคะแนนรวม & เกรด (${roomLabel}: ${students.length} คน) เป็นไฟล์ .CSV เรียบร้อย!`);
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
            const badgesArr = (doc.state && Array.isArray(doc.state.badges)) ? this.sanitizeBadges(doc.state.badges) : [];
            list[idx] = {
              ...list[idx],
              name: doc.name || list[idx].name,
              studentId: doc.studentId,
              classRoom: doc.classRoom || list[idx].classRoom,
              heroClass: doc.heroClass || list[idx].heroClass,
              level: doc.level || 1,
              xp: doc.xp || 0,
              unitsCleared: doc.unitsCleared || 0,
              badgeCount: badgesArr.length || Math.min(GameData.BADGES.length, Number(doc.badgeCount) || 0),
              arcadeHighScore: doc.arcadeHighScore || 0,
              updatedAt: doc.updatedAt || todayKey()
            };
          }
        });
        localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(list));
      } catch (e) { /* ignore */ }
    },

    renderTeacherOrphanDirectory() {
      const wrap = document.getElementById('teacher-orphan-directory-wrap');
      if (!wrap) return;
      const dirList = Array.isArray(this.teacherAccountDirectory) ? this.teacherAccountDirectory : [];
      if (dirList.length === 0) {
        wrap.innerHTML = '';
        return;
      }
      const activeUids = new Set((this.teacherStudentsList || []).map((s) => String(s.uid || '')));
      const activeSids = new Set((this.teacherStudentsList || []).map((s) => String(s.studentId || '').trim().toLowerCase()));
      const orphans = dirList.filter((d) => {
        if (!d) return false;
        const sidKey = String(d.studentId || d.id || '').trim().toLowerCase();
        if (d.status === 'deleted') return true;
        if (d.activeUid && !activeUids.has(String(d.activeUid))) return true;
        if (sidKey && !activeSids.has(sidKey)) return true;
        return false;
      });
      if (orphans.length === 0) {
        wrap.innerHTML = '';
        return;
      }
      wrap.innerHTML = `
        <div style="font-size:0.76rem; color:var(--text-muted); padding-top:6px; border-top:1px dashed rgba(148,163,184,0.28);">
          <div style="margin-bottom:4px; color:var(--cyan); font-weight:700;">📂 รายการใน Directory ที่รอลงทะเบียนใหม่ / ไม่พบในตารางนักศึกษา (${orphans.length} รหัส):</div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${orphans.map((d) => {
              const sid = String(d.studentId || d.id || '');
              const safeSid = this.escHtml(sid.replace(/['"\\]/g, ''));
              const statusBadge = d.status === 'deleted'
                ? `<span style="color:var(--emerald);">พร้อมสมัครใหม่ (slot v${d.authSlot || 1})</span>`
                : `<span style="color:var(--amber);">ค้าง/ไม่พบโปรไฟล์ (slot v${d.authSlot || 0})</span>`;
              return `
                <span style="display:inline-flex; align-items:center; gap:5px; padding:3px 7px; background:rgba(15,23,42,0.8); border:1px solid var(--border-dim); border-radius:4px;">
                  <code>${this.escHtml(sid)}</code> ${statusBadge}
                  <button type="button" class="px-btn px-btn-amber px-btn-sm" style="padding:2px 6px; font-size:0.7rem;" onclick="App.unlockOrphanStudentIdUI('${safeSid}')">🔓 ปลดล็อกซ้ำ</button>
                </span>
              `;
            }).join('')}
          </div>
        </div>
      `;
    },

    async unlockOrphanStudentIdUI(presetSid = '') {
      if (!global.FirebaseService || typeof FirebaseService.unlockStudentIdForReRegister !== 'function') return;
      const inp = document.getElementById('teacher-unlock-sid');
      const rawSid = String(presetSid || (inp ? inp.value : '') || '').trim();
      if (!rawSid) {
        soundFX.playPlayerHurt();
        alert('กรุณากรอกรหัสนักศึกษาที่ต้องการปลดล็อกก่อน');
        if (inp) inp.focus();
        return;
      }

      const normSid = rawSid.toLowerCase();
      const existing = (this.teacherStudentsList || []).find(
        (s) => String(s.studentId || '').trim().toLowerCase() === normSid
      );
      if (existing) {
        soundFX.playSelect();
        this.teacherStudentRoomFilter = 'all';
        this.teacherStudentFilter = existing.studentId || rawSid;
        const roomSel = document.getElementById('teacher-student-room');
        if (roomSel) roomSel.value = 'all';
        const searchInp = document.getElementById('teacher-student-search');
        if (searchInp) searchInp.value = this.teacherStudentFilter;
        this.renderTeacherStudentsTable();
        this.toast(`ℹ️ พบรหัส ${existing.studentId} (${existing.name}) อยู่ในตารางแล้ว — สามารถกดปุ่ม "🔑 รหัสผ่าน" หรือ "🗑️ ลบลงทะเบียน" ที่แถวของนักศึกษาได้ทันที`);
        return;
      }

      const okConfirm = confirm(
        `🔓 ยืนยันการปลดล็อกรหัสนักศึกษา "${rawSid}" เพื่อให้ลงทะเบียนใหม่หรือไม่?\n\n` +
        `• ระบบจะเลื่อนช่องบัญชี (Account Slot) ของรหัส "${rawSid}" เป็นสถานะพร้อมสมัครใหม่\n` +
        `• นักศึกษาจะสามารถกดแท็บ "ลงทะเบียนนักศึกษาใหม่" ด้วยรหัส "${rawSid}" และตั้งรหัสผ่านใหม่ได้ทันทีโดยไม่ติดคำว่า "มีในระบบแล้ว"`
      );
      if (!okConfirm) return;

      const res = await FirebaseService.unlockStudentIdForReRegister(rawSid);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ไม่สามารถปลดล็อกรหัสนักศึกษาได้');
        return;
      }

      if (inp && !presetSid) inp.value = '';
      if (typeof FirebaseService.fetchAccountDirectoryForTeacher === 'function') {
        try {
          this.teacherAccountDirectory = await FirebaseService.fetchAccountDirectoryForTeacher();
        } catch (e) { /* keep existing */ }
      }
      this.renderTeacherOrphanDirectory();
      soundFX.playPowerUp();
      this.toast(`🔓 ปลดล็อกรหัส ${res.studentId || rawSid} เรียบร้อยแล้ว! นักศึกษาสามารถกดแท็บ "ลงทะเบียนนักศึกษาใหม่" ด้วยรหัสเดิมได้ทันที`);
    },

    async reloadTeacherStudentsUI() {
      soundFX.playSelect();
      if (global.FirebaseService) {
        const [stuRes, dirRes] = await Promise.allSettled([
          FirebaseService.fetchAllStudentsForTeacher(),
          typeof FirebaseService.fetchAccountDirectoryForTeacher === 'function'
            ? FirebaseService.fetchAccountDirectoryForTeacher()
            : Promise.resolve([])
        ]);
        this.teacherStudentsList = stuRes.status === 'fulfilled' && Array.isArray(stuRes.value) ? stuRes.value : [];
        this.teacherAccountDirectory = dirRes.status === 'fulfilled' && Array.isArray(dirRes.value) ? dirRes.value : [];
        this.teacherStudentsLoadError = FirebaseService.lastFetchStudentsError || (stuRes.status === 'rejected' ? String(stuRes.reason || 'โหลดรายชื่อไม่สำเร็จ') : '');
        this.renderTeacherStudentsTable();
        this.renderTeacherUnitScoresTable();
        if (this.teacherStudentsLoadError) {
          this.toast(`⚠️ โหลดรายชื่อไม่สำเร็จ: ${this.teacherStudentsLoadError}`);
        } else {
          this.toast(`🔄 โหลดรายชื่อนักศึกษาล่าสุดแล้ว (${this.teacherStudentsList.length} บัญชี)`);
        }
      }
    },

    async resetStudentExpUI(uid, mode = 'exp') {
      const target = (this.teacherStudentsList || []).find((s) => s.uid === uid);
      if (!target) return;
      const curCoins = (target.state && typeof target.state.coins === 'number') ? target.state.coins : 0;
      const label = mode === 'full'
        ? `⚠️ ยืนยันล้างสถิติทุกอย่างของ "${target.name}" (${target.studentId})?\n\nจะถูกล้างทั้งหมด:\n• XP เป็น 0 และเลเวลกลับเป็น LV.1\n• เหรียญ BitCoins เป็น 0 🪙 และอุปกรณ์สวมใส่ทั้งหมด\n• ความคืบหน้า Lab / Boss / ดาว ทั้ง 10 หน่วย\n• เหรียญตราทั้งหมด (0/${GameData.BADGES.length})\n• สถิติ Arcade และใบงานแบบฝึกทักษะที่ส่งไว้ทั้งหมด\n\n(บัญชีเข้าสู่ระบบ ชื่อ-นามสกุล และห้องเรียนจะยังคงอยู่)`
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
      this.renderTeacherUnitScoresTable();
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
      this.renderTeacherUnitScoresTable();

      if (res.failCount === 0) {
        soundFX.playPowerUp();
        this.toast(`✅ ${mode === 'full' ? 'ล้างสถิติทุกอย่าง' : actionText} เรียบร้อยแล้ว ${res.successCount}/${targets.length} คน!`);
      } else {
        soundFX.playPlayerHurt();
        alert(`ดำเนินการสำเร็จ ${res.successCount} คน, ไม่สำเร็จ ${res.failCount} คน กรุณากดโหลดรายชื่อใหม่แล้วลองอีกครั้ง`);
      }
    },

    showTeacherAdminCommand(title, description, command) {
      const box = document.getElementById('teacher-admin-cmd-box');
      if (!box) return;
      this.teacherAdminCmdText = String(command || '');
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="pixel-box pixel-box-gold" style="padding:12px 14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
            <b style="color:var(--amber); font-size:0.88rem;">${this.escHtml(title)}</b>
            <div style="display:flex; gap:6px;">
              <button type="button" class="px-btn px-btn-cyan px-btn-sm" onclick="App.copyTeacherAdminCommand()">📋 คัดลอกคำสั่ง</button>
              <button type="button" class="px-btn px-btn-sm" onclick="App.hideTeacherAdminCommand()">✖ ปิด</button>
            </div>
          </div>
          <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:8px;">${this.escHtml(description)}</div>
          <pre style="margin:0; padding:8px 10px; background:rgba(15,23,42,0.85); color:#38bdf8; border:1px solid var(--border-dim); border-radius:4px; font-family:var(--font-mono); font-size:0.78rem; overflow-x:auto; white-space:pre-wrap; word-break:break-all;">${this.escHtml(this.teacherAdminCmdText)}</pre>
        </div>
      `;
    },

    hideTeacherAdminCommand() {
      const box = document.getElementById('teacher-admin-cmd-box');
      if (box) {
        box.classList.add('hidden');
        box.innerHTML = '';
      }
      this.teacherAdminCmdText = '';
    },

    async copyTeacherAdminCommand() {
      if (!this.teacherAdminCmdText) return;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(this.teacherAdminCmdText);
        } else {
          const ta = document.createElement('textarea');
          ta.value = this.teacherAdminCmdText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        soundFX.playCoin();
        this.toast('📋 คัดลอกคำสั่ง Admin CLI เรียบร้อยแล้ว! นำไปวางรันใน Terminal ได้เลย');
      } catch (e) {
        this.toast('⚠️ ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาลากคลุมคำสั่งเพื่อคัดลอก');
      }
    },

    async resetStudentPasswordUI(uid, studentId, name = '') {
      if (!global.FirebaseService) return;
      const label = name ? `${name} (${studentId})` : studentId;
      const newPass = prompt(`🔑 ตั้งรหัสผ่านใหม่ให้ ${label}\nกรุณากรอกรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร):`);
      if (newPass === null) return;
      if (String(newPass).length < 6) {
        soundFX.playPlayerHurt();
        alert('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
        return;
      }

      const target = (this.teacherStudentsList || []).find((s) => String(s.uid) === String(uid)) || null;
      const res = await FirebaseService.resetStudentPassword(uid, studentId, newPass, target);
      if (res.ok) {
        if (res.updatedDoc) {
          const idx = (this.teacherStudentsList || []).findIndex((s) => String(s.uid) === String(uid));
          if (idx >= 0) this.teacherStudentsList[idx] = res.updatedDoc;
          if (res.newUid && res.newUid !== uid) {
            this.teacherSkillSubmissions = (this.teacherSkillSubmissions || []).map((sub) => (
              sub && String(sub.uid) === String(uid)
                ? { ...sub, uid: res.newUid, id: `${res.newUid}_u${sub.unitId}` }
                : sub
            ));
          }
          if (typeof FirebaseService.fetchAccountDirectoryForTeacher === 'function') {
            try { this.teacherAccountDirectory = await FirebaseService.fetchAccountDirectoryForTeacher(); } catch (e) { /* ignore */ }
          }
          this.renderTeacherStudentsTable();
          this.renderTeacherSkillsTable();
          this.renderTeacherUnitScoresTable();
        }
        soundFX.playPowerUp();
        this.toast(`🔑 รีเซ็ตรหัสผ่านของ ${label} เรียบร้อยแล้ว! นักศึกษาสามารถเข้าสู่ระบบด้วยรหัสผ่านใหม่ได้ทันที`);
        return;
      }
      if (res.requiresAdminScript && res.command) {
        soundFX.playSelect();
        this.showTeacherAdminCommand(
          `🔑 คำสั่งรีเซ็ตรหัสผ่าน Firebase Auth สำหรับ ${label}`,
          'ในโหมด Firebase Cloud เพื่อความปลอดภัยระบบต้องใช้ Firebase Admin SDK ในเครื่องครู — กดคัดลอกคำสั่งด้านล่างแล้วรันใน Terminal ของโฟลเดอร์โปรเจกต์เพื่อเปลี่ยนรหัสผ่านทันที:',
          res.command
        );
        this.toast('📋 สร้างคำสั่งรีเซ็ตรหัสผ่านสำหรับ Admin CLI แล้ว (ดูกล่องคำสั่งด้านบนตาราง)');
        return;
      }
      soundFX.playPlayerHurt();
      alert(res.error || 'ไม่สามารถรีเซ็ตรหัสผ่านได้');
    },

    async deleteStudentRecordUI(uid, studentId, name = '') {
      const label = name ? `${name} (รหัส ${studentId})` : `รหัส ${studentId}`;
      const msg = `⚠️ ยืนยันการลบข้อมูลการลงทะเบียนของ ${label} หรือไม่?\n\nสิ่งที่จะถูกลบทั้งหมด:\n• ข้อมูลการลงทะเบียนและโปรไฟล์นักศึกษา\n• คะแนนสะสม XP, Lab, Boss, ข้อสอบไฟนอล และคะแนนจิตพิสัยทั้งหมด\n• ใบงานแบบฝึกทักษะที่ส่งไว้ทั้งหมด\n• อันดับในตาราง Leaderboard\n\nการดำเนินการนี้ไม่สามารถย้อนกลับได้`;
      if (!confirm(msg)) return;
      const res = await FirebaseService.deleteStudentRecord(uid, studentId);
      if (!res.ok) {
        soundFX.playPlayerHurt();
        alert(res.error || 'ลบข้อมูลไม่สำเร็จ');
        return;
      }
      this.teacherStudentsList = (this.teacherStudentsList || []).filter((s) => s.uid !== uid);
      this.teacherSkillSubmissions = (this.teacherSkillSubmissions || []).filter((sub) => sub.uid !== uid);
      if (this.activeGradingDocId && String(this.activeGradingDocId).startsWith(`${uid}_u`)) {
        this.activeGradingDocId = null;
        const graderBox = document.getElementById('teacher-skill-grader');
        if (graderBox) graderBox.classList.add('hidden');
      }
      this.syncLocalLeaderboardAfterTeacherEdit([], studentId);
      if (typeof FirebaseService.fetchAccountDirectoryForTeacher === 'function') {
        try { this.teacherAccountDirectory = await FirebaseService.fetchAccountDirectoryForTeacher(); } catch (e) { /* ignore */ }
      }
      this.renderTeacherStudentsTable();
      this.renderTeacherSkillsTable();
      this.renderTeacherUnitScoresTable();
      soundFX.playSelect();
      if (res.unlockedForReRegister) {
        this.toast(`🗑️ ลบการลงทะเบียนของ ${label} และปลดล็อกรหัสให้ลงทะเบียนใหม่ได้ทันทีแล้ว`);
      } else {
        this.toast(`🗑️ ลบข้อมูลการลงทะเบียน คะแนน และใบงานของ ${label} เรียบร้อยแล้ว`);
      }
      if (res.authCleanupCommand) {
        this.showTeacherAdminCommand(
          `🗑️ คำสั่งลบบัญชี Login (Firebase Auth) ของ ${label}`,
          'ระบบลบข้อมูลโปรไฟล์ คะแนน และใบงานบน Cloud Firestore เรียบร้อยแล้ว — หากต้องการลบบัญชี Login ใน Firebase Auth ด้วย (เพื่อให้นักศึกษาลงทะเบียนรหัสเดิมใหม่ได้) ให้รันคำสั่งด้านล่างใน Terminal:',
          res.authCleanupCommand
        );
      }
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
