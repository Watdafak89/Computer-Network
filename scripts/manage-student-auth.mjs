/**
 * NetQuest 16-Bit: Admin Script for Managing Student Firebase Auth Accounts
 * (Reset Password / Delete Registration Completely / Inspect Account Info)
 *
 * Usage:
 *   node scripts/manage-student-auth.mjs reset-password <studentId-or-email-or-uid> <newPassword>
 *   node scripts/manage-student-auth.mjs delete <studentId-or-email-or-uid>
 *   node scripts/manage-student-auth.mjs info <studentId-or-email-or-uid>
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

function toAccountEmail(identifier) {
  const raw = String(identifier || '').trim();
  if (raw.includes('@')) return raw.toLowerCase();
  const clean = raw.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `${clean.toLowerCase()}@student.netquest.local`;
}

async function resolveUser(auth, identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) throw new Error('กรุณาระบุรหัสนักศึกษา, อีเมล หรือ UID');

  if (raw.includes('@')) {
    return auth.getUserByEmail(raw.toLowerCase());
  }

  const mappedEmail = toAccountEmail(raw);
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
วิธีใช้งานสคริปต์จัดการบัญชีนักศึกษา (Firebase Auth + Firestore):
  node scripts/manage-student-auth.mjs reset-password <studentId-or-email-or-uid> <newPassword>
  node scripts/manage-student-auth.mjs delete <studentId-or-email-or-uid>
  node scripts/manage-student-auth.mjs info <studentId-or-email-or-uid>

ตัวอย่าง:
  node scripts/manage-student-auth.mjs reset-password 6720901005 "123456"
  node scripts/manage-student-auth.mjs delete 6720901005
  node scripts/manage-student-auth.mjs info 6720901005
`);
}

async function main() {
  const [cmd, target, extra] = process.argv.slice(2);
  if (!cmd || !target || !['reset-password', 'delete', 'info'].includes(cmd)) {
    printUsage();
    process.exit(1);
  }

  const keyPath = resolveServiceAccountPath();
  if (!keyPath) {
    console.error('❌ ไม่พบไฟล์ Service Account Key!');
    console.error('กรุณาดาวน์โหลดไฟล์ JSON จาก Firebase Console -> Project settings -> Service accounts -> Generate new private key');
    console.error(`แล้วบันทึกชื่อไฟล์ว่า: ${defaultKeyPath}`);
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });

  const auth = admin.auth();
  const db = admin.firestore();

  const user = await resolveUser(auth, target);

  if (cmd === 'info') {
    console.log(`UID: ${user.uid}`);
    console.log(`Email: ${user.email || '-'}`);
    console.log(`DisplayName: ${user.displayName || '-'}`);
    console.log(`Teacher Claim: ${Boolean(user.customClaims && user.customClaims.teacher === true)}`);
    console.log(`LastSignInTime: ${(user.metadata && user.metadata.lastSignInTime) || '-'}`);
    return;
  }

  if (cmd === 'reset-password') {
    const newPassword = String(extra || '');
    if (newPassword.length < 6) {
      console.error('❌ รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
      process.exit(1);
    }
    await auth.updateUser(user.uid, { password: newPassword });
    console.log(`🔑 รีเซ็ตรหัสผ่านของ ${user.email || user.uid} (UID: ${user.uid}) เรียบร้อยแล้ว!`);
    return;
  }

  if (cmd === 'delete') {
    if (user.customClaims && user.customClaims.teacher === true) {
      console.error('🛑 ปฏิเสธการลบ: บัญชีนี้มีสิทธิ์ครูผู้สอน (teacher: true) ไม่สามารถลบผ่านคำสั่งลบนักศึกษาได้!');
      process.exit(1);
    }

    // 1. Delete Firestore student profile/progress doc
    try {
      await db.collection('students').doc(user.uid).delete();
      console.log(`🗑️ ลบเอกสาร students/${user.uid} เรียบร้อย`);
    } catch (err) {
      console.warn(`⚠️ ไม่สามารถลบ students/${user.uid}:`, err.message || err);
    }

    // 2. Delete all skillSubmissions by uid query and deterministic doc IDs (${uid}_u1..10)
    const deletedDocIds = new Set();
    try {
      const snap = await db.collection('skillSubmissions').where('uid', '==', user.uid).get();
      for (const doc of snap.docs) {
        await doc.ref.delete();
        deletedDocIds.add(doc.id);
      }
    } catch (err) {
      console.warn('⚠️ เตือนขณะค้นหา skillSubmissions:', err.message || err);
    }

    for (let u = 1; u <= 10; u++) {
      const docId = `${user.uid}_u${u}`;
      if (!deletedDocIds.has(docId)) {
        try {
          const ref = db.collection('skillSubmissions').doc(docId);
          const snap = await ref.get();
          if (snap.exists) {
            await ref.delete();
            deletedDocIds.add(docId);
          }
        } catch (err) { /* ignore */ }
      }
    }
    console.log(`🗑️ ลบใบงาน skillSubmissions แล้วจำนวน ${deletedDocIds.size} รายการ`);

    // 3. Delete Firebase Auth account so the Student ID can re-register cleanly
    await auth.deleteUser(user.uid);
    console.log(`✅ ลบบัญชี Firebase Auth ของ ${user.email || user.uid} (UID: ${user.uid}) เรียบร้อยแล้ว — นักศึกษาสามารถลงทะเบียนรหัสนี้ใหม่ได้ทันที!`);
  }
}

main().catch((err) => {
  console.error('❌ Error:', err.message || err);
  process.exit(1);
});
