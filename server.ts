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

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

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

// Jarvis AI Assistant endpoint
app.post("/api/jarvis", async (req, res) => {
  const debugLogs: string[] = [];
  try {
    const { message, history, squad, drills, growthRecords, apiKeyOverride, openrouterModel } = req.body;
    let provider: "claude" | "gemini" | "openrouter" = req.body.provider === "claude" ? "claude" : (req.body.provider === "gemini" ? "gemini" : "openrouter");
    const originalProvider = provider;

    if (apiKeyOverride && typeof apiKeyOverride === "string") {
      const trimmedKey = apiKeyOverride.trim();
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
3. DATA-DRIVEN ROTATION & LINEUP RECOMMENDATIONS:
   - For every rotation swap or position assignment you recommend, append an actionable tag:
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
          const geminiResponse = await geminiClient.models.generateContent({
            model: "gemini-3.7-flash",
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
        logTrace(`[Claude] Initializing Anthropic SDK with model: claude-sonnet-5`);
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
          const claudeResponse = await claudeClient.messages.create({
            model: "claude-sonnet-5",
            max_tokens: 2048,
            system: systemInstruction,
            temperature: 0.7,
            messages: claudeContents,
          });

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

          let userAdvice = `G'day Coach! I encountered an issue connecting to the Claude API.\n\n`;
          if (errMsg.includes("credit balance is too low") || errMsg.includes("400") || errMsg.includes("402")) {
            userAdvice += `**Claude Billing Notice**: The Anthropic API credit balance is too low to fulfill the request.\n\n👉 **Instant Fix**: Toggle to the **Gemini** or **OpenRouter** provider using the buttons in the header top right! Gemini is configured and ready. Alternatively, add Anthropic API credits or set a custom key in **Admin > Jarvis Settings > API Keys**.`;
          } else if (errMsg.includes("401") || errMsg.includes("invalid x-api-key")) {
            userAdvice += `**API Key Error**: The Anthropic API key is invalid. Toggle to **Gemini** or **OpenRouter** using the header selector or enter a valid Anthropic key in **Admin > Jarvis Settings**.`;
          } else {
            userAdvice += `Details: *${errMsg.slice(0, 150)}*\n\nPlease check your key in **Admin > Jarvis Settings > API Keys**, or toggle the AI provider to **Gemini** / **OpenRouter** in the top bar.`;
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

// AI-powered drill import: converts raw pasted drill notes into a structured Drill object
app.post("/api/import-lineup", async (req, res) => {
  const debugLogs: string[] = [];
  const logTrace = (msg: string) => {
    const ts = new Date().toISOString().slice(11, 23);
    const line = `[${ts}] ${msg}`;
    debugLogs.push(line);
    console.log(`[IMPORT-LINEUP TRACE] ${line}`);
  };

  try {
    const { imageBase64, mimeType, apiKeyOverride } = req.body;
    const provider: "claude" | "gemini" = req.body.provider === "claude" ? "claude" : "gemini";

    logTrace(`Request received | Provider: ${provider.toUpperCase()} | mimeType: ${mimeType || "(none given)"}`);

    if (!imageBase64 || !String(imageBase64).trim()) {
      logTrace("ERROR: no imageBase64 present in request body.");
      return res.status(400).json({ error: "imageBase64 is required.", debugLogs });
    }
    const cleanBase64 = String(imageBase64).replace(/^data:[^;]+;base64,/, "");
    const effectiveMime = mimeType || "image/jpeg";
    logTrace(`Image payload size: ~${Math.round((cleanBase64.length * 3) / 4 / 1024)} KB (base64 length ${cleanBase64.length})`);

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

    if (!effectiveKey) {
      const missingKeyName = provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
      logTrace(`WARNING: No API key found for ${provider.toUpperCase()}.`);
      return res.status(503).json({
        error: "AI import not configured",
        details: `${missingKeyName} is not set on the server. Add a key in Admin > Jarvis Settings > API Keys, or build the lineup manually.`,
        debugLogs,
      });
    }

    const systemInstruction = `You read a photo of a physical AFL (Australian Rules Football) team-sheet / interchange whiteboard and extract the starting lineup as structured JSON.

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

    logTrace(`System prompt built (${systemInstruction.length} chars). Calling ${provider.toUpperCase()} vision API...`);

    let raw = "";
    const callStartedAt = Date.now();

    if (provider === "gemini") {
      const geminiClient = getGeminiClient(effectiveKey);
      if (!geminiClient) {
        return res.status(503).json({
          error: "AI import not configured",
          details: "GEMINI_API_KEY is not configured. Add a key in Admin > Jarvis Settings > API Keys, or set GEMINI_API_KEY in Secrets.",
          debugLogs,
        });
      }

      const geminiResponse = await geminiClient.models.generateContent({
        model: "gemini-3.7-flash",
        contents: [{
          role: "user",
          parts: [
            { inlineData: { mimeType: effectiveMime, data: cleanBase64 } },
            { text: "Extract the lineup from this team-sheet photo." },
          ],
        }],
        config: {
          systemInstruction,
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      });
      raw = geminiResponse.text || "";
      logTrace(`Gemini responded in ${Date.now() - callStartedAt}ms | Response length: ${raw.length} chars`);
    } else {
      const claudeClient = getAnthropicClient(effectiveKey);
      if (!claudeClient) {
        return res.status(503).json({
          error: "AI import not configured",
          details: "ANTHROPIC_API_KEY is not configured. Add a key in Admin > Jarvis Settings > API Keys.",
          debugLogs,
        });
      }

      const claudeResponse = await claudeClient.messages.create({
        model: "claude-sonnet-5",
        max_tokens: 2048,
        system: systemInstruction,
        temperature: 0.2,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: effectiveMime, data: cleanBase64 } },
            { type: "text", text: "Extract the lineup from this team-sheet photo." },
          ],
        }],
      });
      raw = claudeResponse.content
        .map((block: any) => (block.type === 'text' ? block.text : ''))
        .join('\n');
      logTrace(`Claude responded in ${Date.now() - callStartedAt}ms | Response length: ${raw.length} chars`);
    }

    if (!raw.trim()) {
      logTrace("WARNING: AI returned an empty response body.");
    }

    const cleaned = raw.replace(/```json|```/g, "").trim();
    logTrace(`Raw response (first 300 chars): ${cleaned.slice(0, 300)}${cleaned.length > 300 ? '...' : ''}`);

    let parsed: any;
    try {
      parsed = JSON.parse(cleaned);
      logTrace("JSON parsed successfully.");
    } catch (parseErr: any) {
      logTrace(`ERROR: JSON.parse failed — ${parseErr.message || parseErr}`);
      console.error("Import lineup JSON parse error:", parseErr, cleaned);
      return res.status(502).json({
        error: "Could not parse AI response",
        details: "The AI did not return valid JSON. Try again with a clearer, well-lit photo.",
        debugLogs,
      });
    }

    if (!Array.isArray(parsed.onField)) {
      logTrace(`ERROR: parsed response missing 'onField' array. Keys received: ${Object.keys(parsed || {}).join(', ') || '(none)'}`);
      return res.status(502).json({
        error: "Incomplete lineup extracted",
        details: "The AI response was missing on-field player data. Try again with a clearer photo.",
        debugLogs,
      });
    }
    parsed.interchange = Array.isArray(parsed.interchange) ? parsed.interchange : [];
    parsed.unplaced = Array.isArray(parsed.unplaced) ? parsed.unplaced : [];
    logTrace(`Extracted ${parsed.onField.length} on-field, ${parsed.interchange.length} interchange, ${parsed.unplaced.length} unplaced player(s).`);

    return res.json({ lineup: parsed, provider, debugLogs });
  } catch (err: any) {
    logTrace(`FATAL ERROR: ${err.message || String(err)}`);
    if (err.stack) logTrace(`Stack: ${String(err.stack).slice(0, 500)}`);
    console.error("Import lineup error:", err);

    let friendlyDetails = err.message || "An error occurred while extracting the lineup from the photo.";
    const errStr = String(err.message || err);
    if (errStr.includes("401") || errStr.includes("UNAUTHENTICATED") || errStr.includes("invalid authentication") || errStr.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED")) {
      friendlyDetails = "API Key Authentication Error: The AI API key is missing or invalid. Please configure a valid API key in Admin > Jarvis Settings > API Keys or in the platform Secrets panel.";
    } else if (errStr.includes("credit balance is too low") || errStr.includes("400") || errStr.includes("402")) {
      friendlyDetails = "Claude Account Balance Notice: Anthropic API credit balance is too low. Please switch to Gemini in the header or top bar.";
    } else if (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED") || errStr.includes("Quota")) {
      friendlyDetails = "Rate limit or quota exceeded. Please try again shortly or switch AI provider in Jarvis settings.";
    }

    return res.status(500).json({
      error: "Import lineup processing error",
      details: friendlyDetails,
      debugLogs,
    });
  }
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
      model: "claude-sonnet-5",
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
        { role: "user", content: promptText },
      ],
      temperature: 0.3,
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
      contents: [{ role: "user", parts: [{ text: promptText }] }],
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
      model: "claude-sonnet-5",
      max_tokens: 1500,
      system: systemInstruction,
      temperature: 0.3,
      messages: [{ role: "user", content: promptText }],
    });
    const raw = resp.content
      .map((block: any) => (block.type === 'text' ? block.text : ''))
      .join('\n');
    const cleaned = raw.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  };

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
    console.warn(`Primary diagram generation failed, trying backup:`, err.message || err);
    // Fallback chain
    try {
      if (requestedProvider !== "gemini") {
        parsedDiagram = await tryGemini();
        usedProvider = "gemini";
      } else {
        parsedDiagram = await tryOpenRouter();
        usedProvider = "openrouter";
      }
    } catch (fallbackErr: any) {
      console.warn("All diagram AI generation attempts failed:", fallbackErr.message || fallbackErr);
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

  return res.json({ diagram: fallbackDiagram, provider: "heuristic-fallback" });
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
      server: { middlewareMode: true },
      appType: "spa",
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
