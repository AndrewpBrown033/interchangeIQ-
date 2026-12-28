import Foundation
import WatchConnectivity
import WatchKit
import UserNotifications
import Combine
#if canImport(HealthKit)
import HealthKit
#endif

enum WatchTimerPhase: String {
    case work
    case rest
    case drill
    case alert
}

struct WatchDrillItem: Identifiable, Equatable {
    let id: String
    var title: String
    var category: String
    var durationSeconds: Double
    var workSeconds: Double
    var recoverySeconds: Double
    var rounds: Int
    var kind: String // "drill" | "timer" | "shuttle"
    var subtitle: String
    var number: Int?

    var isIntervalDrill: Bool {
        return recoverySeconds > 0 && rounds >= 1 && workSeconds > 0
    }

    var effectiveStartSeconds: Double {
        if isIntervalDrill {
            return max(5.0, workSeconds)
        }
        return max(5.0, durationSeconds)
    }
}

private struct WatchDrillTimingOverride: Codable {
    var workSeconds: Double?
    var recoverySeconds: Double?
    var rounds: Int?
    var durationSeconds: Double?
}

private struct WatchCachedDrillSpec: Codable {
    var id: String
    var title: String
    var category: String
    var durationSeconds: Double
    var workSeconds: Double
    var recoverySeconds: Double
    var rounds: Int
    var kind: String
    var subtitle: String
    var number: Int?

    func toItem() -> WatchDrillItem {
        WatchDrillItem(
            id: id,
            title: title,
            category: category,
            durationSeconds: durationSeconds,
            workSeconds: workSeconds,
            recoverySeconds: recoverySeconds,
            rounds: rounds,
            kind: kind,
            subtitle: subtitle,
            number: number
        )
    }

    static func fromItem(_ item: WatchDrillItem) -> WatchCachedDrillSpec {
        WatchCachedDrillSpec(
            id: item.id,
            title: item.title,
            category: item.category,
            durationSeconds: item.durationSeconds,
            workSeconds: item.workSeconds,
            recoverySeconds: item.recoverySeconds,
            rounds: item.rounds,
            kind: item.kind,
            subtitle: item.subtitle,
            number: item.number
        )
    }
}

private struct WatchCachedContext: Codable {
    var planName: String
    var connectedPlanId: String
    var connectedPlayerId: String
    var connectedPlayerName: String
    var connectedPlayerNumber: String
    var drills: [WatchCachedDrillSpec]
    var selectedRotationIds: [String]
}

private struct WatchHeartRateSampleRecord: Codable {
    var bpm: Int
    var timestampMs: Double
    var drillId: String
    var drillTitle: String
    var phase: String
    var round: Int

    func toDictionary() -> [String: Any] {
        return [
            "bpm": bpm,
            "timestampMs": timestampMs,
            "drillId": drillId,
            "drillTitle": drillTitle,
            "phase": phase,
            "round": round
        ]
    }
}

private struct WatchInFlightSessionBackup: Codable {
    var sessionId: String
    var startedAtMs: Double
    var drillId: String
    var drillTitle: String
    var playerId: String
    var playerName: String
    var playerNumber: String
    var planId: String
    var planName: String
    var samples: [WatchHeartRateSampleRecord]
}

private struct WatchPendingHeartRateSession: Codable {
    var sessionId: String
    var startedAtMs: Double
    var endedAtMs: Double
    var drillId: String
    var drillTitle: String
    var playerId: String
    var playerName: String
    var playerNumber: String
    var planId: String
    var planName: String
    var avgBpm: Int
    var maxBpm: Int
    var minBpm: Int
    var sampleCount: Int
    var samples: [WatchHeartRateSampleRecord]

    func toPayloadDictionary() -> [String: Any] {
        return [
            "command": "heartRateSessionSummary",
            "sessionId": sessionId,
            "startedAtMs": startedAtMs,
            "endedAtMs": endedAtMs,
            "timestampMs": endedAtMs,
            "bpm": samples.last?.bpm ?? avgBpm,
            "avgBpm": avgBpm,
            "maxBpm": maxBpm,
            "minBpm": minBpm,
            "sampleCount": sampleCount,
            "drillId": drillId,
            "drillTitle": drillTitle,
            "playerId": playerId,
            "playerName": playerName,
            "playerNumber": playerNumber,
            "planId": planId,
            "planName": planName,
            "offlineRecorded": true,
            "samples": samples.map { $0.toDictionary() }
        ]
    }
}

struct WatchSessionCompletionSummary: Identifiable {
    let id = UUID()
    let title: String
    let subtitle: String
    let elapsedSeconds: Int
    let avgBpm: Int
    let peakBpm: Int
    let sampleCount: Int
    let syncedImmediately: Bool
}

final class WatchTimerModel: NSObject, ObservableObject, WCSessionDelegate {
    @Published var isActive: Bool = false
    @Published var isRunning: Bool = false
    @Published var title: String = "Drill Timer"
    @Published var subtitle: String = "InterchangeIQ Training"
    @Published var totalSeconds: Double = 600
    @Published var pausedRemainingSeconds: Double = 600
    @Published var targetEndDate: Date? = nil
    @Published var isPhoneReachable: Bool = false
    @Published var didCompleteAlert: Bool = false

    // Interval Phase & Color-Coded Counter State
    @Published var activePhase: WatchTimerPhase = .drill
    @Published var currentRound: Int = 1
    @Published var totalRounds: Int = 1
    @Published var currentActiveDrill: WatchDrillItem? = nil

    // Drill Rotation State
    @Published var planName: String = "AFL Speed & Explosive"
    @Published var connectedPlanId: String = ""
    @Published var connectedPlayerId: String = ""
    @Published var connectedPlayerName: String = ""
    @Published var connectedPlayerNumber: String = ""
    @Published var rotationDrills: [WatchDrillItem] = []
    @Published var selectedRotationIds: [String] = []
    @Published var activeQueue: [WatchDrillItem] = []
    @Published var currentQueueIndex: Int = 0
    @Published var autoAdvanceRotation: Bool = false

    // Live Heart Rate Telemetry (Apple Watch HealthKit Workout Sensor)
    @Published var currentHeartRateBpm: Int = 0
    @Published var avgHeartRateBpm: Int = 0
    @Published var peakHeartRateBpm: Int = 0
    @Published var minHeartRateBpm: Int = 0
    @Published var heartRateSampleCount: Int = 0
    @Published var isHeartRateMonitoring: Bool = false
    @Published var heartRateStatusLabel: String = "Wrist HR Ready"
    @Published var pendingSyncCount: Int = 0
    @Published var lastSyncedLabel: String = ""

    // Simple Alert Timer Drill State
    @Published var alertTimerSeconds: Double = 300 // 5:00 default
    @Published var alertTimerLabel: String = "Alert Timer"
    @Published var alertTimerRepeat: Bool = false
    @Published var isAlertRepeatSession: Bool = false

    // Apple Workout UX State: 3-2-1 Countdown, Total Elapsed Clock & Post-Workout Summary
    @Published var isCountingDown: Bool = false
    @Published var countdownValue: Int = 3
    @Published var countdownTitle: String = ""
    @Published var lastCompletedSummary: WatchSessionCompletionSummary? = nil

