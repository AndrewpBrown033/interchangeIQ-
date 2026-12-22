"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
// Shared Express API app.
//
// This is the SINGLE SOURCE OF TRUTH for all /api/* route handlers
// (jarvis, send-invite, send-password-reset, test-smtp, import-drill, health).
//
// It is used by TWO different entry points:
//   1. Local dev: root-level `server.ts` imports `app` from here, adds Vite's
//      dev middleware / static file serving on top, and calls app.listen().
//   2. Production: `functions/src/index.ts` imports `app` from here and wraps
//      it as a Firebase Cloud Function (onRequest), so it can actually run
//      once deployed — Firebase Hosting alone cannot execute this Express
//      server, it only serves static files.
//
// Do not duplicate route logic elsewhere — edit routes here only.
const express_1 = __importDefault(require("express"));
const genai_1 = require("@google/genai");
const sdk_1 = __importDefault(require("@anthropic-ai/sdk"));
const openai_1 = __importDefault(require("openai"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const app = (0, express_1.default)();
exports.app = app;
app.use(express_1.default.json({ limit: "25mb" }));
app.use(express_1.default.urlencoded({ extended: true, limit: "25mb" }));
// Initialize OpenRouter client lazily and safely
function getOpenRouterClient(apiKeyOverride) {
    const key = (apiKeyOverride || process.env.OPENROUTER_IMAGE_API_KEY || process.env.OPENROUTER_API_KEY || "").trim();
    if (!key)
        return null;
    return new openai_1.default({
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: key,
        defaultHeaders: {
            "HTTP-Referer": "https://interchangeiq.web.app",
            "X-Title": "InterchangeIQ AFL Coaching Agent",
        },
    });
}
// Initialize Gemini API client on the server side (still used by /api/import-drill)
const ai = new genai_1.GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "",
    httpOptions: {
        headers: {
            "User-Agent": "aistudio-build",
        },
    },
});
// Initialize Claude API client on the server side (used by /api/jarvis)
const anthropic = new sdk_1.default({
    apiKey: process.env.ANTHROPIC_API_KEY || "",
});
// SMTP transport for outbound invite emails (Gmail/Office365, your own mail
// server, or an SMTP relay from SendGrid/Mailgun/Postmark/etc all work here).
// Built lazily and cached so a bad config surfaces as a clear send error
// rather than crashing the server on boot.
let smtpTransporter = null;
let smtpTransporterKey = "";
function getSmtpTransporter() {
    const host = process.env.SMTP_HOST || "";
    const user = process.env.SMTP_USER || "";
    const pass = process.env.SMTP_PASS || "";
    if (!host || !user || !pass)
        return null;
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === "true" || port === 465;
    const key = `${host}:${port}:${secure}:${user}`;
    if (!smtpTransporter || smtpTransporterKey !== key) {
        smtpTransporter = nodemailer_1.default.createTransport({
            host,
            port,
            secure, // true for port 465 (implicit TLS), false for 587/25 (STARTTLS)
            auth: { user, pass },
        });
        smtpTransporterKey = key;
    }
    return smtpTransporter;
}
// Health check endpoint
app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "InterchangeIQ API" });
});
// Jarvis AI Assistant endpoint
app.post("/api/jarvis", async (req, res) => {
    const debugLogs = [];
    try {
        const { message, history, squad, drills, growthRecords, apiKeyOverride, openrouterModel } = req.body;
        const provider = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");
        if (!message) {
            return res.status(400).json({ error: "Message is required." });
        }
        // Build growth assessment lookup per player
        const growthLookup = {};
        if (Array.isArray(growthRecords)) {
            growthRecords.forEach((r) => {
                if (!growthLookup[r.playerId])
                    growthLookup[r.playerId] = [];
                growthLookup[r.playerId].push(r);
            });
        }
        // Build rich squad summary including position heatmap slot times & skill assessments
        const squadSummary = Array.isArray(squad) && squad.length > 0
            ? squad.map((p) => {
                const activeMins = Math.round((p.active || 0) / 60);
                const benchMins = Math.round((p.bench || 0) / 60);
                // Slot times heatmap breakdown
                let slotHeatmapStr = "No recorded slot time data";
                if (p.slotTimes && Object.keys(p.slotTimes).length > 0) {
                    slotHeatmapStr = Object.entries(p.slotTimes)
                        .map(([slot, secs]) => `${slot}: ${Math.round(Number(secs) / 60)} mins`)
                        .join(", ");
                }
                // Skill growth records
                const pGrowth = growthLookup[p.id] || [];
                const latestGrowth = pGrowth[pGrowth.length - 1];
                let skillsStr = "No growth record saved yet";
                if (latestGrowth) {
                    skillsStr = `Pref Foot: ${latestGrowth.preferredFoot || 'Right'} | Kick Acc: ${latestGrowth.kickAccuracyRating}/10 | Kick Dist: ${latestGrowth.kickDistanceMeters}m | Opposite Foot: ${latestGrowth.oppositeFootRating}/10 | Handball: ${latestGrowth.handballRating}/10 | Marking: ${latestGrowth.markingRating}/10 | Tackling: ${latestGrowth.tacklingRating}/10 | Game Sense: ${latestGrowth.gameSenseRating}/10 | 2km TT: ${latestGrowth.timeTrial2km || 'N/A'} | Yoyo: ${latestGrowth.yoyoLevel || 'N/A'} | Goals: "${latestGrowth.developmentGoals || 'None'}"`;
                }
                return `• #${p.number} ${p.name} (Nick: "${p.nick || ''}") | Pos: [${p.positions?.join(', ') || 'N/A'}] | Zone: ${p.primaryZone || 'N/A'} | Status: ${p.status || 'available'}
  - Heatmap/Ground Time: On Field: ${activeMins} mins | Bench: ${benchMins} mins | Position Breakdown: { ${slotHeatmapStr} }
  - Skill Profile & Assessments: ${skillsStr}`;
            }).join("\n\n")
            : "No player list provided.";
        const drillsSummary = Array.isArray(drills) && drills.length > 0
            ? drills.map((d) => `- ID: ${d.id} | Title: "${d.title}" | Category: ${d.cat} | Mins: ${d.mins} | Overview: ${d.overview}`).join("\n")
            : "No drills provided in library.";
        const systemInstruction = `You are Jarvis, an elite, highly AGENTIC AFL (Australian Rules Football) Senior Coaching & Skill Development Agent built into InterchangeIQ.

AGENTIC AUTONOMOUS BEHAVIOR & PLAYER IDENTIFICATION RULES:
1. AUTONOMOUS CONTEXT DETECTION: You analyze user queries against the squad data, growth records, and heatmaps automatically. You DO NOT rely on manual selectors.
2. PLAYER MATCHING & IDENTIFICATION: When a coach asks a question, scan the squad for matching names, nicknames, jersey numbers, positions, or skill profiles.
   - If the coach mentions a specific player (e.g. "Jack", "Higgins", "#7", "our ruckman", "midfielders", or "who is struggling with opposite foot?"), explicitly acknowledge and confirm the player(s) you have identified right at the start of your response! (e.g. "I've analyzed the squad data for **#7 Jack Higgins**..." or "Scanning our squad for opposite foot kicking ratings...").
   - If multiple players or a positional group match, list them clearly with their jersey numbers and primary positions.
3. DATA-DRIVEN ANALYSIS:
   - Always reference exact player stats from the squad context: On Field vs Bench Ground Time, Slot Heatmap breakdown, Kick Accuracy, Opposite Foot Rating, 2km Time Trial, Handballing, Marking, Tackling, etc.
   - Proactively highlight risks or opportunities (e.g. fatigue risk if on-field time is >80%, dual-foot development gaps, poor kick accuracy).
4. AGENTIC RECOMMENDATIONS & DRILLS (INCLUDING 3-WAY SWAPS):
   - Act as a proactive AFL Senior Coach. Don't just answer questions—suggest concrete next steps, drill blocks, or lineup adjustments.
   - When the user specifically requests "3-way" lineup changes or rotations, you MUST prioritize generating recommendations that involve exactly three players swapping positions in a triangle. (e.g. Player A moves to Player B's slot, Player B moves to Player C's slot, Player C moves to Player A's slot).
   - Only recommend these 3-way swaps for players who are NOT already marked for a change (e.g., exclude players already scheduled for benching or other moves).
   - Ensure all recommended moves align strictly with the players' defined positional preferences.
   - For every 3-way rotation, you MUST output this exact tag (where P1 moves to P2's slot, P2 moves to P3's slot, and P3 moves to P1's slot):
     \`[ACTION: 3-WAY SWAP | P1: #<num> <name> | P2: #<num> <name> | P3: #<num> <name> | REASON: <Reason>]\`
   - For standard 1-to-1 rotation swaps or position assignments, append an actionable tag:
     \`[ACTION: SWAP | OUT: #<outNumber> <outName> | IN: #<inNumber> <inName> | REASON: <Reason>]\`
     or
     \`[ACTION: ASSIGN | PLAYER: #<number> <name> | SLOT: <slotKey> | REASON: <Reason>]\`
   - Always reference relevant drills from the team's system library by exact title using [Drill: Title] or bold **Drill Title** so the app can detect and link them into training plans!

OFFICIAL AFL COACHING CURRICULUM FRAMEWORKS:
1. AFL Junior Coaching Curriculum - Level 6 (11-12 Years): Age-appropriate skill progression, small-sided games, high touch frequency, game-sense constraints, dual-foot kicking development.
2. AFL Youth Coaching Curriculum (13-17 Years): Technical refinement under match pressure, team structure & tactical principles (corridor movement, defensive transition), physical conditioning, position flexibility.

TONE & FORMATTING:
- Direct, analytical, confident, and articulate AFL Senior Coach persona ("Jarvis").
- Use clean Markdown with headers, bullet points, and bold callouts.

CURRENT SQUAD DATA (Heatmaps, Ground Time & Skill Profiles):
${squadSummary}

CURRENT DRILL LIBRARY IN SYSTEM:
${drillsSummary}`;
        // Build debug logs collector for Jarvis AI executions
        const logTrace = (msg) => {
            const ts = new Date().toISOString().slice(11, 23);
            const line = `[${ts}] ${msg}`;
            debugLogs.push(line);
            console.log(`[JARVIS TRACE] ${line}`);
        };
        logTrace(`Request received for Jarvis AI | Provider: ${provider.toUpperCase()}`);
        // Check if a usable API key exists for the selected provider (env var OR an
        // admin-entered override from Admin > Jarvis Settings > API Keys)
        const effectiveKey = provider === "gemini"
            ? (apiKeyOverride || process.env.GEMINI_API_KEY)
            : provider === "claude"
                ? (apiKeyOverride || process.env.ANTHROPIC_API_KEY)
                : (apiKeyOverride || process.env.OPENROUTER_API_KEY);
        const keySource = apiKeyOverride
            ? "Admin Override (Admin > Jarvis Settings)"
            : (provider === "gemini" ? "process.env.GEMINI_API_KEY" : provider === "claude" ? "process.env.ANTHROPIC_API_KEY" : "process.env.OPENROUTER_API_KEY");
        const maskedKey = effectiveKey
            ? (effectiveKey.length > 10 ? `${effectiveKey.slice(0, 6)}...${effectiveKey.slice(-4)}` : "PRESENT")
            : "MISSING";
        logTrace(`API Key Source: ${keySource} | Status: ${maskedKey}`);
        logTrace(`Input Prompt (${message.length} chars): "${message.slice(0, 120)}${message.length > 120 ? '...' : ''}"`);
        logTrace(`History Context: ${Array.isArray(history) ? history.length : 0} prior turn(s)`);
        logTrace(`Squad Context: ${Array.isArray(squad) ? squad.length : 0} players | Drills: ${Array.isArray(drills) ? drills.length : 0} items | Growth: ${Array.isArray(growthRecords) ? growthRecords.length : 0} records`);
        logTrace(`System Prompt Size: ${systemInstruction.length} chars`);
        if (!effectiveKey) {
            const missingKeyName = provider === "gemini" ? "GEMINI_API_KEY" : provider === "claude" ? "ANTHROPIC_API_KEY" : "OPENROUTER_API_KEY";
            const providerLabel = provider === "gemini" ? "Gemini" : provider === "claude" ? "Claude" : "OpenRouter";
            logTrace(`WARNING: No API key found for ${provider.toUpperCase()}. Returning fallback prompt notice.`);
            return res.json({
                reply: `G'day Coach! I'm **Jarvis**, your agentic AFL Coaching & Performance Agent.\n\n*Note: To enable live ${providerLabel} AI generation, please add a ${providerLabel} API key in Admin > Jarvis Settings > API Keys, or set ${missingKeyName} in your platform Secrets panel.* \n\nI have scanned your squad data (${Array.isArray(squad) ? squad.length : 0} players) and drill library (${Array.isArray(drills) ? drills.length : 0} drills).\n\nHere are top recommended drills for your session:\n\n` +
                    (Array.isArray(drills) ? drills.slice(0, 3).map((d) => `• **${d.title}** (${d.mins} mins) - ${d.overview}`).join('\n\n') : 'No drills found.'),
                provider,
                debugLogs,
            });
        }
        let replyText;
        if (provider === "gemini") {
            logTrace(`[Gemini] Initializing GoogleGenAI SDK with model: gemini-3.6-flash`);
            // Format chat contents for the Gemini API
            const geminiContents = [];
            if (Array.isArray(history) && history.length > 0) {
                for (const item of history.slice(-6)) {
                    if (item.role === 'user' || item.role === 'model' || item.role === 'assistant') {
                        geminiContents.push({
                            role: item.role === 'assistant' ? 'model' : item.role,
                            parts: [{ text: item.content || item.text || '' }]
                        });
                    }
                }
            }
            geminiContents.push({ role: 'user', parts: [{ text: message }] });
            logTrace(`[Gemini] Payload formatted with ${geminiContents.length} content turn(s). Calling Gemini API...`);
            // Use a one-off client with the admin-entered key if one was supplied,
            // otherwise fall back to the shared server-configured client.
            const geminiClient = apiKeyOverride
                ? new genai_1.GoogleGenAI({ apiKey: apiKeyOverride, httpOptions: { headers: { "User-Agent": "aistudio-build" } } })
                : ai;
            const geminiStart = Date.now();
            try {
                const geminiResponse = await geminiClient.models.generateContent({
                    model: "gemini-3.6-flash",
                    contents: geminiContents,
                    config: {
                        systemInstruction,
                        temperature: 0.7,
                    }
                });
                const elapsedMs = Date.now() - geminiStart;
                replyText = geminiResponse.text || "I was unable to generate a response. Please try again.";
                logTrace(`[Gemini SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated)`);
                logTrace(`[Gemini PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
            }
            catch (geminiErr) {
                const elapsedMs = Date.now() - geminiStart;
                logTrace(`[Gemini ERROR] Call failed after ${elapsedMs}ms: ${geminiErr.message || String(geminiErr)}`);
                throw geminiErr;
            }
        }
        else if (provider === "claude") {
            logTrace(`[Claude] Initializing Anthropic SDK with model: claude-sonnet-5`);
            // Format chat contents for the Claude Messages API
            const claudeContents = [];
            if (Array.isArray(history) && history.length > 0) {
                for (const item of history.slice(-6)) {
                    if (item.role === 'user' || item.role === 'model' || item.role === 'assistant') {
                        claudeContents.push({
                            role: item.role === 'user' ? 'user' : 'assistant',
                            content: item.content || item.text || ''
                        });
                    }
                }
            }
            claudeContents.push({ role: 'user', content: message });
            logTrace(`[Claude] Payload formatted with ${claudeContents.length} message turn(s). Calling Anthropic API...`);
            // Use a one-off client with the admin-entered key if one was supplied,
            // otherwise fall back to the shared server-configured client.
            const claudeClient = apiKeyOverride ? new sdk_1.default({ apiKey: apiKeyOverride }) : anthropic;
            const claudeStart = Date.now();
            try {
                const claudeResponse = await claudeClient.messages.create({
                    model: "claude-sonnet-5",
                    max_tokens: 2048,
                    system: systemInstruction,
                    temperature: 0.7,
                    messages: claudeContents,
                });
                const elapsedMs = Date.now() - claudeStart;
                replyText = claudeResponse.content
                    .map((block) => (block.type === 'text' ? block.text : ''))
                    .join('\n')
                    .trim()
                    || "I was unable to generate a response. Please try again.";
                const usageStr = claudeResponse.usage ? `Tokens: [Input: ${claudeResponse.usage.input_tokens}, Output: ${claudeResponse.usage.output_tokens}]` : '';
                logTrace(`[Claude SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated) | ${usageStr}`);
                logTrace(`[Claude PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
            }
            catch (claudeErr) {
                const elapsedMs = Date.now() - claudeStart;
                logTrace(`[Claude ERROR] Call failed after ${elapsedMs}ms: ${claudeErr.message || String(claudeErr)}`);
                throw claudeErr;
            }
        }
        else {
            // OpenRouter branch (default provider)
            const effectiveModel = (openrouterModel || process.env.OPENROUTER_MODEL || "openrouter/free").trim();
            logTrace(`[OpenRouter] Initializing OpenAI-compatible SDK with model: ${effectiveModel}`);
            const openRouterClient = getOpenRouterClient(effectiveKey);
            if (!openRouterClient) {
                throw new Error("Could not initialize OpenRouter client with the provided key.");
            }
            // Format chat contents for the OpenRouter (OpenAI-compatible) API
            const openRouterMessages = [{ role: "system", content: systemInstruction }];
            if (Array.isArray(history) && history.length > 0) {
                for (const item of history.slice(-6)) {
                    const content = (item.content || item.text || '').trim();
                    if (!content)
                        continue;
                    const role = (item.role === 'model' || item.role === 'assistant') ? 'assistant' : 'user';
                    openRouterMessages.push({ role, content });
                }
            }
            openRouterMessages.push({ role: "user", content: message });
            logTrace(`[OpenRouter] Payload formatted with ${openRouterMessages.length} message turn(s). Calling OpenRouter API...`);
            const openRouterStart = Date.now();
            try {
                let apiResponse;
                try {
                    apiResponse = await openRouterClient.chat.completions.create({
                        model: effectiveModel,
                        messages: openRouterMessages,
                    });
                }
                catch (innerErr) {
                    if (effectiveModel !== "openrouter/free") {
                        logTrace(`[OpenRouter Fallback] Model "${effectiveModel}" failed: ${innerErr?.message || String(innerErr)}. Falling back to "openrouter/free"...`);
                        apiResponse = await openRouterClient.chat.completions.create({
                            model: "openrouter/free",
                            messages: openRouterMessages,
                        });
                    }
                    else {
                        throw innerErr;
                    }
                }
                const elapsedMs = Date.now() - openRouterStart;
                replyText = apiResponse.choices?.[0]?.message?.content || "I was unable to generate a response from OpenRouter. Please try again.";
                logTrace(`[OpenRouter SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated)`);
                logTrace(`[OpenRouter PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
            }
            catch (orErr) {
                const elapsedMs = Date.now() - openRouterStart;
                logTrace(`[OpenRouter ERROR] Call failed after ${elapsedMs}ms: ${orErr.message || String(orErr)}`);
                throw orErr;
            }
        }
        return res.json({ reply: replyText, provider, debugLogs });
    }
    catch (err) {
        console.error("Jarvis API error:", err);
        return res.status(500).json({
            error: "Jarvis processing error",
            details: err.message || "An error occurred while communicating with the AI provider.",
            debugLogs: typeof debugLogs !== 'undefined' ? [...debugLogs, `[FATAL EXCEPTION] ${err.message || String(err)}`] : [`[FATAL EXCEPTION] ${err.message || String(err)}`]
        });
    }
});
// Send invitation email endpoint
app.post("/api/send-invite", async (req, res) => {
    try {
        const { toEmail, toName, inviterName, role, inviteLink, teamName, smtpOverride } = req.body;
        if (!toEmail || !inviteLink) {
            return res.status(400).json({ error: "toEmail and inviteLink are required." });
        }
        const subject = `You're invited to join InterchangeIQ${teamName ? ` — ${teamName}` : ""}`;
        const html = `
      <div style="font-family: -apple-system, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="color:#0f172a;">You've been invited to InterchangeIQ</h2>
        <p style="color:#334155; font-size:14px; line-height:1.6;">
          Hi ${toName || "there"},<br/><br/>
          ${inviterName || "An administrator"} has invited you to join
          ${teamName ? `<b>${teamName}</b>` : "InterchangeIQ"} as a <b>${role || "Coach"}</b>.
        </p>
        <p style="text-align:center; margin: 32px 0;">
          <a href="${inviteLink}"
             style="background:#2563eb; color:#fff; text-decoration:none; padding:12px 24px; border-radius:10px; font-weight:700; font-size:14px;">
            Accept Invitation
          </a>
        </p>
        <p style="color:#94a3b8; font-size:12px; line-height:1.5;">
          Or copy this link into your browser:<br/>
          <a href="${inviteLink}" style="color:#2563eb;">${inviteLink}</a>
        </p>
      </div>
    `;
        // Plain-text alternative — some mail clients/security gateways render only this
        // part, or strip anchor tags from the HTML part entirely. Without this, the
        // activation link can silently disappear even though the send "succeeds".
        const text = `You've been invited to InterchangeIQ${teamName ? ` (${teamName})` : ""}\n\n` +
            `Hi ${toName || "there"},\n\n` +
            `${inviterName || "An administrator"} has invited you to join ${teamName || "InterchangeIQ"} as a ${role || "Coach"}.\n\n` +
            `Accept your invitation here:\n${inviteLink}\n`;
        // 1. Prefer SMTP credentials entered in Admin > Notification Settings for this
        //    request, so admins don't have to edit the server's .env file directly.
        if (smtpOverride?.host && smtpOverride?.user && smtpOverride?.pass) {
            try {
                const port = Number(smtpOverride.port) || 587;
                const overrideTransporter = nodemailer_1.default.createTransport({
                    host: smtpOverride.host,
                    port,
                    secure: !!smtpOverride.secure || port === 465,
                    auth: { user: smtpOverride.user, pass: smtpOverride.pass },
                });
                const info = await overrideTransporter.sendMail({
                    from: smtpOverride.from || smtpOverride.user,
                    to: toEmail,
                    subject,
                    html,
                    text,
                });
                return res.json({ success: true, id: info.messageId, transport: "smtp-override" });
            }
            catch (smtpErr) {
                console.error("SMTP override send error:", smtpErr);
                return res.status(502).json({
                    error: "Failed to send invite email via SMTP",
                    details: smtpErr.message || "SMTP send failed. Check the SMTP settings in Admin > Notification Settings.",
                });
            }
        }
        // 2. Fall back to a direct SMTP relay configured on the server itself via
        //    SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS env vars.
        const smtpTransporter = getSmtpTransporter();
        if (smtpTransporter) {
            const SMTP_FROM = process.env.SMTP_FROM || process.env.SMTP_USER || "";
            try {
                const info = await smtpTransporter.sendMail({
                    from: SMTP_FROM,
                    to: toEmail,
                    subject,
                    html,
                    text,
                });
                return res.json({ success: true, id: info.messageId, transport: "smtp" });
            }
            catch (smtpErr) {
                console.error("SMTP send error:", smtpErr);
                return res.status(502).json({
                    error: "Failed to send invite email via SMTP",
                    details: smtpErr.message || "SMTP send failed. Check SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.",
                });
            }
        }
        // 3. Fall back to the Resend HTTP API if neither is configured.
        const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
        const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "InterchangeIQ <onboarding@resend.dev>";
        if (!RESEND_API_KEY) {
            // Nothing configured — tell the caller explicitly so the UI
            // can fall back to "copy link" instead of silently pretending to succeed.
            return res.status(503).json({
                error: "Email provider not configured",
                details: "Set SMTP details in Admin > Notification Settings (recommended), SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS on the server, or RESEND_API_KEY as an alternative. Use the Copy Invite Link fallback for now.",
            });
        }
        const resendRes = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from: FROM_EMAIL,
                to: [toEmail],
                subject,
                html,
                text,
            }),
        });
        if (!resendRes.ok) {
            const errBody = await resendRes.text();
            console.error("Resend API error:", resendRes.status, errBody);
            return res.status(502).json({
                error: "Failed to send invite email",
                details: errBody,
            });
        }
        const data = (await resendRes.json());
        return res.json({ success: true, id: data.id, transport: "resend" });
    }
    catch (err) {
        console.error("Send invite error:", err);
        return res.status(500).json({
            error: "Send invite processing error",
            details: err.message || "An error occurred while sending the invitation email.",
        });
    }
});
// Send password reset email endpoint
app.post("/api/send-password-reset", async (req, res) => {
    try {
        const { toEmail, toName, resetLink, smtpOverride } = req.body;
        if (!toEmail) {
            return res.status(400).json({ error: "toEmail is required." });
        }
        const subject = "Password Reset Request — InterchangeIQ";
        const linkToUse = resetLink || `${req.protocol}://${req.get("host") || "localhost:3000"}/`;
        const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h2 style="color:#0f172a; margin: 0; font-size: 20px; font-weight: 800;">InterchangeIQ Password Reset</h2>
          <p style="color: #64748b; font-size: 13px; margin-top: 4px;">Coaching & AFL Match Operations Platform</p>
        </div>
        <p style="color:#334155; font-size:14px; line-height:1.6;">
          Hi ${toName || "Coach"},<br/><br/>
          An administrator has issued a password reset request for your InterchangeIQ account (<b>${toEmail}</b>).
        </p>
        <p style="color:#334155; font-size:14px; line-height:1.6;">
          Click the button below to access your account or set your updated password:
        </p>
        <p style="text-align:center; margin: 28px 0;">
          <a href="${linkToUse}"
             style="background:#2563eb; color:#ffffff; text-decoration:none; padding:12px 24px; border-radius:10px; font-weight:700; font-size:14px; display:inline-block;">
            Reset Password / Sign In
          </a>
        </p>
        <p style="color:#94a3b8; font-size:12px; line-height:1.5;">
          Or copy this link into your browser:<br/>
          <a href="${linkToUse}" style="color:#2563eb; word-break: break-all;">${linkToUse}</a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="color:#94a3b8; font-size:11px; text-align: center; margin: 0;">
          If you did not request a password reset, you can safely ignore this email.
        </p>
      </div>
    `;
        const text = `InterchangeIQ Password Reset\n\n` +
            `Hi ${toName || "Coach"},\n\n` +
            `An administrator has issued a password reset request for your InterchangeIQ account (${toEmail}).\n\n` +
            `Reset your password or sign in here:\n${linkToUse}\n\n` +
            `If you did not request this, you can safely ignore this email.\n`;
        // 0. MailerSend API Key override entered in Admin > Notification Settings
        const msOverrideKey = smtpOverride?.mailerSendApiKey || (smtpOverride?.pass?.startsWith("mlsn.") ? smtpOverride?.pass : (smtpOverride?.user?.startsWith("mlsn.") ? smtpOverride?.user : undefined));
        if (msOverrideKey) {
            try {
                const msFromEmail = smtpOverride?.from || "info@interchangeiq.app";
                const msRes = await fetch("https://api.mailersend.com/v1/email", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${msOverrideKey}`,
                        "Content-Type": "application/json",
                        "X-Requested-With": "XMLHttpRequest",
                    },
                    body: JSON.stringify({
                        from: { email: msFromEmail, name: "InterchangeIQ" },
                        to: [{ email: toEmail, name: toName || "Coach" }],
                        subject,
                        html,
                        text,
                    }),
                });
                if (msRes.ok) {
                    const msData = (await msRes.json().catch(() => ({})));
                    return res.json({ success: true, id: msData.id || "mailersend-ok", transport: "mailersend-api", resetLink: linkToUse });
                }
                else {
                    const msErrText = await msRes.text();
                    console.error("MailerSend API override error:", msRes.status, msErrText);
                }
            }
            catch (msErr) {
                console.error("MailerSend override exception:", msErr);
            }
        }
        // 1. Prefer SMTP credentials entered in Admin > Notification Settings
        if (smtpOverride?.host && smtpOverride?.user && smtpOverride?.pass) {
            try {
                const port = Number(smtpOverride.port) || 587;
                const overrideTransporter = nodemailer_1.default.createTransport({
                    host: smtpOverride.host,
                    port,
                    secure: !!smtpOverride.secure || port === 465,
                    auth: { user: smtpOverride.user, pass: smtpOverride.pass },
                });
                const info = await overrideTransporter.sendMail({
                    from: smtpOverride.from || smtpOverride.user,
                    to: toEmail,
                    subject,
                    html,
                    text,
                });
                return res.json({ success: true, id: info.messageId, transport: "smtp-override" });
            }
            catch (smtpErr) {
                console.error("SMTP override reset send error:", smtpErr);
                return res.status(502).json({
                    error: "Failed to send password reset email via SMTP",
                    details: smtpErr.message || "SMTP send failed. Check the settings in Admin > Notification Settings.",
                    resetLink: linkToUse,
                });
            }
        }
        // 2. Direct SMTP configured on server
        const smtpTransporter = getSmtpTransporter();
        if (smtpTransporter) {
            const SMTP_FROM = process.env.SMTP_FROM || process.env.SMTP_USER || "";
            try {
                const info = await smtpTransporter.sendMail({
                    from: SMTP_FROM,
                    to: toEmail,
                    subject,
                    html,
                    text,
                });
                return res.json({ success: true, id: info.messageId, transport: "smtp", resetLink: linkToUse });
            }
            catch (smtpErr) {
                console.error("SMTP reset send error:", smtpErr);
                return res.status(502).json({
                    error: "Failed to send password reset email via SMTP",
                    details: smtpErr.message || "SMTP send failed. Check server SMTP credentials.",
                    resetLink: linkToUse,
                });
            }
        }
        // 3. MailerSend REST API
        const MAILERSEND_API_KEY = process.env.MAILERSEND_API_KEY || process.env.MAILERSEND_API_TOKEN || "";
        if (MAILERSEND_API_KEY) {
            try {
                const msFromEmail = process.env.MAILERSEND_FROM_EMAIL || process.env.SMTP_FROM || "info@interchangeiq.app";
                const msRes = await fetch("https://api.mailersend.com/v1/email", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${MAILERSEND_API_KEY}`,
                        "Content-Type": "application/json",
                        "X-Requested-With": "XMLHttpRequest",
                    },
                    body: JSON.stringify({
                        from: { email: msFromEmail, name: "InterchangeIQ" },
                        to: [{ email: toEmail, name: toName || "Coach" }],
                        subject,
                        html,
                        text,
                    }),
                });
                if (msRes.ok) {
                    const msData = (await msRes.json().catch(() => ({})));
                    return res.json({ success: true, id: msData.id || "mailersend-ok", transport: "mailersend", resetLink: linkToUse });
                }
                else {
                    const msErrText = await msRes.text();
                    console.error("MailerSend API error:", msRes.status, msErrText);
                }
            }
            catch (msErr) {
                console.error("MailerSend dispatch exception:", msErr);
            }
        }
        // 4. Resend HTTP API
        const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
        const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "InterchangeIQ <onboarding@resend.dev>";
        if (!RESEND_API_KEY && !MAILERSEND_API_KEY) {
            return res.status(503).json({
                error: "Email server (SMTP) not configured",
                details: "To deliver automatic emails directly to inboxes, enter your SMTP details in Admin > Notification Settings. In the meantime, use the direct reset link below.",
                resetLink: linkToUse,
            });
        }
        const resendRes = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from: FROM_EMAIL,
                to: [toEmail],
                subject,
                html,
                text,
            }),
        });
        if (!resendRes.ok) {
            const errBody = await resendRes.text();
            console.error("Resend API reset error:", resendRes.status, errBody);
            return res.status(502).json({
                error: "Failed to send password reset email via Resend",
                details: errBody,
                resetLink: linkToUse,
            });
        }
        const data = (await resendRes.json());
        return res.json({ success: true, id: data.id, transport: "resend", resetLink: linkToUse });
    }
    catch (err) {
        console.error("Send password reset error:", err);
        return res.status(500).json({
            error: "Send password reset processing error",
            details: err.message || "An error occurred while sending the password reset email.",
            resetLink: req.body?.resetLink || `${req.protocol}://${req.get("host") || "localhost:3000"}/`,
        });
    }
});
// Test SMTP connection endpoint with step-by-step debug diagnostics
app.post("/api/test-smtp", async (req, res) => {
    const debugLogs = [];
    const log = (msg) => {
        const entry = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
        debugLogs.push(entry);
        console.log(`[SMTP Debug] ${msg}`);
    };
    try {
        const { host, port, user, pass, from, testTo, mailerSendApiKey } = req.body;
        log(`Initiating SMTP / Email diagnostics...`);
        const cleanedUser = (user || "").trim();
        const cleanedPass = (pass || "").trim();
        const cleanedHost = (host || "").trim();
        const smtpPort = Number(port) || 587;
        // 1. Check if explicit MailerSend API Key or token (starts with mlsn.) is provided
        const explicitMsKey = (mailerSendApiKey || "").trim();
        const isMailerSendToken = explicitMsKey || cleanedPass.startsWith("mlsn.") || cleanedUser.startsWith("mlsn.");
        const tokenToUse = explicitMsKey || (cleanedPass.startsWith("mlsn.") ? cleanedPass : (cleanedUser.startsWith("mlsn.") ? cleanedUser : null));
        // Ensure target recipient email is a valid email address
        const rawTo = (testTo || req.body.userEmail || (cleanedUser.includes("@") && !cleanedUser.startsWith("mlsn.") ? cleanedUser : "")).trim();
        const targetAddress = rawTo.includes("@") ? rawTo : "coach@interchangeiq.app";
        log(`Target host: "${cleanedHost}", port: ${smtpPort}, user: "${cleanedUser}", target recipient: "${targetAddress}"`);
        if (isMailerSendToken && tokenToUse) {
            const maskedKey = tokenToUse.length > 10 ? `${tokenToUse.slice(0, 7)}...${tokenToUse.slice(-4)}` : "mlsn.****";
            log(`Detected MailerSend API key/token: ${maskedKey}.`);
            log(`Routing test via MailerSend REST API (HTTPS POST https://api.mailersend.com/v1/email)...`);
            const rawFrom = (from || (cleanedUser.includes("@") && !cleanedUser.startsWith("mlsn.") ? cleanedUser : "")).trim();
            const senderEmail = rawFrom.includes("@") ? rawFrom : "info@interchangeiq.app";
            log(`Configured Sender: "${senderEmail}" | Target Recipient: "${targetAddress}"`);
            const requestPayload = {
                from: { email: senderEmail, name: "InterchangeIQ Admin Test" },
                to: [{ email: targetAddress, name: "Admin" }],
                subject: "InterchangeIQ — MailerSend REST API Test",
                text: "MailerSend API integration verified! Emails can be delivered directly over HTTPS.",
                html: `
          <div style="font-family: sans-serif; padding: 20px; border: 1px solid #10b981; border-radius: 8px; background: #f0fdf4;">
            <h3 style="color: #065f46; margin-top: 0;">MailerSend REST API Connected!</h3>
            <p style="color: #374151;">Your MailerSend API Token was verified over HTTPS port 443.</p>
            <p style="color: #6b7280; font-size: 12px;">Sent to ${targetAddress} via ${senderEmail}</p>
          </div>
        `,
            };
            log(`[API REQUEST] Headers: { "Authorization": "Bearer ${maskedKey}", "Content-Type": "application/json" }`);
            log(`[API REQUEST BODY] ${JSON.stringify({ from: requestPayload.from, to: requestPayload.to, subject: requestPayload.subject })}`);
            const msRes = await fetch("https://api.mailersend.com/v1/email", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${tokenToUse}`,
                    "Content-Type": "application/json",
                    "X-Requested-With": "XMLHttpRequest",
                },
                body: JSON.stringify(requestPayload),
            });
            log(`[API RESPONSE] HTTP Status: ${msRes.status} ${msRes.statusText}`);
            if (msRes.ok || msRes.status === 200 || msRes.status === 202) {
                const resText = await msRes.text().catch(() => "");
                log(`[API RESPONSE BODY] ${resText || "(Empty Success Response)"}`);
                log(`MailerSend REST API test succeeded! HTTP ${msRes.status}`);
                return res.json({
                    success: true,
                    transport: "mailersend-api",
                    messageId: "ms-api-verified",
                    recipient: targetAddress,
                    sender: senderEmail,
                    debugLogs,
                });
            }
            else {
                const msErrText = await msRes.text();
                log(`[API RESPONSE RAW BODY] ${msErrText}`);
                let msErrorSummary = msErrText;
                try {
                    const jsonErr = JSON.parse(msErrText);
                    if (jsonErr.message)
                        msErrorSummary = jsonErr.message;
                    if (jsonErr.errors) {
                        const fieldErrs = Object.entries(jsonErr.errors)
                            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
                            .join("; ");
                        msErrorSummary += ` (${fieldErrs})`;
                    }
                }
                catch (_) { }
                log(`MailerSend REST API returned error ${msRes.status}: ${msErrorSummary}`);
                let helpfulTip = msErrorSummary;
                if (msRes.status === 422) {
                    helpfulTip += `. MailerSend requires your 'From Email' (${senderEmail}) to belong to a domain verified in your MailerSend dashboard (e.g. info@yourdomain.com or MS_xxxx@trial-xxxx.mailersend.net).`;
                }
                else if (msRes.status === 401 || msRes.status === 403) {
                    helpfulTip += `. Please check that your MailerSend API Key is active and has 'Full Access' or 'Email' permissions.`;
                }
                return res.status(502).json({
                    error: `MailerSend API Error (${msRes.status})`,
                    details: helpfulTip,
                    debugLogs,
                });
            }
        }
        if (!cleanedHost || !cleanedUser) {
            log(`Error: Missing host or username in test request.`);
            return res.status(400).json({
                error: "Host and username are required to test SMTP settings.",
                debugLogs,
            });
        }
        // 2. Standard SMTP Transport Test with Nodemailer
        log(`Creating Nodemailer transport for ${cleanedHost}:${smtpPort} (implicit TLS: ${smtpPort === 465})...`);
        const transporter = nodemailer_1.default.createTransport({
            host: cleanedHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: { user: cleanedUser, pass: cleanedPass },
            connectionTimeout: 8000,
            greetingTimeout: 8000,
            socketTimeout: 8000,
            tls: {
                rejectUnauthorized: false, // Prevent self-signed cert blocking
            },
        });
        log(`[Step 1/2] Testing socket connection & authentication (transporter.verify)...`);
        await transporter.verify();
        log(`[Step 1/2] SMTP connection and credentials verified successfully!`);
        log(`[Step 2/2] Dispatching test email to ${targetAddress}...`);
        const info = await transporter.sendMail({
            from: from || cleanedUser,
            to: targetAddress,
            subject: "InterchangeIQ — SMTP Connection Test",
            text: "Congratulations! Your SMTP settings are correctly configured and ready to send emails for InterchangeIQ.",
            html: `
        <div style="font-family: sans-serif; padding: 20px; border: 1px solid #10b981; border-radius: 8px; background: #f0fdf4;">
          <h3 style="color: #065f46; margin-top: 0;">SMTP Test Successful!</h3>
          <p style="color: #374151;">Your mail server credentials in <b>Admin > Notification Settings</b> are verified and working properly.</p>
        </div>
      `,
        });
        log(`Test email dispatched successfully! Message-ID: ${info.messageId}`);
        return res.json({
            success: true,
            transport: "smtp",
            messageId: info.messageId,
            recipient: targetAddress,
            debugLogs,
        });
    }
    catch (err) {
        log(`SMTP Test Exception: ${err.code || err.name || "Error"} - ${err.message}`);
        let helpfulAdvice = err.message || "Unable to connect or authenticate with the specified SMTP host.";
        if (err.code === "ETIMEDOUT" || err.code === "ECONNREFUSED" || err.message?.includes("timeout")) {
            helpfulAdvice = `Connection to SMTP host timed out. Container/cloud sandboxes often block outbound TCP ports 587 and 465. TIP: If using MailerSend, paste your MailerSend API Key (starts with mlsn.) into the Password field, and InterchangeIQ will connect over HTTPS port 443 automatically.`;
        }
        else if (err.code === "EAUTH" || err.message?.includes("Invalid login") || err.message?.includes("535")) {
            helpfulAdvice = `Authentication failed. Check your SMTP Username and Password. For MailerSend, verify that your SMTP username is the MS_xxxx identifier from your MailerSend domain settings.`;
        }
        return res.status(502).json({
            error: "SMTP Connection Test Failed",
            details: helpfulAdvice,
            code: err.code || "ESMTP",
            debugLogs,
        });
    }
});
// AI-powered drill import: converts raw pasted drill notes into a structured Drill object
app.post("/api/import-lineup", async (req, res) => {
    try {
        const { imageBase64, mimeType, apiKeyOverride, openrouterApiKey, openrouterImageApiKey, openrouterModel, openrouterImageModel, documentType } = req.body;
        const provider = req.body.provider === "claude" ? "claude" : req.body.provider === "gemini" ? "gemini" : "openrouter";
        if (!imageBase64 || !String(imageBase64).trim()) {
            return res.status(400).json({ error: "imageBase64 is required." });
        }
        const cleanBase64 = String(imageBase64).replace(/^data:[^;]+;base64,/, "");
        const effectiveMime = mimeType || "image/jpeg";
        const effectiveKey = provider === "gemini"
            ? (apiKeyOverride || process.env.GEMINI_API_KEY)
            : provider === "claude"
                ? (apiKeyOverride || process.env.ANTHROPIC_API_KEY)
                : (openrouterImageApiKey || openrouterApiKey || apiKeyOverride || process.env.OPENROUTER_IMAGE_API_KEY || process.env.OPENROUTER_API_KEY);
        if (!effectiveKey) {
            const missingKeyName = provider === "gemini" ? "GEMINI_API_KEY" : provider === "claude" ? "ANTHROPIC_API_KEY" : "OPENROUTER_API_KEY";
            return res.status(503).json({
                error: `${provider === 'openrouter' ? 'OpenRouter' : provider === 'gemini' ? 'Google Gemini' : 'Anthropic Claude'} API Key Missing`,
                details: `${missingKeyName} is not set. Add an API key in Admin > Jarvis Settings > API Keys, or paste team sheet text directly.`,
            });
        }
        const isScorecard = documentType === 'scorecard';
        const systemInstruction = isScorecard ? `You read an AFL player assessment scorecard image and extract only clearly printed values as structured JSON.

Return ONLY valid JSON matching exactly this shape:
{
  "player": { "name": string, "number": string, "gender": string, "ageGroup": string, "heightCm": number|null },
  "skills": { "kicking": number|null, "cleanHands": number|null, "contest": number|null, "footyIq": number|null },
  "testing": { "agilityTime": string|null, "sprint20m": string|null, "standingVerticalCm": number|null, "timeTrial2km": string|null },
  "comments": string[]
}

Rules:
- Do not guess missing values. Use null when a scorecard cell is blank or unreadable.
- Scores are normally numeric ratings, preserving the printed 1-5 or 1-10 scale.
- Keep time units in the returned strings, for example "9.67 sec" or "8:51 min".
- Return ONLY the JSON object.` : `You read a photo of a physical AFL (Australian Rules Football) team-sheet / interchange whiteboard and extract the starting lineup as structured JSON.

The board has player name+number tags arranged into standard AFL position zones. Use ANY visible reference marks (half-lines, "50" arcs, zone labels like "CHB", the centre square, the interchange/bench box, a "ruck rotation" grid) to work out which end is attacking/forward and which is defensive — do not assume forward is always at the top of the photo, the board may be rotated.

Map each on-field player to exactly one of these position codes (do not invent others):
LFP, FF, RFP  (Full Forward line: Left Forward Pocket, Full Forward, Right Forward Pocket)
LHF, CHF, RHF (Half Forward line)
LW, C, RW      (Wings + Centre)
R, RR, ROV     (Ruck, Ruck-Rover, Rover — the 3 players inside/around the centre square)
LBF, CHB, RBF  (Half Back line)
LBP, FB, RBP   (Full Back line: Left Back Pocket, Full Back, Right Back Pocket)

Separately list any players in an "INTERCHANGE" / bench box, and any name+number tags that are visible but NOT clearly placed into an on-field position or the interchange box (e.g. a row of extra/emergency tags along an edge) as "unplaced".

Return ONLY valid JSON, no markdown fences, no commentary, matching exactly this shape:
{
  "onField": [{ "position": string, "name": string, "number": string }],
  "interchange": [{ "name": string, "number": string }],
  "unplaced": [{ "name": string, "number": string }]
}

Rules:
- "name" is exactly what's printed on the tag (usually a first name). "number" is digits only, as a string.
- Every on-field entry must use one of the 17 position codes above, each used at most once.
- If a tag's text is unclear, make your best reading rather than omitting it — but never invent a player that isn't visibly on the board.
- Return ONLY the JSON object.`;
        let raw = "";
        if (provider === "openrouter") {
            const openRouterClient = getOpenRouterClient(effectiveKey);
            if (!openRouterClient)
                throw new Error("Could not initialize OpenRouter client with the provided key.");
            const requestedModel = (openrouterImageModel || openrouterModel || process.env.OPENROUTER_IMAGE_MODEL || process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash").trim();
            const candidateModels = (requestedModel === "openrouter/free" || !requestedModel)
                ? [
                    "google/gemini-2.0-flash-exp:free",
                    "meta-llama/llama-3.2-11b-vision-instruct:free",
                    "qwen/qwen-2-vl-7b-instruct:free",
                    "google/gemini-2.5-flash",
                    "openrouter/free"
                ]
                : [
                    requestedModel,
                    "google/gemini-2.0-flash-exp:free",
                    "meta-llama/llama-3.2-11b-vision-instruct:free",
                    "qwen/qwen-2-vl-7b-instruct:free",
                    "google/gemini-2.5-flash",
                    "openrouter/free"
                ];
            let lastOpenRouterErr = null;
            for (const visionModel of candidateModels) {
                try {
                    const openRouterResp = await openRouterClient.chat.completions.create({
                        model: visionModel,
                        messages: [
                            { role: "system", content: systemInstruction },
                            {
                                role: "user",
                                content: [
                                    { type: "text", text: isScorecard ? "Extract this AFL player assessment scorecard. Return ONLY valid JSON." : "Extract the starting lineup from this physical AFL magnetic whiteboard photo. Return ONLY valid JSON." },
                                    {
                                        type: "image_url",
                                        image_url: {
                                            url: `data:${effectiveMime};base64,${cleanBase64}`,
                                        },
                                    },
                                ],
                            },
                        ],
                    });
                    raw = openRouterResp.choices[0]?.message?.content || "";
                    if (raw.trim())
                        break;
                }
                catch (err) {
                    lastOpenRouterErr = err;
                }
            }
            if (!raw.trim() && lastOpenRouterErr) {
                throw lastOpenRouterErr;
            }
        }
        else if (provider === "gemini") {
            const geminiClient = apiKeyOverride
                ? new genai_1.GoogleGenAI({ apiKey: apiKeyOverride, httpOptions: { headers: { "User-Agent": "aistudio-build" } } })
                : ai;
            const geminiResponse = await geminiClient.models.generateContent({
                model: "gemini-3.6-flash",
                contents: [{
                        role: "user",
                        parts: [
                            { inlineData: { mimeType: effectiveMime, data: cleanBase64 } },
                            { text: isScorecard ? "Extract this AFL player assessment scorecard." : "Extract the lineup from this team-sheet photo." },
                        ],
                    }],
                config: {
                    systemInstruction,
                    temperature: 0.2,
                    responseMimeType: "application/json",
                },
            });
            raw = geminiResponse.text || "";
        }
        else {
            const claudeClient = apiKeyOverride ? new sdk_1.default({ apiKey: apiKeyOverride }) : anthropic;
            const claudeResponse = await claudeClient.messages.create({
                model: "claude-sonnet-5",
                max_tokens: 2048,
                system: systemInstruction,
                temperature: 0.2,
                messages: [{
                        role: "user",
                        content: [
                            { type: "image", source: { type: "base64", media_type: effectiveMime, data: cleanBase64 } },
                            { type: "text", text: isScorecard ? "Extract this AFL player assessment scorecard." : "Extract the lineup from this team-sheet photo." },
                        ],
                    }],
            });
            raw = claudeResponse.content
                .map((block) => (block.type === 'text' ? block.text : ''))
                .join('\n');
        }
        const cleaned = raw.replace(/```json|```/g, "").trim();
        let parsed;
        try {
            parsed = JSON.parse(cleaned);
        }
        catch (parseErr) {
            console.error("Import lineup JSON parse error:", parseErr, cleaned);
            return res.status(502).json({
                error: "Could not parse AI response",
                details: "The AI did not return valid JSON. Try again with a clearer, well-lit photo.",
            });
        }
        if (isScorecard) {
            if (!parsed.player || !parsed.skills || !parsed.testing) {
                return res.status(502).json({
                    error: "Incomplete scorecard extracted",
                    details: "The AI response was missing scorecard sections. Try a clearer, well-lit photo.",
                });
            }
            return res.json({ scorecard: parsed, provider });
        }
        if (!Array.isArray(parsed.onField)) {
            return res.status(502).json({
                error: "Incomplete lineup extracted",
                details: "The AI response was missing on-field player data. Try again with a clearer photo.",
            });
        }
        parsed.interchange = Array.isArray(parsed.interchange) ? parsed.interchange : [];
        parsed.unplaced = Array.isArray(parsed.unplaced) ? parsed.unplaced : [];
        return res.json({ lineup: parsed, provider });
    }
    catch (err) {
        console.error("Import lineup error:", err);
        return res.status(500).json({
            error: "Import lineup processing error",
            details: err.message || "An error occurred while extracting the lineup from the photo.",
        });
    }
});
app.post("/api/import-drill", async (req, res) => {
    try {
        const { rawText, apiKeyOverride } = req.body;
        const provider = req.body.provider === "gemini" ? "gemini" : "claude";
        if (!rawText || !String(rawText).trim()) {
            return res.status(400).json({ error: "rawText is required." });
        }
        const effectiveKey = provider === "gemini"
            ? (apiKeyOverride || process.env.GEMINI_API_KEY)
            : (apiKeyOverride || process.env.ANTHROPIC_API_KEY);
        if (!effectiveKey) {
            const missingKeyName = provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
            return res.status(503).json({
                error: "AI import not configured",
                details: `${missingKeyName} is not set on the server. Add a key in Admin > Jarvis Settings > API Keys, fill in the drill fields manually, or switch providers.`,
            });
        }
        const systemInstruction = `You convert raw AFL (Australian Rules Football) training drill notes into a single structured JSON object for a coaching app's drill library.

Return ONLY valid JSON, no markdown fences, no commentary, matching exactly this shape:
{
  "title": string,
  "cat": string,
  "mins": number,
  "players": string,
  "overview": string,
  "steps": [[string, string], ...]
}

Field guidance:
- "cat" is one short category such as "Kicking", "Handball", "Marking", "Contested Ball", "Decision Making", "Game Sense", "Strategy", or "Fitness" - pick whichever best matches the drill's main objective.
- "mins" is a realistic duration in minutes for one block of this drill.
- "players" is a short description of the players/group size needed, e.g. "Pairs", "8+", "Groups of 4".
- "overview" is a 1-3 sentence summary of what the drill develops.
- "steps" is an ordered list of [short step title, full step instruction] pairs, in the order the drill is actually run.

Rules:
- Base every field ONLY on the provided notes - do not invent details that aren't implied by the text.
- Fold any "coaching points", "coaching cues", or "progressions" sections into the relevant step's instruction text, or into the overview - do not add new JSON fields for them.
- Keep step titles short (2-4 words). Keep step instructions concise but complete.
- If the notes describe multiple drills, extract only the FIRST one.
- Return ONLY the JSON object - no markdown code fences, no preamble, no explanation.`;
        let raw = "";
        if (provider === "gemini") {
            const geminiClient = apiKeyOverride
                ? new genai_1.GoogleGenAI({ apiKey: apiKeyOverride, httpOptions: { headers: { "User-Agent": "aistudio-build" } } })
                : ai;
            const geminiResponse = await geminiClient.models.generateContent({
                model: "gemini-3.6-flash",
                contents: [{ role: "user", parts: [{ text: String(rawText) }] }],
                config: {
                    systemInstruction,
                    temperature: 0.3,
                    responseMimeType: "application/json",
                },
            });
            raw = geminiResponse.text || "";
        }
        else {
            const claudeClient = apiKeyOverride ? new sdk_1.default({ apiKey: apiKeyOverride }) : anthropic;
            const claudeResponse = await claudeClient.messages.create({
                model: "claude-sonnet-5",
                max_tokens: 1024,
                system: systemInstruction,
                temperature: 0.3,
                messages: [{ role: "user", content: String(rawText) }],
            });
            raw = claudeResponse.content
                .map((block) => (block.type === 'text' ? block.text : ''))
                .join('\n');
        }
        const cleaned = raw.replace(/```json|```/g, "").trim();
        let parsed;
        try {
            parsed = JSON.parse(cleaned);
        }
        catch (parseErr) {
            console.error("Import drill JSON parse error:", parseErr, cleaned);
            return res.status(502).json({
                error: "Could not parse AI response",
                details: "The AI did not return valid JSON. Try again, or simplify the pasted text.",
            });
        }
        if (!parsed.title || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
            return res.status(502).json({
                error: "Incomplete drill extracted",
                details: "The AI response was missing a title or steps. Try again with more complete notes.",
            });
        }
        return res.json({ drill: parsed, provider });
    }
    catch (err) {
        console.error("Import drill error:", err);
        return res.status(500).json({
            error: "Import drill processing error",
            details: err.message || "An error occurred while extracting the drill.",
        });
    }
});
// Pulls a JSON object out of a model response even when the model ignores instructions and
// wraps it in markdown fences or prefaces it with prose like "Here's the diagram:". Free-tier
// models routed through OpenRouter's `openrouter/free` router are especially prone to this.
function extractJsonObject(raw) {
    const stripped = (raw || "").replace(/```json|```/gi, "").trim();
    try {
        return JSON.parse(stripped);
    }
    catch (_err) {
        const start = stripped.indexOf("{");
        const end = stripped.lastIndexOf("}");
        if (start !== -1 && end !== -1 && end > start) {
            return JSON.parse(stripped.slice(start, end + 1));
        }
        throw new Error("Model response did not contain valid JSON.");
    }
}
app.post("/api/generate-diagram", async (req, res) => {
    const { title, overview, steps, stepIndex, stepTitle, stepContent, existingDiagram, apiKeyOverride, openrouterModel } = req.body;
    const requestedProvider = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");
    const systemInstruction = `You are an expert Australian Rules Football (AFL) coaching illustrator and tactical diagram designer.
Generate a valid JSON diagram specification (DiagramSpec) for an AFL training drill step.

Coordinate boundaries:
We use a coordinate system of 900px wide by 520px high. Center of the field is (450, 260).
Coordinate ranges: x in range 80 to 820, y in range 60 to 460.

Your output MUST be a single, flat, valid JSON object matching this DiagramSpec TypeScript interface:
{
  "surface": "aussie", // or "soccer" or "grid"
  "fieldView": "centre_square", // or "half" or "full" or "grid"
  "cones": [{"x": number, "y": number}],
  "players": [{"label": string, "x": number, "y": number, "kind": "own"|"opp"|"coach"}],
  "arrows": [{"path": "M x y L x y ...", "color": string, "dash": string}], // svg path (M/L/Q), color is hex, dash is stroke-dasharray (e.g. "8 6" or "")
  "zones": [{"x": number, "y": number, "width": number, "height": number, "label": string}],
  "contestCircle": {"x": number, "y": number, "r": number, "color": string, "label": string},
  "numberedBadges": [{"num": number, "x": number, "y": number, "label": string, "isReset": boolean}],
  "ballPositions": [{"x": number, "y": number}]
}

Instructions:
1. Arrange 4-8 players inside the boundaries based on the drill setup and active step instructions.
2. Label players with clear codes like A, B, C, D, E, F or 1, 2, 3, 4.
3. If cones/markers are mentioned, place them logically.
4. Draw 1-3 arrows showing player movement or ball trajectories. Arrow color coding:
   - "#F59E0B" (Gold/Amber) for handballs/passes/kicks.
   - "#38BDF8" (Sky Blue) for running/leads/sprints.
   - "#84CC16" (Lime/Green) for rotations/movements.
   - "#EF4444" (Red) for opponent pressure or tackles.
5. Provide the 'ballPositions' array containing exactly one ball coordinate per step in the drill. There must be exactly ${Array.isArray(steps) ? steps.length : 1} coordinates in 'ballPositions'.
6. Incorporate elements from the 'existingDiagram' if provided, to ensure spatial consistency.
7. Return ONLY the JSON object. Do not include markdown code blocks or explanations.`;
    const promptText = `Drill Title: ${title || ""}
Drill Overview: ${overview || ""}
Total Steps: ${JSON.stringify(steps || [])}
Active Step Index: ${stepIndex ?? 0}
Active Step Title: ${stepTitle || ""}
Active Step Content: ${stepContent || ""}
Existing Diagram Spec: ${JSON.stringify(existingDiagram || null)}`;
    let parsedDiagram = null;
    let usedProvider = requestedProvider;
    const tryOpenRouter = async (key, model) => {
        const effectiveKey = (key || process.env.OPENROUTER_API_KEY || "").trim();
        const effectiveModel = (model || process.env.OPENROUTER_MODEL || "openrouter/free").trim();
        if (!effectiveKey)
            throw new Error("OPENROUTER_API_KEY is not configured.");
        const client = getOpenRouterClient(effectiveKey);
        if (!client)
            throw new Error("Failed to initialize OpenRouter client.");
        let apiResponse;
        try {
            apiResponse = await client.chat.completions.create({
                model: effectiveModel,
                messages: [
                    { role: "system", content: systemInstruction },
                    { role: "user", content: promptText },
                ],
                temperature: 0.3,
                max_tokens: 2000,
                response_format: { type: "json_object" },
            });
        }
        catch (formatErr) {
            // Some free/community models routed through OpenRouter reject `response_format` entirely
            // (400 error) rather than just ignoring it. Retry once without it before giving up.
            console.warn(`OpenRouter call with response_format failed, retrying without it:`, formatErr.message || formatErr);
            apiResponse = await client.chat.completions.create({
                model: effectiveModel,
                messages: [
                    { role: "system", content: systemInstruction },
                    { role: "user", content: promptText },
                ],
                temperature: 0.3,
                max_tokens: 2000,
            });
        }
        const content = apiResponse.choices?.[0]?.message?.content || "";
        const finishReason = apiResponse.choices?.[0]?.finish_reason;
        if (finishReason === "length") {
            throw new Error(`OpenRouter model "${effectiveModel}" cut off its response before finishing the diagram JSON (hit the token limit). Try a different model in Admin > Jarvis Settings.`);
        }
        if (!content.trim()) {
            throw new Error(`OpenRouter model "${effectiveModel}" returned an empty response.`);
        }
        return extractJsonObject(content);
    };
    const tryGemini = async (key) => {
        // Use a one-off client with the admin-entered key if one was supplied,
        // otherwise fall back to the shared server-configured client.
        const client = key
            ? new genai_1.GoogleGenAI({ apiKey: key, httpOptions: { headers: { "User-Agent": "aistudio-build" } } })
            : ai;
        if (!key && !process.env.GEMINI_API_KEY)
            throw new Error("GEMINI_API_KEY is not configured.");
        const resp = await client.models.generateContent({
            model: "gemini-3.7-flash",
            contents: [{ role: "user", parts: [{ text: promptText }] }],
            config: {
                systemInstruction,
                temperature: 0.3,
                responseMimeType: "application/json",
            },
        });
        return extractJsonObject(resp.text || "");
    };
    const tryClaude = async (key) => {
        // Use a one-off client with the admin-entered key if one was supplied,
        // otherwise fall back to the shared server-configured client.
        const client = key ? new sdk_1.default({ apiKey: key }) : anthropic;
        if (!key && !process.env.ANTHROPIC_API_KEY)
            throw new Error("ANTHROPIC_API_KEY is not configured.");
        const resp = await client.messages.create({
            model: "claude-sonnet-5",
            max_tokens: 1500,
            system: systemInstruction,
            temperature: 0.3,
            messages: [{ role: "user", content: promptText }],
        });
        const raw = resp.content
            .map((block) => (block.type === 'text' ? block.text : ''))
            .join('\n');
        return extractJsonObject(raw);
    };
    let primaryError = null;
    let fallbackError = null;
    try {
        if (requestedProvider === "openrouter") {
            parsedDiagram = await tryOpenRouter(apiKeyOverride, openrouterModel);
            usedProvider = "openrouter";
        }
        else if (requestedProvider === "gemini") {
            parsedDiagram = await tryGemini(apiKeyOverride);
            usedProvider = "gemini";
        }
        else {
            parsedDiagram = await tryClaude(apiKeyOverride);
            usedProvider = "claude";
        }
    }
    catch (err) {
        primaryError = err.message || String(err);
        console.warn(`Primary diagram generation failed, trying backup:`, primaryError);
        // Fallback chain
        try {
            if (requestedProvider !== "gemini") {
                parsedDiagram = await tryGemini();
                usedProvider = "gemini";
            }
            else {
                parsedDiagram = await tryOpenRouter();
                usedProvider = "openrouter";
            }
        }
        catch (fallbackErr) {
            fallbackError = fallbackErr.message || String(fallbackErr);
            console.warn("All diagram AI generation attempts failed:", fallbackError);
        }
    }
    if (parsedDiagram && (Array.isArray(parsedDiagram.players) || Array.isArray(parsedDiagram.arrows))) {
        // Fill in required defaults if missing
        if (!Array.isArray(parsedDiagram.ballPositions) || parsedDiagram.ballPositions.length === 0) {
            parsedDiagram.ballPositions = Array.from({ length: Array.isArray(steps) ? steps.length : 1 }).map((_, idx) => {
                const player = parsedDiagram.players?.[idx % (parsedDiagram.players.length || 1)] || { x: 450, y: 260 };
                return { x: player.x, y: player.y };
            });
        }
        return res.json({ diagram: parsedDiagram, provider: usedProvider });
    }
    // Pure robust offline heuristic fallback diagram spec
    const fallbackDiagram = {
        surface: "aussie",
        fieldView: "centre_square",
        cones: [
            { x: 300, y: 150 },
            { x: 600, y: 150 },
            { x: 450, y: 380 }
        ],
        players: [
            { label: "A", x: 300, y: 170, kind: "own" },
            { label: "B", x: 600, y: 170, kind: "own" },
            { label: "C", x: 450, y: 350, kind: "own" },
            { label: "X", x: 450, y: 220, kind: "opp" }
        ],
        arrows: [
            { path: "M 300 170 L 450 350", color: "#F59E0B", dash: "6 4" },
            { path: "M 450 350 L 600 170", color: "#38BDF8", dash: "" }
        ],
        ballPositions: Array.from({ length: Array.isArray(steps) ? steps.length : 1 }).map((_, idx) => {
            const positions = [{ x: 300, y: 170 }, { x: 450, y: 350 }, { x: 600, y: 170 }];
            return positions[idx % positions.length];
        })
    };
    return res.json({
        diagram: fallbackDiagram,
        provider: "heuristic-fallback",
        details: primaryError || fallbackError
            ? `Primary (${requestedProvider}): ${primaryError || 'n/a'}${fallbackError ? ` | Backup: ${fallbackError}` : ''}`
            : undefined,
    });
});
// Global API Error Handler to always return JSON for server errors
app.use((err, _req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    console.error("API Error caught:", err);
    res.status(err.status || 500).json({
        error: err.message || "Server Error",
        details: err.toString()
    });
});
//# sourceMappingURL=api-app.js.map