import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: WatchTimerModel

    enum WatchHomeMode: String, CaseIterable {
        case rotation = "Rotation"
        case timer = "Alert Timer"
    }

    @State private var homeMode: WatchHomeMode = .rotation
    @State private var editingDrillId: String? = nil

    private let alertPresets: [(label: String, seconds: Double)] = [
        ("30s", 30),
        ("1m", 60),
        ("2m", 120),
        ("3m", 180),
        ("5m", 300),
        ("8m", 480),
        ("10m", 600),
        ("15m", 900)
    ]

    private let alertLabels: [String] = [
        "Alert Timer",
        "Station Swap",
        "Shuttle Block",
        "Water Break"
    ]

    private var activePhaseColor: Color {
        if model.didCompleteAlert {
            return .green
        }
        switch model.activePhase {
        case .work:
            return .green
        case .rest:
            return .orange
        case .alert:
            return .cyan
        case .drill:
            return .blue
        }
    }

    private var activePhaseTitle: String {
        if model.didCompleteAlert {
            return "ALERT! TIME'S UP"
        }
        if !model.isRunning {
            return "PAUSED · \(model.activePhase.rawValue.uppercased())"
        }
        return model.rotationBadgeText ?? "LIVE DRILL"
    }

    var body: some View {
        if model.isActive {
            activeTimerView
        } else {
            selectorHomeView
                .sheet(item: Binding(
                    get: {
                        editingDrillId.flatMap { model.drill(for: $0) }
                    },
                    set: { newVal in
                        editingDrillId = newVal?.id
                    }
                )) { drillItem in
                    drillTimerAdjustSheet(drillId: drillItem.id)
                }
        }
    }

    private var activeTimerView: some View {
        TimelineView(.periodic(from: .now, by: 1.0)) { context in
            let remaining = model.remainingSeconds(at: context.date)
            let progress = model.progressFraction(at: context.date)
            let phaseColor = activePhaseColor

            ScrollView {
                VStack(spacing: 8) {
                    // Header: Color-Coded Work / Rest / Alert Phase Status
                    VStack(spacing: 2) {
                        HStack(spacing: 4) {
                            Circle()
                                .fill(model.isRunning ? phaseColor : .yellow)
                                .frame(width: 6, height: 6)
                            Text(activePhaseTitle)
                                .font(.system(size: 10, weight: .bold))
                                .foregroundColor(model.isRunning ? phaseColor : .yellow)
                                .lineLimit(1)
                        }

                        Text(model.title)
                            .font(.system(size: 13, weight: .bold))
                            .lineLimit(1)
                            .foregroundColor(.white)

                        if !model.connectedAthleteDisplayLabel.isEmpty {
                            Text(model.connectedAthleteDisplayLabel)
                                .font(.system(size: 10, weight: .bold))
                                .foregroundColor(.mint)
                                .lineLimit(1)
                        }

                        if model.isAlertRepeatSession {
                            Text("Repeat Loop Alert")
                                .font(.system(size: 9, weight: .semibold))
                                .foregroundColor(.cyan)
                        }
                    }

                    // Color-Coded Circular Ring & Digital Counter
                    ZStack {
                        Circle()
                            .stroke(phaseColor.opacity(0.22), lineWidth: 8)
                        Circle()
                            .trim(from: 0, to: CGFloat(progress))
                            .stroke(
                                model.isRunning ? phaseColor : .yellow,
                                style: StrokeStyle(lineWidth: 8, lineCap: .round)
                            )
                            .rotationEffect(.degrees(-90))
                            .animation(.easeInOut(duration: 0.25), value: progress)

                        VStack(spacing: 1) {
                            Text(formatClock(remaining))
                                .font(.system(size: 27, weight: .heavy, design: .monospaced))
                                .monospacedDigit()
                                .foregroundColor(
                                    model.didCompleteAlert
                                        ? .green
                                        : (remaining <= 5 && model.isRunning ? .red : phaseColor)
                                )
                            if model.didCompleteAlert {
                                Text("COMPLETE")
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundColor(.green)
                            } else if model.currentActiveDrill?.isIntervalDrill == true {
                                Text(model.activePhase == .rest ? "RECOVERY" : "EFFORT")
                                    .font(.system(size: 8.5, weight: .heavy))
                                    .foregroundColor(phaseColor.opacity(0.9))
                            }
                        }
                    }
                    .frame(width: 102, height: 102)
                    .onChange(of: remaining) {
                        model.checkCompletionHaptic(at: context.date)
                    }

                    // Live Watch Heartbeat Readout (Crimson)
                    HStack(spacing: 6) {
                        Image(systemName: "heart.fill")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(.red)
                        Text(model.currentHeartRateBpm > 0 ? "\(model.currentHeartRateBpm)" : "--")
                            .font(.system(size: 18, weight: .heavy, design: .monospaced))
                            .monospacedDigit()
                            .foregroundColor(.white)
                        Text("BPM")
                            .font(.system(size: 9.5, weight: .bold))
                            .foregroundColor(.red.opacity(0.9))
                        Spacer()
                        if model.avgHeartRateBpm > 0 {
                            Text("AVG \(model.avgHeartRateBpm) · MAX \(model.peakHeartRateBpm)")
                                .font(.system(size: 9, weight: .bold, design: .monospaced))
                                .foregroundColor(.secondary)
                        } else {
                            Text(model.isHeartRateMonitoring ? "SENSING" : "HR READY")
                                .font(.system(size: 8.5, weight: .bold))
                                .foregroundColor(.secondary)
                        }
                    }
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(Color.red.opacity(0.14))
                    .cornerRadius(8)

                    // On-the-fly timer adjustment buttons (-5s / +5s / +15s)
                    if !model.didCompleteAlert {
                        HStack(spacing: 5) {
                            Button("-5s") { model.adjustActiveRemaining(by: -5) }
                                .font(.system(size: 10, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.gray)
                            Button("+5s") { model.adjustActiveRemaining(by: 5) }
                                .font(.system(size: 10, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(phaseColor)
                            Button("+15s") { model.adjustActiveRemaining(by: 15) }
                                .font(.system(size: 10, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(phaseColor)
                        }
                    }

                    // Controls: Completion actions OR live Pause / Skip / End
                    if model.didCompleteAlert {
                        VStack(spacing: 6) {
                            if let nextDrill = model.nextDrillItem {
                                Button(action: {
                                    model.advanceToNextDrillInRotation()
                                }) {
                                    Label("Next: \(nextDrill.title)", systemImage: "forward.fill")
                                        .font(.system(size: 11, weight: .bold))
                                        .lineLimit(1)
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(.green)
                            }

                            HStack(spacing: 6) {
                                Button(action: {
                                    model.repeatCurrentTimer()
                                }) {
                                    Label("Repeat", systemImage: "arrow.clockwise")
                                        .font(.system(size: 11, weight: .bold))
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(.cyan)

                                Button(action: {
                                    model.endTimer()
                                }) {
                                    Text("Done")
                                        .font(.system(size: 11, weight: .bold))
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(.red)
                            }
                        }
                    } else {
                        VStack(spacing: 6) {
                            HStack(spacing: 6) {
                                Button(action: {
                                    model.togglePauseResume()
                                }) {
                                    Label(
                                        model.isRunning ? "Pause" : "Resume",
                                        systemImage: model.isRunning ? "pause.fill" : "play.fill"
                                    )
                                    .font(.system(size: 12, weight: .bold))
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(model.isRunning ? .orange : .green)

                                Button(action: {
                                    model.endTimer()
                                }) {
                                    Image(systemName: "xmark")
                                        .font(.system(size: 13, weight: .bold))
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(.red)
                                .accessibilityLabel("End Timer")
                            }

                            if let active = model.currentActiveDrill, active.isIntervalDrill {
                                Button(action: {
                                    model.skipIntervalPhase()
                                }) {
                                    HStack(spacing: 4) {
                                        Image(systemName: "forward.fill")
                                        Text(
                                            model.activePhase == .work
                                                ? "Skip to Rest (\(Int(active.recoverySeconds))s)"
                                                : (model.currentRound < model.totalRounds
                                                    ? "Next Round (\(model.currentRound + 1)/\(model.totalRounds))"
                                                    : "Finish Intervals")
                                        )
                                        .lineLimit(1)
                                    }
                                    .font(.system(size: 10, weight: .bold))
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(model.activePhase == .work ? .orange : .green)
                            }

                            if let nextDrill = model.nextDrillItem {
                                Button(action: {
                                    model.advanceToNextDrillInRotation()
                                }) {
                                    HStack(spacing: 4) {
                                        Image(systemName: "forward.end.fill")
                                        Text("Next: \(nextDrill.title)")
                                            .lineLimit(1)
                                    }
                                    .font(.system(size: 10, weight: .bold))
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(.blue)
                            }
                        }
                    }
                }
                .padding(.horizontal, 6)
            }
        }
    }

    private var selectorHomeView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                // Header + Sync
                HStack {
                    HStack(spacing: 5) {
                        Image(systemName: model.isPhoneReachable ? "applewatch.radiowaves.left.and.right" : "applewatch")
                            .foregroundColor(model.isPhoneReachable ? .green : .cyan)
                            .font(.caption)
                        Text("IQ Training")
                            .font(.headline)
                    }
                    Spacer()
                    Button(action: {
                        model.requestSyncFromPhone()
                    }) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                            .font(.caption)
                    }
                    .buttonStyle(.bordered)
                    .tint(model.pendingSyncCount > 0 ? .orange : (model.isPhoneReachable ? .green : .gray))
                    .accessibilityLabel("Sync iPhone Drills")
                }

                // Standalone Offline & Deferred Sync Status
                HStack(spacing: 5) {
                    Circle()
                        .fill(model.pendingSyncCount > 0 ? Color.orange : (model.isPhoneReachable ? Color.green : Color.cyan))
                        .frame(width: 6, height: 6)
                    if model.pendingSyncCount > 0 {
                        Text("\(model.pendingSyncCount) session\(model.pendingSyncCount == 1 ? "" : "s") saved · Sync later")
                            .font(.system(size: 9.5, weight: .bold))
                            .foregroundColor(.orange)
                            .lineLimit(1)
                    } else if model.isPhoneReachable {
                        Text("iPhone Connected")
                            .font(.system(size: 9.5, weight: .semibold))
                            .foregroundColor(.green)
                    } else {
                        Text("Standalone · Saves HR offline")
                            .font(.system(size: 9.5, weight: .semibold))
                            .foregroundColor(.cyan)
                            .lineLimit(1)
                    }
                    Spacer()
                }
                .padding(.horizontal, 6)
                .padding(.vertical, 3)
                .background(Color.white.opacity(0.06))
                .cornerRadius(6)

                // Segmented Mode Switcher: Drill Rotation vs Alert Timer Drill
                Picker("Mode", selection: $homeMode) {
                    ForEach(WatchHomeMode.allCases, id: \.self) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)

                if homeMode == .rotation {
                    rotationModeSection
                } else {
                    alertTimerModeSection
                }
            }
            .padding(.horizontal, 4)
        }
    }

    private var rotationModeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(model.planName)
                    .font(.caption2.bold())
                    .foregroundColor(.secondary)
                    .lineLimit(1)
                if !model.connectedAthleteDisplayLabel.isEmpty {
                    HStack(spacing: 4) {
                        Image(systemName: "person.fill.checkmark")
                            .font(.system(size: 9))
                            .foregroundColor(.mint)
                        Text(model.connectedAthleteDisplayLabel)
                            .font(.system(size: 10, weight: .bold))
                            .foregroundColor(.mint)
                            .lineLimit(1)
                    }
                }
            }

            // Primary Start Rotation CTA
            let selectedCount = model.selectedRotationDrills.count
            Button(action: {
                model.startSelectedRotation()
            }) {
                HStack(spacing: 6) {
                    Image(systemName: "play.fill")
                    Text(
                        selectedCount > 0
                            ? "Start Rotation (\(selectedCount))"
                            : "Start All (\(model.rotationDrills.count))"
                    )
                }
                .font(.caption.bold())
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)

            // Auto-advance & select all bar
            Toggle("Auto-Next", isOn: $model.autoAdvanceRotation)
                .font(.system(size: 11, weight: .semibold))
                .tint(.green)

            HStack(spacing: 6) {
                Button("All") { model.selectAllRotationDrills() }
                    .font(.system(size: 10, weight: .bold))
                    .buttonStyle(.bordered)
                Button("Clear") { model.clearRotationDrills() }
                    .font(.system(size: 10, weight: .bold))
                    .buttonStyle(.bordered)
            }

            // Selectable Drills List with Color-Coded Counters + Per-Drill Timer Edit Trigger
            VStack(spacing: 6) {
                ForEach(model.rotationDrills) { drill in
                    let isSelected = model.selectedRotationIds.contains(drill.id)
                    HStack(spacing: 5) {
                        Button(action: {
                            model.toggleDrillInRotation(drill)
                        }) {
                            Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                .foregroundColor(isSelected ? .green : .gray)
                                .font(.body)
                        }
                        .buttonStyle(.plain)

                        Button(action: {
                            model.startSingleDrill(drill)
                        }) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(drill.title)
                                    .font(.caption2.bold())
                                    .lineLimit(1)

                                if drill.isIntervalDrill {
                                    HStack(spacing: 4) {
                                        Text("\(Int(drill.workSeconds))s")
                                            .foregroundColor(.green)
                                        Text("/")
                                            .foregroundColor(.secondary)
                                        Text("\(Int(drill.recoverySeconds))s")
                                            .foregroundColor(.orange)
                                        Text("· \(drill.rounds)x")
                                            .foregroundColor(.cyan)
                                    }
                                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                                } else {
                                    HStack(spacing: 4) {
                                        Text(formatShortDuration(Int(drill.durationSeconds)))
                                            .foregroundColor(drill.kind == "timer" ? .cyan : .blue)
                                        Text("· \(drill.category)")
                                            .foregroundColor(.secondary)
                                            .lineLimit(1)
                                    }
                                    .font(.system(size: 10, weight: .bold))
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(.bordered)

                        Button(action: {
                            editingDrillId = drill.id
                        }) {
                            Image(systemName: "slider.horizontal.3")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundColor(model.hasCustomTimingOverride(for: drill.id) ? .cyan : .secondary)
                        }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("Adjust \(drill.title) timer")
                    }
                }
            }
        }
    }

    private func drillTimerAdjustSheet(drillId: String) -> some View {
        let current = model.drill(for: drillId)
        return ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                if let drill = current {
                    Text(drill.title)
                        .font(.caption.bold())
                        .lineLimit(2)

                    // Work / Duration Control (Green or Cyan)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(drill.isIntervalDrill ? "WORK TIMER" : "TIMER DURATION")
                            .font(.system(size: 9.5, weight: .heavy))
                            .foregroundColor(.green)

                        HStack {
                            Button("-5s") { model.adjustDrillWorkOrDuration(drillId: drillId, by: -5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                            Spacer()
                            Text(
                                formatClock(
                                    Int(drill.isIntervalDrill ? drill.workSeconds : drill.durationSeconds)
                                )
                            )
                            .font(.system(size: 19, weight: .heavy, design: .monospaced))
                            .monospacedDigit()
                            .foregroundColor(.green)
                            Spacer()
                            Button("+5s") { model.adjustDrillWorkOrDuration(drillId: drillId, by: 5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.green)
                        }

                        HStack(spacing: 6) {
                            Button("-15s") { model.adjustDrillWorkOrDuration(drillId: drillId, by: -15) }
                                .font(.system(size: 9.5, weight: .bold))
                                .buttonStyle(.bordered)
                            Button("+15s") { model.adjustDrillWorkOrDuration(drillId: drillId, by: 15) }
                                .font(.system(size: 9.5, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.green)
                        }
                    }

                    // Rest Timer Control (Orange/Amber)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("REST / RECOVERY")
                            .font(.system(size: 9.5, weight: .heavy))
                            .foregroundColor(.orange)

                        HStack {
                            Button("-5s") { model.adjustDrillRestSeconds(drillId: drillId, by: -5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                            Spacer()
                            Text(formatClock(Int(drill.recoverySeconds)))
                                .font(.system(size: 19, weight: .heavy, design: .monospaced))
                                .monospacedDigit()
                                .foregroundColor(.orange)
                            Spacer()
                            Button("+5s") { model.adjustDrillRestSeconds(drillId: drillId, by: 5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.orange)
                        }
                    }

                    // Rounds Control (Cyan)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("ROUNDS")
                            .font(.system(size: 9.5, weight: .heavy))
                            .foregroundColor(.cyan)

                        HStack {
                            Button("-1") { model.adjustDrillRounds(drillId: drillId, by: -1) }
                                .font(.system(size: 11, weight: .bold))
                                .buttonStyle(.bordered)
                            Spacer()
                            Text("\(drill.rounds)x")
                                .font(.system(size: 18, weight: .heavy, design: .monospaced))
                                .monospacedDigit()
                                .foregroundColor(.cyan)
                            Spacer()
                            Button("+1") { model.adjustDrillRounds(drillId: drillId, by: 1) }
                                .font(.system(size: 11, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.cyan)
                        }
                    }

                    Button(action: {
                        editingDrillId = nil
                        model.startSingleDrill(drill)
                    }) {
                        HStack {
                            Image(systemName: "play.fill")
                            Text("Start Drill")
                        }
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)

                    HStack(spacing: 6) {
                        Button("Reset") { model.resetDrillTiming(drillId: drillId) }
                            .font(.system(size: 10, weight: .bold))
                            .buttonStyle(.bordered)
                            .tint(.gray)

                        Button("Done") { editingDrillId = nil }
                            .font(.system(size: 10, weight: .bold))
                            .buttonStyle(.borderedProminent)
                            .tint(.blue)
                    }
                }
            }
            .padding(.horizontal, 4)
        }
    }

    private var alertTimerModeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Simple Alert Timer Drill")
                .font(.caption2.bold())
                .foregroundColor(.secondary)

            // Custom Duration Dial + Stepper
            HStack {
                Button(action: { model.adjustAlertTimerSeconds(by: -30) }) {
                    Image(systemName: "minus")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)

                Spacer()

                Text(formatClock(Int(model.alertTimerSeconds)))
                    .font(.system(size: 24, weight: .heavy, design: .monospaced))
                    .monospacedDigit()
                    .foregroundColor(.cyan)

                Spacer()

                Button(action: { model.adjustAlertTimerSeconds(by: 30) }) {
                    Image(systemName: "plus")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)
            }

            // Label chips
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 4) {
                    ForEach(alertLabels, id: \.self) { label in
                        Button(label) {
                            model.alertTimerLabel = label
                        }
                        .font(.system(size: 10, weight: .bold))
                        .buttonStyle(.bordered)
                        .tint(model.alertTimerLabel == label ? .cyan : .gray)
                    }
                }
            }

            // Quick Duration Presets Grid (2 columns)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 5) {
                ForEach(alertPresets, id: \.label) { preset in
                    Button(preset.label) {
                        model.setAlertTimerPreset(preset.seconds)
                    }
                    .font(.caption2.bold())
                    .buttonStyle(.bordered)
                    .tint(Int(model.alertTimerSeconds) == Int(preset.seconds) ? .cyan : .gray)
                }
            }

            Toggle("Repeat Alert Loop", isOn: $model.alertTimerRepeat)
                .font(.system(size: 11, weight: .semibold))
                .tint(.cyan)

            Button(action: {
                model.startAlertTimerDrill()
            }) {
                HStack {
                    Image(systemName: "bell.badge.fill")
                    Text("Start Alert Timer")
                }
                .font(.caption.bold())
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)

            Button(action: {
                model.addAlertTimerToRotation()
                homeMode = .rotation
            }) {
                HStack {
                    Image(systemName: "plus.circle")
                    Text("Add to Rotation")
                }
                .font(.caption2.bold())
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(.cyan)
        }
    }

    private func formatClock(_ seconds: Int) -> String {
        let safe = max(0, seconds)
        let mins = safe / 60
        let secs = safe % 60
        return String(format: "%02d:%02d", mins, secs)
    }

    private func formatShortDuration(_ seconds: Int) -> String {
        if seconds < 60 {
            return "\(seconds)s"
        }
        let mins = seconds / 60
        let rem = seconds % 60
        return rem == 0 ? "\(mins)m" : String(format: "%d:%02d", mins, rem)
    }
}