    private var countdownTimer: Timer? = nil
    private var pendingCountdownAction: (() -> Void)? = nil
    private var accumulatedWorkoutElapsed: TimeInterval = 0
    private var activeRunSliceStartDate: Date? = nil

    private var didPlayCompletionHaptic: Bool = false
    private let completionNotificationId = "iiq_watch_drill_alert_done"
    private let overridesStorageKey = "iiq_watch_drill_overrides_v1"
    private let contextStorageKey = "iiq_watch_cached_context_v1"
    private let pendingSyncStorageKey = "iiq_watch_pending_hr_sessions_v1"
    private let inFlightStorageKey = "iiq_watch_inflight_hr_v1"
    private var timingOverrides: [String: WatchDrillTimingOverride] = [:]
    private var baseCatalogDrills: [WatchDrillItem] = WatchTimerModel.defaultDrills()
    private var recordedHeartRateSamples: [WatchHeartRateSampleRecord] = []
    private var pendingSyncSessions: [WatchPendingHeartRateSession] = []
    private var currentWorkoutSessionId: String = UUID().uuidString
    private var currentWorkoutStartedAtMs: Double = 0
    private var lastHeartRateStreamSentAt: Date = .distantPast
    private var lastInFlightPersistAt: Date = .distantPast
    #if canImport(HealthKit)
    private let healthStore = HKHealthStore()
    private var workoutSession: HKWorkoutSession?
    private var workoutBuilder: HKLiveWorkoutBuilder?
    #endif

    static func defaultDrills() -> [WatchDrillItem] {
        return [
            WatchDrillItem(
                id: "afl-speed-falling-start",
                title: "1. Falling Start 20m",
                category: "Acceleration",
                durationSeconds: 10,
                workSeconds: 10,
                recoverySeconds: 50,
                rounds: 6,
                kind: "shuttle",
                subtitle: "10s Work / 50s Rest · 6x",
                number: 1
            ),
            WatchDrillItem(
                id: "afl-speed-flying-20",
                title: "2. Flying 20m Sprint",
                category: "Top Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 75,
                rounds: 5,
                kind: "shuttle",
                subtitle: "15s Work / 75s Rest · 5x",
                number: 2
            ),
            WatchDrillItem(
                id: "afl-speed-curved-wing-arc",
                title: "3. Curved Wing Arc",
                category: "Top Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 45,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 45s Rest · 6x",
                number: 3
            ),
            WatchDrillItem(
                id: "afl-speed-partner-chase",
                title: "4. Partner Chase",
                category: "Reactive Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 4
            ),
            WatchDrillItem(
                id: "afl-speed-180-pivot",
                title: "5. 180° Pivot Shuttle",
                category: "Change of Direction",
                durationSeconds: 20,
                workSeconds: 20,
                recoverySeconds: 40,
                rounds: 8,
                kind: "shuttle",
                subtitle: "20s Work / 40s Rest · 8x",
                number: 5
            ),
            WatchDrillItem(
                id: "afl-speed-t-drill-box",
                title: "6. T-Drill Explosive Cuts",
                category: "Change of Direction",
                durationSeconds: 25,
                workSeconds: 25,
                recoverySeconds: 45,
                rounds: 6,
                kind: "shuttle",
                subtitle: "25s Work / 45s Rest · 6x",
                number: 6
            ),
            WatchDrillItem(
                id: "afl-speed-reactive-gate",
                title: "7. Reactive Gate Break",
                category: "Reactive Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 45,
                rounds: 8,
                kind: "shuttle",
                subtitle: "15s Work / 45s Rest · 8x",
                number: 7
            ),
            WatchDrillItem(
                id: "afl-speed-plyo-bound-sprint",
                title: "8. Bound-to-Sprint",
                category: "Elastic Power",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 8
            ),
            WatchDrillItem(
                id: "afl-speed-sled-release",
                title: "9. Resisted-to-Free Burst",
                category: "Acceleration",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 9
            ),
            WatchDrillItem(
                id: "afl-speed-stoppage-repeat",
                title: "10. Stoppage Repeat Burst",
                category: "Repeat Speed",
                durationSeconds: 30,
                workSeconds: 30,
                recoverySeconds: 30,
                rounds: 8,
                kind: "shuttle",
                subtitle: "30s Work / 30s Rest · 8x",
                number: 10
            ),
            WatchDrillItem(
                id: "watch-kick-retrieve",
                title: "11. Kick & Retrieve Shuttle",
                category: "Kicking",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 30,
                rounds: 8,
                kind: "shuttle",
                subtitle: "15s Kick / 30s Retrieve · 8x",
                number: 11
            ),
            WatchDrillItem(
                id: "watch-handball-loop",
                title: "12. Fast Handball Loop",
                category: "Handball",
                durationSeconds: 20,
                workSeconds: 20,
                recoverySeconds: 20,
                rounds: 8,
                kind: "shuttle",
                subtitle: "20s Hands / 20s Rest · 8x",
                number: 12
            ),
            WatchDrillItem(
                id: "watch-shuttle",
                title: "60s Shuttle / 30s Rest",
                category: "Running",
                durationSeconds: 60,
                workSeconds: 60,
                recoverySeconds: 30,
                rounds: 8,
                kind: "shuttle",
                subtitle: "60s Work / 30s Rest · 8x",
                number: nil
            ),
            WatchDrillItem(
                id: "watch-alert-timer",
                title: "Alert Timer Drill",
                category: "Timer",
                durationSeconds: 180,
                workSeconds: 0,
                recoverySeconds: 0,
                rounds: 1,
                kind: "timer",
                subtitle: "3 min station alert",
                number: nil
            )
        ]
    }

    override init() {
        super.init()
        loadOverrides()
        loadCachedContext()
        loadPendingSyncSessions()
        recoverInterruptedInFlightSessionIfAny()
        rebuildCatalogWithOverrides(resetSelection: selectedRotationIds.isEmpty)
        requestNotificationPermissionIfNeeded()
        activateSession()
    }

    private func loadOverrides() {
        guard let data = UserDefaults.standard.data(forKey: overridesStorageKey),
              let decoded = try? JSONDecoder().decode([String: WatchDrillTimingOverride].self, from: data) else {
            timingOverrides = [:]
            return
        }
        timingOverrides = decoded
    }

    private func saveOverrides() {
        if let encoded = try? JSONEncoder().encode(timingOverrides) {
            UserDefaults.standard.set(encoded, forKey: overridesStorageKey)
        }
    }

    private func loadCachedContext() {
        guard let data = UserDefaults.standard.data(forKey: contextStorageKey),
              let ctx = try? JSONDecoder().decode(WatchCachedContext.self, from: data) else {
            return
        }
        if !ctx.planName.isEmpty { self.planName = ctx.planName }
        self.connectedPlanId = ctx.connectedPlanId
        self.connectedPlayerId = ctx.connectedPlayerId
        self.connectedPlayerName = ctx.connectedPlayerName
        self.connectedPlayerNumber = ctx.connectedPlayerNumber
        if !ctx.drills.isEmpty {
            self.baseCatalogDrills = ctx.drills.map { $0.toItem() }
        }
        if !ctx.selectedRotationIds.isEmpty {
            self.selectedRotationIds = ctx.selectedRotationIds
        }
    }

