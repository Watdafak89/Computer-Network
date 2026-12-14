/**
 * NetQuest 16-Bit: Firebase Auth & Cloud Firestore Service (with Local Auth Fallback)
 * Authenticates students via Student ID + Password mapped to <studentId>@student.netquest.local
 */
(function (global) {
  'use strict';

  const CONFIG_OVERRIDE_KEY = 'netquest_firebase_config_override_v1';
  const LOCAL_ACCOUNTS_KEY = 'netquest_local_accounts_v1';
  const LOCAL_SESSION_KEY = 'netquest_local_session_v1';
  const LOCAL_BACKUP_PREFIX = 'netquest_state_backup_';
  const CUSTOM_Q_KEY = 'netquest_16bit_custom_q_v1';

  function simpleHash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'h_' + (h >>> 0).toString(16);
  }

  function sanitizeStudentId(raw) {
    return String(raw || '')
      .trim()
      .replace(/\s+/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function studentIdToEmailForSlot(cleanId, slot = 0) {
    const trimmed = String(cleanId || '').trim();
    if (trimmed.includes('@')) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed.toLowerCase() : null;
    }
    const base = sanitizeStudentId(trimmed).toLowerCase();
    if (!base || base.length < 4) return null;
    const safeSlot = Math.max(0, Math.min(100, Math.floor(Number(slot) || 0)));
    return safeSlot > 0 ? `${base}_v${safeSlot}@student.netquest.local` : `${base}@student.netquest.local`;
  }

  function studentIdToEmail(studentId) {
    return studentIdToEmailForSlot(studentId, 0);
  }

  function parseFirebaseConfigInput(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return { ok: false, error: 'กรุณาวางข้อมูล firebaseConfig ก่อนบันทึก' };

    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return { ok: true, config: parsed };
      }
    } catch (e) { /* try extracting JS object properties */ }

    const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];
    const cfg = {};
    keys.forEach((k) => {
      const rx = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`);
      const m = rx.exec(text);
      if (m && m[1]) cfg[k] = m[1].trim();
    });

    if (!cfg.apiKey || !cfg.projectId) {
      return { ok: false, error: 'ไม่พบค่า apiKey และ projectId ในข้อความที่วาง กรุณาคัดลอกบล็อก firebaseConfig ให้ครบถ้วน' };
    }
    if (!cfg.authDomain) cfg.authDomain = `${cfg.projectId}.firebaseapp.com`;
    return { ok: true, config: cfg };
  }

  function translateFirebaseError(err) {
    const code = (err && err.code) ? String(err.code) : '';
    const msg = (err && err.message) ? String(err.message) : '';
    if (code.includes('email-already-in-use')) {
      return 'รหัสนักศึกษานี้ถูกลงทะเบียนแล้ว! กรุณากดแท็บ "เข้าสู่ระบบ" เพื่อล็อกอิน';
    }
    if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('invalid-login-credentials')) {
      return 'รหัสนักศึกษาหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
    }
    if (code.includes('user-not-found')) {
      return 'ไม่พบรหัสนักศึกษานี้ในระบบ กรุณาลงทะเบียนนักศึกษาใหม่ก่อน';
    }
    if (code.includes('weak-password')) {
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    }
    if (code.includes('operation-not-allowed')) {
      return 'ยังไม่ได้เปิดใช้งาน Email/Password ใน Firebase Authentication (กรุณาแจ้งครูผู้สอน)';
    }
    if (code.includes('permission-denied')) {
      return 'ไม่มีสิทธิ์ดำเนินการใน Cloud Firestore (การจัดการข้อสอบส่วนกลางต้องใช้บัญชีครูผู้สอนที่มีสิทธิ์ teacher: true)';
    }
    if (code.includes('network-request-failed')) {
      return 'เชื่อมต่ออินเทอร์เน็ตหรือเซิร์ฟเวอร์ Firebase ไม่สำเร็จ';
    }
    if (code.includes('too-many-requests')) {
      return 'ลองเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่';
    }
    return msg || 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล';
  }

  function extractStateWithProfile(docData, user, fallbackStudentId) {
    const baseState = (docData && docData.state && typeof docData.state === 'object')
      ? { ...docData.state }
      : null;
    const rawProf = (baseState && baseState.profile && typeof baseState.profile === 'object')
      ? baseState.profile
      : {};
    const resolvedName = String(rawProf.name || (docData && docData.name) || (user && user.displayName) || '').trim();
    const resolvedSid = String(rawProf.studentId || (docData && docData.studentId) || fallbackStudentId || '').trim();
    const resolvedRoom = String(rawProf.classRoom || (docData && docData.classRoom) || 'ห้อง 2/1').trim();
    const resolvedClass = String(rawProf.heroClass || (docData && docData.heroClass) || 'paladin');
    const isCreated = Boolean(rawProf.created || resolvedName.length > 0);

    if (!baseState && !isCreated) {
      return null;
    }

    return {
      ...(baseState || {}),
      profile: {
        ...rawProf,
        name: resolvedName,
        studentId: resolvedSid,
        classRoom: resolvedRoom,
        heroClass: resolvedClass,
        created: isCreated
      }
    };
  }

  const FirebaseService = {
    mode: 'local', // 'firebase' | 'local'
    auth: null,
    db: null,
    configSource: 'none',
    activeConfig: null,
    saveTimer: null,
    _pendingWriteFn: null,
    _pendingSavePromise: null,
    _authBusy: false,
    authUnsubscribe: null,
    lastFetchStudentsError: null,

    getEffectiveConfig() {
      try {
        const overrideRaw = localStorage.getItem(CONFIG_OVERRIDE_KEY);
        if (overrideRaw) {
          const parsed = JSON.parse(overrideRaw);
          if (parsed && parsed.apiKey && parsed.projectId) {
            return { config: parsed, source: 'browser' };
          }
        }
      } catch (e) { /* ignore */ }

      const fileCfg = global.NETQUEST_FIREBASE_CONFIG;
      if (fileCfg && fileCfg.apiKey && fileCfg.projectId) {
        return { config: fileCfg, source: 'file' };
      }
      return { config: null, source: 'none' };
    },

    init() {
      const { config, source } = this.getEffectiveConfig();
      this.activeConfig = config;
      this.configSource = source;

      if (config && global.firebase && typeof global.firebase.initializeApp === 'function') {
        try {
          if (!global.firebase.apps || global.firebase.apps.length === 0) {
            global.firebase.initializeApp(config);
          }
          this.auth = global.firebase.auth();
          try {
            this.auth.setPersistence(global.firebase.auth.Auth.Persistence.SESSION).catch(() => {});
          } catch (e) { /* ignore */ }
          this.db = global.firebase.firestore();
          this.mode = 'firebase';
          return { mode: this.mode, projectId: config.projectId, source };
        } catch (err) {
          console.warn('Firebase init failed, falling back to Local Mode:', err);
        }
      }

      this.auth = null;
      this.db = null;
      this.mode = 'local';
      return { mode: 'local', projectId: null, source };
    },

    isCloud() {
      return this.mode === 'firebase' && Boolean(this.auth) && Boolean(this.db);
    },

    getActiveConfigInfo() {
      return {
        mode: this.mode,
        source: this.configSource,
        projectId: this.activeConfig ? this.activeConfig.projectId : '',
        hasSdk: Boolean(global.firebase)
      };
    },

    saveRuntimeConfig(rawText) {
      const res = parseFirebaseConfigInput(rawText);
      if (!res.ok) return res;
      localStorage.setItem(CONFIG_OVERRIDE_KEY, JSON.stringify(res.config));
      return { ok: true, config: res.config };
    },

    clearRuntimeConfig() {
      localStorage.removeItem(CONFIG_OVERRIDE_KEY);
    },

    /* ---------------- LOCAL ACCOUNTS STORAGE ---------------- */
    getLocalAccounts() {
      try {
        return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '{}');
      } catch (e) {
        return {};
      }
    },

    saveLocalAccounts(map) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(map));
    },

    /* ---------------- AUTHENTICATION ---------------- */
    async getAccountDirectory(studentId) {
      if (!this.isCloud()) return null;
      const raw = String(studentId || '').trim();
      if (!raw || raw.includes('@')) return null;
      const key = sanitizeStudentId(raw).toLowerCase();
      if (!key || key.length < 4 || key.length > 40) return null;
      try {
        const snap = await this.db.collection('accountDirectory').doc(key).get();
        return snap.exists ? snap.data() : null;
      } catch (err) {
        return null;
      }
    },

    async fetchAccountDirectoryForTeacher() {
      if (!this.isCloud() || !this.db || !this.auth || !this.auth.currentUser) return [];
      try {
        const snap = await this.db.collection('accountDirectory').get();
        const list = [];
        snap.forEach((doc) => {
          const d = doc.data();
          if (d) {
            list.push({
              id: doc.id,
              studentId: d.studentId || doc.id,
              authSlot: typeof d.authSlot === 'number' ? d.authSlot : 0,
              activeUid: d.activeUid || '',
              status: d.status || 'active'
            });
          }
        });
        return list.sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || ''), 'en', { numeric: true }));
      } catch (err) {
        console.warn('[NetQuest] fetchAccountDirectoryForTeacher warning:', err);
        return [];
      }
    },

    onAuthReady(callback) {
      if (this.authUnsubscribe) {
        this.authUnsubscribe();
        this.authUnsubscribe = null;
      }

      if (this.isCloud()) {
        this.authUnsubscribe = this.auth.onAuthStateChanged(async (user) => {
          if (this._authBusy) return;
          let tabAuthed = false;
          try { tabAuthed = sessionStorage.getItem('netquest_tab_authed_v1') === '1'; } catch (e) { /* ignore */ }
          if (!user || !tabAuthed) {
            if (user && !tabAuthed) {
              try { await this.auth.signOut(); } catch (e) { /* ignore */ }
            }
            callback(null);
            return;
          }
          const emailPrefix = (user.email || '').split('@')[0];
          const baseId = emailPrefix.replace(/_v\d+$/, '');
          let isTeacher = false;
          try {
            const tokenRes = await user.getIdTokenResult(true);
            isTeacher = Boolean(tokenRes && tokenRes.claims && tokenRes.claims.teacher === true);
          } catch (e) {
            try {
              const cachedRes = await user.getIdTokenResult(false);
              isTeacher = Boolean(cachedRes && cachedRes.claims && cachedRes.claims.teacher === true);
            } catch (e2) { /* ignore */ }
          }

          if (!isTeacher && baseId) {
            const dir = await this.getAccountDirectory(baseId);
            if (dir && (dir.status === 'deleted' || (dir.activeUid && dir.activeUid !== user.uid))) {
              try { await this.auth.signOut(); } catch (e) { /* ignore */ }
              try { sessionStorage.removeItem('netquest_tab_authed_v1'); } catch (e) { /* ignore */ }
              callback(null);
              return;
            }
          }

          try {
            const snap = await this.db.collection('students').doc(user.uid).get();
            if (snap.exists) {
              const doc = snap.data();
              const resolvedState = extractStateWithProfile(doc, user, baseId);
              callback({
                uid: user.uid,
                studentId: doc.studentId || baseId,
                isTeacher,
                state: resolvedState
              });
              return;
            }
          } catch (err) {
            console.warn('Failed reading Firestore student doc:', err);
          }

          // Fallback to local backup if offline or new doc
          let backupState = null;
          try {
            const raw = localStorage.getItem(LOCAL_BACKUP_PREFIX + user.uid);
            if (raw) backupState = JSON.parse(raw);
          } catch (e) { /* ignore */ }

          callback({
            uid: user.uid,
            studentId: baseId,
            isTeacher,
            state: extractStateWithProfile(backupState ? { state: backupState } : null, user, baseId)
          });
        });
        return;
      }

      // Local Mode session check (only restore if already signed in within this browser tab)
      try {
        const tabAuthed = sessionStorage.getItem('netquest_tab_authed_v1') === '1';
        const sid = tabAuthed ? localStorage.getItem(LOCAL_SESSION_KEY) : null;
        if (sid) {
          const accounts = this.getLocalAccounts();
          const acc = accounts[sid];
          if (acc) {
            callback({
              uid: acc.uid,
              studentId: acc.studentId,
              isTeacher: sid.startsWith('teacher'),
              state: acc.state || null
            });
            return;
          }
        }
      } catch (e) { /* ignore */ }
      callback(null);
    },

    async refreshTeacherClaim() {
      if (!this.isCloud() || !this.auth.currentUser) return false;
      try {
        const tokenRes = await this.auth.currentUser.getIdTokenResult(true);
        return Boolean(tokenRes && tokenRes.claims && tokenRes.claims.teacher === true);
      } catch (e) {
        return false;
      }
    },

    async registerStudent({ studentId, password, name, classRoom, heroClass, initialState }) {
      const cleanId = sanitizeStudentId(studentId).slice(0, 40);
      const email = studentIdToEmailForSlot(cleanId, 0);
      if (!email) {
        return { ok: false, error: 'รหัสนักศึกษาต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 4 หลัก' };
      }
      if (!password || password.length < 6) {
        return { ok: false, error: 'รหัสผ่าน (PIN) ต้องมีอย่างน้อย 6 ตัวอักษร' };
      }
      if (!name || !name.trim()) {
        return { ok: false, error: 'กรุณากรอกชื่อ-นามสกุลผู้เรียน' };
      }

      const cleanName = name.trim().slice(0, 120);
      const cleanRoom = (classRoom || 'ห้อง 2/1').trim().slice(0, 40);
      const stateToSave = {
        ...initialState,
        profile: {
          ...(initialState.profile || {}),
          name: cleanName,
          studentId: cleanId,
          classRoom: cleanRoom,
          heroClass: heroClass || 'paladin',
          created: true
        }
      };

      const summary = {
        studentId: cleanId,
        name: cleanName,
        classRoom: cleanRoom,
        heroClass: heroClass || 'paladin',
        level: 1,
        xp: stateToSave.xp || 0,
        unitsCleared: 0,
        badgeCount: Array.isArray(stateToSave.badges) ? stateToSave.badges.length : 1,
        arcadeHighScore: 0,
        updatedAt: new Date().toISOString().slice(0, 10)
      };

      if (this.isCloud()) {
        this._authBusy = true;
        let createdUser = null;
        try {
          const dir = await this.getAccountDirectory(cleanId);
          const slot = (dir && typeof dir.authSlot === 'number') ? dir.authSlot : 0;
          const slotEmail = studentIdToEmailForSlot(cleanId, slot);
          if (!slotEmail) {
            return { ok: false, error: 'รหัสนักศึกษาต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 4 หลัก' };
          }
          const cred = await this.auth.createUserWithEmailAndPassword(slotEmail, password);
          createdUser = cred.user;
          const uid = cred.user.uid;
          try {
            await cred.user.updateProfile({ displayName: cleanName });
          } catch (e) { /* non-fatal */ }
          await this.db.collection('students').doc(uid).set({
            uid,
            ...summary,
            state: stateToSave,
            createdAtServer: global.firebase.firestore.FieldValue.serverTimestamp(),
            updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          });
          if (dir && dir.status === 'deleted' && slot >= 1) {
            await this.db.collection('accountDirectory').doc(cleanId.toLowerCase()).update({
              studentId: dir.studentId || cleanId,
              authSlot: slot,
              activeUid: uid,
              status: 'active',
              updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
            });
          }
          localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(stateToSave));
          try { sessionStorage.setItem('netquest_tab_authed_v1', '1'); } catch (e) { /* ignore */ }
          return { ok: true, uid, studentId: cleanId, isTeacher: false, state: stateToSave };
        } catch (err) {
          if (createdUser) {
            try { await createdUser.delete(); } catch (e) { /* ignore cleanup error */ }
          }
          return { ok: false, error: translateFirebaseError(err) };
        } finally {
          this._authBusy = false;
        }
      }

      // Local Mode Registration
      const key = cleanId.toLowerCase();
      const accounts = this.getLocalAccounts();
      if (accounts[key]) {
        return { ok: false, error: 'รหัสนักศึกษานี้ถูกลงทะเบียนแล้ว! กรุณากดแท็บ "เข้าสู่ระบบ" เพื่อล็อกอิน' };
      }
      const uid = `local_${key}`;
      accounts[key] = {
        uid,
        studentId: cleanId,
        passHash: simpleHash(password),
        summary,
        state: stateToSave
      };
      this.saveLocalAccounts(accounts);
      localStorage.setItem(LOCAL_SESSION_KEY, key);
      try { sessionStorage.setItem('netquest_tab_authed_v1', '1'); } catch (e) { /* ignore */ }
      return { ok: true, uid, studentId: cleanId, isTeacher: key.startsWith('teacher'), state: stateToSave };
    },

    async loginStudent({ studentId, password }) {
      const rawInput = String(studentId || '').trim();
      const isRawEmail = rawInput.includes('@');
      let email = studentIdToEmailForSlot(rawInput, 0);
      const cleanId = isRawEmail ? rawInput.split('@')[0] : sanitizeStudentId(rawInput);
      if (!email) {
        return { ok: false, error: 'กรุณากรอกรหัสนักศึกษาหรืออีเมลครูผู้สอนให้ถูกต้อง' };
      }
      if (!password) {
        return { ok: false, error: 'กรุณากรอกรหัสผ่าน' };
      }

      if (this.isCloud()) {
        this._authBusy = true;
        try {
          let dir = null;
          if (!isRawEmail) {
            dir = await this.getAccountDirectory(cleanId);
            if (dir && dir.status === 'deleted') {
              return {
                ok: false,
                error: 'บัญชีรหัสนักศึกษานี้ถูกลบหรือปลดล็อกการลงทะเบียนโดยครูผู้สอนแล้ว กรุณากดแท็บ "ลงทะเบียนนักศึกษาใหม่" เพื่อสมัครใหม่'
              };
            }
            const slot = (dir && typeof dir.authSlot === 'number') ? dir.authSlot : 0;
            email = studentIdToEmailForSlot(cleanId, slot);
            if (!email) {
              return { ok: false, error: 'กรุณากรอกรหัสนักศึกษาหรืออีเมลครูผู้สอนให้ถูกต้อง' };
            }
          }
          const cred = await this.auth.signInWithEmailAndPassword(email, password);
          const uid = cred.user.uid;
          let isTeacher = false;
          try {
            const tokenRes = await cred.user.getIdTokenResult(true);
            isTeacher = Boolean(tokenRes && tokenRes.claims && tokenRes.claims.teacher === true);
          } catch (e) { /* ignore */ }

          if (!isTeacher) {
            const userEmailLower = String(cred.user.email || '').toLowerCase();
            if (isRawEmail && userEmailLower.endsWith('@student.netquest.local')) {
              const baseId = userEmailLower.split('@')[0].replace(/_v\d+$/, '');
              dir = await this.getAccountDirectory(baseId);
            }
            if (dir && dir.status === 'deleted') {
              try { await this.auth.signOut(); } catch (e) { /* ignore */ }
              return {
                ok: false,
                error: 'บัญชีรหัสนักศึกษานี้ถูกลบหรือปลดล็อกการลงทะเบียนโดยครูผู้สอนแล้ว กรุณากดแท็บ "ลงทะเบียนนักศึกษาใหม่" เพื่อสมัครใหม่'
              };
            }
            if (dir && dir.activeUid && dir.activeUid !== uid) {
              try { await this.auth.signOut(); } catch (e) { /* ignore */ }
              return {
                ok: false,
                error: 'บัญชีรหัสนักศึกษานี้มีการเปลี่ยนรหัสผ่านโดยครูผู้สอนแล้ว กรุณาเข้าสู่ระบบด้วยรหัสนักศึกษาและรหัสผ่านใหม่'
              };
            }
          }

          let docData = null;
          try {
            const snap = await this.db.collection('students').doc(uid).get();
            if (snap.exists) docData = snap.data();
          } catch (e) { /* handled below */ }
          let resolvedState = extractStateWithProfile(docData, cred.user, (docData && docData.studentId) || cleanId);
          if (!resolvedState) {
            try {
              const rawBak = localStorage.getItem(LOCAL_BACKUP_PREFIX + uid);
              if (rawBak) {
                resolvedState = extractStateWithProfile({ state: JSON.parse(rawBak) }, cred.user, cleanId);
              }
            } catch (e) { /* ignore */ }
          }
          try { sessionStorage.setItem('netquest_tab_authed_v1', '1'); } catch (e) { /* ignore */ }
          return {
            ok: true,
            uid,
            studentId: (docData && docData.studentId) || cleanId,
            isTeacher,
            state: resolvedState
          };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        } finally {
          this._authBusy = false;
        }
      }

      // Local Mode Login
      const key = cleanId.toLowerCase();
      const accounts = this.getLocalAccounts();
      const acc = accounts[key];
      if (!acc) {
        return { ok: false, error: 'ไม่พบรหัสนักศึกษานี้ในเครื่อง กรุณากดแท็บ "ลงทะเบียนนักศึกษาใหม่" ก่อน' };
      }
      if (acc.passHash !== simpleHash(password)) {
        return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' };
      }
      localStorage.setItem(LOCAL_SESSION_KEY, key);
      try { sessionStorage.setItem('netquest_tab_authed_v1', '1'); } catch (e) { /* ignore */ }
      return { ok: true, uid: acc.uid, studentId: acc.studentId, isTeacher: key.startsWith('teacher'), state: acc.state };
    },

    async logout() {
      await this.flushSave();
      localStorage.removeItem(LOCAL_SESSION_KEY);
      try { sessionStorage.removeItem('netquest_tab_authed_v1'); } catch (e) { /* ignore */ }
      if (this.isCloud()) {
        try {
          await this.auth.signOut();
        } catch (e) { /* ignore */ }
      }
    },

    /* ---------------- STATE PERSISTENCE ---------------- */
    async flushSave() {
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        if (this._pendingWriteFn) {
          const fn = this._pendingWriteFn;
          this._pendingWriteFn = null;
          await fn();
        }
      }
      if (this._pendingSavePromise) {
        try {
          await this._pendingSavePromise;
        } catch (e) { /* ignore */ }
      }
    },

    saveStudentState(uid, stateObj, summary, immediate = false) {
      if (!uid) return;

      try {
        localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(stateObj));
      } catch (e) { /* ignore */ }

      if (!this.isCloud()) {
        const cleanId = sanitizeStudentId(summary.studentId || uid.replace(/^local_/, '')).toLowerCase();
        const accounts = this.getLocalAccounts();
        if (accounts[cleanId]) {
          accounts[cleanId].summary = summary;
          accounts[cleanId].state = stateObj;
          this.saveLocalAccounts(accounts);
        }
        return;
      }

      const writeFn = () => {
        if (!this.isCloud()) return Promise.resolve();
        const p = this.db.collection('students').doc(uid).set({
          uid,
          ...summary,
          state: stateObj,
          updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch((err) => {
          console.warn('Firestore save warning:', err);
        }).finally(() => {
          if (this._pendingSavePromise === p) this._pendingSavePromise = null;
        });
        this._pendingSavePromise = p;
        return p;
      };

      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      this._pendingWriteFn = writeFn;
      if (immediate) {
        this._pendingWriteFn = null;
        return writeFn();
      }
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        this._pendingWriteFn = null;
        writeFn();
      }, 450);
    },

    /* ---------------- LEADERBOARD & CUSTOM QUESTIONS ---------------- */
    async fetchLeaderboard(fallbackList = []) {
      if (this.isCloud()) {
        try {
          const snap = await this.db.collection('students')
            .orderBy('xp', 'desc')
            .limit(100)
            .get();
          const list = [];
          snap.forEach((doc) => {
            const d = doc.data();
            if (d && d.studentId) {
              list.push({
                name: d.name || d.studentId,
                studentId: d.studentId,
                classRoom: d.classRoom || '-',
                heroClass: d.heroClass || 'paladin',
                level: d.level || 1,
                xp: d.xp || 0,
                unitsCleared: d.unitsCleared || 0,
                badgeCount: d.badgeCount || 0,
                arcadeHighScore: d.arcadeHighScore || 0,
                updatedAt: d.updatedAt || ''
              });
            }
          });
          if (list.length > 0) return list;
        } catch (err) {
          console.warn('Firestore leaderboard fallback:', err);
        }
      }

      // Merge Local accounts + initial/local leaderboard
      const map = new Map();
      (fallbackList || []).forEach((item) => {
        if (item && item.studentId) map.set(String(item.studentId).toLowerCase(), item);
      });
      const accounts = this.getLocalAccounts();
      Object.values(accounts).forEach((acc) => {
        if (acc && acc.summary && acc.summary.studentId) {
          map.set(String(acc.summary.studentId).toLowerCase(), {
            ...acc.summary
          });
        }
      });
      return Array.from(map.values()).sort((a, b) => (b.xp || 0) - (a.xp || 0));
    },

    async fetchCustomQuestions() {
      let localList = [];
      try {
        localList = JSON.parse(localStorage.getItem(CUSTOM_Q_KEY) || '[]');
      } catch (e) { localList = []; }

      if (!this.isCloud()) return localList;

      try {
        const snap = await this.db.collection('customQuestions').get();
        const cloudList = [];
        snap.forEach((doc) => {
          const d = doc.data();
          if (doc.id === 'sys_final_exam_lock' || (d && d.q === '__SYSTEM_FINAL_EXAM_LOCK__')) {
            return;
          }
          if (d && d.q && Array.isArray(d.options)) {
            cloudList.push({ id: doc.id, ...d });
          }
        });
        return cloudList;
      } catch (err) {
        return localList;
      }
    },

    async addCustomQuestion(qObj) {
      if (this.isCloud()) {
        try {
          const docRef = await this.db.collection('customQuestions').add({
            unitId: Number(qObj.unitId),
            q: String(qObj.q || ''),
            options: Array.isArray(qObj.options) ? qObj.options.map(String) : [],
            ans: Number(qObj.ans),
            exp: String(qObj.exp || ''),
            createdAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          });
          return { ok: true, synced: true, id: docRef.id };
        } catch (err) {
          return { ok: false, synced: false, error: translateFirebaseError(err) };
        }
      }

      let localList = [];
      try {
        localList = JSON.parse(localStorage.getItem(CUSTOM_Q_KEY) || '[]');
      } catch (e) { localList = []; }
      localList.push(qObj);
      localStorage.setItem(CUSTOM_Q_KEY, JSON.stringify(localList));
      return { ok: true, synced: false };
    },

    async deleteCustomQuestion(docId, idxFallback = -1) {
      if (this.isCloud()) {
        try {
          await this.db.collection('customQuestions').doc(docId).delete();
          return { ok: true };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }
      if (idxFallback >= 0) {
        try {
          const localList = JSON.parse(localStorage.getItem(CUSTOM_Q_KEY) || '[]');
          localList.splice(idxFallback, 1);
          localStorage.setItem(CUSTOM_Q_KEY, JSON.stringify(localList));
          return { ok: true };
        } catch (e) { /* ignore */ }
      }
      return { ok: false, error: 'ไม่สามารถลบข้อสอบได้' };
    },

    /* ---------------- TEACHER STUDENT MANAGEMENT (RESET EXP / DELETE) ---------------- */
    async fetchAllStudentsForTeacher() {
      this.lastFetchStudentsError = null;
      if (this.isCloud()) {
        try {
          // Fetch all student docs without orderBy('xp') so docs missing `xp` are never silently excluded
          const snap = await this.db.collection('students').get();
          const list = [];
          snap.forEach((doc) => {
            const d = doc.data();
            if (d) {
              const stProf = (d.state && d.state.profile && typeof d.state.profile === 'object') ? d.state.profile : {};
              list.push({
                uid: doc.id,
                studentId: d.studentId || stProf.studentId || doc.id,
                name: d.name || stProf.name || d.studentId || doc.id || '-',
                classRoom: d.classRoom || stProf.classRoom || '-',
                heroClass: d.heroClass || stProf.heroClass || 'paladin',
                level: Number(d.level) || 1,
                xp: Number(d.xp) || 0,
                unitsCleared: Number(d.unitsCleared) || 0,
                badgeCount: Number(d.badgeCount) || 0,
                arcadeHighScore: Number(d.arcadeHighScore) || 0,
                updatedAt: d.updatedAt || '',
                state: d.state || null
              });
            }
          });
          return list.sort((a, b) => (b.xp || 0) - (a.xp || 0));
        } catch (err) {
          console.warn('fetchAllStudentsForTeacher error:', err);
          this.lastFetchStudentsError = translateFirebaseError(err);
          return [];
        }
      }

      const accounts = this.getLocalAccounts();
      return Object.values(accounts)
        .filter((acc) => acc && acc.summary)
        .map((acc) => ({
          uid: acc.uid,
          ...acc.summary,
          state: acc.state || null
        }))
        .sort((a, b) => (b.xp || 0) - (a.xp || 0));
    },

    async resetStudentProgress(targetDoc, mode, freshDefaultState) {
      if (!targetDoc || !targetDoc.uid) {
        return { ok: false, error: 'ไม่พบข้อมูลบัญชีนักศึกษา' };
      }

      const uid = targetDoc.uid;
      const oldState = (targetDoc.state && typeof targetDoc.state === 'object') ? targetDoc.state : {};
      const oldProf = (oldState.profile && typeof oldState.profile === 'object') ? oldState.profile : {};

      const preservedProfile = {
        name: String(oldProf.name || targetDoc.name || targetDoc.studentId || 'ผู้เรียน'),
        studentId: String(oldProf.studentId || targetDoc.studentId || ''),
        classRoom: String(oldProf.classRoom || targetDoc.classRoom || '-'),
        heroClass: String(oldProf.heroClass || targetDoc.heroClass || 'paladin'),
        created: true
      };

      const base = {
        ...freshDefaultState,
        profile: preservedProfile,
        inventory: { ...freshDefaultState.inventory, ...(oldState.inventory || {}) },
        unitProgress: { ...freshDefaultState.unitProgress, ...(oldState.unitProgress || {}) },
        daily: { ...freshDefaultState.daily, ...(oldState.daily || {}) }
      };

      let updatedState;
      let updatedSummary;

      if (mode === 'full') {
        updatedState = {
          ...freshDefaultState,
          profile: preservedProfile,
          xp: 0,
          coins: 0,
          equipment: [],
          badges: [],
          arcadeHighScore: 0
        };
        updatedSummary = {
          studentId: preservedProfile.studentId,
          name: preservedProfile.name,
          classRoom: preservedProfile.classRoom,
          heroClass: preservedProfile.heroClass,
          level: 1,
          xp: 0,
          unitsCleared: 0,
          badgeCount: 0,
          arcadeHighScore: 0,
          updatedAt: new Date().toISOString().slice(0, 10)
        };
      } else if (mode === 'coins') {
        // mode === 'coins' -> Reset only BitCoins to 0 while keeping XP, level, units, badges intact
        const keepXp = typeof oldState.xp === 'number' ? oldState.xp : Number(targetDoc.xp || 0);
        updatedState = {
          ...base,
          xp: keepXp,
          coins: 0,
          hp: typeof oldState.hp === 'number' ? oldState.hp : freshDefaultState.hp,
          equipment: Array.isArray(oldState.equipment) ? [...oldState.equipment] : [],
          badges: Array.isArray(oldState.badges) ? [...oldState.badges] : ['first_login'],
          arcadeHighScore: typeof oldState.arcadeHighScore === 'number' ? oldState.arcadeHighScore : 0,
          crt: Boolean(oldState.crt)
        };
        updatedSummary = {
          studentId: preservedProfile.studentId,
          name: preservedProfile.name,
          classRoom: preservedProfile.classRoom,
          heroClass: preservedProfile.heroClass,
          level: Number(targetDoc.level || 1),
          xp: keepXp,
          unitsCleared: Number(targetDoc.unitsCleared || 0),
          badgeCount: Array.isArray(updatedState.badges) ? updatedState.badges.length : Number(targetDoc.badgeCount || 0),
          arcadeHighScore: updatedState.arcadeHighScore,
          updatedAt: new Date().toISOString().slice(0, 10)
        };
      } else {
        // mode === 'exp' -> Reset only EXP & Level while keeping profile, units, coins, badges intact
        updatedState = {
          ...base,
          coins: typeof oldState.coins === 'number' ? oldState.coins : freshDefaultState.coins,
          hp: typeof oldState.hp === 'number' ? oldState.hp : freshDefaultState.hp,
          equipment: Array.isArray(oldState.equipment) ? [...oldState.equipment] : [],
          badges: Array.isArray(oldState.badges) ? [...oldState.badges] : ['first_login'],
          arcadeHighScore: typeof oldState.arcadeHighScore === 'number' ? oldState.arcadeHighScore : 0,
          crt: Boolean(oldState.crt),
          xp: 0
        };
        updatedSummary = {
          studentId: preservedProfile.studentId,
          name: preservedProfile.name,
          classRoom: preservedProfile.classRoom,
          heroClass: preservedProfile.heroClass,
          level: 1,
          xp: 0,
          unitsCleared: Number(targetDoc.unitsCleared || 0),
          badgeCount: Array.isArray(updatedState.badges) ? updatedState.badges.length : Number(targetDoc.badgeCount || 0),
          arcadeHighScore: updatedState.arcadeHighScore,
          updatedAt: new Date().toISOString().slice(0, 10)
        };
      }

      if (this.isCloud()) {
        try {
          await this.db.collection('students').doc(uid).set({
            uid,
            ...updatedSummary,
            state: updatedState,
            updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          try {
            localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
          } catch (e) { /* ignore */ }
          if (mode === 'full') {
            try { await this.deleteStudentSkillSubmissions(uid); } catch (e) { /* non-fatal */ }
            try {
              localStorage.removeItem(`netquest_boss_streak_${uid}`);
              if (preservedProfile.studentId) localStorage.removeItem(`netquest_boss_streak_${preservedProfile.studentId}`);
            } catch (e) { /* ignore */ }
          }
          return { ok: true, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      // Local Mode
      const key = sanitizeStudentId(preservedProfile.studentId || uid.replace(/^local_/, '')).toLowerCase();
      const accounts = this.getLocalAccounts();
      if (!accounts[key]) {
        return { ok: false, error: 'ไม่พบบัญชีนักศึกษาในเครื่องนี้' };
      }
      accounts[key].summary = updatedSummary;
      accounts[key].state = updatedState;
      this.saveLocalAccounts(accounts);
      try {
        localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
      } catch (e) { /* ignore */ }
      if (mode === 'full') {
        try { await this.deleteStudentSkillSubmissions(uid); } catch (e) { /* non-fatal */ }
        try {
          localStorage.removeItem(`netquest_boss_streak_${uid}`);
          if (preservedProfile.studentId) localStorage.removeItem(`netquest_boss_streak_${preservedProfile.studentId}`);
        } catch (e) { /* ignore */ }
      }
      return { ok: true, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
    },

    async deleteStudentSkillSubmissions(uid) {
      if (!uid) return { ok: true, deletedCount: 0 };
      let deletedCount = 0;

      if (this.isCloud() && this.auth && this.auth.currentUser) {
        try {
          const snap = await this.db.collection('skillSubmissions')
            .where('uid', '==', uid)
            .get();
          if (!snap.empty) {
            await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
            deletedCount = snap.size;
          }
        } catch (err) {
          console.warn('[NetQuest] deleteStudentSkillSubmissions cloud warning:', err);
        }
      }

      const localMap = this.getLocalSkillSubmissions();
      let localChanged = false;
      Object.keys(localMap).forEach((docId) => {
        const item = localMap[docId];
        if ((item && item.uid === uid) || docId.startsWith(`${uid}_u`)) {
          delete localMap[docId];
          localChanged = true;
          if (!this.isCloud()) deletedCount++;
        }
      });
      if (localChanged) {
        this.saveLocalSkillSubmissions(localMap);
      }
      return { ok: true, deletedCount };
    },

    async resetAllStudentsProgress(studentDocs, mode, createFreshStateFn) {
      const list = Array.isArray(studentDocs) ? studentDocs : [];
      let successCount = 0;
      let failCount = 0;
      const updatedMap = {};
      const chunkSize = 5;
      for (let i = 0; i < list.length; i += chunkSize) {
        const chunk = list.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map((doc) => this.resetStudentProgress(doc, mode, createFreshStateFn()))
        );
        results.forEach((res) => {
          if (res.ok && res.updatedDoc) {
            successCount++;
            updatedMap[res.updatedDoc.uid] = res.updatedDoc;
          } else {
            failCount++;
          }
        });
      }
      return { ok: failCount === 0, successCount, failCount, updatedMap };
    },

    async setStudentBadge(targetDoc, badgeId, grant, freshDefaultState) {
      if (!targetDoc || !targetDoc.uid || !badgeId) {
        return { ok: false, error: 'ไม่พบข้อมูลบัญชีนักศึกษาหรือรหัสเหรียญตรา' };
      }

      const uid = targetDoc.uid;
      const shouldGrant = Boolean(grant);

      const buildUpdatedPayload = (sourceDoc) => {
        const oldState = (sourceDoc && sourceDoc.state && typeof sourceDoc.state === 'object') ? sourceDoc.state : {};
        const oldProf = (oldState.profile && typeof oldState.profile === 'object') ? oldState.profile : {};

        const preservedProfile = {
          name: String(oldProf.name || sourceDoc.name || sourceDoc.studentId || 'ผู้เรียน'),
          studentId: String(oldProf.studentId || sourceDoc.studentId || ''),
          classRoom: String(oldProf.classRoom || sourceDoc.classRoom || '-'),
          heroClass: String(oldProf.heroClass || sourceDoc.heroClass || 'paladin'),
          created: true
        };

        const existingBadges = Array.isArray(oldState.badges) ? [...oldState.badges] : ['first_login'];
        const badgeSet = new Set(existingBadges);
        if (shouldGrant) badgeSet.add(badgeId);
        else badgeSet.delete(badgeId);
        const updatedBadges = [...badgeSet];

        const updatedState = {
          ...freshDefaultState,
          profile: preservedProfile,
          xp: Math.max(0, Math.round(Number(typeof oldState.xp === 'number' ? oldState.xp : (sourceDoc.xp || 0)))),
          coins: Math.max(0, Math.round(Number(typeof oldState.coins === 'number' ? oldState.coins : freshDefaultState.coins))),
          hp: Math.max(0, Math.round(Number(typeof oldState.hp === 'number' ? oldState.hp : freshDefaultState.hp))),
          inventory: { ...freshDefaultState.inventory, ...(oldState.inventory || {}) },
          equipment: Array.isArray(oldState.equipment) ? [...oldState.equipment] : [],
          badges: updatedBadges,
          unitProgress: { ...freshDefaultState.unitProgress, ...(oldState.unitProgress || {}) },
          daily: { ...freshDefaultState.daily, ...(oldState.daily || {}) },
          arcadeHighScore: Math.max(0, Math.round(Number(typeof oldState.arcadeHighScore === 'number' ? oldState.arcadeHighScore : (sourceDoc.arcadeHighScore || 0)))),
          crt: Boolean(oldState.crt)
        };

        const clearedUnits = Object.values(updatedState.unitProgress).filter((u) => u && u.bossCleared).length;
        const updatedSummary = {
          studentId: preservedProfile.studentId,
          name: preservedProfile.name,
          classRoom: preservedProfile.classRoom,
          heroClass: preservedProfile.heroClass,
          level: Math.max(1, Math.min(10, Number(sourceDoc.level || 1))),
          xp: updatedState.xp,
          unitsCleared: Math.max(0, Math.min(10, clearedUnits || Number(sourceDoc.unitsCleared || 0))),
          badgeCount: updatedBadges.length,
          arcadeHighScore: updatedState.arcadeHighScore,
          updatedAt: new Date().toISOString().slice(0, 10)
        };

        return { updatedState, updatedSummary };
      };

      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่มอบเหรียญตราได้' };
          }
          const snap = await this.db.collection('students').doc(uid).get();
          const latestDoc = snap.exists ? { uid, ...snap.data() } : targetDoc;
          const { updatedState, updatedSummary } = buildUpdatedPayload(latestDoc);

          await this.db.collection('students').doc(uid).set({
            uid,
            ...updatedSummary,
            state: updatedState,
            updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          try {
            localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
          } catch (e) { /* ignore */ }
          return { ok: true, granted: shouldGrant, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      // Local Mode
      const key = sanitizeStudentId(targetDoc.studentId || uid.replace(/^local_/, '')).toLowerCase();
      const accounts = this.getLocalAccounts();
      if (!accounts[key]) {
        return { ok: false, error: 'ไม่พบบัญชีนักศึกษาในเครื่องนี้' };
      }
      const latestDoc = { uid, ...(accounts[key].summary || {}), state: accounts[key].state || null };
      const { updatedState, updatedSummary } = buildUpdatedPayload(latestDoc);
      accounts[key].summary = updatedSummary;
      accounts[key].state = updatedState;
      this.saveLocalAccounts(accounts);
      try {
        localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
      } catch (e) { /* ignore */ }
      return { ok: true, granted: shouldGrant, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
    },

    async setStudentAffectiveScore(targetDoc, score, freshDefaultState) {
      if (!targetDoc || !targetDoc.uid) {
        return { ok: false, error: 'ไม่พบข้อมูลบัญชีนักศึกษา' };
      }

      const uid = targetDoc.uid;
      const numVal = Number(score);
      const cleanScore = Number.isFinite(numVal)
        ? Math.round(Math.max(0, Math.min(20, numVal)) * 100) / 100
        : 0;

      const buildUpdatedPayload = (sourceDoc) => {
        const oldState = (sourceDoc && sourceDoc.state && typeof sourceDoc.state === 'object') ? sourceDoc.state : {};
        const oldProf = (oldState.profile && typeof oldState.profile === 'object') ? oldState.profile : {};

        const preservedProfile = {
          name: String(oldProf.name || sourceDoc.name || sourceDoc.studentId || 'ผู้เรียน'),
          studentId: String(oldProf.studentId || sourceDoc.studentId || ''),
          classRoom: String(oldProf.classRoom || sourceDoc.classRoom || '-'),
          heroClass: String(oldProf.heroClass || sourceDoc.heroClass || 'paladin'),
          created: true
        };

        const existingBadges = Array.isArray(oldState.badges) ? [...oldState.badges] : [];
        const mergedUnits = { ...freshDefaultState.unitProgress };
        if (oldState.unitProgress && typeof oldState.unitProgress === 'object') {
          for (let i = 1; i <= 10; i++) {
            const rawU = oldState.unitProgress[i] || oldState.unitProgress[String(i)];
            if (rawU && typeof rawU === 'object') {
              mergedUnits[i] = { ...freshDefaultState.unitProgress[i], ...rawU };
            }
          }
        }
        mergedUnits[10] = {
          ...(mergedUnits[10] || freshDefaultState.unitProgress[10]),
          affectiveScore: cleanScore
        };

        const updatedState = {
          profile: preservedProfile,
          xp: Math.max(0, Math.round(Number(typeof oldState.xp === 'number' ? oldState.xp : (sourceDoc.xp || 0)))),
          coins: Math.max(0, Math.round(Number(typeof oldState.coins === 'number' ? oldState.coins : freshDefaultState.coins))),
          hp: Math.max(0, Math.round(Number(typeof oldState.hp === 'number' ? oldState.hp : freshDefaultState.hp))),
          inventory: {
            potion: Number(oldState.inventory?.potion ?? freshDefaultState.inventory.potion),
            analyzer: Number(oldState.inventory?.analyzer ?? freshDefaultState.inventory.analyzer),
            clock: Number(oldState.inventory?.clock ?? freshDefaultState.inventory.clock),
            shield: Number(oldState.inventory?.shield ?? freshDefaultState.inventory.shield)
          },
          equipment: Array.isArray(oldState.equipment) ? [...oldState.equipment] : [],
          badges: existingBadges,
          unitProgress: mergedUnits,
          daily: { ...freshDefaultState.daily, ...(oldState.daily || {}) },
          arcadeHighScore: Math.max(0, Math.round(Number(typeof oldState.arcadeHighScore === 'number' ? oldState.arcadeHighScore : (sourceDoc.arcadeHighScore || 0)))),
          crt: Boolean(oldState.crt)
        };

        const clearedUnits = Object.values(updatedState.unitProgress).filter((u) => u && u.bossCleared).length;
        const updatedSummary = {
          studentId: preservedProfile.studentId,
          name: preservedProfile.name,
          classRoom: preservedProfile.classRoom,
          heroClass: preservedProfile.heroClass,
          level: Math.max(1, Math.min(10, Number(sourceDoc.level || 1))),
          xp: updatedState.xp,
          unitsCleared: Math.max(0, Math.min(10, clearedUnits || Number(sourceDoc.unitsCleared || 0))),
          badgeCount: existingBadges.length,
          arcadeHighScore: updatedState.arcadeHighScore,
          updatedAt: new Date().toISOString().slice(0, 10)
        };

        return { updatedState, updatedSummary };
      };

      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่บันทึกคะแนนจิตพิสัยได้' };
          }
          const snap = await this.db.collection('students').doc(uid).get();
          const latestDoc = snap.exists ? { uid, ...snap.data() } : targetDoc;
          const { updatedState, updatedSummary } = buildUpdatedPayload(latestDoc);

          await this.db.collection('students').doc(uid).set({
            uid,
            ...updatedSummary,
            state: updatedState,
            updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          try {
            localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
          } catch (e) { /* ignore */ }
          return { ok: true, score: cleanScore, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      // Local Mode
      const key = sanitizeStudentId(targetDoc.studentId || uid.replace(/^local_/, '')).toLowerCase();
      const accounts = this.getLocalAccounts();
      if (!accounts[key]) {
        return { ok: false, error: 'ไม่พบบัญชีนักศึกษาในเครื่องนี้' };
      }
      const latestDoc = { uid, ...(accounts[key].summary || {}), state: accounts[key].state || null };
      const { updatedState, updatedSummary } = buildUpdatedPayload(latestDoc);
      accounts[key].summary = updatedSummary;
      accounts[key].state = updatedState;
      this.saveLocalAccounts(accounts);
      try {
        localStorage.setItem(LOCAL_BACKUP_PREFIX + uid, JSON.stringify(updatedState));
      } catch (e) { /* ignore */ }
      return { ok: true, score: cleanScore, updatedDoc: { uid, ...updatedSummary, state: updatedState } };
    },

    async setAllStudentsAffectiveScore(studentDocs, score, createFreshStateFn) {
      const list = Array.isArray(studentDocs) ? studentDocs : [];
      const numVal = Number(score);
      const cleanScore = Number.isFinite(numVal)
        ? Math.round(Math.max(0, Math.min(20, numVal)) * 100) / 100
        : 0;
      let successCount = 0;
      let failCount = 0;
      const updatedMap = {};
      const chunkSize = 5;
      for (let i = 0; i < list.length; i += chunkSize) {
        const chunk = list.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map((doc) => this.setStudentAffectiveScore(doc, cleanScore, createFreshStateFn()))
        );
        results.forEach((res) => {
          if (res.ok && res.updatedDoc) {
            successCount++;
            updatedMap[res.updatedDoc.uid] = res.updatedDoc;
          } else {
            failCount++;
          }
        });
      }
      return { ok: failCount === 0, successCount, failCount, score: cleanScore, updatedMap };
    },

    subscribeStudentDoc(uid, callback) {
      if (this._unsubStudentDoc) {
        try { this._unsubStudentDoc(); } catch (e) { /* ignore */ }
        this._unsubStudentDoc = null;
      }
      if (!uid || !this.isCloud() || !this.db || !this.auth || !this.auth.currentUser) return;
      this._unsubStudentDoc = this.db.collection('students').doc(uid).onSnapshot(
        (doc) => {
          if (!doc.exists || (doc.metadata && doc.metadata.hasPendingWrites)) return;
          if (typeof callback === 'function') callback(doc.data());
        },
        (err) => {
          console.warn('[NetQuest] subscribeStudentDoc error:', err);
        }
      );
    },

    unsubscribeStudentDoc() {
      if (this._unsubStudentDoc) {
        try { this._unsubStudentDoc(); } catch (e) { /* ignore */ }
        this._unsubStudentDoc = null;
      }
    },

    async resetStudentPassword(uid, studentId, newPassword, targetDoc = null) {
      const pass = String(newPassword || '');
      if (pass.length < 6) {
        return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' };
      }
      const rawSid = String(studentId || (targetDoc && targetDoc.studentId) || '').trim();
      const cleanSid = sanitizeStudentId(rawSid || String(uid || '').replace(/^local_/, '')).slice(0, 40);
      const cleanKey = cleanSid.toLowerCase();

      if (this.isCloud()) {
        const escapedPass = pass.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const cliCmd = `node scripts/manage-student-auth.mjs reset-password ${cleanSid || uid} "${escapedPass}"`;
        const user = this.auth && this.auth.currentUser;
        if (!user) {
          return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        }
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่รีเซ็ตรหัสผ่านได้' };
          }
        } catch (e) {
          return { ok: false, error: 'ไม่สามารถตรวจสอบสิทธิ์ครูผู้สอนได้' };
        }

        if (!this.activeConfig || !uid || rawSid.includes('@') || cleanKey.length < 4) {
          return {
            ok: false,
            requiresAdminScript: true,
            studentId: cleanSid || rawSid,
            uid: String(uid || ''),
            command: cliCmd,
            error: 'ไม่สามารถรีเซ็ตรหัสผ่านบัญชีนี้ผ่านหน้าเว็บได้ กรุณารันคำสั่ง Admin CLI'
          };
        }

        const dir = await this.getAccountDirectory(cleanKey);
        let nextSlot = ((dir && typeof dir.authSlot === 'number') ? dir.authSlot : 0) + 1;
        if (nextSlot > 100) {
          return {
            ok: false,
            requiresAdminScript: true,
            studentId: cleanSid,
            uid: String(uid),
            command: cliCmd,
            error: 'บัญชีนี้ถูกรีเซ็ตครบจำนวนครั้งสูงสุดแล้ว กรุณารันคำสั่ง Admin CLI'
          };
        }

        const secAppName = 'netquest_reset_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
        const secApp = global.firebase.initializeApp(this.activeConfig, secAppName);
        let createdSecUser = null;
        let firestoreCommitted = false;

        try {
          const secAuth = secApp.auth();
          try {
            await secAuth.setPersistence(global.firebase.auth.Auth.Persistence.NONE);
          } catch (e) { /* ignore */ }

          let cred = null;
          let attempts = 0;
          while (!cred && nextSlot <= 100 && attempts < 8) {
            const nextEmail = studentIdToEmailForSlot(cleanKey, nextSlot);
            if (!nextEmail) {
              return { ok: false, error: 'รหัสนักศึกษาไม่ถูกต้อง ไม่สามารถสร้างบัญชีรหัสผ่านใหม่ได้' };
            }
            try {
              cred = await secAuth.createUserWithEmailAndPassword(nextEmail, pass);
            } catch (createErr) {
              if (createErr && createErr.code && String(createErr.code).includes('email-already-in-use')) {
                nextSlot++;
                attempts++;
                continue;
              }
              throw createErr;
            }
          }
          if (!cred || !cred.user) {
            return {
              ok: false,
              requiresAdminScript: true,
              studentId: cleanSid,
              uid: String(uid),
              command: cliCmd,
              error: 'ไม่สามารถสร้างช่องบัญชีใหม่สำหรับรีเซ็ตรหัสผ่านได้ กรุณารันคำสั่ง Admin CLI'
            };
          }
          createdSecUser = cred.user;
          const newUid = cred.user.uid;
          const oldUid = String(uid);

          let latestData = targetDoc || {};
          try {
            const oldSnap = await this.db.collection('students').doc(oldUid).get();
            if (oldSnap.exists) {
              latestData = oldSnap.data();
            }
          } catch (e) { /* fallback to targetDoc */ }

          const serverTs = () => global.firebase.firestore.FieldValue.serverTimestamp();
          const validHeroClasses = ['paladin', 'mage', 'ranger', 'ninja'];
          const resolvedSidRaw = String(latestData.studentId || rawSid || cleanSid).trim().slice(0, 40);
          const safeStudentId = resolvedSidRaw.length >= 4 ? resolvedSidRaw : cleanSid;
          const resolvedName = String(latestData.name || (targetDoc && targetDoc.name) || safeStudentId || 'ผู้เรียน').trim().slice(0, 120) || 'ผู้เรียน';
          const resolvedClassRoom = String(latestData.classRoom ?? (targetDoc && targetDoc.classRoom) ?? '-').slice(0, 40);
          const resolvedHeroClass = validHeroClasses.includes(latestData.heroClass)
            ? latestData.heroClass
            : (targetDoc && validHeroClasses.includes(targetDoc.heroClass) ? targetDoc.heroClass : 'paladin');
          const resolvedXp = Math.max(0, Math.min(1000000, Math.round(Number(latestData.xp ?? (targetDoc && targetDoc.xp) ?? 0))));
          const resolvedLevel = Math.max(1, Math.min(10, Math.round(Number(latestData.level || (targetDoc && targetDoc.level) || 1))));
          const resolvedUnitsCleared = Math.max(0, Math.min(10, Math.round(Number(latestData.unitsCleared ?? (targetDoc && targetDoc.unitsCleared) ?? 0))));
          const resolvedArcadeHighScore = Math.max(0, Math.min(1000000, Math.round(Number(latestData.arcadeHighScore ?? (targetDoc && targetDoc.arcadeHighScore) ?? 0))));

          const rawState = (latestData.state && typeof latestData.state === 'object') ? latestData.state : {};
          const rawInv = (rawState.inventory && typeof rawState.inventory === 'object') ? rawState.inventory : {};
          const rawDaily = (rawState.daily && typeof rawState.daily === 'object') ? rawState.daily : {};
          const cleanUnitProgress = {};
          if (rawState.unitProgress && typeof rawState.unitProgress === 'object') {
            for (let i = 1; i <= 10; i++) {
              const uVal = rawState.unitProgress[i] || rawState.unitProgress[String(i)];
              if (uVal && typeof uVal === 'object') {
                cleanUnitProgress[String(i)] = uVal;
              }
            }
          }
          const resolvedState = {
            profile: {
              name: resolvedName,
              studentId: safeStudentId,
              classRoom: resolvedClassRoom,
              heroClass: resolvedHeroClass,
              created: true
            },
            xp: resolvedXp,
            coins: Math.max(0, Math.min(10000000, Math.round(Number(rawState.coins || 0)))),
            hp: Math.max(0, Math.min(1000, Math.round(Number(rawState.hp ?? 100)))),
            inventory: {
              potion: Math.max(0, Math.round(Number(rawInv.potion ?? 1))),
              analyzer: Math.max(0, Math.round(Number(rawInv.analyzer ?? 1))),
              clock: Math.max(0, Math.round(Number(rawInv.clock ?? 1))),
              shield: Math.max(0, Math.round(Number(rawInv.shield ?? 1)))
            },
            equipment: Array.isArray(rawState.equipment) ? rawState.equipment.slice(0, 10) : [],
            badges: Array.isArray(rawState.badges) ? rawState.badges.slice(0, 30) : ['first_login'],
            unitProgress: cleanUnitProgress,
            daily: {
              date: String(rawDaily.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
              labsCompletedToday: Math.max(0, Math.round(Number(rawDaily.labsCompletedToday || 0))),
              bossesDefeatedToday: Math.max(0, Math.round(Number(rawDaily.bossesDefeatedToday || 0))),
              bestComboToday: Math.max(0, Math.round(Number(rawDaily.bestComboToday || 0))),
              arcadeRunsToday: Math.max(0, Math.round(Number(rawDaily.arcadeRunsToday || 0))),
              claimed: Array.isArray(rawDaily.claimed) ? rawDaily.claimed.slice(0, 10) : []
            },
            arcadeHighScore: resolvedArcadeHighScore,
            crt: Boolean(rawState.crt)
          };
          const resolvedBadgeCount = Math.max(0, Math.min(30, resolvedState.badges.length));
          const resolvedUpdatedAt = String(latestData.updatedAt || (targetDoc && targetDoc.updatedAt) || new Date().toISOString().slice(0, 10)).slice(0, 30);

          try {
            await cred.user.updateProfile({ displayName: resolvedName });
          } catch (e) { /* non-fatal */ }

          const migratedDoc = {
            uid: newUid,
            studentId: safeStudentId,
            name: resolvedName,
            classRoom: resolvedClassRoom,
            heroClass: resolvedHeroClass,
            level: resolvedLevel,
            xp: resolvedXp,
            unitsCleared: resolvedUnitsCleared,
            badgeCount: resolvedBadgeCount,
            arcadeHighScore: resolvedArcadeHighScore,
            state: resolvedState,
            updatedAt: resolvedUpdatedAt
          };

          await this.db.collection('students').doc(newUid).set({
            ...migratedDoc,
            createdAtServer: serverTs(),
            updatedAtServer: serverTs()
          });

          const subsSnap = await this.db.collection('skillSubmissions').where('uid', '==', oldUid).get();
          const localSubs = this.getLocalSkillSubmissions();
          let localSubsChanged = false;
          for (const subDoc of subsSnap.docs) {
            const d = subDoc.data() || {};
            const unitId = Math.max(1, Math.min(10, Math.round(Number(d.unitId || 1))));
            const newSubId = `${newUid}_u${unitId}`;
            const migratedSub = {
              uid: newUid,
              unitId,
              studentId: String(d.studentId || safeStudentId).slice(0, 40),
              name: String(d.name || resolvedName).slice(0, 120),
              classRoom: String(d.classRoom ?? resolvedClassRoom).slice(0, 40),
              answers: (d.answers && typeof d.answers === 'object') ? d.answers : {},
              autoScore: Math.max(0, Math.min(100, Math.round(Number(d.autoScore || 0)))),
              part2Score: Math.max(0, Math.min(20, Math.round(Number(d.part2Score || 0)))),
              part2Total: Math.max(0, Math.min(20, Math.round(Number(d.part2Total || 0)))),
              status: d.status === 'graded' ? 'graded' : 'submitted',
              teacherScore: Math.max(-1, Math.min(10, Math.round(Number(typeof d.teacherScore === 'number' ? d.teacherScore : -1)))),
              teacherComment: String(d.teacherComment || '').slice(0, 500),
              submittedAt: String(d.submittedAt || '').slice(0, 30)
            };
            await this.db.collection('skillSubmissions').doc(newSubId).set({
              ...migratedSub,
              updatedAtServer: serverTs()
            });
            if (subDoc.id !== newSubId) {
              await subDoc.ref.delete();
            }
            if (localSubs[subDoc.id]) {
              delete localSubs[subDoc.id];
              localSubs[newSubId] = { id: newSubId, ...migratedSub };
              localSubsChanged = true;
            }
          }
          if (localSubsChanged) {
            this.saveLocalSkillSubmissions(localSubs);
          }

          await this.db.collection('accountDirectory').doc(cleanKey).set({
            studentId: safeStudentId,
            authSlot: nextSlot,
            activeUid: newUid,
            status: 'active',
            updatedAtServer: serverTs()
          });
          firestoreCommitted = true;

          if (oldUid !== newUid) {
            try { await this.db.collection('students').doc(oldUid).delete(); } catch (e) { /* non-fatal */ }
            try { localStorage.removeItem(LOCAL_BACKUP_PREFIX + oldUid); } catch (e) { /* ignore */ }
          }

          return { ok: true, mode: 'cloud', newUid, oldUid, studentId: safeStudentId, updatedDoc: { ...migratedDoc, uid: newUid } };
        } catch (err) {
          if (createdSecUser && !firestoreCommitted) {
            try { await createdSecUser.delete(); } catch (e) { /* ignore cleanup error */ }
          }
          return {
            ok: false,
            requiresAdminScript: true,
            studentId: cleanSid || rawSid,
            uid: String(uid || ''),
            command: cliCmd,
            error: translateFirebaseError(err)
          };
        } finally {
          try { await secApp.auth().signOut(); } catch (e) { /* ignore */ }
          try { await secApp.delete(); } catch (e) { /* ignore */ }
        }
      }

      const accounts = this.getLocalAccounts();
      const key = cleanKey;
      let matchedKey = accounts[key] ? key : null;
      if (!matchedKey && uid) {
        matchedKey = Object.keys(accounts).find((k) => accounts[k] && accounts[k].uid === uid) || null;
      }
      if (!matchedKey || !accounts[matchedKey]) {
        return { ok: false, error: 'ไม่พบบัญชีนักศึกษานี้ในเครื่อง' };
      }
      accounts[matchedKey].passHash = simpleHash(pass);
      this.saveLocalAccounts(accounts);
      return { ok: true, mode: 'local', studentId: accounts[matchedKey].studentId || cleanSid };
    },

    async unlockStudentIdForReRegister(studentId) {
      const rawSid = String(studentId || '').trim();
      if (!rawSid || rawSid.includes('@')) {
        return { ok: false, error: 'กรุณากรอกรหัสนักศึกษาให้ถูกต้อง (ไม่ใช่รูปแบบอีเมล)' };
      }
      const cleanSid = sanitizeStudentId(rawSid).slice(0, 40);
      const cleanKey = cleanSid.toLowerCase();
      if (!cleanKey || cleanKey.length < 4 || cleanKey.length > 40) {
        return { ok: false, error: 'รหัสนักศึกษาต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 4 หลัก (ไม่เกิน 40 หลัก)' };
      }

      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่ปลดล็อกรหัสนักศึกษาได้' };
          }
          const dir = await this.getAccountDirectory(cleanKey);
          const prevSlot = (dir && typeof dir.authSlot === 'number') ? dir.authSlot : 0;
          const nextSlot = prevSlot + 1;
          if (nextSlot > 100) {
            return { ok: false, error: 'รหัสนักศึกษานี้ถูกปลดล็อกครบจำนวนครั้งสูงสุดแล้ว (100 ครั้ง)' };
          }
          if (dir && dir.activeUid) {
            try { await this.db.collection('students').doc(dir.activeUid).delete(); } catch (e) { /* non-fatal */ }
            try { await this.deleteStudentSkillSubmissions(dir.activeUid); } catch (e) { /* non-fatal */ }
          }
          const safeStudentId = (rawSid.length >= 4 && rawSid.length <= 40) ? rawSid : cleanSid;
          await this.db.collection('accountDirectory').doc(cleanKey).set({
            studentId: safeStudentId,
            authSlot: nextSlot,
            activeUid: '',
            status: 'deleted',
            updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
          });
          return { ok: true, mode: 'cloud', studentId: safeStudentId, authSlot: nextSlot };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      // Local Mode
      const accounts = this.getLocalAccounts();
      if (accounts[cleanKey]) {
        const uid = accounts[cleanKey].uid;
        delete accounts[cleanKey];
        this.saveLocalAccounts(accounts);
        if (uid) {
          try { await this.deleteStudentSkillSubmissions(uid); } catch (e) { /* non-fatal */ }
          try { localStorage.removeItem(LOCAL_BACKUP_PREFIX + uid); } catch (e) { /* ignore */ }
        }
      }
      return { ok: true, mode: 'local', studentId: cleanSid };
    },

    async deleteStudentRecord(uid, studentId) {
      if (!uid) return { ok: false, error: 'ไม่พบ UID นักศึกษา' };
      const rawSid = String(studentId || '').trim();
      const cleanSid = sanitizeStudentId(rawSid || String(uid).replace(/^local_/, '')).slice(0, 40);
      const cleanKey = cleanSid.toLowerCase();

      if (this.isCloud()) {
        try {
          await this.db.collection('students').doc(uid).delete();
          try {
            await this.deleteStudentSkillSubmissions(uid);
          } catch (e) { /* non-fatal */ }
          let unlockedForReRegister = false;
          let nextSlot = 1;
          if (!rawSid.includes('@') && cleanKey && cleanKey.length >= 4 && cleanKey.length <= 40) {
            try {
              const dir = await this.getAccountDirectory(cleanKey);
              nextSlot = ((dir && typeof dir.authSlot === 'number') ? dir.authSlot : 0) + 1;
              if (nextSlot <= 100) {
                const safeStudentId = (rawSid.length >= 4 && rawSid.length <= 40) ? rawSid : cleanSid;
                await this.db.collection('accountDirectory').doc(cleanKey).set({
                  studentId: safeStudentId,
                  authSlot: nextSlot,
                  activeUid: '',
                  status: 'deleted',
                  updatedAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
                });
                unlockedForReRegister = true;
              }
            } catch (e) {
              console.warn('[NetQuest] accountDirectory slot advance warning:', e);
            }
          }
          try {
            localStorage.removeItem(LOCAL_BACKUP_PREFIX + uid);
          } catch (e) { /* ignore */ }
          return {
            ok: true,
            mode: 'cloud',
            unlockedForReRegister,
            authSlot: nextSlot,
            authCleanupCommand: unlockedForReRegister ? '' : `node scripts/manage-student-auth.mjs delete ${cleanSid || uid}`
          };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      const accounts = this.getLocalAccounts();
      const key = cleanKey;
      let matchedKey = accounts[key] ? key : null;
      if (!matchedKey) {
        matchedKey = Object.keys(accounts).find((k) => accounts[k] && accounts[k].uid === uid) || null;
      }
      if (matchedKey && accounts[matchedKey]) {
        delete accounts[matchedKey];
        this.saveLocalAccounts(accounts);
        try {
          await this.deleteStudentSkillSubmissions(uid);
        } catch (e) { /* non-fatal */ }
        try {
          localStorage.removeItem(LOCAL_BACKUP_PREFIX + uid);
        } catch (e) { /* ignore */ }
        return { ok: true, mode: 'local', unlockedForReRegister: true };
      }
      return { ok: false, error: 'ไม่พบบัญชีนักศึกษา' };
    },

    async fetchLockedUnits() {
      const LOCAL_LOCK_KEY = 'netquest_locked_units_v1';
      const normalize = (arr) => Array.isArray(arr)
        ? [...new Set(arr.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))].sort((a, b) => a - b)
        : [];
      if (this.isCloud()) {
        try {
          const doc = await this.db.collection('courseSettings').doc('unitLocks').get();
          if (doc.exists) {
            const locked = normalize(doc.data().lockedUnits);
            try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(locked)); } catch (e) { /* ignore */ }
            return locked;
          }
          try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify([])); } catch (e) { /* ignore */ }
          return [];
        } catch (err) {
          console.warn('[NetQuest] fetchLockedUnits fallback:', err);
        }
      }
      try {
        const raw = localStorage.getItem(LOCAL_LOCK_KEY);
        return raw ? normalize(JSON.parse(raw)) : [];
      } catch (e) {
        return [];
      }
    },

    subscribeLockedUnits(callback) {
      if (this._unsubLockedUnits) {
        try { this._unsubLockedUnits(); } catch (e) { /* ignore */ }
        this._unsubLockedUnits = null;
      }
      if (!this.isCloud() || !this.db || !this.auth || !this.auth.currentUser) return;
      const LOCAL_LOCK_KEY = 'netquest_locked_units_v1';
      const normalize = (arr) => Array.isArray(arr)
        ? [...new Set(arr.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))].sort((a, b) => a - b)
        : [];
      this._unsubLockedUnits = this.db.collection('courseSettings').doc('unitLocks').onSnapshot(
        (doc) => {
          const locked = doc.exists ? normalize(doc.data().lockedUnits) : [];
          try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(locked)); } catch (e) { /* ignore */ }
          if (typeof callback === 'function') callback(locked);
        },
        (err) => {
          console.warn('[NetQuest] subscribeLockedUnits error:', err);
        }
      );
    },

    unsubscribeLockedUnits() {
      if (this._unsubLockedUnits) {
        try { this._unsubLockedUnits(); } catch (e) { /* ignore */ }
        this._unsubLockedUnits = null;
      }
    },

    async saveLockedUnits(lockedUnits) {
      const LOCAL_LOCK_KEY = 'netquest_locked_units_v1';
      const normalized = Array.isArray(lockedUnits)
        ? [...new Set(lockedUnits.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))].sort((a, b) => a - b)
        : [];
      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) {
          return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        }
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่ล็อก/ปลดล็อกหน่วยได้' };
          }
          await this.db.collection('courseSettings').doc('unitLocks').set({
            lockedUnits: normalized,
            updatedAtServer: firebase.firestore.FieldValue.serverTimestamp()
          });
          try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(normalized)); } catch (e) { /* ignore */ }
          return { ok: true, lockedUnits: normalized };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }
      try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(normalized)); } catch (e) { /* ignore */ }
      return { ok: true, lockedUnits: normalized };
    },

    /* ---------------- FINAL EXAM LOCK (SENTINEL DOC IN customQuestions) ---------------- */
    async fetchFinalExamLocked() {
      const LOCAL_FE_LOCK_KEY = 'netquest_final_exam_locked_v1';
      if (this.isCloud() && this.db && this.auth && this.auth.currentUser) {
        try {
          const doc = await this.db.collection('customQuestions').doc('sys_final_exam_lock').get();
          const locked = Boolean(doc.exists);
          try { localStorage.setItem(LOCAL_FE_LOCK_KEY, locked ? '1' : '0'); } catch (e) { /* ignore */ }
          return locked;
        } catch (err) {
          console.warn('[NetQuest] fetchFinalExamLocked fallback:', err);
        }
      }
      try {
        return localStorage.getItem(LOCAL_FE_LOCK_KEY) === '1';
      } catch (e) {
        return false;
      }
    },

    subscribeFinalExamLock(callback) {
      if (this._unsubFinalExamLock) {
        try { this._unsubFinalExamLock(); } catch (e) { /* ignore */ }
        this._unsubFinalExamLock = null;
      }
      if (!this.isCloud() || !this.db || !this.auth || !this.auth.currentUser) return;
      const LOCAL_FE_LOCK_KEY = 'netquest_final_exam_locked_v1';
      this._unsubFinalExamLock = this.db.collection('customQuestions').doc('sys_final_exam_lock').onSnapshot(
        (doc) => {
          const locked = Boolean(doc.exists);
          try { localStorage.setItem(LOCAL_FE_LOCK_KEY, locked ? '1' : '0'); } catch (e) { /* ignore */ }
          if (typeof callback === 'function') callback(locked);
        },
        (err) => {
          console.warn('[NetQuest] subscribeFinalExamLock error:', err);
        }
      );
    },

    unsubscribeFinalExamLock() {
      if (this._unsubFinalExamLock) {
        try { this._unsubFinalExamLock(); } catch (e) { /* ignore */ }
        this._unsubFinalExamLock = null;
      }
    },

    async saveFinalExamLocked(locked) {
      const LOCAL_FE_LOCK_KEY = 'netquest_final_exam_locked_v1';
      const isLocked = Boolean(locked);
      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) {
          return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        }
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่ล็อก/ปลดล็อกข้อสอบปลายภาคได้' };
          }
          const ref = this.db.collection('customQuestions').doc('sys_final_exam_lock');
          if (isLocked) {
            const snap = await ref.get();
            if (!snap.exists) {
              await ref.set({
                unitId: 10,
                q: '__SYSTEM_FINAL_EXAM_LOCK__',
                options: ['LOCKED', '-', '-', '-'],
                ans: 0,
                exp: 'system_setting',
                createdAtServer: global.firebase.firestore.FieldValue.serverTimestamp()
              });
            }
          } else {
            await ref.delete();
          }
          try { localStorage.setItem(LOCAL_FE_LOCK_KEY, isLocked ? '1' : '0'); } catch (e) { /* ignore */ }
          return { ok: true, locked: isLocked };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }
      try { localStorage.setItem(LOCAL_FE_LOCK_KEY, isLocked ? '1' : '0'); } catch (e) { /* ignore */ }
      return { ok: true, locked: isLocked };
    },

    /* ---------------- SKILL SUBMISSIONS & TEACHER GRADING ---------------- */
    getLocalSkillSubmissions() {
      try {
        const raw = localStorage.getItem('netquest_skill_submissions_v1');
        return raw ? JSON.parse(raw) : {};
      } catch (e) {
        return {};
      }
    },

    saveLocalSkillSubmissions(mapObj) {
      try { localStorage.setItem('netquest_skill_submissions_v1', JSON.stringify(mapObj)); } catch (e) { /* ignore */ }
    },

    async submitSkillExercise(payload) {
      const uid = String(payload.uid || 'local_guest');
      const unitId = Number(payload.unitId);
      const docId = `${uid}_u${unitId}`;
      const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const rawP2Total = Math.max(0, Math.round(Number(payload.part2Total || 0)));
      const rawP2Score = Math.max(0, Math.round(Number(payload.part2Score || 0)));
      const scaledP2Total = rawP2Total > 20 ? 20 : rawP2Total;
      const scaledP2Score = rawP2Total > 20 ? Math.round((rawP2Score / rawP2Total) * 20) : Math.min(20, rawP2Score);
      const docObj = {
        uid,
        unitId,
        studentId: String(payload.studentId || 'guest').slice(0, 40),
        name: String(payload.name || 'ผู้เรียน').slice(0, 120),
        classRoom: String(payload.classRoom || '-').slice(0, 40),
        answers: payload.answers || {},
        autoScore: Math.max(0, Math.min(100, Math.round(Number(payload.autoScore || 0)))),
        part2Score: scaledP2Score,
        part2Total: scaledP2Total,
        status: 'submitted',
        teacherScore: -1,
        teacherComment: '',
        submittedAt: nowStr
      };

      if (this.isCloud() && this.auth && this.auth.currentUser) {
        try {
          await this.db.collection('skillSubmissions').doc(docId).set({
            ...docObj,
            updatedAtServer: firebase.firestore.FieldValue.serverTimestamp()
          });
          const localMap = this.getLocalSkillSubmissions();
          localMap[docId] = { id: docId, ...docObj };
          this.saveLocalSkillSubmissions(localMap);
          return { ok: true, submission: { id: docId, ...docObj } };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      const localMap = this.getLocalSkillSubmissions();
      localMap[docId] = { id: docId, ...docObj };
      this.saveLocalSkillSubmissions(localMap);
      return { ok: true, submission: { id: docId, ...docObj } };
    },

    async fetchStudentSkillSubmission(uid, unitId) {
      if (!uid) return null;
      const docId = `${uid}_u${Number(unitId)}`;
      if (this.isCloud() && this.auth && this.auth.currentUser) {
        try {
          const snap = await this.db.collection('skillSubmissions').doc(docId).get();
          if (snap.exists) {
            return { id: snap.id, ...snap.data() };
          }
          return null;
        } catch (err) {
          console.warn('[NetQuest] fetchStudentSkillSubmission fallback:', err);
        }
      }
      const localMap = this.getLocalSkillSubmissions();
      return localMap[docId] || null;
    },

    async fetchAllSkillSubmissionsForTeacher() {
      if (this.isCloud() && this.auth && this.auth.currentUser) {
        try {
          const snap = await this.db.collection('skillSubmissions').limit(300).get();
          const list = [];
          snap.forEach((doc) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          return list.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
        } catch (err) {
          console.warn('[NetQuest] fetchAllSkillSubmissionsForTeacher error:', err);
          return [];
        }
      }
      const localMap = this.getLocalSkillSubmissions();
      return Object.values(localMap).sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
    },

    async gradeSkillSubmission(docId, { teacherScore, teacherComment }) {
      const cleanScore = Math.max(0, Math.min(10, Math.round(Number(teacherScore || 0))));
      const cleanComment = String(teacherComment || '').trim().slice(0, 500);
      if (this.isCloud()) {
        const user = this.auth && this.auth.currentUser;
        if (!user) return { ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชีครูผู้สอนก่อน' };
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes || !tokenRes.claims || tokenRes.claims.teacher !== true) {
            return { ok: false, error: 'เฉพาะบัญชีครูผู้สอนที่มีสิทธิ์ teacher: true เท่านั้นที่ตรวจให้คะแนนได้' };
          }
          await this.db.collection('skillSubmissions').doc(docId).update({
            status: 'graded',
            teacherScore: cleanScore,
            teacherComment: cleanComment,
            updatedAtServer: firebase.firestore.FieldValue.serverTimestamp()
          });
          return { ok: true, teacherScore: cleanScore, teacherComment: cleanComment };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      const localMap = this.getLocalSkillSubmissions();
      if (!localMap[docId]) return { ok: false, error: 'ไม่พบใบงานนี้' };
      localMap[docId].status = 'graded';
      localMap[docId].teacherScore = cleanScore;
      localMap[docId].teacherComment = cleanComment;
      this.saveLocalSkillSubmissions(localMap);
      return { ok: true, teacherScore: cleanScore, teacherComment: cleanComment };
    },

    async unsubmitSkillExercise(uid, unitId) {
      if (!uid) return { ok: false, error: 'ไม่พบข้อมูลผู้ใช้' };
      const docId = `${uid}_u${Number(unitId)}`;
      if (this.isCloud() && this.auth && this.auth.currentUser) {
        try {
          const ref = this.db.collection('skillSubmissions').doc(docId);
          const snap = await ref.get();
          if (snap.exists && snap.data().status === 'graded') {
            return { ok: false, error: 'ครูตรวจและให้คะแนนใบงานนี้แล้ว ไม่สามารถยกเลิกการส่งหรือแก้ไขได้' };
          }
          if (snap.exists) {
            await ref.delete();
          }
          const localMap = this.getLocalSkillSubmissions();
          delete localMap[docId];
          this.saveLocalSkillSubmissions(localMap);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: translateFirebaseError(err) };
        }
      }

      const localMap = this.getLocalSkillSubmissions();
      if (localMap[docId] && localMap[docId].status === 'graded') {
        return { ok: false, error: 'ครูตรวจและให้คะแนนใบงานนี้แล้ว ไม่สามารถยกเลิกการส่งหรือแก้ไขได้' };
      }
      delete localMap[docId];
      this.saveLocalSkillSubmissions(localMap);
      return { ok: true };
    }
  };

  global.FirebaseService = FirebaseService;
  global.NetQuestConfigUtil = { sanitizeStudentId, studentIdToEmailForSlot, parseFirebaseConfigInput };
})(window);
