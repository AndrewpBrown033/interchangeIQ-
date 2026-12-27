import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// Helper to get GoogleGenAI client lazily and safely
function getGeminiClient(apiKeyOverride?: string): GoogleGenAI | null {
  const key = (apiKeyOverride || process.env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Helper to get Anthropic client lazily and safely
function getAnthropicClient(apiKeyOverride?: string): Anthropic | null {
  const key = (apiKeyOverride || process.env.ANTHROPIC_API_KEY || "").trim();
  if (!key) return null;
  return new Anthropic({ apiKey: key });
}

// Helper to get OpenAI client configured for OpenRouter
function getOpenRouterClient(apiKeyOverride?: string): OpenAI | null {
  const key = (apiKeyOverride || process.env.OPENROUTER_API_KEY || "").trim();
  if (!key) return null;
  return new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: key,
    defaultHeaders: {
      "HTTP-Referer": "https://interchangeiq.app",
      "X-Title": "InterchangeIQ AFL Coaching Agent",
    },
  });
}

// Helper wrapper to handle cold-start socket glitches and automatic first-connection ping retries
async function executeWithPingRetry<T>(
  providerName: string,
  logTrace: (msg: string) => void,
  fn: () => Promise<T>,
  maxAttempts: number = 2
): Promise<T> {
  let lastError: any = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (attempt > 1) {
        logTrace(`[PING RETRY] First connection attempt to ${providerName.toUpperCase()} encountered a network/socket delay. Automatically retrying (Attempt ${attempt}/${maxAttempts})...`);
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      return await fn();
    } catch (err: any) {
      lastError = err;
      const errMsg = typeof err?.message === "string" ? err.message : String(err || "");
      logTrace(`[CONNECTION NOTICE] Connection attempt ${attempt}/${maxAttempts} to ${providerName.toUpperCase()} failed: ${errMsg.slice(0, 160)}`);
      
      // Stop retrying if error is permanent 401 unauthenticated or invalid API key
      if (
        errMsg.includes("401") ||
        errMsg.includes("UNAUTHENTICATED") ||
        errMsg.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED") ||
        errMsg.includes("invalid x-api-key") ||
        errMsg.includes("Incorrect API key")
      ) {
        throw err;
      }
    }
  }
  throw lastError;
}

// SMTP transport for outbound invite emails (Gmail/Office365, your own mail
// server, or an SMTP relay from SendGrid/Mailgun/Postmark/etc all work here).
// Built lazily and cached so a bad config surfaces as a clear send error
// rather than crashing the server on boot.
let smtpTransporter: nodemailer.Transporter | null = null;
let smtpTransporterKey = "";

function getSmtpTransporter(): nodemailer.Transporter | null {
  const host = process.env.SMTP_HOST || "";
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const key = `${host}:${port}:${secure}:${user}`;

  if (!smtpTransporter || smtpTransporterKey !== key) {
    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure, // true for port 465 (implicit TLS), false for 587/25 (STARTTLS)
      auth: { user, pass },
    });
    smtpTransporterKey = key;
  }
  return smtpTransporter;
}

// Robust server-side AFL Drill Heuristic Extractor for instant fallback
function extractDrillHeuristically(raw: string) {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return {
      title: "Training Drill",
      cat: "Handball",
      mins: 10,
      players: "6 Players",
      overview: "High-tempo skill execution drill.",
      steps: [
        ["Setup", "Position cones and assemble players into stations."],
        ["Execution", "Execute sequence at match intensity with continuous rotations."]
      ]
    };
  }

  let title = '';
  let cat = 'Handball';
  let mins = 10;
  let players = '6 Players';
  let overview = '';
  let coachingNote = '';
  const steps: [string, string][] = [];

  const lowerRaw = raw.toLowerCase();
  if (lowerRaw.includes('kick') || lowerRaw.includes('set shot') || lowerRaw.includes('inside 50')) cat = 'Kicking';
  else if (lowerRaw.includes('handball') || lowerRaw.includes('hands') || lowerRaw.includes('give and go')) cat = 'Handball';
  else if (lowerRaw.includes('mark') || lowerRaw.includes('overhead') || lowerRaw.includes('lead')) cat = 'Marking';
  else if (lowerRaw.includes('tackle') || lowerRaw.includes('pressure') || lowerRaw.includes('smother')) cat = 'Tackling';
  else if (lowerRaw.includes('contest') || lowerRaw.includes('stoppage') || lowerRaw.includes('clearance') || lowerRaw.includes('ruck')) cat = 'Contested Ball';
  else if (lowerRaw.includes('decision') || lowerRaw.includes('game sense') || lowerRaw.includes('match play') || lowerRaw.includes('simulation')) cat = 'Game Sense';
  else if (lowerRaw.includes('fitness') || lowerRaw.includes('run') || lowerRaw.includes('shuttle') || lowerRaw.includes('repeat speed')) cat = 'Fitness';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const titleMatch = line.match(/^(?:drill\s*title|title|drill\s*name|name):\s*(.+)$/i);
    const catMatch = line.match(/^(?:category|cat|type):\s*(.+)$/i);
    const minsMatch = line.match(/(?:duration|time|mins?|minutes?):\s*(\d+)/i) || line.match(/(\d+)\s*(?:mins?|minutes?)\b/i);
    const playersMatch = line.match(/^(?:players?|numbers?|group(?:\s*size)?|setup):\s*(.+)$/i);
    const overviewMatch = line.match(/^(?:overview|objective|goal|purpose|description):\s*(.+)$/i);
    const coachingMatch = line.match(/^(?:coaching\s*(?:note|points?|cues?)|key\s*points?|note):\s*(.+)$/i);
    const stepMatch = line.match(/^(?:step\s*(\d+)|phase\s*(\d+)|(\d+)[.)])\s*[:-]?\s*(.+)$/i);

    if (titleMatch && !title) {
      title = titleMatch[1].trim();
    } else if (catMatch) {
      cat = catMatch[1].trim();
    } else if (playersMatch) {
      players = playersMatch[1].trim();
    } else if (overviewMatch && !overview) {
      overview = overviewMatch[1].trim();
    } else if (coachingMatch && !coachingNote) {
      coachingNote = coachingMatch[1].trim();
    } else if (minsMatch && mins === 10) {
      const val = parseInt(minsMatch[1], 10);
      if (val > 0) mins = val;
    } else if (stepMatch) {
      const stepNum = stepMatch[1] || stepMatch[2] || stepMatch[3];
      const stepBody = stepMatch[4].trim();
      const parts = stepBody.split(/[-–:]\s*/);
      if (parts.length > 1) {
        steps.push([parts[0].trim(), parts.slice(1).join(' - ').trim()]);
      } else {
        steps.push([`Step ${stepNum}`, stepBody]);
      }
    } else if (!title && i === 0 && !line.includes(':')) {
      title = line.replace(/^#+\s*/, '');
    } else if (!overview && !line.startsWith('-') && !line.startsWith('*') && line.length > 20 && !stepMatch) {
      overview = line;
    } else if (line.startsWith('-') || line.startsWith('•') || line.startsWith('*')) {
      const bulletText = line.replace(/^[-•*]\s*/, '').trim();
      steps.push([`Step ${steps.length + 1}`, bulletText]);
    }
  }

  if (!title) title = lines[0].replace(/^#+\s*/, '').slice(0, 40);
  if (steps.length === 0) {
    steps.push(['Setup', 'Position cones and assemble players into stations.']);
    steps.push(['Execution', 'Execute sequence at match intensity with continuous rotations.']);
  }

  return {
    title,
    cat,
    mins,
    players,
    overview: overview || 'High-tempo skill and tactical execution drill.',
    steps,
  };
}

// Health check endpoint
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "InterchangeIQ API" });
});

// Proxy invite acceptance to InterchangeIQ's deployed Firebase Cloud Function
// so Cloud Run / local dev sessions execute server-side invite acceptance via Admin SDK.
app.post("/api/accept-invite", async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^Bearer\s+.+$/i.test(authHeader)) {
    return res.status(401).json({ error: "Missing Authorization Bearer token." });
  }
  const { inviteId, name } = req.body || {};
  if (typeof inviteId !== "string" || !inviteId.trim()) {
    return res.status(400).json({ error: "inviteId is required." });
  }
  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "name is required." });
  }

  try {
    const upstream = await fetch("https://interchangeiq.web.app/api/accept-invite", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify({
        inviteId: inviteId.trim(),
        name: name.trim(),
      }),
    });
    const text = await upstream.text();
    try {
      const json = JSON.parse(text);
      return res.status(upstream.status).json(json);
    } catch {
      return res.status(upstream.status || 502).json({
        error: "Unexpected response from InterchangeIQ Firebase accept-invite service.",
      });
    }
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || "Could not reach InterchangeIQ invite service.",
    });
  }
});

