import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: WatchTimerModel

    enum WatchHomeMode: String, CaseIterable {
        case rotation = "Rotation"
        case timer = "Alert Timer"
    }

    @State private var homeMode: WatchHomeMode = .rotation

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

    var body: some View {
        if model.isActive {
            activeTimerView
        } else {
            selectorHomeView
        }
    }

    private var activeTimerView: some View {
        TimelineView(.periodic(from: .now, by: 1.0)) { context in
            let remaining = model.remainingSeconds(at: context.date)
            let progress = model.progressFraction(at: context.date)

            ScrollView {
                VStack(spacing: 8) {
                    // Header: Rotation progress or timer label
                    VStack(spacing: 2) {
                        HStack(spacing: 4) {
                            Circle()
                                .fill(model.didCompleteAlert ? Color.green : (model.isRunning ? Color.green : Color.orange))
                                .frame(width: 6, height: 6)
                            Text(
                                model.didCompleteAlert
                                    ? "ALERT! TIME'S UP"
                                    : (model.rotationBadgeText ?? (model.isRunning ? "LIVE DRILL" : "PAUSED"))
                            )
                            .font(.system(size: 10, weight: .bold))
                            .foregroundColor(model.didCompleteAlert ? .green : (model.isRunning ? .green : .orange))
                        }

                        Text(model.title)
                            .font(.system(size: 13, weight: .bold))
                            .lineLimit(1)
                            .foregroundColor(.white)

                        if model.isAlertRepeatSession {
                            Text("Repeat Loop Alert")
                                .font(.system(size: 9, weight: .semibold))
                                .foregroundColor(.cyan)
                        }
                    }

                    // Circular Ring & Digital Countdown
                    ZStack {
                        Circle()
                            .stroke(Color.gray.opacity(0.28), lineWidth: 8)
                        Circle()
                            .trim(from: 0, to: CGFloat(progress))
                            .stroke(
                                model.didCompleteAlert ? Color.green : (model.isRunning ? Color.green : Color.orange),
                                style: StrokeStyle(lineWidth: 8, lineCap: .round)
                            )
                            .rotationEffect(.degrees(-90))
                            .animation(.easeInOut(duration: 0.25), value: progress)

                        VStack(spacing: 1) {
                            Text(formatClock(remaining))
                                .font(.system(size: 27, weight: .heavy, design: .monospaced))
                                .monospacedDigit()
                                .foregroundColor(remaining <= 15 && model.isRunning ? .orange : .white)
                            if model.didCompleteAlert {
                                Text("COMPLETE")
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundColor(.green)
                            }
                        }
                    }
                    .frame(width: 100, height: 100)
                    .onChange(of: remaining) {
                        model.checkCompletionHaptic(at: context.date)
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
                        Image(systemName: "applewatch.radiowaves.left.and.right")
                            .foregroundColor(.green)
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
                    .tint(model.isPhoneReachable ? .green : .gray)
                    .accessibilityLabel("Sync iPhone Drills")
                }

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
            Text(model.planName)
                .font(.caption2.bold())
                .foregroundColor(.secondary)
                .lineLimit(1)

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
            HStack(spacing: 6) {
                Toggle("Auto-Next", isOn: $model.autoAdvanceRotation)
                    .font(.system(size: 11, weight: .semibold))
                    .tint(.green)
            }

            HStack(spacing: 6) {
                Button("All") { model.selectAllRotationDrills() }
                    .font(.system(size: 10, weight: .bold))
                    .buttonStyle(.bordered)
                Button("Clear") { model.clearRotationDrills() }
                    .font(.system(size: 10, weight: .bold))
                    .buttonStyle(.bordered)
            }

            // Selectable Drills List (tap check to include/exclude in rotation, play icon to run)
            VStack(spacing: 6) {
                ForEach(model.rotationDrills) { drill in
                    let isSelected = model.selectedRotationIds.contains(drill.id)
                    HStack(spacing: 6) {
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
                            HStack {
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(drill.title)
                                        .font(.caption2.bold())
                                        .lineLimit(1)
                                    Text("\(formatShortDuration(Int(drill.durationSeconds))) · \(drill.category)")
                                        .font(.system(size: 10))
                                        .foregroundColor(.secondary)
                                }
                                Spacer()
                                Image(systemName: drill.kind == "timer" ? "bell.fill" : "play.circle.fill")
                                    .foregroundColor(drill.kind == "timer" ? .cyan : .green)
                            }
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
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
