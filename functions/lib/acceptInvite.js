"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAcceptInviteRoute = registerAcceptInviteRoute;
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
if ((0, app_1.getApps)().length === 0) {
    try {
        (0, app_1.initializeApp)({ credential: (0, app_1.applicationDefault)() });
    }
    catch (err) {
        console.warn("[firebase-admin] initializeApp failed (invite accept will be unavailable):", err.message);
    }
}
function getAdminDb() {
    return (0, firestore_1.getFirestore)();
}
function getAdminAuth() {
    return (0, auth_1.getAuth)();
}
async function requireAuth(req) {
    const header = req.headers.authorization || "";
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        const err = new Error("Missing Authorization Bearer token.");
        err.status = 401;
        throw err;
    }
    try {
        const decoded = await getAdminAuth().verifyIdToken(match[1]);
        return { uid: decoded.uid, email: decoded.email };
    }
    catch {
        const err = new Error("Invalid or expired auth token.");
        err.status = 401;
        throw err;
    }
}
function normalizeAcceptedRole(raw) {
    if (typeof raw !== "string")
        return "Coach";
    const key = raw.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    if (!key || key === "provisional")
        return "Coach";
    if (key === "admin" ||
        key === "administrator" ||
        key === "super admin" ||
        key === "club admin" ||
        key === "owner") {
        return "Admin";
    }
    if (key === "head coach" || key === "senior coach")
        return "Head Coach";
    if (key === "assistant coach" || key === "asst coach" || key === "assistant") {
        return "Assistant Coach";
    }
    if (key === "coach")
        return "Coach";
    if (key === "manager" || key === "team manager")
        return "Manager";
    if (key === "player")
        return "Player";
    if (key === "parent" || key === "guardian")
        return "Parent";
    return raw.trim();
}
function sanitizeAllowedPortals(raw) {
    if (!Array.isArray(raw))
        return undefined;
    const filtered = raw.filter((p) => p === "app" || p === "training");
    return filtered.length > 0 ? Array.from(new Set(filtered)) : undefined;
}
function sanitizeAllowedFeatures(raw) {
    if (!Array.isArray(raw))
        return undefined;
    const filtered = raw.filter((f) => typeof f === "string" && f.trim().length > 0);
    return filtered.length > 0 ? Array.from(new Set(filtered)) : undefined;
}
/**
 * Registers POST /api/accept-invite on the shared Express app.
 * Call once from api-app.ts: `registerAcceptInviteRoute(app);`
 */
function registerAcceptInviteRoute(app) {
    app.post("/api/accept-invite", async (req, res) => {
        try {
            const { uid, email } = await requireAuth(req);
            const { inviteId, name } = req.body || {};
            if (!inviteId || typeof inviteId !== "string") {
                return res.status(400).json({ error: "inviteId is required." });
            }
            if (!name || typeof name !== "string" || !name.trim()) {
                return res.status(400).json({ error: "name is required." });
            }
            if (!email) {
                return res.status(400).json({ error: "Authenticated user has no email." });
            }
            const db = getAdminDb();
            let inviteRef = db.collection("users").doc(inviteId);
            let inviteSnap = await inviteRef.get();
            if (!inviteSnap.exists) {
                const byCodeSnap = await db
                    .collection("users")
                    .where("inviteCode", "==", inviteId)
                    .limit(1)
                    .get();
                if (!byCodeSnap.empty) {
                    inviteSnap = byCodeSnap.docs[0];
                    inviteRef = inviteSnap.ref;
                }
            }
            if (!inviteSnap.exists) {
                return res.status(404).json({ error: "Invitation not found or already used." });
            }
            const invite = inviteSnap.data() || {};
            if (String(invite.status || "").trim().toLowerCase() !== "pending") {
                return res.status(409).json({ error: "Invitation is not pending." });
            }
            const inviteEmail = String(invite.email || "").trim().toLowerCase();
            const authEmail = String(email).trim().toLowerCase();
            if (!inviteEmail || inviteEmail !== authEmail) {
                return res.status(403).json({
                    error: "This invitation is for a different email address. Sign in with the invited account.",
                });
            }
            const role = normalizeAcceptedRole(invite.role);
            const teamIds = Array.isArray(invite.teamIds)
                ? invite.teamIds.filter((t) => typeof t === "string" && t.trim().length > 0)
                : [];
            const invitePortals = sanitizeAllowedPortals(invite.allowedPortals);
            const inviteFeatures = sanitizeAllowedFeatures(invite.allowedFeatures);
            const userRef = db.collection("users").doc(uid);
            const existing = await userRef.get();
            if (existing.exists && String(existing.data()?.status || "").toLowerCase() === "active") {
                const prev = existing.data() || {};
                const prevRole = normalizeAcceptedRole(prev.role);
                const mergedRole = prevRole === "Admin" ? "Admin" : role;
                const mergedTeams = Array.from(new Set([...(Array.isArray(prev.teamIds) ? prev.teamIds : []), ...teamIds]));
                const prevPortals = sanitizeAllowedPortals(prev.allowedPortals);
                const mergedPortals = mergedRole === "Admin"
                    ? ["app", "training"]
                    : invitePortals || prevPortals;
                const prevFeatures = sanitizeAllowedFeatures(prev.allowedFeatures);
                const mergedFeatures = inviteFeatures || prevFeatures
                    ? Array.from(new Set([...(prevFeatures || []), ...(inviteFeatures || [])]))
                    : undefined;
                const updateDocPayload = {
                    uid,
                    email: authEmail,
                    name: name.trim(),
                    role: mergedRole,
                    teamIds: mergedTeams,
                    status: "Active",
                    inviteCode: invite.inviteCode || inviteSnap.id,
                    acceptedAt: firestore_1.FieldValue.serverTimestamp(),
                };
                if (mergedPortals)
                    updateDocPayload.allowedPortals = mergedPortals;
                if (mergedFeatures)
                    updateDocPayload.allowedFeatures = mergedFeatures;
                await userRef.set(updateDocPayload, { merge: true });
            }
            else {
                const createPayload = {
                    uid,
                    email: authEmail,
                    name: name.trim(),
                    role,
                    teamIds,
                    status: "Active",
                    inviteCode: invite.inviteCode || inviteSnap.id,
                    invitedBy: invite.invitedBy || null,
                    acceptedAt: firestore_1.FieldValue.serverTimestamp(),
                };
                if (role === "Admin") {
                    createPayload.allowedPortals = ["app", "training"];
                }
                else if (invitePortals) {
                    createPayload.allowedPortals = invitePortals;
                }
                if (inviteFeatures) {
                    createPayload.allowedFeatures = inviteFeatures;
                }
                await userRef.set(createPayload);
            }
            await inviteRef.delete();
            return res.json({
                success: true,
                uid,
                role,
                teamIds,
                allowedPortals: role === "Admin" ? ["app", "training"] : invitePortals,
                name: name.trim(),
            });
        }
        catch (err) {
            console.error("accept-invite error:", err);
            const status = err.status || 500;
            return res.status(status).json({
                error: err.message || "Failed to accept invitation",
            });
        }
    });
}
//# sourceMappingURL=acceptInvite.js.map