    private func saveCachedContext() {
        let ctx = WatchCachedContext(
            planName: planName,
            connectedPlanId: connectedPlanId,
            connectedPlayerId: connectedPlayerId,
            connectedPlayerName: connectedPlayerName,
            connectedPlayerNumber: connectedPlayerNumber,
            drills: baseCatalogDrills.map { WatchCachedDrillSpec.fromItem($0) },
            selectedRotationIds: selectedRotationIds
        )
        if let encoded = try? JSONEncoder().encode(ctx) {
            UserDefaults.standard.set(encoded, forKey: contextStorageKey)
        }
    }

    private func loadPendingSyncSessions() {
        guard let data = UserDefaults.standard.data(forKey: pendingSyncStorageKey),
              let decoded = try? JSONDecoder().decode([WatchPendingHeartRateSession].self, from: data) else {
            pendingSyncSessions = []
            pendingSyncCount = 0
            return
        }
        pendingSyncSessions = decoded
        pendingSyncCount = decoded.count
    }

    private func savePendingSyncSessions() {
        pendingSyncCount = pendingSyncSessions.count
        if let encoded = try? JSONEncoder().encode(pendingSyncSessions) {
            UserDefaults.standard.set(encoded, forKey: pendingSyncStorageKey)
        }
    }

    private func recoverInterruptedInFlightSessionIfAny() {
        guard let data = UserDefaults.standard.data(forKey: inFlightStorageKey),
              let backup = try? JSONDecoder().decode(WatchInFlightSessionBackup.self, from: data),
              !backup.samples.isEmpty else {
            UserDefaults.standard.removeObject(forKey: inFlightStorageKey)
            return
        }
        let bpms = backup.samples.map { $0.bpm }
        let avg = Int((Double(bpms.reduce(0, +)) / Double(max(1, bpms.count))).rounded())
        let summary = WatchPendingHeartRateSession(
            sessionId: backup.sessionId,
            startedAtMs: backup.startedAtMs,
            endedAtMs: backup.samples.last?.timestampMs ?? Date().timeIntervalSince1970 * 1000.0,
            drillId: backup.drillId,
            drillTitle: backup.drillTitle,
            playerId: backup.playerId,
            playerName: backup.playerName,
            playerNumber: backup.playerNumber,
            planId: backup.planId,
            planName: backup.planName,
            avgBpm: avg,
            maxBpm: bpms.max() ?? avg,
            minBpm: bpms.min() ?? avg,
            sampleCount: bpms.count,
            samples: Array(backup.samples.suffix(240))
        )
        if !pendingSyncSessions.contains(where: { $0.sessionId == summary.sessionId }) {
            pendingSyncSessions.append(summary)
            savePendingSyncSessions()
        }
        UserDefaults.standard.removeObject(forKey: inFlightStorageKey)
    }

    private func persistInFlightBackupIfNeeded(force: Bool = false) {
        let now = Date()
        if !force && now.timeIntervalSince(lastInFlightPersistAt) < 5.0 {
            return
        }
        lastInFlightPersistAt = now
        if recordedHeartRateSamples.isEmpty {
            UserDefaults.standard.removeObject(forKey: inFlightStorageKey)
            return
        }
        let backup = WatchInFlightSessionBackup(
            sessionId: currentWorkoutSessionId,
            startedAtMs: currentWorkoutStartedAtMs > 0 ? currentWorkoutStartedAtMs : (recordedHeartRateSamples.first?.timestampMs ?? now.timeIntervalSince1970 * 1000.0),
            drillId: currentActiveDrill?.id ?? "",
            drillTitle: title,
            playerId: connectedPlayerId,
            playerName: connectedPlayerName,
            playerNumber: connectedPlayerNumber,
            planId: connectedPlanId,
            planName: planName,
            samples: Array(recordedHeartRateSamples.suffix(240))
        )
        if let encoded = try? JSONEncoder().encode(backup) {
            UserDefaults.standard.set(encoded, forKey: inFlightStorageKey)
        }
    }

    private func applyOverride(to drill: WatchDrillItem) -> WatchDrillItem {
        guard let ov = timingOverrides[drill.id] else { return drill }
        var updated = drill
        if let w = ov.workSeconds { updated.workSeconds = max(5.0, w) }
        if let r = ov.recoverySeconds { updated.recoverySeconds = max(0.0, r) }
        if let rds = ov.rounds { updated.rounds = max(1, min(30, rds)) }
        if let d = ov.durationSeconds { updated.durationSeconds = max(5.0, d) }
        if updated.isIntervalDrill {
            updated.subtitle = "\(Int(updated.workSeconds))s Work / \(Int(updated.recoverySeconds))s Rest · \(updated.rounds)x"
        }
        return updated
    }

    private func rebuildCatalogWithOverrides(resetSelection: Bool) {
        let merged = baseCatalogDrills.map { applyOverride(to: $0) }
        let oldIds = Set(self.rotationDrills.map { $0.id })
        self.rotationDrills = merged
        if resetSelection || self.selectedRotationIds.isEmpty {
            self.selectedRotationIds = merged.map { $0.id }
        } else {
            let validIds = Set(merged.map { $0.id })
            let preserved = self.selectedRotationIds.filter { validIds.contains($0) }
            let newlyAdded = merged.map { $0.id }.filter { !oldIds.contains($0) }
            self.selectedRotationIds = preserved.isEmpty ? merged.map { $0.id } : preserved + newlyAdded
        }
    }

    func drill(for id: String) -> WatchDrillItem? {
        return rotationDrills.first(where: { $0.id == id })
    }

    func hasCustomTimingOverride(for drillId: String) -> Bool {
        return timingOverrides[drillId] != nil
    }

