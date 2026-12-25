import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: ".env.local" });
dotenv.config();

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_ADMIN_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BUCKET = "argus-artifacts";
const SAVED_DIR = path.join(process.cwd(), "saved_reports");
const USERS_DB_PATH = path.join(SAVED_DIR, "users_db.json");

if (!SUPABASE_URL || !SUPABASE_ADMIN_KEY) {
  console.error(
    "Missing SUPABASE_URL or SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.local."
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ADMIN_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function addWavHeader(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  const totalDataLen = pcmBuffer.length;
  header.write("RIFF", 0);
  header.writeUInt32LE(totalDataLen + 36, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(totalDataLen, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function ensureWavBuffer(buf: Buffer): Buffer {
  const hasWav =
    buf.length >= 4 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46;
  return hasWav ? buf : addWavHeader(buf, 24000);
}

async function listAllAuthUsersByEmail(): Promise<Map<string, string>> {
  const byEmail = new Map<string, string>();
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    for (const u of data.users) {
      if (u.email) byEmail.set(u.email.toLowerCase(), u.id);
    }
    if (data.users.length < 200) break;
    page++;
  }
  return byEmail;
}

async function run() {
  if (!fs.existsSync(USERS_DB_PATH)) {
    console.log("No saved_reports/users_db.json found. Nothing to migrate.");
    return;
  }

  const legacyDb = JSON.parse(fs.readFileSync(USERS_DB_PATH, "utf8"));
  const legacyUsers: any[] = Object.values(legacyDb.users || {});
  const authUsersByEmail = await listAllAuthUsersByEmail();

  let usersCount = 0;
  let reportsCount = 0;
  let pdfsCount = 0;
  let audioCount = 0;
  let chatsCount = 0;

  for (const legacyUser of legacyUsers) {
    const email = String(legacyUser.email || "").toLowerCase().trim();
    if (!email) continue;

    let supabaseUserId = authUsersByEmail.get(email);
    if (!supabaseUserId) {
      const isDemo = email === "abcd@gmail.com";
      const password = isDemo
        ? "123456"
        : crypto.randomBytes(24).toString("base64url");
      const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: legacyUser.displayName || email.split("@")[0],
          avatar_url: legacyUser.picture || "",
          migrated_from_legacy_uid: legacyUser.uid,
        },
      });
      if (error || !data.user) {
        console.error(`Failed creating auth user ${email}:`, error?.message);
        continue;
      }
      supabaseUserId = data.user.id;
      authUsersByEmail.set(email, supabaseUserId);
      console.log(
        `Created Auth user: ${email} -> ${supabaseUserId}${
          isDemo ? " (demo password preserved)" : " (use Reset Password or Google Sign-In)"
        }`
      );
    } else {
      console.log(`Matched existing Auth user: ${email} -> ${supabaseUserId}`);
    }

    await supabase.from("profiles").upsert(
      {
        id: supabaseUserId,
        email,
        display_name: legacyUser.displayName || email.split("@")[0],
        avatar_url: legacyUser.picture || "",
      },
      { onConflict: "id" }
    );
    usersCount++;

    const userDir = path.join(SAVED_DIR, legacyUser.uid);
    if (!fs.existsSync(userDir)) continue;

    const files = fs.readdirSync(userDir);
    const metaFiles = files.filter(
      (f) => f.endsWith(".json") && !f.endsWith("_chat.json") && f !== "users_db.json"
    );

    let newestReportId: string | null = null;
    let newestTs = -Infinity;

    for (const metaFile of metaFiles) {
      const metaPath = path.join(userDir, metaFile);
      let meta: any;
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      } catch (e) {
        console.warn(`Skipping malformed JSON: ${metaPath}`);
        continue;
      }
      if (!meta?.id || !meta?.topic) continue;

      const reportId = String(meta.id);
      const isPdf = meta.type === "pdf_analysis";
      const createdAt = meta.timestamp || new Date().toISOString();
      const tsMs = new Date(createdAt).getTime();
      if (Number.isFinite(tsMs) && tsMs >= newestTs) {
        newestTs = tsMs;
        newestReportId = reportId;
      }

      let markdownContent: string | null = null;
      const mdPath = path.join(userDir, `${reportId}.md`);
      if (!isPdf && fs.existsSync(mdPath)) {
        markdownContent = fs.readFileSync(mdPath, "utf8");
      }

      let briefingSummary: string | null = meta.briefingSummary || null;
      const sumPath = path.join(userDir, `${reportId}_summary.md`);
      if (!isPdf && !briefingSummary && fs.existsSync(sumPath)) {
        briefingSummary = fs.readFileSync(sumPath, "utf8");
      }

      let audioPath: string | null = null;
      let hasAudio = false;
      const legacyAudioFile = path.join(userDir, `${reportId}.mp3`);
      if (!isPdf && fs.existsSync(legacyAudioFile)) {
        const wavBuf = ensureWavBuffer(fs.readFileSync(legacyAudioFile));
        const objectPath = `${supabaseUserId}/${reportId}.wav`;
        const { error: uploadErr } = await supabase.storage
          .from(BUCKET)
          .upload(objectPath, wavBuf, {
            contentType: "audio/wav",
            upsert: true,
          });
        if (uploadErr) {
          console.error(`Audio upload failed for ${reportId}:`, uploadErr.message);
        } else {
          audioPath = objectPath;
          hasAudio = true;
          audioCount++;
        }
      }

      let pdfPath: string | null = null;
      const legacyPdfFile = path.join(userDir, `${reportId}.pdf`);
      if (isPdf && fs.existsSync(legacyPdfFile)) {
        const pdfBuf = fs.readFileSync(legacyPdfFile);
        const objectPath = `${supabaseUserId}/${reportId}.pdf`;
        const { error: uploadErr } = await supabase.storage
          .from(BUCKET)
          .upload(objectPath, pdfBuf, {
            contentType: "application/pdf",
            upsert: true,
          });
        if (uploadErr) {
          console.error(`PDF upload failed for ${reportId}:`, uploadErr.message);
        } else {
          pdfPath = objectPath;
          pdfsCount++;
        }
      }

      const { error: repErr } = await supabase.from("reports").upsert(
        {
          id: reportId,
          user_id: supabaseUserId,
          type: isPdf ? "pdf_analysis" : "research",
          topic: meta.topic,
          created_at: createdAt,
          filtered_research: Array.isArray(meta.filteredResearch)
            ? meta.filteredResearch
            : [],
          removed_sources: Array.isArray(meta.removedSources)
            ? meta.removedSources
            : [],
          markdown_content: markdownContent,
          briefing_summary: briefingSummary,
          speech_text: meta.speechText || null,
          has_audio: hasAudio,
          audio_path: audioPath,
          file_name: meta.fileName || null,
          project_tag: meta.projectTag || null,
          year: meta.year || null,
          analysis: meta.analysis || null,
          pdf_path: pdfPath,
        },
        { onConflict: "id" }
      );
      if (repErr) {
        console.error(`Report upsert failed for ${reportId}:`, repErr.message);
        continue;
      }
      reportsCount++;

      // Import chat history idempotently (skip if messages already exist for this report)
      const chatFile = path.join(userDir, `${reportId}_chat.json`);
      if (fs.existsSync(chatFile)) {
        const { count: existingCount } = await supabase
          .from("chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("report_id", reportId);
        if (!existingCount) {
          try {
            const chatJson = JSON.parse(fs.readFileSync(chatFile, "utf8"));
            const msgs = Array.isArray(chatJson.messages) ? chatJson.messages : [];
            if (msgs.length > 0) {
              const rows = msgs
                .filter((m: any) => (m.role === "user" || m.role === "model") && typeof m.content === "string")
                .map((m: any) => ({
                  report_id: reportId,
                  user_id: supabaseUserId,
                  role: m.role,
                  content: m.content,
                }));
              if (rows.length > 0) {
                const { error: chatErr } = await supabase.from("chat_messages").insert(rows);
                if (chatErr) {
                  console.error(`Chat import failed for ${reportId}:`, chatErr.message);
                } else {
                  chatsCount += rows.length;
                }
              }
            }
          } catch (e) {
            console.warn(`Skipping malformed chat JSON: ${chatFile}`);
          }
        }
      }
    }

    if (newestReportId) {
      await supabase
        .from("profiles")
        .update({ last_active_report_id: newestReportId })
        .eq("id", supabaseUserId);
    }
  }

  console.log("\n=== Migration Summary ===");
  console.log({
    usersMigrated: usersCount,
    reportsMigrated: reportsCount,
    pdfsUploaded: pdfsCount,
    audioWavUploaded: audioCount,
    chatMessagesMigrated: chatsCount,
  });
  console.log("Local saved_reports/ was kept intact as a backup.");
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
