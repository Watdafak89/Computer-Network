/**
 * NetQuest 16-Bit: Admin Script for Managing Firebase Auth Custom Claims & Student Accounts
 *
 * Usage:
 *   node set-teacher-claim.mjs create-teacher <teacherId-or-email> <password>
 *   node set-teacher-claim.mjs grant <email-or-studentId-or-uid>
 *   node set-teacher-claim.mjs revoke <email-or-studentId-or-uid>
 *   node set-teacher-claim.mjs check <email-or-studentId-or-uid>
 *   node set-teacher-claim.mjs reset-password <email-or-studentId-or-uid> <newPassword>
 *   node set-teacher-claim.mjs delete-user <email-or-studentId-or-uid>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultKeyPath = path.join(__dirname, 'serviceAccountKey.json');
const rootKeyPath = path.resolve(__dirname, '..', 'serviceAccountKey.json');

function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return process.env.GOOGLE_APPLICATION_CREDENTIALS;
  }
  if (fs.existsSync(defaultKeyPath)) return defaultKeyPath;
  if (fs.existsSync(rootKeyPath)) return rootKeyPath;
  return null;
}

function sanitizeStudentId(raw) {
  return String(raw || '').trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function toAccountEmail(identifier, slot = 0) {
  const raw = String(identifier || '').trim();
  if (raw.includes('@')) return raw.toLowerCase();
  const clean = sanitizeStudentId(raw).toLowerCase();
  return slot > 0 ? `${clean}_v${slot}@student.netquest.local` : `${clean}@student.netquest.local`;
}

async function resolveUser(auth, db, identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) throw new Error('กรุณาระบุอีเมล, รหัสประจำตัว หรือ UID');

  if (raw.includes('@')) {
    return auth.getUserByEmail(raw.toLowerCase());
  }

  // Consult accountDirectory/{cleanId} first so versioned student slots resolve to their active UID
  const cleanLower = sanitizeStudentId(raw).toLowerCase();
  if (db && cleanLower.length >= 4 && cleanLower.length <= 40) {
    try {
      const dirSnap = await db.collection('accountDirectory').doc(cleanLower).get();
      if (dirSnap.exists) {
        const dir = dirSnap.data() || {};
        if (dir.activeUid) {
          try {
            return await auth.getUser(dir.activeUid);
          } catch (e) { /* fall through */ }
        }
        if (typeof dir.authSlot === 'number' && dir.authSlot > 0) {
          try {
            return await auth.getUserByEmail(toAccountEmail(cleanLower, dir.authSlot));
          } catch (e) { /* fall through */ }
        }
      }
    } catch (e) { /* ignore Firestore lookup error and fall back to Auth */ }
  }

  // Try mapped student/teacher ID email (slot 0) first, then fallback to raw UID
  const mappedEmail = toAccountEmail(raw, 0);
  try {
    return await auth.getUserByEmail(mappedEmail);
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') {
      return auth.getUser(raw);
    }
    throw err;
  }
}

function printUsage() {
  console.log(`
วิธีใช้งานสคริปต์ผู้ดูแลระบบ (สิทธิ์ครูผู้สอน / รีเซ็ตรหัสผ่าน / ลบบัญชี):
  node set-teacher-claim.mjs create-teacher <teacherId-or-email> <password>
  node set-teacher-claim.mjs grant <email-or-studentId-or-uid>
  node set-teacher-claim.mjs revoke <email-or-studentId-or-uid>
  node set-teacher-claim.mjs check <email-or-studentId-or-uid>
  node set-teacher-claim.mjs reset-password <email-or-studentId-or-uid> <newPassword>
  node set-teacher-claim.mjs delete-user <email-or-studentId-or-uid>

ตัวอย่าง:
  node set-teacher-claim.mjs create-teacher teacher01 MyPass1234
  node set-teacher-claim.mjs grant wat.overclock@gmail.com
  node set-teacher-claim.mjs check teacher01
  node set-teacher-claim.mjs reset-password 6720101001 123456
  node set-teacher-claim.mjs delete-user 6720101001
`);
}