    func adjustDrillWorkOrDuration(drillId: String, by deltaSeconds: Double) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        if current.isIntervalDrill || current.workSeconds > 0 {
            let nextWork = min(600.0, max(5.0, current.workSeconds + deltaSeconds))
            ov.workSeconds = nextWork
            ov.durationSeconds = nextWork
        } else {
            let nextDur = min(3600.0, max(10.0, current.durationSeconds + deltaSeconds))
            ov.durationSeconds = nextDur
        }
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func adjustDrillRestSeconds(drillId: String, by deltaSeconds: Double) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        if current.workSeconds <= 0 {
            ov.workSeconds = max(10.0, min(600.0, current.durationSeconds))
            ov.rounds = max(1, current.rounds)
        }
        let nextRest = min(600.0, max(0.0, current.recoverySeconds + deltaSeconds))
        ov.recoverySeconds = nextRest
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func adjustDrillRounds(drillId: String, by delta: Int) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        ov.rounds = min(30, max(1, current.rounds + delta))
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func resetDrillTiming(drillId: String) {
        timingOverrides.removeValue(forKey: drillId)
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    var selectedRotationDrills: [WatchDrillItem] {
        let selectedSet = Set(selectedRotationIds)
        return rotationDrills.filter { selectedSet.contains($0.id) }
    }

    var hasNextInRotation: Bool {
        return activeQueue.count > 1 && (currentQueueIndex + 1) < activeQueue.count
    }

    var nextDrillItem: WatchDrillItem? {
        guard hasNextInRotation else { return nil }
        return activeQueue[currentQueueIndex + 1]
    }

    var rotationBadgeText: String? {
        if let active = currentActiveDrill, active.isIntervalDrill {
            let phaseTag = activePhase == .rest ? "REST" : "WORK"
            if activeQueue.count > 1 {
                return "\(phaseTag) · R\(currentRound)/\(totalRounds) · D\(currentQueueIndex + 1)/\(activeQueue.count)"
            }
            return "\(phaseTag) · ROUND \(currentRound)/\(totalRounds)"
        }
        if activePhase == .alert {
            return isAlertRepeatSession ? "ALERT LOOP" : "ALERT TIMER"
        }
        if activeQueue.count > 1 {
            return "DRILL \(currentQueueIndex + 1) OF \(activeQueue.count)"
        }
        return nil
    }

    func toggleDrillInRotation(_ drill: WatchDrillItem) {
        if let idx = selectedRotationIds.firstIndex(of: drill.id) {
            selectedRotationIds.remove(at: idx)
        } else {
            selectedRotationIds.append(drill.id)
        }
        saveCachedContext()
        WKInterfaceDevice.current().play(.click)
    }

    func selectAllRotationDrills() {
        selectedRotationIds = rotationDrills.map { $0.id }
        saveCachedContext()
        WKInterfaceDevice.current().play(.click)
    }

    func clearRotationDrills() {
        selectedRotationIds = []
        saveCachedContext()
        WKInterfaceDevice.current().play(.click)
    }

    func adjustAlertTimerSeconds(by delta: Double) {
        let updated = alertTimerSeconds + delta
        alertTimerSeconds = min(3600, max(15, updated))
        WKInterfaceDevice.current().play(.click)
    }

    func setAlertTimerPreset(_ seconds: Double) {
        alertTimerSeconds = min(3600, max(15, seconds))
        WKInterfaceDevice.current().play(.click)
    }

    func addAlertTimerToRotation() {
        let customId = "watch-alert-\(Int(Date().timeIntervalSince1970))"
        let mins = Int(alertTimerSeconds) / 60
        let secs = Int(alertTimerSeconds) % 60
        let durationLabel = secs == 0 ? "\(mins) min alert" : String(format: "%d:%02d alert", mins, secs)
        let item = WatchDrillItem(
            id: customId,
            title: alertTimerLabel,
            category: "Timer",
            durationSeconds: alertTimerSeconds,
            workSeconds: 0,
            recoverySeconds: 0,
            rounds: 1,
            kind: "timer",
            subtitle: durationLabel,
            number: nil
        )
        baseCatalogDrills.append(item)
        rebuildCatalogWithOverrides(resetSelection: false)
        if !selectedRotationIds.contains(customId) {
            selectedRotationIds.append(customId)
        }
        WKInterfaceDevice.current().play(.success)
    }

    func startAlertTimerDrill() {
        startWithThreeTwoOneCountdown(label: alertTimerLabel) { [weak self] in
            self?.beginAlertTimerDrillImmediately()
        }
    }

    private func beginAlertTimerDrillImmediately() {
        let safeSec = max(15.0, alertTimerSeconds)
        let item = WatchDrillItem(
            id: "watch-alert-timer",
            title: alertTimerLabel,
            category: "Timer",
            durationSeconds: safeSec,
            workSeconds: 0,
            recoverySeconds: 0,
            rounds: 1,
            kind: "timer",
            subtitle: alertTimerRepeat ? "Repeat Alert Timer" : "Alert Timer",
            number: nil
        )
        self.activeQueue = [item]
        self.currentQueueIndex = 0
        self.isAlertRepeatSession = alertTimerRepeat
        resetWorkoutElapsedClock()
        launchWatchDrill(item, notifyPhone: true)
    }

    func startSelectedRotation() {
        let queue = selectedRotationDrills.isEmpty ? rotationDrills : selectedRotationDrills
        guard let first = queue.first else { return }
        startWithThreeTwoOneCountdown(label: queue.count > 1 ? "Rotation (\(queue.count))" : first.title) { [weak self] in
            guard let self = self else { return }
            self.activeQueue = queue
            self.currentQueueIndex = 0
            self.isAlertRepeatSession = false
            self.resetWorkoutElapsedClock()
            self.launchWatchDrill(first, notifyPhone: true)
        }
    }

    func startSingleDrill(_ drill: WatchDrillItem) {
        let fresh = self.drill(for: drill.id) ?? drill
        startWithThreeTwoOneCountdown(label: fresh.title) { [weak self] in
            guard let self = self else { return }
            let queue = self.selectedRotationDrills
            if let idx = queue.firstIndex(where: { $0.id == fresh.id }) {
                self.activeQueue = queue
                self.currentQueueIndex = idx
            } else {
                self.activeQueue = [fresh]
                self.currentQueueIndex = 0
            }
            self.isAlertRepeatSession = false
            self.resetWorkoutElapsedClock()
            self.launchWatchDrill(fresh, notifyPhone: true)
        }
    }

    private func startWithThreeTwoOneCountdown(label: String, action: @escaping () -> Void) {
        countdownTimer?.invalidate()
        lastCompletedSummary = nil
        pendingCountdownAction = action
        countdownTitle = label
        countdownValue = 3
        isCountingDown = true
        WKInterfaceDevice.current().play(.click)

        countdownTimer = Timer.scheduledTimer(withTimeInterval: 0.85, repeats: true) { [weak self] timer in
            DispatchQueue.main.async {
                guard let self = self else {
                    timer.invalidate()
                    return
                }
                if self.countdownValue > 1 {
                    self.countdownValue -= 1
                    WKInterfaceDevice.current().play(.click)
                } else {
                    timer.invalidate()
                    self.countdownTimer = nil
                    let exec = self.pendingCountdownAction
                    self.pendingCountdownAction = nil
                    self.isCountingDown = false
                    exec?()
                }
            }
        }
    }

    func skipCountdownAndStartNow() {
        countdownTimer?.invalidate()
        countdownTimer = nil
        let exec = pendingCountdownAction
        pendingCountdownAction = nil
        isCountingDown = false
        exec?()
    }

    func cancelCountdown() {
        countdownTimer?.invalidate()
        countdownTimer = nil
        pendingCountdownAction = nil
        isCountingDown = false
        WKInterfaceDevice.current().play(.failure)
    }

    func dismissCompletionSummary() {
        lastCompletedSummary = nil
    }

    private func resetWorkoutElapsedClock() {
        accumulatedWorkoutElapsed = 0
        activeRunSliceStartDate = Date()
    }

    private func pauseWorkoutElapsedClock(at now: Date = Date()) {
        if let start = activeRunSliceStartDate {
            accumulatedWorkoutElapsed += max(0, now.timeIntervalSince(start))
            activeRunSliceStartDate = nil
        }
    }

    private func resumeWorkoutElapsedClock(at now: Date = Date()) {
        if activeRunSliceStartDate == nil {
            activeRunSliceStartDate = now
        }
    }

    func workoutElapsedSeconds(at now: Date) -> Int {
        var total = accumulatedWorkoutElapsed
        if isRunning, let start = activeRunSliceStartDate {
            total += max(0, now.timeIntervalSince(start))
        }
        return max(0, Int(total.rounded(.down)))
    }

    var currentHeartRateZoneInfo: (zone: Int, label: String) {
        let bpm = currentHeartRateBpm
        guard bpm > 0 else { return (1, "Zone 1 · Ready") }
        let pct = Double(bpm) / 195.0
        if pct >= 0.90 { return (5, "Zone 5 · Peak") }
        if pct >= 0.80 { return (4, "Zone 4 · Threshold") }
        if pct >= 0.70 { return (3, "Zone 3 · Aerobic") }
        if pct >= 0.60 { return (2, "Zone 2 · Moderate") }
        return (1, "Zone 1 · Warm Up")
    }

    func advanceToNextDrillInRotation() {
        guard hasNextInRotation else {
            endTimer()
            return
        }
        let nextIdx = currentQueueIndex + 1
        currentQueueIndex = nextIdx
        let nextItem = self.drill(for: activeQueue[nextIdx].id) ?? activeQueue[nextIdx]
        launchWatchDrill(nextItem, notifyPhone: true)
    }

    func skipIntervalPhase() {
        guard let active = currentActiveDrill, active.isIntervalDrill else {
            advanceToNextDrillInRotation()
            return
        }
        if activePhase == .work {
            startIntervalRestPhase(for: active, round: currentRound)
        } else if currentRound < totalRounds {
            let nextRound = currentRound + 1
            startIntervalWorkPhase(for: active, round: nextRound)
        } else {
            completeIntervalDrill(for: active)
        }
    }

    func adjustActiveRemaining(by deltaSeconds: Double) {
        guard isActive else { return }
        let now = Date()
        let currentRem = Double(remainingSeconds(at: now))
        let nextRem = min(3600.0, max(5.0, currentRem + deltaSeconds))
        self.pausedRemainingSeconds = nextRem
        if nextRem > totalSeconds {
            self.totalSeconds = nextRem
        }
        if isRunning {
            self.targetEndDate = now.addingTimeInterval(nextRem)
            scheduleCompletionNotification(in: nextRem, title: self.title)
        }
        WKInterfaceDevice.current().play(.click)
    }

    func repeatCurrentTimer() {
        if let active = currentActiveDrill {
            launchWatchDrill(active, notifyPhone: true)
            return
        }
        let total = max(5.0, totalSeconds)
        self.pausedRemainingSeconds = total
        self.targetEndDate = Date().addingTimeInterval(total)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: total, title: self.title)
        WKInterfaceDevice.current().play(.start)
        sendCommand("play")
    }

