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
            const inviteRef = db.collection("users").doc(inviteId);
            const inviteSnap = await inviteRef.get();
            if (!inviteSnap.exists) {
                return res.status(404).json({ error: "Invitation not found or already used." });
            }
            const invite = inviteSnap.data() || {};
            if (invite.status !== "Pending") {
                return res.status(409).json({ error: "Invitation is not pending." });
            }
            const inviteEmail = String(invite.email || "").trim().toLowerCase();
            const authEmail = String(email).trim().toLowerCase();
            if (!inviteEmail || inviteEmail !== authEmail) {
                return res.status(403).json({
                    error: "This invitation is for a different email address. Sign in with the invited account.",
                });
            }
            const role = typeof invite.role === "string" && invite.role ? invite.role : "Coach";
            const teamIds = Array.isArray(invite.teamIds)
                ? invite.teamIds.filter((t) => typeof t === "string")
                : [];
            const userRef = db.collection("users").doc(uid);
            const existing = await userRef.get();
            if (existing.exists && existing.data()?.status === "Active") {
                const prev = existing.data() || {};
                const mergedTeams = Array.from(new Set([...(Array.isArray(prev.teamIds) ? prev.teamIds : []), ...teamIds]));
                await userRef.set({
                    uid,
                    email: authEmail,
                    name: name.trim(),
                    role: prev.role === "Admin" ? "Admin" : role,
                    teamIds: mergedTeams,
                    status: "Active",
                    inviteCode: invite.inviteCode || inviteId,
                    acceptedAt: firestore_1.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
            else {
                await userRef.set({
                    uid,
                    email: authEmail,
                    name: name.trim(),
                    role,
                    teamIds,
                    status: "Active",
                    inviteCode: invite.inviteCode || inviteId,
                    invitedBy: invite.invitedBy || null,
                    acceptedAt: firestore_1.FieldValue.serverTimestamp(),
                });
            }
            await inviteRef.delete();
            return res.json({
                success: true,
                uid,
                role,
                teamIds,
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