async function main() {
  const [cmd, target, extra] = process.argv.slice(2);
  const validCommands = ['create-teacher', 'grant', 'revoke', 'check', 'reset-password', 'delete-user'];
  if (!cmd || !target || !validCommands.includes(cmd)) {
    printUsage();
    process.exit(1);
  }

  const keyPath = resolveServiceAccountPath();
  if (!keyPath) {
    console.error('❌ ไม่พบไฟล์ Service Account Key!');
    console.error(`กรุณาดาวน์โหลดไฟล์ JSON จาก Firebase Console -> Project settings -> Service accounts -> Generate new private key`);
    console.error(`แล้วบันทึกชื่อไฟล์ว่า: ${defaultKeyPath}`);
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });

  const auth = admin.auth();
  const db = admin.firestore();

  if (cmd === 'create-teacher') {
    if (!extra || extra.length < 6) {
      console.error('❌ รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      process.exit(1);
    }
    const email = toAccountEmail(target);
    let user;
    try {
      user = await auth.getUserByEmail(email);
      console.log(`ℹ️ พบบัญชี ${email} อยู่แล้ว (UID: ${user.uid}) — กำลังอัปเดตรหัสผ่านและสิทธิ์ครู...`);
      user = await auth.updateUser(user.uid, { password: extra });
    } catch (err) {
      if (err && err.code === 'auth/user-not-found') {
        user = await auth.createUser({ email, password: extra, displayName: `Teacher (${target})` });
        console.log(`✅ สร้างบัญชีครูใหม่สำเร็จ: ${email} (UID: ${user.uid})`);
      } else {
        throw err;
      }
    }
    const mergedClaims = { ...(user.customClaims || {}), teacher: true };
    await auth.setCustomUserClaims(user.uid, mergedClaims);
    console.log(`👑 ตั้งสิทธิ์ Custom Claim { teacher: true } ให้ ${email} เรียบร้อยแล้ว!`);
    console.log('ℹ️ หากล็อกอินค้างไว้ในเบราว์เซอร์ ให้กดปุ่ม "🔄 รีเฟรชสิทธิ์ครู" หรือออกจากระบบแล้วเข้าใหม่');
    return;
  }

  const user = await resolveUser(auth, db, target);

  if (cmd === 'check') {
    console.log(`UID: ${user.uid}`);
    console.log(`Email: ${user.email || '-'}`);
    console.log('Custom Claims:', JSON.stringify(user.customClaims || {}));
    return;
  }

  if (cmd === 'grant') {
    const merged = { ...(user.customClaims || {}), teacher: true };
    await auth.setCustomUserClaims(user.uid, merged);
    console.log(`👑 ให้สิทธิ์ { teacher: true } แก่ ${user.email || user.uid} เรียบร้อยแล้ว!`);
    return;
  }

  if (cmd === 'revoke') {
    const nextClaims = { ...(user.customClaims || {}) };
    delete nextClaims.teacher;
    await auth.setCustomUserClaims(user.uid, nextClaims);
    console.log(`🔒 ถอดสิทธิ์ teacher ออกจาก ${user.email || user.uid} เรียบร้อยแล้ว!`);
    return;
  }

  if (cmd === 'reset-password') {
    if (!extra || extra.length < 6) {
      console.error('❌ รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
      process.exit(1);
    }
    await auth.updateUser(user.uid, { password: extra });
    console.log(`🔑 รีเซ็ตรหัสผ่านให้ ${user.email || user.uid} (UID: ${user.uid}) เรียบร้อยแล้ว!`);
    return;
  }

  if (cmd === 'delete-user') {
    await auth.deleteUser(user.uid);
    try {
      await db.collection('students').doc(user.uid).delete();
      const subsSnap = await db.collection('skillSubmissions').where('uid', '==', user.uid).get();
      for (const subDoc of subsSnap.docs) {
        await subDoc.ref.delete();
      }
      const userEmail = String(user.email || '').toLowerCase();
      if (userEmail.endsWith('@student.netquest.local')) {
        const baseId = sanitizeStudentId(userEmail.split('@')[0].replace(/_v\d+$/, '')).toLowerCase();
        if (baseId.length >= 4 && baseId.length <= 40) {
          const dirRef = db.collection('accountDirectory').doc(baseId);
          const dirSnap = await dirRef.get();
          const dirData = dirSnap.exists ? (dirSnap.data() || {}) : null;
          const nextSlot = ((dirData && typeof dirData.authSlot === 'number') ? dirData.authSlot : 0) + 1;
          if (nextSlot <= 100) {
            await dirRef.set({
              studentId: (dirData && dirData.studentId) || baseId,
              authSlot: nextSlot,
              activeUid: '',
              status: 'deleted',
              updatedAtServer: admin.firestore.FieldValue.serverTimestamp()
            });
          }
        }
      }
    } catch (cleanErr) {
      console.warn('⚠️ ลบบัญชีใน Auth สำเร็จ แต่มีข้อเตือนขณะทำความสะอาด Firestore:', cleanErr.message || cleanErr);
    }
    console.log(`🗑️ ลบบัญชี ${user.email || user.uid} (UID: ${user.uid}) เรียบร้อยแล้ว!`);
  }
}

main().catch((err) => {
  console.error('❌ Error:', err.message || err);
  process.exit(1);
});