    private func launchWatchDrill(_ drill: WatchDrillItem, notifyPhone: Bool) {
        let resolved = self.drill(for: drill.id) ?? drill
        self.currentActiveDrill = resolved

        if resolved.isIntervalDrill {
            self.totalRounds = max(1, resolved.rounds)
            startIntervalWorkPhase(for: resolved, round: 1)
        } else {
            let total = resolved.effectiveStartSeconds
            self.activePhase = resolved.kind == "timer" ? .alert : .drill
            self.currentRound = 1
            self.totalRounds = 1
            self.title = resolved.title
            self.subtitle = resolved.subtitle.isEmpty ? resolved.category : resolved.subtitle
            self.totalSeconds = total
            self.pausedRemainingSeconds = total
            self.targetEndDate = Date().addingTimeInterval(total)
            self.isActive = true
            self.isRunning = true
            self.didPlayCompletionHaptic = false
            self.didCompleteAlert = false
            scheduleCompletionNotification(in: total, title: resolved.title)
            WKInterfaceDevice.current().play(.start)
        }

        resumeWorkoutElapsedClock()
        startHeartRateWorkoutIfNeeded(resetStats: false)

        if notifyPhone {
            sendCommand("selectDrill", extra: [
                "drillId": resolved.id,
                "title": resolved.title,
                "durationSeconds": resolved.effectiveStartSeconds
            ])
        }
    }