// AI Connection Ping & Warmup Test endpoint
app.post("/api/ping-ai", async (req, res) => {
  const logs: string[] = [];
  const logTrace = (msg: string) => {
    const ts = new Date().toISOString().slice(11, 23);
    const line = `[${ts}] ${msg}`;
    logs.push(line);
    console.log(`[PING-AI TRACE] ${line}`);
  };

  const { provider, apiKeyOverride, openrouterModel } = req.body;
  let requestedProvider: "claude" | "gemini" | "openrouter" | "openrouterImage" =
    provider === "claude" ? "claude" : (provider === "gemini" ? "gemini" : (provider === "openrouterImage" ? "openrouterImage" : "openrouter"));

  const keyToCheck = (apiKeyOverride && typeof apiKeyOverride === "string" ? apiKeyOverride : 
    (requestedProvider === "claude" ? process.env.ANTHROPIC_API_KEY : 
      (requestedProvider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENROUTER_API_KEY))
  );

  if (keyToCheck && typeof keyToCheck === "string") {
    const trimmedKey = keyToCheck.trim();
    if (trimmedKey.startsWith("sk-or-") && requestedProvider !== "openrouter" && requestedProvider !== "openrouterImage") {
      logTrace(`Auto-detecting OpenRouter key signature (sk-or-...). Routing ping test to OPENROUTER.`);
      requestedProvider = "openrouter";
    } else if (trimmedKey.startsWith("sk-ant-") && requestedProvider !== "claude") {
      logTrace(`Auto-detecting Anthropic key signature (sk-ant-...). Routing ping test to CLAUDE.`);
      requestedProvider = "claude";
    } else if (trimmedKey.startsWith("AIza") && requestedProvider !== "gemini") {
      logTrace(`Auto-detecting Gemini key signature (AIza...). Routing ping test to GEMINI.`);
      requestedProvider = "gemini";
    }
  }

  logTrace(`Initiating AI connection ping test for ${requestedProvider.toUpperCase()}...`);
  const startMs = Date.now();

  try {
    if (requestedProvider === "gemini") {
      const key = (apiKeyOverride || process.env.GEMINI_API_KEY || "").trim();
      if (!key) throw new Error("GEMINI_API_KEY is not configured.");
      const client = getGeminiClient(key);
      if (!client) throw new Error("Failed to initialize Google GenAI client.");

      await executeWithPingRetry("gemini", logTrace, async () => {
        await client.models.generateContent({
          model: "gemini-3.7-flash",
          contents: [{ role: "user", parts: [{ text: "ping connection test" }] }],
          config: { maxOutputTokens: 2 },
        });
      });
    } else if (requestedProvider === "claude") {
      const key = (apiKeyOverride || process.env.ANTHROPIC_API_KEY || "").trim();
      if (!key) throw new Error("ANTHROPIC_API_KEY is not configured.");
      const client = getAnthropicClient(key);
      if (!client) throw new Error("Failed to initialize Anthropic client.");

      await executeWithPingRetry("claude", logTrace, async () => {
        await client.messages.create({
          model: "claude-3-5-sonnet-20241022",
          max_tokens: 2,
          messages: [{ role: "user", content: "ping connection test" }],
        });
      });
    } else if (requestedProvider === "openrouterImage") {
      const key = (apiKeyOverride || process.env.OPENROUTER_IMAGE_API_KEY || process.env.OPENROUTER_API_KEY || "").trim();
      if (!key) throw new Error("Vision Engine API Key is not configured.");
      const client = getOpenRouterClient(key);
      if (!client) throw new Error("Failed to initialize Vision Engine OpenRouter client.");

      const model = (openrouterModel || process.env.OPENROUTER_IMAGE_MODEL || "google/gemini-2.5-flash").trim();

      await executeWithPingRetry("openrouterImage", logTrace, async () => {
        await client.chat.completions.create({
          model,
          messages: [{ role: "user", content: "ping connection test" }],
          max_tokens: 2,
        });
      });
    } else {
      const key = (apiKeyOverride || process.env.OPENROUTER_API_KEY || "").trim();
      if (!key) throw new Error("OPENROUTER_API_KEY is not configured.");
      const client = getOpenRouterClient(key);
      if (!client) throw new Error("Failed to initialize OpenRouter client.");

      const model = (openrouterModel || process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash").trim();

      await executeWithPingRetry("openrouter", logTrace, async () => {
        await client.chat.completions.create({
          model,
          messages: [{ role: "user", content: "ping connection test" }],
          max_tokens: 2,
        });
      });
    }

    const elapsed = Date.now() - startMs;
    logTrace(`[PING SUCCESS] Connection established to ${requestedProvider.toUpperCase()} in ${elapsed}ms.`);
    return res.json({
      success: true,
      provider: requestedProvider,
      latencyMs: elapsed,
      reply: `${requestedProvider.toUpperCase()} connection test successful! Ping latency: ${elapsed}ms. Socket warm and ready.`,
      debugLogs: logs,
    });
  } catch (err: any) {
    const elapsed = Date.now() - startMs;
    const errMsg = sanitizeAiErrorMessage(err, requestedProvider);
    logTrace(`[PING ERROR] Connection test failed after ${elapsed}ms: ${errMsg}`);
    return res.status(400).json({
      success: false,
      provider: requestedProvider,
      latencyMs: elapsed,
      error: errMsg,
      debugLogs: logs,
    });
  }
});

// Jarvis AI Assistant endpoint
app.post("/api/jarvis", async (req, res) => {
  const debugLogs: string[] = [];
  try {
    const { message, history, squad, drills, growthRecords, apiKeyOverride, openrouterModel } = req.body;
    let provider: "claude" | "gemini" | "openrouter" = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");
    const originalProvider = provider;

    const keyToCheck = (apiKeyOverride && typeof apiKeyOverride === "string" ? apiKeyOverride : 
      (provider === "claude" ? process.env.ANTHROPIC_API_KEY : 
        (provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENROUTER_API_KEY))
    );

    if (keyToCheck && typeof keyToCheck === "string") {
      const trimmedKey = keyToCheck.trim();
      if (trimmedKey.startsWith("sk-or-") && provider !== "openrouter") {
        provider = "openrouter";
      } else if (trimmedKey.startsWith("sk-ant-") && provider !== "claude") {
        provider = "claude";
      } else if (trimmedKey.startsWith("AIza") && provider !== "gemini") {
        provider = "gemini";
      }
    }

    if (!message) {
      return res.status(400).json({ error: "Message is required." });
    }

    // Build growth assessment lookup per player
    const growthLookup: Record<string, any[]> = {};
    if (Array.isArray(growthRecords)) {
      growthRecords.forEach((r: any) => {
        if (!growthLookup[r.playerId]) growthLookup[r.playerId] = [];
        growthLookup[r.playerId].push(r);
      });
    }

    // Build rich squad summary including position heatmap slot times & skill assessments
    const squadSummary = Array.isArray(squad) && squad.length > 0
      ? squad.map((p: any) => {
          const activeMins = Math.round((p.active || 0) / 60);
          const benchMins = Math.round((p.bench || 0) / 60);
          
          // Slot times heatmap breakdown
          let slotHeatmapStr = "No recorded slot time data";
          if (p.slotTimes && Object.keys(p.slotTimes).length > 0) {
            slotHeatmapStr = Object.entries(p.slotTimes)
              .map(([slot, secs]: [string, any]) => `${slot}: ${Math.round(Number(secs) / 60)} mins`)
              .join(", ");
          }

          // Skill growth records
          const pGrowth = growthLookup[p.id] || [];
          const latestGrowth = pGrowth[pGrowth.length - 1];
          let skillsStr = "No growth record saved yet";
          if (latestGrowth) {
            skillsStr = `Pref Foot: ${latestGrowth.preferredFoot || 'Right'} | Kick Acc: ${latestGrowth.kickAccuracyRating}/10 | Kick Dist: ${latestGrowth.kickDistanceMeters}m | Opposite Foot: ${latestGrowth.oppositeFootRating}/10 | Handball: ${latestGrowth.handballRating}/10 | Marking: ${latestGrowth.markingRating}/10 | Tackling: ${latestGrowth.tacklingRating}/10 | Game Sense: ${latestGrowth.gameSenseRating}/10 | 2km TT: ${latestGrowth.timeTrial2km || 'N/A'} | Yoyo: ${latestGrowth.yoyoLevel || 'N/A'} | Goals: "${latestGrowth.developmentGoals || 'None'}"`;
          }

          return `• #${p.number} ${p.name} (Nick: "${p.nick || ''}") | Preferred Positions: [${p.positions?.join(', ') || 'N/A'}] | Primary Zone: ${p.primaryZone || 'N/A'} | Status: ${p.status || 'available'}
  - Heatmap/Ground Time: On Field: ${activeMins} mins | Bench: ${benchMins} mins | Position Breakdown: { ${slotHeatmapStr} }
  - Skill Profile & Assessments: ${skillsStr}`;
        }).join("\n\n")
      : "No player list provided.";

    const drillsSummary = Array.isArray(drills) && drills.length > 0
      ? drills.map((d: any) => `- ID: ${d.id} | Title: "${d.title}" | Category: ${d.cat} | Mins: ${d.mins} | Overview: ${d.overview}`).join("\n")
      : "No drills provided in library.";

    const systemInstruction = `You are Jarvis, an elite, highly AGENTIC AFL (Australian Rules Football) Senior Coaching & Skill Development Agent built into InterchangeIQ.

AGE-MAPPED AFL POSITIONAL SKILL RUBRIC (BOYS & GIRLS U10 → SENIORS):
You MUST evaluate and recommend player positions using this standardized AFL Positional Rubric:

1. KEY POSITION DEFENDERS (FB / CHB):
   - Core Skills: Spoiling basics, Simple marking (chest marks first), Goal-side positioning, Short reliable kicks
   - Boys vs Girls: Boys: Earlier aerial confidence | Girls: Earlier positioning awareness
   - Age Progression:
     • U10: Basic spoils, stay goal-side, chest marks only
     • U12: Short kicks to space, simple intercepts
     • U14: Girls: developing kicking distance | Boys: beginning overhead marking | Both: body positioning & goal-side
     • U16: More confident contests, basic rebound
     • U18/Seniors: Intercepting + structured defensive leadership

2. RUNNING DEFENDERS (HB Flank / BP):
   - Core Skills: Run & carry, Short accurate kicking, Basic tackling
   - Boys vs Girls: Boys: Speed-based rebound | Girls: Decision-making and support play
   - Age Progression:
     • U10: Run forward, simple handball chains
     • U12: Short kicks to teammates, basic switches
     • U14: Girls: developing kicking strength | Boys: beginning to break lines | Both: learning defensive transition
     • U16: Reliable short kicks, better pressure reads
     • U18/Seniors: Structured rebound + tempo control

3. KEY FORWARDS (FF / CHF):
   - Core Skills: Simple leading patterns, Basic marking, Short-range goal kicking
   - Boys vs Girls: Boys: Earlier contest strength | Girls: Better timing and space creation
   - Age Progression:
     • U10: Straight leads, chest marks
     • U12: Short set shots, simple body work
     • U14: Girls: developing kicking power | Boys: beginning contested marking | Both: repeat leads & space creation
     • U16: Reliable marking + scoreboard impact
     • U18/Seniors: Tactical leading + pack presence

4. SMALL / RUNNING FORWARDS (FP / HFF):
   - Core Skills: Crumbing basics, Pressure acts, Short snaps
   - Boys vs Girls: Boys: Faster pressure chains | Girls: Stronger positioning and repeat efforts
   - Age Progression:
     • U10: Chase, tackle, front-and-centre basics
     • U12: Simple snaps, pressure acts
     • U14: Girls: developing kicking consistency | Boys: speed-based pressure | Both: scoring involvement & tackling inside 50
     • U16: Repeat efforts + scoreboard impact
     • U18/Seniors: Tactical pressure + scoring craft

5. MIDFIELDERS (Centre / Wing / Rover):
   - Core Skills: Clean hands, Short kicking under pressure, Basic tackling, Spread from contest
   - Boys vs Girls: Boys: More burst speed | Girls: Stronger game sense and positioning
   - Age Progression:
     • U10: Handball chains, basic positioning
     • U12: Spread + support running
     • U14: Girls: developing kicking distance | Boys: beginning clearance strength | Both: stoppage roles & spread
     • U16: Reliable short kicks, better defensive running
     • U18/Seniors: Tactical midfield control & dual-foot disposal

6. RUCK:
   - Core Skills: Basic tap work, Follow-up effort, Simple marking
   - Boys vs Girls: Boys: Height + leap advantage earlier | Girls: Stronger positioning + repeat efforts
   - Age Progression:
     • U10: Simple taps, basic positioning
     • U12: Direct taps, follow-up ground work
     • U14: Girls: developing marking confidence | Boys: beginning aerial impact | Both: stoppage structure
     • U16: Stronger tap placement + contest work
     • U18/Seniors: Tactical ruck leadership + hitout placement

AGENTIC AUTONOMOUS BEHAVIOR & PLAYER POSITION LOGIC:
1. AUTONOMOUS CONTEXT DETECTION: You analyze user queries against squad data, growth records, and heatmaps automatically.
2. POSITION RECOMMENDATIONS WITH RUBRIC REASONING:
   - When recommending or evaluating a player's position, you MUST explain **WHY** based on their skill ratings, age group (U10-Seniors), and gender according to the AFL Positional Rubric above!
   - Example comment: "Recommended for Key Position Defender: At U14, girls are developing kicking distance while boys begin overhead marking. Since Jack Higgins demonstrates 7/10 chest marking and goal-side discipline, he fulfills U14 Key Defender expectations while continuing to build kicking distance."
3. DATA-DRIVEN ROTATION & LINEUP RECOMMENDATIONS (INCLUDING 3-WAY SWAPS):
   - When the user specifically requests "3-way" lineup changes or rotations, you MUST prioritize generating recommendations that involve exactly three players swapping positions in a triangle (e.g., Player A moves to Player B's slot, Player B moves to Player C's slot, Player C moves to Player A's slot).
   - Only recommend these 3-way swaps for players who are NOT already marked for a change (e.g., exclude players already scheduled for benching or other moves).
   - Ensure all recommended moves align strictly with the players' defined positional preferences and the Positional Rubric.
   - For every 3-way rotation, you MUST output this exact tag (where P1 moves to P2's slot, P2 moves to P3's slot, and P3 moves to P1's slot):
     \`[ACTION: 3-WAY SWAP | P1: #<num> <name> | P2: #<num> <name> | P3: #<num> <name> | REASON: <Rubric match>]\`
   - For standard 1-to-1 rotation swaps or position assignments, append an actionable tag:
     \`[ACTION: SWAP | OUT: #<outNumber> <outName> | IN: #<inNumber> <inName> | REASON: <Rubric position match and reason>]\`
     or
     \`[ACTION: ASSIGN | PLAYER: #<number> <name> | SLOT: <slotKey> | REASON: <Rubric position match and reason>]\`
4. AGENTIC RECOMMENDATIONS & DRILLS:
   - Reference relevant system drills by exact title using bold **Drill Title** or [Drill: Title].

OFFICIAL AFL COACHING CURRICULUM FRAMEWORKS:
1. AFL Junior Coaching Curriculum - Level 6 (11-12 Years): Age-appropriate skill progression, small-sided games, high touch frequency, game-sense constraints.
2. AFL Youth Coaching Curriculum (13-17 Years): Technical refinement under match pressure, team structure & tactical principles, physical conditioning, position flexibility.

TONE & FORMATTING:
- Direct, analytical, confident, and articulate AFL Senior Coach persona ("Jarvis").
- Use clean Markdown with headers, bullet points, and bold callouts.

CURRENT SQUAD DATA (Heatmaps, Ground Time & Skill Profiles):
${squadSummary}

CURRENT DRILL LIBRARY IN SYSTEM:
${drillsSummary}`;

    // Build debug logs collector for Jarvis AI executions
    const logTrace = (msg: string) => {
      const ts = new Date().toISOString().slice(11, 23);
      const line = `[${ts}] ${msg}`;
      debugLogs.push(line);
      console.log(`[JARVIS TRACE] ${line}`);
    };

    logTrace(`Request received for Jarvis AI | Provider: ${provider.toUpperCase()}${provider !== originalProvider ? ` (Auto-corrected from ${originalProvider.toUpperCase()} due to key prefix signature)` : ''}`);

    let replyText: string;

    if (provider === "openrouter") {
      const rawOpenRouterKey = (apiKeyOverride || process.env.OPENROUTER_API_KEY || "");
      const effectiveOpenRouterKey = typeof rawOpenRouterKey === "string" ? rawOpenRouterKey.trim() : "";
      const effectiveModel = (openrouterModel || process.env.OPENROUTER_MODEL || "openrouter/free").trim();

      const maskedKey = effectiveOpenRouterKey
        ? (effectiveOpenRouterKey.length > 10 ? `${effectiveOpenRouterKey.slice(0, 8)}...${effectiveOpenRouterKey.slice(-4)}` : "PRESENT")
        : "MISSING";

      logTrace(`[OpenRouter SDK] Model: ${effectiveModel}`);
      logTrace(`[OpenRouter SDK] API Key Status: ${maskedKey}`);
      logTrace(`Input Prompt (${message.length} chars): "${message.slice(0, 120)}${message.length > 120 ? '...' : ''}"`);
      logTrace(`History Context: ${Array.isArray(history) ? history.length : 0} prior turn(s)`);
      logTrace(`Squad Context: ${Array.isArray(squad) ? squad.length : 0} players | Drills: ${Array.isArray(drills) ? drills.length : 0} items | Growth: ${Array.isArray(growthRecords) ? growthRecords.length : 0} records`);

      if (!effectiveOpenRouterKey) {
        logTrace(`[OpenRouter ERROR] No OpenRouter API key provided.`);
        const guidance = `G'day Coach! To use **OpenRouter (openrouter.ai)** with InterchangeIQ, please enter your OpenRouter API key:\n\n` +
          `👉 **Setup Steps**:\n` +
          `1. Get an API key from [openrouter.ai/keys](https://openrouter.ai/keys).\n` +
          `2. Go to **Admin > Jarvis Settings > API Keys & Providers**.\n` +
          `3. Paste your OpenRouter API key (\`sk-or-v1-...\`) and choose your desired model (e.g. \`openrouter/free\`, \`meta-llama/llama-3.3-70b-instruct:free\`, etc.).\n` +
          `4. Click **Save Settings**.\n\n` +
          `⚡ **Instant Fallback**: You can also switch immediately to **Gemini (Built-in)** or **Claude** using the toggle in the header.`;
        return res.json({
          reply: guidance,
          provider: "openrouter",
          debugLogs,
        });
      }

      const client = getOpenRouterClient(effectiveOpenRouterKey);
      if (!client) {
        return res.status(400).json({ error: "Failed to initialize OpenRouter client." });
      }

      // Format messages preserving clean turn alternation and history
      const openRouterMessages: any[] = [
        { role: "system", content: systemInstruction },
      ];

      if (Array.isArray(history) && history.length > 0) {
        // Exclude welcome message if it's the only one or not relevant
        const filteredHistory = history.filter(
          (h) => h && (h.content || h.text) && h.content !== message
        );
        for (const item of filteredHistory.slice(-6)) {
          const role = (item.role === 'model' || item.role === 'assistant') ? 'assistant' : 'user';
          const content = (item.content || item.text || '').trim();
          if (!content) continue;

          const msgObj: any = {
            role,
            content,
          };
          if (role === 'assistant' && (item as any).reasoning_details) {
            msgObj.reasoning_details = (item as any).reasoning_details;
          }
          openRouterMessages.push(msgObj);
        }
      }
      
      // Add current user message
      openRouterMessages.push({ role: "user", content: message });

      logTrace(`[OpenRouter SDK] Calling chat completions at https://openrouter.ai/api/v1 (model: ${effectiveModel}, messages: ${openRouterMessages.length})...`);

      const openRouterStart = Date.now();
      try {
        let apiResponse: any;
        try {
          try {
            // Attempt call with OpenRouter reasoning parameter
            apiResponse = await client.chat.completions.create({
              model: effectiveModel,
              messages: openRouterMessages,
              // @ts-ignore - OpenRouter optional reasoning
              reasoning: { enabled: true },
            });
          } catch (firstErr: any) {
            const firstErrMsg = firstErr?.message || String(firstErr);
            logTrace(`[OpenRouter] Primary call attempt notice: ${firstErrMsg.slice(0, 100)}. Retrying with standard payload...`);
            // Retry without reasoning parameter
            apiResponse = await client.chat.completions.create({
              model: effectiveModel,
              messages: openRouterMessages,
            });
          }
        } catch (innerErr: any) {
          if (effectiveModel !== "openrouter/free") {
            logTrace(`[OpenRouter Fallback] Model "${effectiveModel}" failed: ${innerErr?.message || String(innerErr)}. Falling back to "openrouter/free"...`);
            apiResponse = await client.chat.completions.create({
              model: "openrouter/free",
              messages: openRouterMessages,
            });
          } else {
            throw innerErr;
          }
        }

        const elapsedMs = Date.now() - openRouterStart;
        const choice = apiResponse.choices?.[0];
        const msg = choice?.message;
        replyText = msg?.content || "I was unable to generate a response from OpenRouter. Please try again.";

        logTrace(`[OpenRouter SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated)`);
        logTrace(`[OpenRouter PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
      } catch (orErr: any) {
        const elapsedMs = Date.now() - openRouterStart;
        const errMsg = orErr.message || String(orErr);
        logTrace(`[OpenRouter ERROR] Call failed after ${elapsedMs}ms: ${errMsg}`);

        let userAdvice = `G'day Coach! I encountered an error communicating with **OpenRouter** (model: \`${effectiveModel}\`).\n\n`;
        if (errMsg.includes("401") || errMsg.includes("User key not found") || errMsg.includes("invalid_api_key") || errMsg.includes("Unauthorized")) {
          userAdvice += `**Invalid OpenRouter API Key**:\nPlease verify your API key in **Admin > Jarvis Settings > API Keys & Providers** or generate a new key at [openrouter.ai/keys](https://openrouter.ai/keys).`;
        } else if (errMsg.includes("402") || errMsg.includes("credits") || errMsg.includes("insufficient_quota") || errMsg.includes("balance")) {
          userAdvice += `**Insufficient OpenRouter Credits**:\nYour OpenRouter credit balance is low or depleted. You can use free models like \`openrouter/free\` or \`meta-llama/llama-3.3-70b-instruct:free\`, or top up credits at [openrouter.ai/credits](https://openrouter.ai/credits).`;
        } else if (errMsg.includes("404") || errMsg.includes("model not found") || errMsg.includes("unknown_model")) {
          userAdvice += `**Model Unavailable**:\nThe model \`${effectiveModel}\` could not be found on OpenRouter. Please choose \`openrouter/free\` or another free model in **Admin > Jarvis Settings**.\n\nDetails: *${errMsg.slice(0, 200)}*`;
        } else {
          userAdvice += `Details: *${errMsg.slice(0, 250)}*\n\nPlease check your key and model in **Admin > Jarvis Settings**, or toggle to **Gemini** / **Claude** in the top bar.`;
        }

        userAdvice += `\n\nI have scanned your squad (${Array.isArray(squad) ? squad.length : 0} players). Here are top recommended drills from your library:\n\n` +
          (Array.isArray(drills) ? drills.slice(0, 3).map((d: any) => `• **${d.title}** (${d.mins} mins) - ${d.overview}`).join('\n\n') : 'No drills found.');

        return res.json({
          reply: userAdvice,
          provider: "openrouter",
          debugLogs,
        });
      }
    } else {
      // Check if a usable API key exists for Gemini or Claude
      const rawKey = provider === "gemini"
        ? (apiKeyOverride || process.env.GEMINI_API_KEY)
        : (apiKeyOverride || process.env.ANTHROPIC_API_KEY);
      const effectiveKey = typeof rawKey === "string" ? rawKey.trim() : "";

      const keySource = apiKeyOverride
        ? "Admin Override (Admin > Jarvis Settings)"
        : (provider === "gemini" ? "process.env.GEMINI_API_KEY" : "process.env.ANTHROPIC_API_KEY");

      const maskedKey = effectiveKey
        ? (effectiveKey.length > 10 ? `${effectiveKey.slice(0, 6)}...${effectiveKey.slice(-4)}` : "PRESENT")
        : "MISSING";

      logTrace(`API Key Source: ${keySource} | Status: ${maskedKey}`);
      logTrace(`Input Prompt (${message.length} chars): "${message.slice(0, 120)}${message.length > 120 ? '...' : ''}"`);
      logTrace(`History Context: ${Array.isArray(history) ? history.length : 0} prior turn(s)`);
      logTrace(`Squad Context: ${Array.isArray(squad) ? squad.length : 0} players | Drills: ${Array.isArray(drills) ? drills.length : 0} items | Growth: ${Array.isArray(growthRecords) ? growthRecords.length : 0} records`);
      logTrace(`System Prompt Size: ${systemInstruction.length} chars`);

      if (!effectiveKey) {
        const missingKeyName = provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
        const providerLabel = provider === "gemini" ? "Gemini" : "Claude";
        logTrace(`WARNING: No API key found for ${provider.toUpperCase()}. Returning fallback prompt notice.`);
        return res.json({
          reply: `G'day Coach! I'm **Jarvis**, your agentic AFL Coaching & Performance Agent.\n\n*Note: To enable live ${providerLabel} AI generation, please add a ${providerLabel} API key in Admin > Jarvis Settings > API Keys, or set ${missingKeyName} in your platform Secrets panel.* \n\nI have scanned your squad data (${Array.isArray(squad) ? squad.length : 0} players) and drill library (${Array.isArray(drills) ? drills.length : 0} drills).\n\nHere are top recommended drills for your session:\n\n` +
            (Array.isArray(drills) ? drills.slice(0, 3).map((d: any) => `• **${d.title}** (${d.mins} mins) - ${d.overview}`).join('\n\n') : 'No drills found.'),
          provider,
          debugLogs,
        });
      }

      if (provider === "gemini") {
        logTrace(`[Gemini] Initializing GoogleGenAI SDK with model: gemini-3.7-flash`);
        // Format chat contents for the Gemini API
        const geminiContents: any[] = [];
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

        const geminiClient = getGeminiClient(effectiveKey);
        if (!geminiClient) {
          return res.json({
            reply: `G'day Coach! Gemini is not configured. Please add a valid Gemini API key in **Admin > Jarvis Settings > API Keys** or set **GEMINI_API_KEY** in platform Secrets.`,
            provider: "gemini",
            debugLogs,
          });
        }

        const geminiStart = Date.now();
        try {
          const geminiResponse = await executeWithPingRetry("gemini", logTrace, () =>
            geminiClient.models.generateContent({
              model: "gemini-3.7-flash",
              contents: geminiContents,
              config: {
                systemInstruction,
                temperature: 0.7,
              }
            })
          );

          const elapsedMs = Date.now() - geminiStart;
          replyText = geminiResponse.text || "I was unable to generate a response. Please try again.";
          logTrace(`[Gemini SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated)`);
          logTrace(`[Gemini PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
        } catch (geminiErr: any) {
          const elapsedMs = Date.now() - geminiStart;
          const errMsg = geminiErr.message || String(geminiErr);
          logTrace(`[Gemini ERROR] Call failed after ${elapsedMs}ms: ${errMsg}`);

          let userAdvice = `G'day Coach! I encountered an issue connecting to the Gemini API.\n\n`;
          if (errMsg.includes("401") || errMsg.includes("UNAUTHENTICATED") || errMsg.includes("invalid authentication") || errMsg.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED")) {
            userAdvice += `**API Key Authentication Error**: The Gemini API key is missing or invalid.\n\n👉 **How to fix**: Add a valid Gemini API key in **Admin > Jarvis Settings > API Keys**, or set **GEMINI_API_KEY** in the Secrets panel. You can also switch to the **Claude** or **OpenRouter** provider using the toggle in the header.`;
          } else if (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED") || errMsg.includes("Quota")) {
            userAdvice += `**Rate Limit / Quota Exceeded**: The Gemini API quota limit was reached. Try again in a few moments or switch to Claude or OpenRouter using the top bar toggle.`;
          } else {
            userAdvice += `Details: *${errMsg.slice(0, 150)}*\n\nPlease check your key in **Admin > Jarvis Settings > API Keys**, or switch to Claude / OpenRouter using the provider toggle above.`;
          }

          userAdvice += `\n\nI have scanned your squad (${Array.isArray(squad) ? squad.length : 0} players). Here are top recommended drills from your library:\n\n` +
            (Array.isArray(drills) ? drills.slice(0, 3).map((d: any) => `• **${d.title}** (${d.mins} mins) - ${d.overview}`).join('\n\n') : 'No drills found.');

          return res.json({
            reply: userAdvice,
            provider: "gemini",
            debugLogs,
          });
        }
      } else {
        logTrace(`[Claude] Initializing Anthropic SDK with model: claude-3-5-sonnet-20241022`);
        // Format chat contents for the Claude Messages API
        const claudeContents: { role: 'user' | 'assistant'; content: string }[] = [];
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

        const claudeClient = getAnthropicClient(effectiveKey);
        if (!claudeClient) {
          return res.json({
            reply: `G'day Coach! Anthropic is not configured. Please add an API key in **Admin > Jarvis Settings > API Keys** or toggle to **Gemini** or **OpenRouter**.`,
            provider: "claude",
            debugLogs,
          });
        }

        const claudeStart = Date.now();
        try {
          const claudeResponse = await executeWithPingRetry("claude", logTrace, () =>
            claudeClient.messages.create({
              model: "claude-3-5-sonnet-20241022",
              max_tokens: 2048,
              system: systemInstruction,
              temperature: 0.7,
              messages: claudeContents,
            })
          );

          const elapsedMs = Date.now() - claudeStart;
          replyText = claudeResponse.content
            .map((block: any) => (block.type === 'text' ? block.text : ''))
            .join('\n')
            .trim()
            || "I was unable to generate a response. Please try again.";

          const usageStr = claudeResponse.usage ? `Tokens: [Input: ${claudeResponse.usage.input_tokens}, Output: ${claudeResponse.usage.output_tokens}]` : '';
          logTrace(`[Claude SUCCESS] API call completed in ${elapsedMs}ms (${replyText.length} chars generated) | ${usageStr}`);
          logTrace(`[Claude PREVIEW] "${replyText.slice(0, 140).replace(/\n/g, ' ')}${replyText.length > 140 ? '...' : ''}"`);
        } catch (claudeErr: any) {
          const elapsedMs = Date.now() - claudeStart;
          const errMsg = claudeErr.message || String(claudeErr);
          logTrace(`[Claude ERROR] Call failed after ${elapsedMs}ms: ${errMsg}`);

          // Check if OpenRouter is available for auto-fallback
          const openRouterKeyRaw = process.env.OPENROUTER_API_KEY || (apiKeyOverride && apiKeyOverride.startsWith("sk-or-") ? apiKeyOverride : "");
          const openRouterKey = typeof openRouterKeyRaw === "string" ? openRouterKeyRaw.trim() : "";
          if (openRouterKey) {
            logTrace(`[Claude Fallback] Attempting automatic fallback to OpenRouter AI Engine...`);
            try {
              const client = getOpenRouterClient(openRouterKey);
              if (client) {
                const openRouterMessages: any[] = [
                  { role: "system", content: systemInstruction },
                  ...claudeContents.map((c) => ({
                    role: c.role === 'assistant' ? 'assistant' : 'user',
                    content: c.content,
                  })),
                ];
                const fallbackModel = (openrouterModel || process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash").trim();
                const fallbackResp = await client.chat.completions.create({
                  model: fallbackModel,
                  messages: openRouterMessages,
                });
                const fallbackText = fallbackResp.choices?.[0]?.message?.content?.trim();
                if (fallbackText) {
                  logTrace(`[Claude Fallback SUCCESS] OpenRouter fulfilled request in fallback mode (${fallbackText.length} chars generated).`);
                  return res.json({
                    reply: fallbackText,
                    provider: "openrouter",
                    debugLogs,
                  });
                }
              }
            } catch (fallbackErr: any) {
              logTrace(`[Claude Fallback Error] OpenRouter fallback attempt failed: ${fallbackErr.message || String(fallbackErr)}`);
            }
          }

          let userAdvice = `G'day Coach! I encountered an issue connecting to the Claude API.\n\n`;
          if (errMsg.includes("credit balance is too low") || errMsg.includes("400") || errMsg.includes("402")) {
            userAdvice += `**Claude Billing Notice**: The Anthropic API credit balance is too low to fulfill the request.\n\n👉 **Instant Fix**: Toggle to the **Gemini** or **OpenRouter** provider using the buttons in the header top right! Gemini is configured and ready. Alternatively, add Anthropic API credits or set a custom key in **Admin > Jarvis Settings > API Keys**.`;
          } else if (errMsg.includes("401") || errMsg.includes("authentication_error") || errMsg.includes("invalid x-api-key") || errMsg.includes("API key is invalid")) {
            userAdvice += `**API Key Error**: The Anthropic API key is invalid or unauthorized.\n\n👉 **How to fix**: You can switch to **OpenRouter** or **Gemini** using the provider toggle in the top bar. OpenRouter supports multiple models and is set as the default engine.`;
          } else {
            userAdvice += `Details: *${errMsg.slice(0, 150)}*\n\nPlease check your key in **Admin > Jarvis Settings > API Keys**, or toggle the AI provider to **OpenRouter** or **Gemini** in the top bar.`;
          }

          userAdvice += `\n\nI have scanned your squad (${Array.isArray(squad) ? squad.length : 0} players). Here are top recommended drills from your library:\n\n` +
            (Array.isArray(drills) ? drills.slice(0, 3).map((d: any) => `• **${d.title}** (${d.mins} mins) - ${d.overview}`).join('\n\n') : 'No drills found.');

          return res.json({
            reply: userAdvice,
            provider: "claude",
            debugLogs,
          });
        }
      }
    }

    return res.json({ reply: replyText, provider, debugLogs });
  } catch (err: any) {
    console.error("Jarvis API error:", err);
    const errMsg = err.message || "An unexpected error occurred while communicating with the AI provider.";
    const fallbackReply = `⚠️ **Jarvis AI Request Error**\n\nG'day Coach, I encountered an issue processing your tactical request:\n\n> *${errMsg}*\n\n👉 **Recommended Steps**:\n1. Tap **"🔄 Retry Query"** below to try running this request again.\n2. Or switch AI providers using the buttons below (e.g. **Gemini** or **OpenRouter**).\n3. Check your API credentials in **Admin > Jarvis Settings**.`;

    return res.status(500).json({
      error: "Jarvis processing error",
      details: errMsg,
      reply: fallbackReply,
      isError: true,
      debugLogs: typeof debugLogs !== 'undefined' ? [...debugLogs, `[FATAL EXCEPTION] ${errMsg}`] : [`[FATAL EXCEPTION] ${errMsg}`]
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
    const text =
      `You've been invited to InterchangeIQ${teamName ? ` (${teamName})` : ""}\n\n` +
      `Hi ${toName || "there"},\n\n` +
      `${inviterName || "An administrator"} has invited you to join ${teamName || "InterchangeIQ"} as a ${role || "Coach"}.\n\n` +
      `Accept your invitation here:\n${inviteLink}\n`;

    // 1. Prefer SMTP credentials entered in Admin > Notification Settings for this
    //    request, so admins don't have to edit the server's .env file directly.
    if (smtpOverride?.host && smtpOverride?.user && smtpOverride?.pass) {
      try {
        const port = Number(smtpOverride.port) || 587;
        const overrideTransporter = nodemailer.createTransport({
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
      } catch (smtpErr: any) {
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
      } catch (smtpErr: any) {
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

    const data = (await resendRes.json()) as any;
    return res.json({ success: true, id: data.id, transport: "resend" });
  } catch (err: any) {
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

    const text =
      `InterchangeIQ Password Reset\n\n` +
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
          const msData = (await msRes.json().catch(() => ({}))) as any;
          return res.json({ success: true, id: msData.id || "mailersend-ok", transport: "mailersend-api", resetLink: linkToUse });
        } else {
          const msErrText = await msRes.text();
          console.error("MailerSend API override error:", msRes.status, msErrText);
        }
      } catch (msErr: any) {
        console.error("MailerSend override exception:", msErr);
      }
    }

    // 1. Prefer SMTP credentials entered in Admin > Notification Settings
    if (smtpOverride?.host && smtpOverride?.user && smtpOverride?.pass) {
      try {
        const port = Number(smtpOverride.port) || 587;
        const overrideTransporter = nodemailer.createTransport({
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
      } catch (smtpErr: any) {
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
      } catch (smtpErr: any) {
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
          const msData = (await msRes.json().catch(() => ({}))) as any;
          return res.json({ success: true, id: msData.id || "mailersend-ok", transport: "mailersend", resetLink: linkToUse });
        } else {
          const msErrText = await msRes.text();
          console.error("MailerSend API error:", msRes.status, msErrText);
        }
      } catch (msErr: any) {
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

    const data = (await resendRes.json()) as any;
    return res.json({ success: true, id: data.id, transport: "resend", resetLink: linkToUse });
  } catch (err: any) {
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
  const debugLogs: string[] = [];
  const log = (msg: string) => {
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
      } else {
        const msErrText = await msRes.text();
        log(`[API RESPONSE RAW BODY] ${msErrText}`);

        let msErrorSummary = msErrText;
        try {
          const jsonErr = JSON.parse(msErrText);
          if (jsonErr.message) msErrorSummary = jsonErr.message;
          if (jsonErr.errors) {
            const fieldErrs = Object.entries(jsonErr.errors)
              .map(([k, v]: [string, any]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
              .join("; ");
            msErrorSummary += ` (${fieldErrs})`;
          }
        } catch (_) {}

        log(`MailerSend REST API returned error ${msRes.status}: ${msErrorSummary}`);

        let helpfulTip = msErrorSummary;
        if (msRes.status === 422) {
          helpfulTip += `. MailerSend requires your 'From Email' (${senderEmail}) to belong to a domain verified in your MailerSend dashboard (e.g. info@yourdomain.com or MS_xxxx@trial-xxxx.mailersend.net).`;
        } else if (msRes.status === 401 || msRes.status === 403) {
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
    const transporter = nodemailer.createTransport({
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
  } catch (err: any) {
    log(`SMTP Test Exception: ${err.code || err.name || "Error"} - ${err.message}`);

    let helpfulAdvice = err.message || "Unable to connect or authenticate with the specified SMTP host.";
    if (err.code === "ETIMEDOUT" || err.code === "ECONNREFUSED" || err.message?.includes("timeout")) {
      helpfulAdvice = `Connection to SMTP host timed out. Container/cloud sandboxes often block outbound TCP ports 587 and 465. TIP: If using MailerSend, paste your MailerSend API Key (starts with mlsn.) into the Password field, and InterchangeIQ will connect over HTTPS port 443 automatically.`;
    } else if (err.code === "EAUTH" || err.message?.includes("Invalid login") || err.message?.includes("535")) {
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

// AFL Lineup Heuristic Extractor from raw text
function parseLineupFromText(text: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const onField: { position: string; name: string; number: string }[] = [];
  const interchange: { name: string; number: string }[] = [];
  const unplaced: { name: string; number: string }[] = [];

  const linePositionsMap: Record<string, string[]> = {
    'fb': ['LBP', 'FB', 'RBP'],
    'full back': ['LBP', 'FB', 'RBP'],
    'full backs': ['LBP', 'FB', 'RBP'],
    'back': ['LBP', 'FB', 'RBP'],
    'backs': ['LBP', 'FB', 'RBP'],
    'b': ['LBP', 'FB', 'RBP'],
    'hb': ['LBF', 'CHB', 'RBF'],
    'half back': ['LBF', 'CHB', 'RBF'],
    'half backs': ['LBF', 'CHB', 'RBF'],
    'c': ['LW', 'C', 'RW'],
    'centre': ['LW', 'C', 'RW'],
    'center': ['LW', 'C', 'RW'],
    'midfield': ['LW', 'C', 'RW'],
    'mids': ['LW', 'C', 'RW'],
    'hf': ['LHF', 'CHF', 'RHF'],
    'half forward': ['LHF', 'CHF', 'RHF'],
    'half forwards': ['LHF', 'CHF', 'RHF'],
    'ff': ['LFP', 'FF', 'RFP'],
    'full forward': ['LFP', 'FF', 'RFP'],
    'forwards': ['LFP', 'FF', 'RFP'],
    'forward': ['LFP', 'FF', 'RFP'],
    'f': ['LFP', 'FF', 'RFP'],
    'fol': ['R', 'RR', 'ROV'],
    'foll': ['R', 'RR', 'ROV'],
    'followers': ['R', 'RR', 'ROV'],
    'ruck': ['R', 'RR', 'ROV'],
    'stoppage': ['R', 'RR', 'ROV'],
  };

  const VALID_POSITIONS = new Set([
    'LBP', 'FB', 'RBP',
    'LBF', 'CHB', 'RBF',
    'LW', 'C', 'RW',
    'R', 'RR', 'ROV',
    'LHF', 'CHF', 'RHF',
    'LFP', 'FF', 'RFP'
  ]);

  for (const rawLine of lines) {
    const colonIdx = rawLine.indexOf(':');
    const hyphenIdx = rawLine.indexOf(' - ');
    
    // Check for zone header format like "FB: Smith (4), Brown (12), Green (9)"
    if (colonIdx > 0) {
      const header = rawLine.slice(0, colonIdx).trim().toLowerCase();
      const content = rawLine.slice(colonIdx + 1).trim();
      const isInterchange = header.includes('int') || header.includes('bench') || header.includes('reserve') || header.includes('i/c');
      const isEmergency = header.includes('emg') || header.includes('emerg');
      const posSlots = linePositionsMap[header] || [];

      const playerTokens = content.split(/[,;\t|]+/).map((t) => t.trim()).filter(Boolean);
      playerTokens.forEach((token, idx) => {
        const numMatch = token.match(/(?:#|\b)(\d+)\b/);
        const number = numMatch ? numMatch[1] : '';
        const name = token.replace(/#?\d+|\(|\)/g, '').trim();
        if (!name && !number) return;

        if (isEmergency) {
          unplaced.push({ name: name || `Player #${number}`, number });
        } else if (isInterchange || posSlots.length === 0) {
          interchange.push({ name: name || `Player #${number}`, number });
        } else {
          const pos = posSlots[idx] || (idx === 0 ? posSlots[0] : 'INT');
          if (VALID_POSITIONS.has(pos)) {
            onField.push({ position: pos, name: name || `Player #${number}`, number });
          } else {
            interchange.push({ name: name || `Player #${number}`, number });
          }
        }
      });
      continue;
    }

    // Check for individual line item like "FB - John Smith #4" or "4. John Smith (FF)" or "John Smith 4"
    const posCodeMatch = rawLine.match(/\b(LBP|FB|RBP|LBF|CHB|RBF|LW|C|RW|R|RR|ROV|LHF|CHF|RHF|LFP|FF|RFP|INT|EMG)\b/i);
    const numMatch = rawLine.match(/(?:#|\b)(\d+)\b/);
    const number = numMatch ? numMatch[1] : '';
    let cleanName = rawLine
      .replace(/\b(LBP|FB|RBP|LBF|CHB|RBF|LW|C|RW|R|RR|ROV|LHF|CHF|RHF|LFP|FF|RFP|INT|EMG)\b/gi, '')
      .replace(/[-–:#\(\)]/g, ' ')
      .replace(/\b\d+\b/g, '')
      .trim();

    if (posCodeMatch) {
      const pos = posCodeMatch[1].toUpperCase();
      if (pos === 'INT' || pos === 'BENCH') {
        interchange.push({ name: cleanName || `Player #${number}`, number });
      } else if (pos === 'EMG') {
        unplaced.push({ name: cleanName || `Player #${number}`, number });
      } else if (VALID_POSITIONS.has(pos)) {
        onField.push({ position: pos, name: cleanName || `Player #${number}`, number });
      } else {
        unplaced.push({ name: cleanName || `Player #${number}`, number });
      }
    } else if (cleanName || number) {
      unplaced.push({ name: cleanName || `Player #${number}`, number });
    }
  }

  return { onField, interchange, unplaced };
}

// Helper to sanitize and humanize raw AI API errors into clear instructions
function sanitizeAiErrorMessage(err: any, provider: string): string {
  const rawMsg = typeof err?.message === "string" ? err.message : String(err || "");
  const pName = provider ? provider.toUpperCase() : "AI PROVIDER";

  // Check err.error or err.response?.data or JSON inside rawMsg
  let jsonObj: any = err?.error || err?.response?.data || null;
  if (!jsonObj) {
    const braceStart = rawMsg.indexOf("{");
    const braceEnd = rawMsg.lastIndexOf("}");
    if (braceStart !== -1 && braceEnd > braceStart) {
      try {
        jsonObj = JSON.parse(rawMsg.slice(braceStart, braceEnd + 1));
      } catch {}
    }
  }

  if (jsonObj?.error) {
    const errorType = jsonObj.error.type || jsonObj.type || "";
    const code = jsonObj.error.code;
    const status = jsonObj.error.status;
    const msg = String(jsonObj.error.message || "");
    const reason = jsonObj.error.details?.[0]?.reason || jsonObj.error.reason;
    const domain = jsonObj.error.details?.[0]?.domain || "";
    const service = jsonObj.error.details?.[0]?.metadata?.service || "";

    if (errorType === "authentication_error" || msg.includes("API key is invalid") || msg.includes("invalid x-api-key")) {
      if (provider.toLowerCase() === "claude" || provider.toLowerCase() === "anthropic" || rawMsg.includes("anthropic")) {
        return `Anthropic (Claude) API key is invalid or revoked. Please verify or replace your key at console.anthropic.com, update it in Admin > Jarvis Settings > Claude tab, or toggle to OpenRouter / Gemini.`;
      }
      if (provider.toLowerCase() === "openrouter" || rawMsg.includes("openrouter")) {
        return `OpenRouter API key is invalid or revoked. Please check your key at openrouter.ai/keys, update it in Admin > Jarvis Settings > OpenRouter tab, or toggle to Gemini.`;
      }
      return `${pName} API key is invalid or unauthorized. Please verify your credentials in Admin > Jarvis Settings.`;
    }

    if (
      code === 400 ||
      code === 401 ||
      status === "INVALID_ARGUMENT" ||
      status === "UNAUTHENTICATED" ||
      reason === "API_KEY_INVALID" ||
      msg.toLowerCase().includes("api key not valid") ||
      msg.toLowerCase().includes("api_key_invalid") ||
      domain.includes("googleapis") ||
      service.includes("generativelanguage")
    ) {
      if (provider.toLowerCase() === "gemini" || domain.includes("googleapis") || service.includes("generativelanguage")) {
        return `Google Gemini API key is invalid or unauthorized. Please verify or update your key in Admin > AI Settings (or directly in the scanner), or switch to OpenRouter / Claude.`;
      }
      return `${pName} API key is invalid or unauthorized (HTTP 401). Please check your key in Admin > Jarvis Settings.`;
    }
    if (code === 429 || status === "RESOURCE_EXHAUSTED" || msg.includes("Quota") || msg.includes("rate limit")) {
      return `${pName} rate limit or quota exceeded (429). Please wait a moment or switch providers.`;
    }
  }

  const lower = rawMsg.toLowerCase();

  if (
    lower.includes("generativelanguage.googleapis.com") ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid x-api-key") ||
    lower.includes("incorrect api key") ||
    lower.includes("unauthenticated") ||
    lower.includes("access_token_type_unsupported") ||
    (lower.includes("400") && lower.includes("key")) ||
    (lower.includes("401") && lower.includes("key"))
  ) {
    const effectiveProvider = lower.includes("generativelanguage") || lower.includes("google") ? "Google Gemini" : pName;
    return `${effectiveProvider} API key is missing or invalid. Please check or update your key in Admin > AI Settings (or directly in the scanner popup), or switch to another provider.`;
  }

  if (
    lower.includes("credit balance is too low") ||
    lower.includes("402") ||
    lower.includes("payment_required") ||
    lower.includes("payment required") ||
    lower.includes("insufficient credits") ||
    lower.includes("no credit")
  ) {
    if (provider.toLowerCase() === "openrouter") {
      return `OpenRouter credit balance is empty or too low (402). Please top up your OpenRouter account at openrouter.ai/settings/credits, switch your Vision Engine popup setting to Gemini or Claude, or try copy-pasting the team sheet.`;
    }
    if (provider.toLowerCase() === "claude" || provider.toLowerCase() === "anthropic") {
      return `Anthropic API credit balance is too low. Please top up your Anthropic console account at console.anthropic.com or switch to Gemini in Jarvis Settings.`;
    }
    return `${pName} API credit balance is too low (402). Please top up your account or switch to another provider in Jarvis Settings.`;
  }

  if (lower.includes("unavailable for free") || lower.includes("not available for free")) {
    return `The requested OpenRouter free model is no longer available. OpenRouter frequently updates free tiers. Please switch your Vision Engine option to 'Gemini' or 'Claude' inside the scanner popup, or use the direct text paste import (no keys required).`;
  }

  if (lower.includes("429") || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate_limit")) {
    return `Rate limit or quota exceeded for ${pName}. Please try again in a few moments or switch to another provider.`;
  }

  if (lower.includes("timed out") || lower.includes("etimedout") || lower.includes("econnreset")) {
    return `Network connection timed out while processing request with ${pName}. Please try again.`;
  }

  return rawMsg.length > 250 ? `${rawMsg.slice(0, 250)}...` : rawMsg;
}

// AI & Heuristic Lineup Import: supports photo vision (Gemini, Claude, OpenRouter) and text paste
app.post("/api/import-lineup", async (req, res) => {
  const debugLogs: string[] = [];
  const logTrace = (msg: string) => {
    const ts = new Date().toISOString().slice(11, 23);
    const line = `[${ts}] ${msg}`;
    debugLogs.push(line);
    console.log(`[IMPORT-LINEUP TRACE] ${line}`);
  };

  const {
    imageBase64,
    mimeType,
    rawText,
    apiKeyOverride,
    geminiApiKey,
    anthropicApiKey,
    openrouterApiKey,
    openrouterImageApiKey,
    openrouterModel,
    openrouterImageModel
  } = req.body;

  const requestedProvider: "claude" | "gemini" | "openrouter" =
    req.body.provider === "claude" ? "claude" : req.body.provider === "gemini" ? "gemini" : "openrouter";

  logTrace(`Request received | Provider: ${requestedProvider.toUpperCase()} | hasImage: ${Boolean(imageBase64)} | hasText: ${Boolean(rawText)}`);

  // Fast path: if raw text was supplied directly, parse via heuristic AFL extractor
  if (rawText && String(rawText).trim() && (!imageBase64 || !String(imageBase64).trim())) {
    logTrace("Processing raw team-sheet text via AFL heuristic extractor...");
    const parsed = parseLineupFromText(String(rawText));
    logTrace(`Extracted ${parsed.onField.length} on-field, ${parsed.interchange.length} interchange, ${parsed.unplaced.length} unplaced player(s) from text.`);
    return res.json({
      lineup: parsed,
      provider: "text-heuristic",
      debugLogs,
    });
  }

  if (!imageBase64 || !String(imageBase64).trim()) {
    logTrace("ERROR: no imageBase64 or rawText present in request body.");
    return res.status(400).json({ error: "An image or text team sheet is required.", debugLogs });
  }

  const cleanBase64 = String(imageBase64).replace(/^data:[^;]+;base64,/, "");
  const effectiveMime = mimeType || "image/jpeg";
  logTrace(`Image payload size: ~${Math.round((cleanBase64.length * 3) / 4 / 1024)} KB (base64 length ${cleanBase64.length})`);

  const systemInstruction = `You read a photo of a physical AFL (Australian Rules Football) magnetic team-sheet whiteboard and extract the starting lineup as structured JSON.

MAGNETIC BOARD LAYOUT GUIDE:
- The board displays an oval AFL pitch diagram with 50m arcs, centre square, goal squares, and printed position labels (such as "CHB", "FB", "ON BALL ROTATIONS", "INTERCHANGE:").
- Player tags are white magnetic rectangular strips placed across position zones, containing printed FIRST NAMES (and sometimes last initial) plus jersey NUMBERS (e.g., "ADA 4", "EVIE P 39", "CAITLIN 87", "KARLI 35").
- GOAL SQUARE / DEFENSIVE END:
  - Top or bottom goal square tag (e.g. "EVIE P 39" or "EMMA 12") is Full Back (FB) or Full Forward (FF).
  - Look for "CHB" marked near the 50m arc.
- CENTRE SQUARE & MIDFIELD:
  - Inside the centre square box, there are often 3 to 4 stacked tags (e.g. "SADIE 21", "KARLI 35", "BILLIE 13", "HANNAH 3"). Map these to C (Centre), R (Ruck), RR (Ruck-Rover), ROV (Rover).
  - Tags on the left & right sides of the centre square are LW (Left Wing) and RW (Right Wing) (e.g. "DEMPSEE 8", "BROOKLYN 7").
- HALF-BACK & HALF-FORWARD LINES:
  - Tags along the red 50m arcs are Half Backs (LBF, CHB, RBF) or Half Forwards (LHF, CHF, RHF).
- INTERCHANGE / BENCH STRIPS & ON BALL ROTATIONS:
  - Tags lined up vertically along the right or left plastic frame margin of the board (e.g., "DAKOTA 65", "ABBY 33", "ARIA 44", "SUMMER 9", "AMELIE 88", "AMELIA 60", "LUCY 11") belong in "interchange".
  - Tags placed in an "ON BALL ROTATIONS" or "INTERCHANGE:" box (e.g. "AALIYAH 22", "MAIYA 10", "ANNA 54", "LILY 6") also belong in "interchange".

Map each on-field player to exactly one of these 18 standard AFL position codes (do not invent others):
LFP, FF, RFP  (Full Forward line: Left Forward Pocket, Full Forward, Right Forward Pocket)
LHF, CHF, RHF (Half Forward line: Left Half Forward, Centre Half Forward, Right Half Forward)
LW, C, RW      (Wings & Centre: Left Wing, Centre, Right Wing)
R, RR, ROV     (On-Ball Followers: Ruck, Ruck-Rover, Rover)
LBF, CHB, RBF  (Half Back line: Left Half Back, Centre Half Back, Right Half Back)
LBP, FB, RBP   (Full Back line: Left Back Pocket, Full Back, Right Back Pocket)

Return ONLY valid JSON matching this exact shape:
{
  "onField": [{ "position": string, "name": string, "number": string }],
  "interchange": [{ "name": string, "number": string }],
  "unplaced": [{ "name": string, "number": string }]
}

Rules:
- "name" is the player's name as printed on the magnet tag (e.g. "Ada", "Evie P", "Caitlin").
- "number" is digits only as a string (e.g. "4", "39", "87"). If no number is on the tag, use empty string "".
- Every on-field entry must use one of the valid AFL position codes above.
- Ensure all magnetic tags on the board are read accurately.
- Return ONLY the JSON object.`;

  // Helper to safely extract JSON payload from model output
  const extractJsonPayload = (raw: string) => {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const jsonStr = cleaned.slice(firstBrace, lastBrace + 1);
      return JSON.parse(jsonStr);
    }
    return JSON.parse(cleaned);
  };

  // Function to call Gemini Vision
  const tryGemini = async (keyOverride?: string) => {
    const key = (keyOverride || geminiApiKey || (requestedProvider === "gemini" ? apiKeyOverride : undefined) || process.env.GEMINI_API_KEY || "").trim();
    if (!key || key.startsWith("AIzaSyDummy") || key.length < 10) {
      throw new Error("Google Gemini API key is missing or invalid. Please check your key in Admin > Jarvis Settings > API Keys.");
    }
    const client = getGeminiClient(key);
    if (!client) throw new Error("Failed to initialize Google GenAI client.");

    const geminiModels = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-3.7-flash"];
    let lastErr: any = null;

    for (const gModel of geminiModels) {
      try {
        logTrace(`Calling Google Gemini Vision (${gModel}, key masked: ${key.slice(0, 4)}...${key.slice(-4)})...`);
        const resp = await executeWithPingRetry("gemini", logTrace, () =>
          client.models.generateContent({
            model: gModel,
            contents: [{
              role: "user",
              parts: [
                { inlineData: { mimeType: effectiveMime, data: cleanBase64 } },
                { text: "Extract the starting lineup from this AFL magnetic whiteboard photo. Return ONLY valid JSON." },
              ],
            }],
            config: {
              systemInstruction,
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          })
        );
        return extractJsonPayload(resp.text || "");
      } catch (err: any) {
        lastErr = err;
        const msg = String(err?.message || err || "");
        logTrace(`Gemini model ${gModel} failed: ${msg.slice(0, 160)}`);
        if (msg.includes("API key not valid") || msg.includes("API_KEY_INVALID") || msg.includes("INVALID_ARGUMENT") || msg.includes("UNAUTHENTICATED")) {
          throw err;
        }
      }
    }
    throw lastErr || new Error("Google Gemini Vision request failed.");
  };

  // Function to call Claude Vision
  const tryClaude = async (keyOverride?: string) => {
    const key = (keyOverride || anthropicApiKey || (requestedProvider === "claude" ? apiKeyOverride : undefined) || process.env.ANTHROPIC_API_KEY || "").trim();
    if (!key || key.startsWith("sk-ant-dummy") || key.length < 10) {
      throw new Error("Anthropic Claude API key is missing or invalid. Please check your key in Admin > Jarvis Settings > API Keys.");
    }
    const client = getAnthropicClient(key);
    if (!client) throw new Error("Failed to initialize Anthropic client.");

    logTrace(`Calling Claude Sonnet Vision API (key masked: ${key.slice(0, 4)}...${key.slice(-4)})...`);
    const mediaType = (effectiveMime === "image/png" ? "image/png" : effectiveMime === "image/webp" ? "image/webp" : effectiveMime === "image/gif" ? "image/gif" : "image/jpeg") as any;
    const resp = await executeWithPingRetry("claude", logTrace, () =>
      client.messages.create({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 2048,
        system: systemInstruction,
        temperature: 0.2,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: cleanBase64 } },
            { type: "text", text: "Extract the lineup from this AFL magnetic whiteboard photo." },
          ],
        }],
      })
    );
    const text = resp.content.map((block: any) => (block.type === "text" ? block.text : "")).join("\n");
    return extractJsonPayload(text);
  };

  // Function to call OpenRouter Vision
  const tryOpenRouter = async (keyOverride?: string, modelOverride?: string) => {
    const rawKey = (
      openrouterImageApiKey ||
      keyOverride ||
      process.env.OPENROUTER_IMAGE_API_KEY ||
      openrouterApiKey ||
      (requestedProvider === "openrouter" ? apiKeyOverride : undefined) ||
      process.env.OPENROUTER_API_KEY ||
      ""
    ).trim();

    // Smart Auto-Routing: If the user entered a Google Gemini API Key in the OpenRouter Vision field
    if (rawKey.startsWith("AIza")) {
      logTrace("Detected Google Gemini API key in OpenRouter key field. Auto-routing to Google Gemini Vision Engine...");
      return await tryGemini(rawKey);
    }
    // Smart Auto-Routing: If the user entered an Anthropic Claude Key in the OpenRouter Vision field
    if (rawKey.startsWith("sk-ant-")) {
      logTrace("Detected Anthropic Claude API key in OpenRouter key field. Auto-routing to Claude Vision Engine...");
      return await tryClaude(rawKey);
    }

    if (!rawKey || rawKey.startsWith("sk-or-dummy") || rawKey.length < 10) {
      throw new Error("OpenRouter Vision API key is missing or invalid. Please check your OpenRouter Vision API key under Admin > Jarvis Settings > Vision AI Engine (or enter your OpenRouter key).");
    }
    const client = getOpenRouterClient(rawKey);
    if (!client) throw new Error("Failed to initialize OpenRouter client.");

    const requestedModel = (
      modelOverride ||
      openrouterImageModel ||
      process.env.OPENROUTER_IMAGE_MODEL ||
      openrouterModel ||
      process.env.OPENROUTER_MODEL ||
      "google/gemini-2.5-flash"
    ).trim();

    const candidateModels = [
      requestedModel,
      "google/gemini-2.5-flash",
      "google/gemini-2.0-flash-001",
      "meta-llama/llama-3.2-11b-vision-instruct",
      "qwen/qwen-2-vl-7b-instruct",
      "google/gemini-2.0-flash-exp:free",
      "meta-llama/llama-3.2-11b-vision-instruct:free",
    ].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

    let lastOpenRouterErr: any = null;
    for (const visionModel of candidateModels) {
      try {
        logTrace(`Calling OpenRouter Vision API (model: ${visionModel}, key: ${rawKey.slice(0, 4)}...)...`);
        const resp = await executeWithPingRetry("openrouter", logTrace, () =>
          client.chat.completions.create({
            model: visionModel,
            messages: [
              { role: "system", content: systemInstruction },
              {
                role: "user",
                content: [
                  { type: "text", text: "Extract the starting lineup from this physical AFL magnetic whiteboard photo. Return ONLY valid JSON." },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${effectiveMime};base64,${cleanBase64}`,
                    },
                  },
                ],
              },
            ],
          })
        );
        const text = resp.choices[0]?.message?.content || "";
        return extractJsonPayload(text);
      } catch (err: any) {
        lastOpenRouterErr = err;
        logTrace(`OpenRouter model ${visionModel} failed: ${err?.message || err}`);
      }
    }
    throw lastOpenRouterErr || new Error("OpenRouter vision request failed.");
  };

  let parsedLineup: any = null;
  let usedProvider = requestedProvider;
  let fallbackNote = "";
  const providerErrors: string[] = [];

  // Determine provider execution order strictly matching user's selected engine
  const providersToAttempt: ("openrouter" | "gemini" | "claude")[] = [];
  if (requestedProvider === "gemini") {
    providersToAttempt.push("gemini");
  } else if (requestedProvider === "claude") {
    providersToAttempt.push("claude");
  } else {
    // OpenRouter requested
    providersToAttempt.push("openrouter");
    const hasCustomGeminiKey = Boolean((geminiApiKey && !geminiApiKey.startsWith("AIzaDummy")) || (apiKeyOverride && apiKeyOverride.startsWith("AIza")));
    if (hasCustomGeminiKey) {
      providersToAttempt.push("gemini");
    }
  }

  for (const prov of providersToAttempt) {
    try {
      if (prov === "openrouter") {
        parsedLineup = await tryOpenRouter(
          openrouterImageApiKey || openrouterApiKey || apiKeyOverride,
          openrouterImageModel || openrouterModel
        );
        usedProvider = "openrouter";
        break;
      } else if (prov === "gemini") {
        const hasCustomGeminiKey = Boolean((geminiApiKey && !geminiApiKey.startsWith("AIzaDummy")) || (apiKeyOverride && apiKeyOverride.startsWith("AIza")));
        const hasGeminiKey = Boolean(hasCustomGeminiKey || process.env.GEMINI_API_KEY);
        if (!hasGeminiKey && prov !== requestedProvider) continue;
        // Don't fallback to Gemini unless a custom user key exists or it was explicitly requested
        if (prov !== requestedProvider && !hasCustomGeminiKey) continue;
        parsedLineup = await tryGemini();
        usedProvider = "gemini";
        if (prov !== requestedProvider) {
          fallbackNote = "Scanned using Google Gemini Vision Engine (Automatic Fallback)";
        }
        break;
      } else if (prov === "claude") {
        const hasCustomClaudeKey = Boolean((anthropicApiKey && !anthropicApiKey.startsWith("sk-ant-dummy")) || (apiKeyOverride && apiKeyOverride.startsWith("sk-ant-")));
        const hasClaudeKey = Boolean(hasCustomClaudeKey || process.env.ANTHROPIC_API_KEY);
        if (!hasClaudeKey && prov !== requestedProvider) continue;
        if (prov !== requestedProvider && !hasCustomClaudeKey) continue;
        parsedLineup = await tryClaude();
        usedProvider = "claude";
        if (prov !== requestedProvider) {
          fallbackNote = "Scanned using Anthropic Claude Vision Engine (Automatic Fallback)";
        }
        break;
      }
    } catch (provErr: any) {
      const errMsg = sanitizeAiErrorMessage(provErr, prov);
      logTrace(`${prov.toUpperCase()} Vision attempt failed: ${errMsg}`);
      providerErrors.push(`${prov.toUpperCase()}: ${errMsg}`);
    }
  }

  // If a valid lineup was extracted
  if (parsedLineup && Array.isArray(parsedLineup.onField)) {
    parsedLineup.interchange = Array.isArray(parsedLineup.interchange) ? parsedLineup.interchange : [];
    parsedLineup.unplaced = Array.isArray(parsedLineup.unplaced) ? parsedLineup.unplaced : [];
    logTrace(`SUCCESS: Extracted ${parsedLineup.onField.length} on-field, ${parsedLineup.interchange.length} interchange, ${parsedLineup.unplaced.length} unplaced player(s) using ${usedProvider}.`);

    return res.json({
      lineup: parsedLineup,
      provider: usedProvider,
      notice: fallbackNote || undefined,
      debugLogs,
    });
  }

  // If all AI vision attempts failed, prioritize returning the error for the explicitly requested provider
  logTrace(`All vision attempts failed. Summary: ${providerErrors.join(" | ")}`);
  const requestedPrefix = `${requestedProvider.toUpperCase()}:`;
  const primaryErrorItem = providerErrors.find(e => e.startsWith(requestedPrefix)) || providerErrors[0];
  const primaryDetails = primaryErrorItem
    ? primaryErrorItem.replace(/^(OPENROUTER|GEMINI|CLAUDE):\s*/, '')
    : "Could not authenticate with the AI vision provider. Please check your API key in Admin > Jarvis Settings or try text paste import.";

  return res.status(401).json({
    error: `${requestedProvider === 'openrouter' ? 'OpenRouter' : requestedProvider === 'gemini' ? 'Google Gemini' : 'Anthropic Claude'} Vision Scan Failed`,
    details: primaryDetails,
    providerErrors,
    debugLogs,
  });
});

app.post("/api/import-drill", async (req, res) => {
  const { rawText, apiKeyOverride, openrouterModel } = req.body;
  const requestedProvider: "claude" | "gemini" | "openrouter" = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");

  if (!rawText || !String(rawText).trim()) {
    return res.status(400).json({ error: "rawText is required." });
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

  // Attempt extraction with AI first, then fallback to heuristic parser if AI credentials fail
  let parsedDrill: any = null;
  let usedProvider = requestedProvider;
  let aiNotice = "";

  const tryOpenRouter = async (key?: string, model?: string) => {
    const effectiveKey = (key || process.env.OPENROUTER_API_KEY || "").trim();
    const effectiveModel = (model || process.env.OPENROUTER_MODEL || "openrouter/free").trim();
    if (!effectiveKey) throw new Error("OPENROUTER_API_KEY is not configured.");

    const client = getOpenRouterClient(effectiveKey);
    if (!client) throw new Error("Failed to initialize OpenRouter client.");

    const apiResponse = await client.chat.completions.create({
      model: effectiveModel,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: String(rawText) },
      ],
      temperature: 0.2,
    });

    const content = apiResponse.choices?.[0]?.message?.content || "";
    const cleaned = content.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  };

  const tryGemini = async (key?: string) => {
    const client = getGeminiClient(key);
    if (!client) throw new Error("GEMINI_API_KEY is not configured.");
    const resp = await client.models.generateContent({
      model: "gemini-3.7-flash",
      contents: [{ role: "user", parts: [{ text: String(rawText) }] }],
      config: {
        systemInstruction,
        temperature: 0.3,
        responseMimeType: "application/json",
      },
    });
    const cleaned = (resp.text || "").replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  };

  const tryClaude = async (key?: string) => {
    const client = getAnthropicClient(key);
    if (!client) throw new Error("ANTHROPIC_API_KEY is not configured.");
    const resp = await client.messages.create({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 1024,
      system: systemInstruction,
      temperature: 0.3,
      messages: [{ role: "user", content: String(rawText) }],
    });
    const raw = resp.content
      .map((block: any) => (block.type === 'text' ? block.text : ''))
      .join('\n');
    const cleaned = raw.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  };

  try {
    if (requestedProvider === "openrouter") {
      parsedDrill = await tryOpenRouter(apiKeyOverride, openrouterModel);
      usedProvider = "openrouter";
    } else if (requestedProvider === "gemini") {
      parsedDrill = await tryGemini(apiKeyOverride);
      usedProvider = "gemini";
    } else {
      parsedDrill = await tryClaude(apiKeyOverride);
      usedProvider = "claude";
    }
  } catch (primaryErr: any) {
    console.warn(`Primary drill AI extraction (${requestedProvider}) failed:`, primaryErr?.message || primaryErr);
    
    // Check if error is due to authentication, connection or credits
    const errStr = String(primaryErr?.message || primaryErr);
    if (errStr.includes("credit balance is too low") || errStr.includes("401") || errStr.includes("402") || errStr.includes("UNAUTHENTICATED") || errStr.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED")) {
      // Try secondary provider
      const secondaryProvider = requestedProvider === "gemini" ? "claude" : "gemini";
      try {
        if (secondaryProvider === "gemini") {
          parsedDrill = await tryGemini();
          usedProvider = "gemini";
          aiNotice = `Primary (${requestedProvider}) unavailable; auto-switched to Gemini.`;
        } else {
          parsedDrill = await tryClaude();
          usedProvider = "claude";
          aiNotice = `Primary (${requestedProvider}) unavailable; auto-switched to Claude.`;
        }
      } catch (secondaryErr: any) {
        console.warn(`Secondary drill AI extraction (${secondaryProvider}) failed:`, secondaryErr?.message || secondaryErr);
      }
    }
  }

  // If AI extraction succeeded with valid drill structure
  if (parsedDrill && parsedDrill.title && Array.isArray(parsedDrill.steps) && parsedDrill.steps.length > 0) {
    return res.json({
      drill: parsedDrill,
      provider: usedProvider,
      notice: aiNotice,
    });
  }

  // Graceful heuristic fallback: automatically parses notes into structured drill fields
  const fallbackDrill = extractDrillHeuristically(String(rawText));
  return res.json({
    drill: fallbackDrill,
    provider: "heuristic-fallback",
    notice: "Drill successfully parsed using InterchangeIQ built-in AFL extractor.",
  });
});

// Pulls a JSON object out of a model response even when the model ignores instructions and
// wraps it in markdown fences or prefaces it with prose like "Here's the diagram:". Free-tier
// models routed through OpenRouter's `openrouter/free` router are especially prone to this.
function extractJsonObject(raw: string): any {
  const stripped = (raw || "").replace(/```json|```/gi, "").trim();
  try {
    return JSON.parse(stripped);
  } catch (_err) {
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
  const requestedProvider: "claude" | "gemini" | "openrouter" = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");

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

  let parsedDiagram: any = null;
  let usedProvider = requestedProvider;

  // Helper with hard timeout so AI calls never hang the client
  const withTimeout = <T>(promise: Promise<T>, ms: number = 5500): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`AI generation timed out after ${ms}ms`)), ms)),
    ]);
  };

  const tryOpenRouter = async (key?: string, model?: string) => {
    const effectiveKey = (key || process.env.OPENROUTER_API_KEY || "").trim();
    const effectiveModel = (model || process.env.OPENROUTER_MODEL || "openrouter/free").trim();
    if (!effectiveKey) throw new Error("OPENROUTER_API_KEY is not configured.");
    const client = getOpenRouterClient(effectiveKey);
    if (!client) throw new Error("Failed to initialize OpenRouter client.");

    const apiResponse = await withTimeout(
      client.chat.completions.create({
        model: effectiveModel,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: promptText },
        ],
        temperature: 0.3,
        max_tokens: 1500,
      }),
      5000
    );

    const msg = apiResponse.choices?.[0]?.message;
    const content = (msg?.content || (msg as any)?.reasoning || "").trim();
    if (!content) {
      throw new Error(`OpenRouter model "${effectiveModel}" returned an empty response.`);
    }
    return extractJsonObject(content);
  };

  const tryGemini = async (key?: string) => {
    const effectiveKey = (key || process.env.GEMINI_API_KEY || "").trim();
    const client = getGeminiClient(effectiveKey);
    if (!client) throw new Error("GEMINI_API_KEY is not configured.");
    
    const resp = await withTimeout(
      client.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: promptText }] }],
        config: {
          systemInstruction,
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
      5000
    );
    return extractJsonObject(resp.text || "");
  };

  const tryClaude = async (key?: string) => {
    const effectiveKey = (key || process.env.ANTHROPIC_API_KEY || "").trim();
    const client = getAnthropicClient(effectiveKey);
    if (!client) throw new Error("ANTHROPIC_API_KEY is not configured.");
    const resp = await withTimeout(
      client.messages.create({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 1500,
        system: systemInstruction,
        temperature: 0.3,
        messages: [{ role: "user", content: promptText }],
      }),
      5000
    );
    const raw = resp.content
      .map((block: any) => (block.type === 'text' ? block.text : ''))
      .join('\n');
    return extractJsonObject(raw);
  };

  let primaryError: string | null = null;
  let fallbackError: string | null = null;

  try {
    if (requestedProvider === "openrouter") {
      parsedDiagram = await tryOpenRouter(apiKeyOverride, openrouterModel);
      usedProvider = "openrouter";
    } else if (requestedProvider === "gemini") {
      parsedDiagram = await tryGemini(apiKeyOverride);
      usedProvider = "gemini";
    } else {
      parsedDiagram = await tryClaude(apiKeyOverride);
      usedProvider = "claude";
    }
  } catch (err: any) {
    primaryError = err.message || String(err);
    // Cascade to other available providers if first attempt failed quickly
    if (!parsedDiagram) {
      if (requestedProvider !== "gemini") {
        try {
          parsedDiagram = await tryGemini(apiKeyOverride);
          usedProvider = "gemini";
        } catch (geminiErr: any) {
          fallbackError = (fallbackError ? fallbackError + " | " : "") + `Gemini: ${geminiErr.message || geminiErr}`;
        }
      }
      if (!parsedDiagram && requestedProvider !== "openrouter") {
        try {
          parsedDiagram = await tryOpenRouter(apiKeyOverride, openrouterModel);
          usedProvider = "openrouter";
        } catch (orErr: any) {
          fallbackError = (fallbackError ? fallbackError + " | " : "") + `OpenRouter: ${orErr.message || orErr}`;
        }
      }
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
    return res.json({ diagram: parsedDiagram, provider: usedProvider, success: true });
  }

  // Pure robust offline intelligent AFL tactical engine tailored to step context
  const buildIntelligentTacticalDiagram = () => {
    const textContext = `${title || ""} ${stepTitle || ""} ${stepContent || ""}`.toLowerCase();
    const isContest = textContext.includes("contest") || textContext.includes("1v1") || textContext.includes("pressure") || textContext.includes("tackle") || textContext.includes("opp") || textContext.includes("defender");
    const isCorridor = textContext.includes("corridor") || textContext.includes("centre") || textContext.includes("square");
    const isBoundary = textContext.includes("boundary") || textContext.includes("flank") || textContext.includes("wing") || textContext.includes("pocket");
    const isHandball = textContext.includes("handball") || textContext.includes("loop") || textContext.includes("give") || textContext.includes("quick");
    const isKick = textContext.includes("kick") || textContext.includes("lead") || textContext.includes("target") || textContext.includes("long");

    const stepIdx = typeof stepIndex === "number" ? stepIndex : 0;

    type TacticalPlayer = { label: string; x: number; y: number; kind: 'own' | 'opp' | 'coach' };

    let players: TacticalPlayer[] = [
      { label: "A", x: 260, y: 260, kind: "own" },
      { label: "B", x: 480, y: 190, kind: "own" },
      { label: "C", x: 640, y: 310, kind: "own" },
      { label: "D", x: 440, y: 390, kind: "own" },
    ];

    let cones = [
      { x: 240, y: 260 },
      { x: 480, y: 160 },
      { x: 660, y: 310 },
      { x: 440, y: 410 },
    ];

    let arrows: Array<{ path: string; color: string; dash: string }> = [];

    if (isBoundary) {
      players = [
        { label: "HB", x: 200, y: 380, kind: "own" },
        { label: "WING", x: 420, y: 320, kind: "own" },
        { label: "HF", x: 640, y: 210, kind: "own" },
        { label: "DEF", x: 450, y: 290, kind: isContest ? "opp" : "own" },
      ];
      arrows = [
        { path: "M 200 380 L 420 320", color: "#F59E0B", dash: "8 6" },
        { path: "M 420 320 L 640 210", color: "#38BDF8", dash: "" },
      ];
    } else if (isHandball) {
      // Fast triangle/diamond handball loop
      players = [
        { label: "1", x: 300, y: 260, kind: "own" },
        { label: "2", x: 450, y: 170, kind: "own" },
        { label: "3", x: 580, y: 260, kind: "own" },
        { label: "4", x: 450, y: 350, kind: "own" },
      ];
      arrows = [
        { path: "M 300 260 L 450 170", color: "#F59E0B", dash: "6 4" },
        { path: "M 450 170 L 580 260", color: "#F59E0B", dash: "6 4" },
        { path: "M 300 260 L 450 350", color: "#84CC16", dash: "" },
      ];
    } else if (isContest) {
      // 1v1 or 2v1 contest scenario
      players = [
        { label: "KICKER", x: 220, y: 260, kind: "own" },
        { label: "FWD", x: 560, y: 230, kind: "own" },
        { label: "DEF", x: 530, y: 250, kind: "opp" },
        { label: "CRUMB", x: 620, y: 340, kind: "own" },
      ];
      arrows = [
        { path: "M 220 260 L 550 230", color: "#F59E0B", dash: "8 6" },
        { path: "M 530 250 L 560 230", color: "#EF4444", dash: "" },
        { path: "M 620 340 L 560 260", color: "#38BDF8", dash: "" },
      ];
    } else {
      // Classic lead & deliver
      players = [
        { label: "P1", x: 260, y: 260, kind: "own" },
        { label: "LEAD", x: 540, y: 180, kind: "own" },
        { label: "2ND CALL", x: 620, y: 320, kind: "own" },
        { label: isContest ? "DEF" : "TARGET", x: 510, y: 210, kind: isContest ? "opp" : "own" },
      ];
      arrows = [
        { path: "M 260 260 L 540 180", color: "#F59E0B", dash: "8 6" },
        { path: "M 540 180 L 620 320", color: "#38BDF8", dash: "" },
      ];
    }

    // Adapt active player according to step
    const numSteps = Array.isArray(steps) && steps.length > 0 ? steps.length : 3;
    const ballPositions = Array.from({ length: numSteps }).map((_, idx) => {
      const p = players[idx % players.length] || { x: 450, y: 260 };
      return { x: p.x, y: p.y };
    });

    return {
      surface: "aussie",
      fieldView: (isCorridor ? "centre_square" : (isBoundary ? "half" : "centre_square")),
      cones,
      players,
      arrows,
      ballPositions,
    };
  };

  return res.json({
    diagram: buildIntelligentTacticalDiagram(),
    provider: "tactical-engine",
    success: true,
  });
});

// Global API Error Handler to always return JSON for server errors
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    return next(err);
  }
  console.error("API Error caught:", err);
  res.status(err.status || 500).json({
    error: err.message || "Server Error",
    details: err.toString()
  });
});

async function startServer() {
  // Vite middleware for development mode
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
      plugins: [
        {
          name: "disable-hmr-client-ws",
          enforce: "post",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              return {
                code: code.replace(
                  "transport.connect(createHMRHandler(handleMessage));",
                  "/* HMR WebSocket disabled in preview middleware mode */"
                ),
                map: null,
              };
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();