    private func startIntervalWorkPhase(for drill: WatchDrillItem, round: Int) {
        let workSec = max(5.0, drill.workSeconds)
        self.activePhase = .work
        self.currentRound = round
        self.totalRounds = max(1, drill.rounds)
        self.title = drill.title
        self.subtitle = "Work · Round \(round)/\(self.totalRounds)"
        self.totalSeconds = workSec
        self.pausedRemainingSeconds = workSec
        self.targetEndDate = Date().addingTimeInterval(workSec)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: workSec, title: "\(drill.title) Work R\(round)")
        WKInterfaceDevice.current().play(.start)
    }

    private func startIntervalRestPhase(for drill: WatchDrillItem, round: Int) {
        let restSec = max(5.0, drill.recoverySeconds)
        self.activePhase = .rest
        self.currentRound = round
        self.totalRounds = max(1, drill.rounds)
        self.title = drill.title
        self.subtitle = "Rest Recovery · Round \(round)/\(self.totalRounds)"
        self.totalSeconds = restSec
        self.pausedRemainingSeconds = restSec
        self.targetEndDate = Date().addingTimeInterval(restSec)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: restSec, title: "\(drill.title) Rest Done")
        WKInterfaceDevice.current().play(.notification)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            WKInterfaceDevice.current().play(.success)
        }
    }

    private func completeIntervalDrill(for drill: WatchDrillItem) {
        isRunning = false
        pausedRemainingSeconds = 0
        targetEndDate = nil
        didCompleteAlert = true
        cancelCompletionNotification()

        WKInterfaceDevice.current().play(.notification)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            WKInterfaceDevice.current().play(.success)
        }

        if autoAdvanceRotation && hasNextInRotation {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                guard let self = self, self.isActive else { return }
                self.advanceToNextDrillInRotation()
            }
        }
    }

    func activateSession() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    func requestSyncFromPhone() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.activationState != .activated {
            session.activate()
        }
        isPhoneReachable = session.isReachable
        flushPendingSessionsToPhone()
        if session.isReachable {
            session.sendMessage(["request": "state"], replyHandler: { [weak self] reply in
                DispatchQueue.main.async {
                    self?.applyPayload(reply)
                }
            }, errorHandler: nil)
        } else if !session.receivedApplicationContext.isEmpty {
            applyPayload(session.receivedApplicationContext)
        }
    }

    func remainingSeconds(at now: Date) -> Int {
        guard isActive else { return 0 }
        if isRunning, let end = targetEndDate {
            return max(0, Int(ceil(end.timeIntervalSince(now))))
        }
        return max(0, Int(ceil(pausedRemainingSeconds)))
    }

    func progressFraction(at now: Date) -> Double {
        let total = max(1.0, totalSeconds)
        let rem = Double(remainingSeconds(at: now))
        return min(1.0, max(0.0, rem / total))
    }

    func checkCompletionHaptic(at now: Date) {
        guard isActive, isRunning else { return }
        if remainingSeconds(at: now) <= 0 && !didPlayCompletionHaptic {
            didPlayCompletionHaptic = true

            // Interval Drills: automatically step Work -> Rest -> Next Round!
            if let active = currentActiveDrill, active.isIntervalDrill {
                if activePhase == .work {
                    startIntervalRestPhase(for: active, round: currentRound)
                    return
                } else if activePhase == .rest {
                    if currentRound < totalRounds {
                        startIntervalWorkPhase(for: active, round: currentRound + 1)
                    } else {
                        completeIntervalDrill(for: active)
                    }
                    return
                }
            }

            isRunning = false
            pausedRemainingSeconds = 0
            targetEndDate = nil
            didCompleteAlert = true
            cancelCompletionNotification()

            WKInterfaceDevice.current().play(.notification)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                WKInterfaceDevice.current().play(.success)
            }

            if isAlertRepeatSession {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
                    guard let self = self, self.isActive, self.isAlertRepeatSession else { return }
                    self.repeatCurrentTimer()
                }
            } else if autoAdvanceRotation && hasNextInRotation {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                    guard let self = self, self.isActive else { return }
                    self.advanceToNextDrillInRotation()
                }
            }
        }
    }

    func togglePauseResume() {
        guard isActive else { return }
        let now = Date()
        if isRunning {
            pauseWorkoutElapsedClock(at: now)
            pausedRemainingSeconds = Double(remainingSeconds(at: now))
            targetEndDate = nil
            isRunning = false
            cancelCompletionNotification()
            WKInterfaceDevice.current().play(.stop)
            sendCommand("pause")
        } else {
            resumeWorkoutElapsedClock(at: now)
            let startRem = pausedRemainingSeconds > 0 ? pausedRemainingSeconds : totalSeconds
            pausedRemainingSeconds = startRem
            targetEndDate = now.addingTimeInterval(startRem)
            isRunning = true
            didPlayCompletionHaptic = false
            didCompleteAlert = false
            scheduleCompletionNotification(in: startRem, title: title)
            WKInterfaceDevice.current().play(.start)
            sendCommand("play")
        }
    }

    func endTimer() {
        let now = Date()
        pauseWorkoutElapsedClock(at: now)
        let finalElapsed = workoutElapsedSeconds(at: now)
        let summaryTitle = title
        let summarySubtitle = connectedAthleteDisplayLabel.isEmpty ? planName : connectedAthleteDisplayLabel
        let summaryAvg = avgHeartRateBpm
        let summaryPeak = peakHeartRateBpm
        let summarySamples = heartRateSampleCount
        let wasReachable = isPhoneReachable

        stopHeartRateWorkoutAndSendSummary()
        isActive = false
        isRunning = false
        isAlertRepeatSession = false
        currentActiveDrill = nil
        activePhase = .drill
        currentRound = 1
        totalRounds = 1
        targetEndDate = nil
        pausedRemainingSeconds = totalSeconds
        didPlayCompletionHaptic = false
        didCompleteAlert = false
        cancelCompletionNotification()
        accumulatedWorkoutElapsed = 0
        activeRunSliceStartDate = nil
        WKInterfaceDevice.current().play(.failure)
        sendCommand("end")

        if finalElapsed >= 2 || summarySamples > 0 {
            lastCompletedSummary = WatchSessionCompletionSummary(
                title: summaryTitle,
                subtitle: summarySubtitle,
                elapsedSeconds: finalElapsed,
                avgBpm: summaryAvg,
                peakBpm: summaryPeak,
                sampleCount: summarySamples,
                syncedImmediately: wasReachable
            )
        }
    }

    private func requestNotificationPermissionIfNeeded() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func scheduleCompletionNotification(in seconds: Double, title: String) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [completionNotificationId])

        guard seconds >= 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "\(title)"
        if activePhase == .work {
            content.body = "Work block done! Switch to recovery."
        } else if activePhase == .rest {
            content.body = currentRound < totalRounds ? "Rest done! Next round GO!" : "All rounds complete!"
        } else if let nextItem = nextDrillItem {
            content.body = "Time's up! Next drill: \(nextItem.title)"
        } else {
            content.body = "Timer block finished."
        }
        content.sound = .default

        let trigger = UNTimeIntervalNotificationTrigger(
            timeInterval: max(1, seconds),
            repeats: false
        )
        let req = UNNotificationRequest(
            identifier: completionNotificationId,
            content: content,
            trigger: trigger
        )
        center.add(req, withCompletionHandler: nil)
    }

    private func cancelCompletionNotification() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(
            withIdentifiers: [completionNotificationId]
        )
    }

    private func sendCommand(_ command: String, extra: [String: Any] = [:]) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        var payload: [String: Any] = ["command": command]
        for (k, v) in extra {
            payload[k] = v
        }
        if session.isReachable {
            session.sendMessage(payload, replyHandler: nil, errorHandler: { _ in
                session.transferUserInfo(payload)
            })
        } else if session.activationState == .activated {
            session.transferUserInfo(payload)
        }
    }

    private func applyPayload(_ payload: [String: Any]) {
        if let incomingPlanName = payload["planName"] as? String, !incomingPlanName.isEmpty {
            self.planName = incomingPlanName
        }
        if let incomingPlanId = payload["planId"] as? String {
            self.connectedPlanId = incomingPlanId
        }
        if let incomingPlayerId = payload["playerId"] as? String {
            self.connectedPlayerId = incomingPlayerId
        }
        if let incomingPlayerName = payload["playerName"] as? String {
            self.connectedPlayerName = incomingPlayerName
        }
        if let incomingPlayerNumber = payload["playerNumber"] as? String {
            self.connectedPlayerNumber = incomingPlayerNumber
        }
        if let rawDrills = payload["drills"] as? [[String: Any]], !rawDrills.isEmpty {
            let parsed = rawDrills.compactMap { item -> WatchDrillItem? in
                guard let id = item["id"] as? String,
                      let drillTitle = item["title"] as? String else { return nil }
                let category = (item["category"] as? String) ?? "Drill"
                let kind = (item["kind"] as? String) ?? "drill"
                let subtitle = (item["subtitle"] as? String) ?? ""
                let duration = max(5.0, (item["durationSeconds"] as? NSNumber)?.doubleValue ?? (item["durationSeconds"] as? Double) ?? 600.0)
                let workSec = max(0.0, (item["workSeconds"] as? NSNumber)?.doubleValue ?? 0.0)
                let recSec = max(0.0, (item["recoverySeconds"] as? NSNumber)?.doubleValue ?? 0.0)
                let roundsVal = max(1, (item["rounds"] as? NSNumber)?.intValue ?? 1)
                let numVal = (item["number"] as? NSNumber)?.intValue
                return WatchDrillItem(
                    id: id,
                    title: drillTitle,
                    category: category,
                    durationSeconds: duration,
                    workSeconds: workSec,
                    recoverySeconds: recSec,
                    rounds: roundsVal,
                    kind: kind,
                    subtitle: subtitle,
                    number: numVal
                )
            }
            if !parsed.isEmpty {
                self.baseCatalogDrills = parsed
                rebuildCatalogWithOverrides(resetSelection: false)
            }
        }
        saveCachedContext()

        guard let active = payload["active"] as? Bool else { return }
        let incomingTitle = (payload["title"] as? String) ?? "Drill Timer"
        let incomingSubtitle = (payload["subtitle"] as? String) ?? "InterchangeIQ Training"
        let incomingTotal = max(1.0, (payload["totalSeconds"] as? NSNumber)?.doubleValue ?? 600.0)
        let incomingRemaining = max(0.0, (payload["remainingSeconds"] as? NSNumber)?.doubleValue ?? incomingTotal)
        let incomingRunning = (payload["running"] as? Bool) ?? false

        if !active {
            self.stopHeartRateWorkoutAndSendSummary()
            self.isActive = false
            self.isRunning = false
            self.isAlertRepeatSession = false
            self.targetEndDate = nil
            self.didPlayCompletionHaptic = false
            self.accumulatedWorkoutElapsed = 0
            self.activeRunSliceStartDate = nil
            self.cancelCompletionNotification()
            return
        }

        let wasActive = self.isActive
        self.title = incomingTitle
        self.subtitle = incomingSubtitle
        self.totalSeconds = incomingTotal
        self.isActive = true
        self.isRunning = incomingRunning
        self.didCompleteAlert = false

        if incomingRunning {
            if !wasActive {
                self.resetWorkoutElapsedClock()
            } else {
                self.resumeWorkoutElapsedClock()
            }
            self.startHeartRateWorkoutIfNeeded(resetStats: false)
        } else {
            self.pauseWorkoutElapsedClock()
        }

        if incomingSubtitle.lowercased().contains("rest") || incomingSubtitle.lowercased().contains("recovery") {
            self.activePhase = .rest
        } else if incomingSubtitle.lowercased().contains("work") || incomingSubtitle.lowercased().contains("shuttle") {
            self.activePhase = .work
        } else if incomingSubtitle.lowercased().contains("alert") {
            self.activePhase = .alert
        } else {
            self.activePhase = .drill
        }

        if let incomingDrillId = payload["drillId"] as? String, !incomingDrillId.isEmpty {
            let queue = self.selectedRotationDrills.isEmpty ? self.rotationDrills : self.selectedRotationDrills
            if let idx = queue.firstIndex(where: { $0.id == incomingDrillId }) {
                self.activeQueue = queue
                self.currentQueueIndex = idx
                self.currentActiveDrill = queue[idx]
            }
        }

        if incomingRunning {
            if let targetEndMs = payload["targetEndMs"] as? Double, targetEndMs > 0 {
                self.targetEndDate = Date(timeIntervalSince1970: targetEndMs / 1000.0)
            } else {
                self.targetEndDate = Date().addingTimeInterval(incomingRemaining)
            }
            self.pausedRemainingSeconds = incomingRemaining
            self.didPlayCompletionHaptic = false
            self.scheduleCompletionNotification(in: incomingRemaining, title: incomingTitle)
        } else {
            self.targetEndDate = nil
            self.pausedRemainingSeconds = incomingRemaining
            self.cancelCompletionNotification()
        }
    }

    // MARK: - WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async {
            self.isPhoneReachable = session.isReachable
            if !session.receivedApplicationContext.isEmpty {
                self.applyPayload(session.receivedApplicationContext)
            }
            if activationState == .activated {
                self.flushPendingSessionsToPhone()
            }
            if session.isReachable {
                self.requestSyncFromPhone()
            }
        }
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        DispatchQueue.main.async {
            self.isPhoneReachable = session.isReachable
            if session.isReachable {
                self.flushPendingSessionsToPhone()
                self.requestSyncFromPhone()
            }
        }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        DispatchQueue.main.async {
            self.applyPayload(applicationContext)
        }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        DispatchQueue.main.async {
            self.applyPayload(message)
        }
    }

    func session(_ session: WCSession, didFinish userInfoTransfer: WCSessionUserInfoTransfer, error: Error?) {
        guard error == nil,
              let deliveredSessionId = userInfoTransfer.userInfo["sessionId"] as? String else {
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.removePendingSession(id: deliveredSessionId)
            self.lastSyncedLabel = "Synced offline session"
        }
    }

    // MARK: - Live Wrist Heart Rate Monitoring (HealthKit Workout Session)

    var connectedAthleteDisplayLabel: String {
        if connectedPlayerName.isEmpty {
            return ""
        }
        if connectedPlayerNumber.isEmpty {
            return connectedPlayerName
        }
        return "#\(connectedPlayerNumber) \(connectedPlayerName)"
    }

    func startHeartRateWorkoutIfNeeded(resetStats: Bool = false) {
        if resetStats || currentWorkoutStartedAtMs <= 0 {
            currentWorkoutSessionId = UUID().uuidString
            currentWorkoutStartedAtMs = Date().timeIntervalSince1970 * 1000.0
        }
        if resetStats {
            currentHeartRateBpm = 0
            avgHeartRateBpm = 0
            peakHeartRateBpm = 0
            minHeartRateBpm = 0
            heartRateSampleCount = 0
            recordedHeartRateSamples = []
            UserDefaults.standard.removeObject(forKey: inFlightStorageKey)
        }

        #if canImport(HealthKit)
        guard HKHealthStore.isHealthDataAvailable() else {
            heartRateStatusLabel = "HR Sensor Unavailable"
            return
        }
        if workoutSession != nil {
            isHeartRateMonitoring = true
            return
        }

        var shareSet = Set<HKSampleType>()
        shareSet.insert(HKObjectType.workoutType())
        var readSet = Set<HKObjectType>()
        readSet.insert(HKObjectType.workoutType())
        if let hrType = HKObjectType.quantityType(forIdentifier: .heartRate) {
            readSet.insert(hrType)
        }

        heartRateStatusLabel = "Starting Wrist HR..."
        healthStore.requestAuthorization(toShare: shareSet, read: readSet) { [weak self] granted, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                guard granted else {
                    self.heartRateStatusLabel = "Allow Health HR Access"
                    return
                }
                self.beginHKWorkoutSession()
            }
        }
        #else
        heartRateStatusLabel = "HealthKit Unavailable"
        #endif
    }

    func stopHeartRateWorkoutAndSendSummary() {
        #if canImport(HealthKit)
        if let session = workoutSession, let builder = workoutBuilder {
            let endDate = Date()
            session.end()
            builder.endCollection(withEnd: endDate) { [weak self] _, _ in
                builder.finishWorkout { _, _ in
                    DispatchQueue.main.async {
                        self?.sendHeartRateSessionSummaryToPhone()
                    }
                }
            }
            workoutSession = nil
            workoutBuilder = nil
        } else {
            sendHeartRateSessionSummaryToPhone()
        }
        #else
        sendHeartRateSessionSummaryToPhone()
        #endif
        isHeartRateMonitoring = false
        heartRateStatusLabel = "Wrist HR Ready"
    }

    private func recordAndStreamHeartRateBpm(_ bpmValue: Int) {
        guard bpmValue >= 35 && bpmValue <= 240 else { return }
        let now = Date()
        let tsMs = now.timeIntervalSince1970 * 1000.0
        if currentWorkoutStartedAtMs <= 0 {
            currentWorkoutStartedAtMs = tsMs
        }
        let sample = WatchHeartRateSampleRecord(
            bpm: bpmValue,
            timestampMs: tsMs,
            drillId: currentActiveDrill?.id ?? "",
            drillTitle: title,
            phase: activePhase.rawValue,
            round: currentRound
        )

        recordedHeartRateSamples.append(sample)
        if recordedHeartRateSamples.count > 240 {
            recordedHeartRateSamples.removeFirst(recordedHeartRateSamples.count - 240)
        }
        persistInFlightBackupIfNeeded(force: recordedHeartRateSamples.count == 1)

        let bpms = recordedHeartRateSamples.map { $0.bpm }
        let count = bpms.count
        let sum = bpms.reduce(0, +)
        currentHeartRateBpm = bpmValue
        heartRateSampleCount = count
        avgHeartRateBpm = count > 0 ? Int((Double(sum) / Double(count)).rounded()) : bpmValue
        peakHeartRateBpm = max(peakHeartRateBpm, bpmValue)
        minHeartRateBpm = minHeartRateBpm == 0 ? bpmValue : min(minHeartRateBpm, bpmValue)
        heartRateStatusLabel = isPhoneReachable ? "Live Wrist BPM" : "Recording Offline"

        guard now.timeIntervalSince(lastHeartRateStreamSentAt) >= 2.0 else { return }
        lastHeartRateStreamSentAt = now

        guard WCSession.isSupported() else { return }
        let wc = WCSession.default
        let payload: [String: Any] = [
            "command": "heartRateSample",
            "bpm": bpmValue,
            "avgBpm": avgHeartRateBpm,
            "maxBpm": peakHeartRateBpm,
            "minBpm": minHeartRateBpm,
            "sampleCount": heartRateSampleCount,
            "drillId": currentActiveDrill?.id ?? "",
            "drillTitle": title,
            "phase": activePhase.rawValue,
            "round": currentRound,
            "playerId": connectedPlayerId,
            "playerName": connectedPlayerName,
            "planId": connectedPlanId,
            "planName": planName,
            "timestampMs": tsMs
        ]
        if wc.isReachable {
            wc.sendMessage(payload, replyHandler: nil, errorHandler: nil)
        }
    }

    private func removePendingSession(id: String) {
        let before = pendingSyncSessions.count
        pendingSyncSessions.removeAll { $0.sessionId == id }
        if pendingSyncSessions.count != before {
            savePendingSyncSessions()
        }
    }

    func flushPendingSessionsToPhone() {
        guard !pendingSyncSessions.isEmpty, WCSession.isSupported() else { return }
        let wc = WCSession.default
        if wc.activationState != .activated {
            wc.activate()
            return
        }

        let outstandingIds = Set(
            wc.outstandingUserInfoTransfers.compactMap { $0.userInfo["sessionId"] as? String }
        )

        for pending in pendingSyncSessions {
            let payload = pending.toPayloadDictionary()
            if wc.isReachable {
                let targetId = pending.sessionId
                wc.sendMessage(payload, replyHandler: { [weak self] reply in
                    DispatchQueue.main.async {
                        let ackId = reply["ackedSessionId"] as? String
                        let ok = (reply["received"] as? Bool) ?? false
                        if ackId == targetId || ok {
                            self?.removePendingSession(id: targetId)
                            self?.lastSyncedLabel = "Synced to iPhone"
                        }
                    }
                }, errorHandler: { _ in
                    if !outstandingIds.contains(targetId) {
                        wc.transferUserInfo(payload)
                    }
                })
            } else if !outstandingIds.contains(pending.sessionId) {
                wc.transferUserInfo(payload)
                lastSyncedLabel = "Queued for iPhone"
            }
        }
    }

    private func sendHeartRateSessionSummaryToPhone() {
        guard !recordedHeartRateSamples.isEmpty else {
            flushPendingSessionsToPhone()
            return
        }

        let samplesCopy = Array(recordedHeartRateSamples.suffix(240))
        let bpms = samplesCopy.map { $0.bpm }
        let avg = avgHeartRateBpm > 0
            ? avgHeartRateBpm
            : Int((Double(bpms.reduce(0, +)) / Double(max(1, bpms.count))).rounded())
        let maxB = max(peakHeartRateBpm, bpms.max() ?? avg)
        let minB = minHeartRateBpm > 0 ? min(minHeartRateBpm, bpms.min() ?? avg) : (bpms.min() ?? avg)
        let endedAtMs = Date().timeIntervalSince1970 * 1000.0
        let startedAtMs = currentWorkoutStartedAtMs > 0
            ? currentWorkoutStartedAtMs
            : (samplesCopy.first?.timestampMs ?? endedAtMs)

        let sessionRecord = WatchPendingHeartRateSession(
            sessionId: currentWorkoutSessionId,
            startedAtMs: startedAtMs,
            endedAtMs: endedAtMs,
            drillId: currentActiveDrill?.id ?? "",
            drillTitle: title,
            playerId: connectedPlayerId,
            playerName: connectedPlayerName,
            playerNumber: connectedPlayerNumber,
            planId: connectedPlanId,
            planName: planName,
            avgBpm: avg,
            maxBpm: maxB,
            minBpm: minB,
            sampleCount: samplesCopy.count,
            samples: samplesCopy
        )

        if !pendingSyncSessions.contains(where: { $0.sessionId == sessionRecord.sessionId }) {
            pendingSyncSessions.append(sessionRecord)
            savePendingSyncSessions()
        }

        recordedHeartRateSamples.removeAll()
        currentWorkoutSessionId = UUID().uuidString
        currentWorkoutStartedAtMs = 0
        UserDefaults.standard.removeObject(forKey: inFlightStorageKey)

        flushPendingSessionsToPhone()
    }

    #if canImport(HealthKit)
    private func beginHKWorkoutSession() {
        let config = HKWorkoutConfiguration()
        config.activityType = .highIntensityIntervalTraining
        config.locationType = .outdoor

        do {
            let session = try HKWorkoutSession(healthStore: healthStore, configuration: config)
            let builder = session.associatedWorkoutBuilder()
            builder.dataSource = HKLiveWorkoutDataSource(healthStore: healthStore, workoutConfiguration: config)
            session.delegate = self
            builder.delegate = self

            let startDate = Date()
            session.startActivity(with: startDate)
            builder.beginCollection(withStart: startDate) { [weak self] ok, _ in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.isHeartRateMonitoring = ok
                    self.heartRateStatusLabel = ok ? "Live Wrist HR Active" : "HR Collection Paused"
                }
            }
            self.workoutSession = session
            self.workoutBuilder = builder
        } catch {
            self.heartRateStatusLabel = "HR Sensor Standby"
        }
    }
    #endif
}

#if canImport(HealthKit)
extension WatchTimerModel: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    func workoutSession(
        _ workoutSession: HKWorkoutSession,
        didChangeTo toState: HKWorkoutSessionState,
        from fromState: HKWorkoutSessionState,
        date: Date
    ) {
        DispatchQueue.main.async { [weak self] in
            self?.isHeartRateMonitoring = (toState == .running || toState == .paused)
        }
    }

    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in
            self?.isHeartRateMonitoring = false
            self?.heartRateStatusLabel = "HR Standby"
        }
    }

    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        guard let hrType = HKObjectType.quantityType(forIdentifier: .heartRate),
              collectedTypes.contains(hrType),
              let stats = workoutBuilder.statistics(for: hrType),
              let qty = stats.mostRecentQuantity() else {
            return
        }
        let unit = HKUnit.count().unitDivided(by: .minute())
        let bpm = Int(qty.doubleValue(for: unit).rounded())
        DispatchQueue.main.async { [weak self] in
            self?.recordAndStreamHeartRateBpm(bpm)
        }
    }

    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}
#endif
