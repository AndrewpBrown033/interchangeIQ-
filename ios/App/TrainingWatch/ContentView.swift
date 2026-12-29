import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: WatchTimerModel

    enum WatchHomeScreen {
        case home
        case runTimes
        case drills
        case timer
    }

    @State private var homeScreen: WatchHomeScreen = .home
    @State private var drillGroupFilter: String? = nil
    @State private var runTimerType: RunDrillType? = nil
    @EnvironmentObject var runTimes: RunTimesStore
    @State private var editingDrillId: String? = nil
    @State private var activeWorkoutPage: Int = 1 // 0 = Controls, 1 = Metrics (Default), 2 = HR Zones

    private let voltGreen = Color(red: 0.72, green: 1.0, blue: 0.14)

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
            return voltGreen
        }
        switch model.activePhase {
        case .work:
            return voltGreen
        case .rest:
            return .orange
        case .alert:
            return .cyan
        case .drill:
            return Color(red: 0.25, green: 0.75, blue: 1.0)
        }
    }

    private var activePhaseLabel: String {
        if model.didCompleteAlert {
            return "COMPLETE"
        }
        if !model.isRunning {
            return "PAUSED"
        }
        if model.currentActiveDrill?.isIntervalDrill == true {
            return model.activePhase == .rest ? "RECOVERY" : "WORK"
        }
        if model.activePhase == .alert {
            return model.isAlertRepeatSession ? "LOOP ALERT" : "ALERT"
        }
        return "DRILL"
    }

    private func zoneColor(_ zone: Int) -> Color {
        switch zone {
        case 5: return .red
        case 4: return .orange
        case 3: return .yellow
        case 2: return .green
        default: return .cyan
        }
    }

    private func workoutSymbolName(for drill: WatchDrillItem) -> String {
        return symbolForDrill(title: drill.title, category: drill.category, kind: drill.kind)
    }

    private func symbolForDrill(title: String, category: String, kind: String = "drill") -> String {
        if kind == "timer" { return "timer" }
        let combined = "\(title) \(category)".lowercased()

        // 1. Handball Drills -> AFL handball (ball punched with a fist)
        if combined.contains("handball") ||
            combined.contains("hands") ||
            combined.contains("hand pass") ||
            combined.contains("handpass") ||
            combined.contains("hand-pass") {
            return DrillSymbol.aflHandball  // custom AFL handball icon (SF "figure.handball" is team handball)
        }

        // 2. Kicking Drills -> Person Kicking (Australian Rules Football)
        if combined.contains("kick") ||
            combined.contains("punt") ||
            combined.contains("goal") ||
            combined.contains("footy") ||
            combined.contains("snap") {
            return "figure.australian.football"
        }

        // 3. Running Drills -> Person Running
        if combined.contains("run") ||
            combined.contains("sprint") ||
            combined.contains("shuttle") ||
            combined.contains("speed") ||
            combined.contains("accel") ||
            combined.contains("flying") ||
            combined.contains("pace") ||
            combined.contains("cardio") ||
            combined.contains("hiit") ||
            combined.contains("fall") ||
            combined.contains("arc") ||
            combined.contains("chase") ||
            combined.contains("track") {
            return "figure.run"
        }

        // 4. Marking Drills -> Aerial AFL
        if combined.contains("mark") || combined.contains("overhead") {
            return "figure.australian.football"
        }

        // 5. Tackling & Contested Ball
        if combined.contains("tackle") || combined.contains("contest") || combined.contains("stoppage") || combined.contains("ruck") {
            return "figure.rugby"
        }

        // 6. Agility & Change of Direction
        if combined.contains("agility") || combined.contains("pivot") || combined.contains("direction") || combined.contains("reactive") || combined.contains("cut") || combined.contains("t-drill") {
            return "bolt.fill"
        }

        // 7. Plyometrics & Weights
        if combined.contains("plyo") || combined.contains("bound") || combined.contains("sled") || combined.contains("power") || combined.contains("strength") {
            return "figure.strengthtraining.traditional"
        }

        return "figure.run"
    }

    private var currentActiveSymbolName: String {
        if let active = model.currentActiveDrill {
            return workoutSymbolName(for: active)
        }
        return symbolForDrill(title: model.title, category: model.subtitle)
    }

    private var countdownSymbolName: String {
        if let active = model.currentActiveDrill {
            return workoutSymbolName(for: active)
        }
        return symbolForDrill(title: model.countdownTitle, category: "")
    }

    var body: some View {
        Group {
            if model.isCountingDown {
                workoutCountdownView
            } else if model.isActive {
                activeWorkoutPagedView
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
                    .sheet(item: $model.lastCompletedSummary) { summary in
                        workoutSummarySheet(summary)
                    }
                    .sheet(item: $runTimerType) { type in
                        RunTimerView(type: type)
                            .environmentObject(model)
                            .environmentObject(runTimes)
                    }
            }
        }
        .onChange(of: model.isActive) {
            if model.isActive {
                activeWorkoutPage = 1 // Always land on primary Apple Workout Metrics page
            }
        }
    }

    // MARK: - 1. Apple Watch Workout 3 · 2 · 1 Countdown

    private var workoutCountdownView: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            VStack(spacing: 10) {
                HStack(spacing: 5) {
                    DrillSymbol(name: countdownSymbolName, size: 12)
                        .foregroundColor(voltGreen)
                    Text(model.countdownTitle)
                        .font(.system(size: 12, weight: .bold, design: .rounded))
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                }

                ZStack {
                    Circle()
                        .stroke(voltGreen.opacity(0.22), lineWidth: 9)
                        .frame(width: 96, height: 96)

                    Circle()
                        .trim(from: 0, to: CGFloat(model.countdownValue) / 3.0)
                        .stroke(voltGreen, style: StrokeStyle(lineWidth: 9, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .frame(width: 96, height: 96)
                        .animation(.easeOut(duration: 0.25), value: model.countdownValue)

                    Text("\(model.countdownValue)")
                        .font(.system(size: 46, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(voltGreen)
                }
                .contentShape(Circle())
                .onTapGesture {
                    model.skipCountdownAndStartNow()
                }

                HStack(spacing: 10) {
                    Button("Cancel") {
                        model.cancelCountdown()
                    }
                    .font(.system(size: 11, weight: .bold))
                    .buttonStyle(.bordered)
                    .tint(.gray)

                    Button("Go Now") {
                        model.skipCountdownAndStartNow()
                    }
                    .font(.system(size: 11, weight: .bold))
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                }
            }
            .padding(.horizontal, 6)
        }
    }

    // MARK: - 2. Apple Watch Workout 3-Page Active HUD (Controls | Metrics | HR Zones)

    private var activeWorkoutPagedView: some View {
        TabView(selection: $activeWorkoutPage) {
            workoutControlsPage
                .tag(0)

            workoutMetricsPage
                .tag(1)

            workoutHeartRateZonesPage
                .tag(2)
        }
        .tabViewStyle(.page(indexDisplayMode: .automatic))
    }

    // Page 0 (Swipe Right): Signature 2x2 Apple Workout Controls
    private var workoutControlsPage: some View {
        ScrollView {
            VStack(spacing: 8) {
                HStack(spacing: 5) {
                    DrillSymbol(name: currentActiveSymbolName, size: 11)
                        .foregroundColor(activePhaseColor)
                    Text(model.title)
                        .font(.system(size: 11, weight: .bold, design: .rounded))
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                }

                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                    // End (Crimson Red)
                    workoutControlCircleButton(
                        icon: "xmark",
                        label: "End",
                        tint: .red
                    ) {
                        model.endTimer()
                    }

                    // Pause / Resume
                    workoutControlCircleButton(
                        icon: model.isRunning ? "pause.fill" : "play.fill",
                        label: model.isRunning ? "Pause" : "Resume",
                        tint: model.isRunning ? .orange : .green
                    ) {
                        model.togglePauseResume()
                        activeWorkoutPage = 1
                    }

                    // Segment / Next Interval
                    if let active = model.currentActiveDrill, active.isIntervalDrill {
                        workoutControlCircleButton(
                            icon: "forward.fill",
                            label: model.activePhase == .work ? "Rest" : "Next Rd",
                            tint: model.activePhase == .work ? .orange : .green
                        ) {
                            model.skipIntervalPhase()
                            activeWorkoutPage = 1
                        }
                    } else if model.nextDrillItem != nil {
                        workoutControlCircleButton(
                            icon: "forward.end.fill",
                            label: "Next Drill",
                            tint: .cyan
                        ) {
                            model.advanceToNextDrillInRotation()
                            activeWorkoutPage = 1
                        }
                    } else {
                        workoutControlCircleButton(
                            icon: "arrow.clockwise",
                            label: "Repeat",
                            tint: .cyan
                        ) {
                            model.repeatCurrentTimer()
                            activeWorkoutPage = 1
                        }
                    }

                    // Next Drill (for interval drills in rotation) or +15s
                    if model.currentActiveDrill?.isIntervalDrill == true, model.nextDrillItem != nil {
                        workoutControlCircleButton(
                            icon: "forward.end.fill",
                            label: "Next Drill",
                            tint: .blue
                        ) {
                            model.advanceToNextDrillInRotation()
                            activeWorkoutPage = 1
                        }
                    } else {
                        workoutControlCircleButton(
                            icon: "plus",
                            label: "+15 sec",
                            tint: .blue
                        ) {
                            model.adjustActiveRemaining(by: 15)
                        }
                    }
                }

                // Precision Timer Adjustment Row (-5s / +5s / +15s)
                if !model.didCompleteAlert {
                    HStack(spacing: 5) {
                        Button("-5s") { model.adjustActiveRemaining(by: -5) }
                            .font(.system(size: 10, weight: .bold))
                            .buttonStyle(.bordered)
                            .tint(.gray)
                        Button("+5s") { model.adjustActiveRemaining(by: 5) }
                            .font(.system(size: 10, weight: .bold))
                            .buttonStyle(.bordered)
                            .tint(activePhaseColor)
                        Button("+15s") { model.adjustActiveRemaining(by: 15) }
                            .font(.system(size: 10, weight: .bold))
                            .buttonStyle(.bordered)
                            .tint(activePhaseColor)
                    }
                }
            }
            .padding(.horizontal, 6)
            .padding(.top, 2)
        }
    }

    private func workoutControlCircleButton(
        icon: String,
        label: String,
        tint: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                ZStack {
                    RoundedRectangle(cornerRadius: 16)
                        .fill(tint.opacity(0.24))
                        .frame(height: 44)
                    Image(systemName: icon)
                        .font(.system(size: 17, weight: .bold))
                        .foregroundColor(tint)
                }
                Text(label)
                    .font(.system(size: 10, weight: .semibold, design: .rounded))
                    .foregroundColor(.white)
                    .lineLimit(1)
            }
        }
        .buttonStyle(.plain)
    }

    // Page 1 (Default Center): Glanceable Apple Watch Workout Metrics HUD
    private var workoutMetricsPage: some View {
        TimelineView(.periodic(from: .now, by: 1.0)) { context in
            let remaining = model.remainingSeconds(at: context.date)
            let progress = model.progressFraction(at: context.date)
            let elapsed = model.workoutElapsedSeconds(at: context.date)
            let phaseColor = activePhaseColor
            let zoneInfo = model.currentHeartRateZoneInfo

            VStack(alignment: .leading, spacing: 5) {
                // Top Status Bar: Phase Badge + Round + Controls Shortcut
                HStack(spacing: 5) {
                    Circle()
                        .fill(model.isRunning ? phaseColor : .yellow)
                        .frame(width: 7, height: 7)

                    Text(model.rotationBadgeText ?? activePhaseLabel)
                        .font(.system(size: 10.5, weight: .heavy, design: .rounded))
                        .foregroundColor(model.isRunning ? phaseColor : .yellow)
                        .lineLimit(1)

                    Spacer()

                    if !model.connectedAthleteDisplayLabel.isEmpty {
                        Text(model.connectedAthleteDisplayLabel)
                            .font(.system(size: 9.5, weight: .bold, design: .rounded))
                            .foregroundColor(.mint)
                            .lineLimit(1)
                    }
                }
                .onChange(of: remaining) {
                    model.checkCompletionHaptic(at: context.date)
                }

                // Giant Apple Workout Countdown Metric
                HStack(alignment: .lastTextBaseline, spacing: 4) {
                    Text(formatClock(remaining))
                        .font(.system(size: 40, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(
                            model.didCompleteAlert
                                ? voltGreen
                                : (remaining <= 5 && model.isRunning ? .red : phaseColor)
                        )
                        .minimumScaleFactor(0.75)
                        .lineLimit(1)

                    Spacer()

                    if model.currentActiveDrill?.isIntervalDrill == true {
                        Text("R\(model.currentRound)/\(model.totalRounds)")
                            .font(.system(size: 13, weight: .bold, design: .rounded))
                            .monospacedDigit()
                            .foregroundColor(.secondary)
                    }
                }

                // Sleek Phase Progress Bar
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(phaseColor.opacity(0.20))
                        Capsule()
                            .fill(model.isRunning ? phaseColor : .yellow)
                            .frame(width: max(4, geo.size.width * CGFloat(progress)))
                            .animation(.easeInOut(duration: 0.25), value: progress)
                    }
                }
                .frame(height: 5)

                // Drill Title + Yellow Cumulative Session Elapsed Clock
                HStack(alignment: .center, spacing: 5) {
                    DrillSymbol(name: currentActiveSymbolName, size: 11.5)
                        .foregroundColor(phaseColor)

                    Text(model.title)
                        .font(.system(size: 11.5, weight: .bold, design: .rounded))
                        .foregroundColor(.white)
                        .lineLimit(1)

                    Spacer()

                    Text(formatClock(elapsed))
                        .font(.system(size: 12.5, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(.yellow)
                }

                // Apple Workout Bottom Heart Rate Line + Zone Pill
                HStack(alignment: .lastTextBaseline, spacing: 5) {
                    Image(systemName: "heart.fill")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundColor(.red)

                    Text(model.currentHeartRateBpm > 0 ? "\(model.currentHeartRateBpm)" : "--")
                        .font(.system(size: 24, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(.white)

                    Text("BPM")
                        .font(.system(size: 10, weight: .bold, design: .rounded))
                        .foregroundColor(.red)

                    Spacer()

                    if model.currentHeartRateBpm > 0 {
                        Text("Z\(zoneInfo.zone)")
                            .font(.system(size: 10.5, weight: .heavy, design: .rounded))
                            .foregroundColor(.black)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(zoneColor(zoneInfo.zone)))
                    } else {
                        Text(model.isHeartRateMonitoring ? "SENSING" : "HR READY")
                            .font(.system(size: 9.5, weight: .bold, design: .rounded))
                            .foregroundColor(.secondary)
                    }
                }
                .padding(.top, 1)

                // Contextual Bottom Action Strip when Paused or Done (or subtle swipe hint while running)
                if model.didCompleteAlert {
                    HStack(spacing: 6) {
                        if let next = model.nextDrillItem {
                            Button("Next") {
                                model.advanceToNextDrillInRotation()
                            }
                            .font(.system(size: 11, weight: .bold))
                            .buttonStyle(.borderedProminent)
                            .tint(.green)
                        } else {
                            Button("Repeat") {
                                model.repeatCurrentTimer()
                            }
                            .font(.system(size: 11, weight: .bold))
                            .buttonStyle(.bordered)
                            .tint(.cyan)
                        }

                        Button("Done") {
                            model.endTimer()
                        }
                        .font(.system(size: 11, weight: .bold))
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                    }
                } else if !model.isRunning {
                    HStack(spacing: 6) {
                        Button(action: { model.togglePauseResume() }) {
                            Label("Resume", systemImage: "play.fill")
                                .font(.system(size: 11, weight: .bold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.green)

                        Button(action: { model.endTimer() }) {
                            Text("End")
                                .font(.system(size: 11, weight: .bold))
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                    }
                } else {
                    HStack {
                        Button(action: { activeWorkoutPage = 0 }) {
                            Label("Controls", systemImage: "chevron.left")
                                .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                                .foregroundColor(.secondary)
                        }
                        .buttonStyle(.plain)

                        Spacer()

                        Button(action: { activeWorkoutPage = 2 }) {
                            HStack(spacing: 2) {
                                Text("Zones")
                                Image(systemName: "chevron.right")
                            }
                            .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                            .foregroundColor(.secondary)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
        }
    }

    // Page 2 (Swipe Left): Apple Watch Heart Rate Zones & Rotation Queue
    private var workoutHeartRateZonesPage: some View {
        let zoneInfo = model.currentHeartRateZoneInfo
        return ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .lastTextBaseline, spacing: 5) {
                    Image(systemName: "heart.fill")
                        .font(.caption)
                        .foregroundColor(.red)
                    Text(model.currentHeartRateBpm > 0 ? "\(model.currentHeartRateBpm)" : "--")
                        .font(.system(size: 26, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(.white)
                    Text("BPM")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(.red)
                    Spacer()
                }

                // 5-Zone Visual Bar
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 3) {
                        ForEach(1...5, id: \.self) { z in
                            let isCurrent = model.currentHeartRateBpm > 0 && zoneInfo.zone == z
                            RoundedRectangle(cornerRadius: 4)
                                .fill(zoneColor(z).opacity(isCurrent ? 1.0 : 0.25))
                                .frame(height: isCurrent ? 14 : 8)
                                .overlay(
                                    Text("\(z)")
                                        .font(.system(size: 8.5, weight: .black, design: .rounded))
                                        .foregroundColor(isCurrent ? .black : zoneColor(z))
                                        .opacity(isCurrent ? 1 : 0.8)
                                )
                        }
                    }

                    Text(zoneInfo.label)
                        .font(.system(size: 10.5, weight: .bold, design: .rounded))
                        .foregroundColor(zoneColor(zoneInfo.zone))
                }

                // AVG / MAX / MIN Telemetry Cards
                HStack(spacing: 5) {
                    hrStatPill(label: "AVG", value: model.avgHeartRateBpm)
                    hrStatPill(label: "MAX", value: model.peakHeartRateBpm)
                    hrStatPill(label: "MIN", value: model.minHeartRateBpm)
                }

                // Up Next Drill in Rotation
                if let nextDrill = model.nextDrillItem {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("UP NEXT")
                            .font(.system(size: 9, weight: .heavy, design: .rounded))
                            .foregroundColor(.secondary)

                        Button(action: {
                            model.advanceToNextDrillInRotation()
                            activeWorkoutPage = 1
                        }) {
                            HStack(spacing: 6) {
                                DrillSymbol(name: workoutSymbolName(for: nextDrill), size: 11)
                                Text(nextDrill.title)
                                    .font(.system(size: 11, weight: .bold, design: .rounded))
                                    .lineLimit(1)
                                Spacer()
                                Image(systemName: "forward.fill")
                                    .font(.system(size: 10, weight: .bold))
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.blue)
                    }
                }

                HStack(spacing: 4) {
                    Circle()
                        .fill(model.isPhoneReachable ? Color.green : Color.cyan)
                        .frame(width: 5, height: 5)
                    Text(
                        model.isPhoneReachable
                            ? "Live Sync · \(model.heartRateSampleCount) readings"
                            : "Offline Safe · \(model.heartRateSampleCount) readings"
                    )
                    .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
                }
            }
            .padding(.horizontal, 6)
        }
    }

    private func hrStatPill(label: String, value: Int) -> some View {
        VStack(spacing: 1) {
            Text(label)
                .font(.system(size: 8.5, weight: .bold, design: .rounded))
                .foregroundColor(.secondary)
            Text(value > 0 ? "\(value)" : "--")
                .font(.system(size: 14, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .foregroundColor(.white)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 5)
        .background(
            RoundedRectangle(cornerRadius: 8)
                .fill(Color.white.opacity(0.08))
        )
    }

    // MARK: - 3. Post-Workout Summary Sheet (Apple Workout Style)

    private func workoutSummarySheet(_ summary: WatchSessionCompletionSummary) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    ZStack {
                        Circle()
                            .fill(voltGreen.opacity(0.24))
                            .frame(width: 30, height: 30)
                        DrillSymbol(name: symbolForDrill(title: summary.title, category: summary.subtitle), size: 14)
                            .foregroundColor(voltGreen)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Workout Complete")
                            .font(.system(size: 13, weight: .heavy, design: .rounded))
                            .foregroundColor(voltGreen)
                        Text(summary.title)
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                }

                VStack(spacing: 6) {
                    summaryMetricRow(
                        label: "Total Time",
                        value: formatClock(summary.elapsedSeconds),
                        color: .yellow
                    )
                    summaryMetricRow(
                        label: "Avg Heart Rate",
                        value: summary.avgBpm > 0 ? "\(summary.avgBpm) BPM" : "--",
                        color: .red
                    )
                    summaryMetricRow(
                        label: "Peak Heart Rate",
                        value: summary.peakBpm > 0 ? "\(summary.peakBpm) BPM" : "--",
                        color: .orange
                    )
                }

                HStack(spacing: 5) {
                    Image(systemName: summary.syncedImmediately ? "iphone.and.arrow.forward" : "tray.and.arrow.down.fill")
                        .font(.system(size: 10))
                        .foregroundColor(summary.syncedImmediately ? .green : .orange)
                    Text(
                        summary.syncedImmediately
                            ? "Synced to iPhone Session"
                            : "Saved on Watch · Syncs automatically later"
                    )
                    .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                    .foregroundColor(summary.syncedImmediately ? .green : .orange)
                }
                .padding(.vertical, 3)

                Button(action: {
                    model.dismissCompletionSummary()
                }) {
                    Text("Done")
                        .font(.system(size: 13, weight: .bold, design: .rounded))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
            }
            .padding(.horizontal, 6)
        }
    }

    private func summaryMetricRow(label: String, value: String, color: Color) -> some View {
        HStack {
            Text(label)
                .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                .foregroundColor(.secondary)
            Spacer()
            Text(value)
                .font(.system(size: 13, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .foregroundColor(color)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .background(
            RoundedRectangle(cornerRadius: 9)
                .fill(Color.white.opacity(0.08))
        )
    }

    // MARK: - 4. Home Workout Browser (Apple Workout Vertical Cards)

    private var selectorHomeView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                switch homeScreen {
                case .home:
                    homeDashboard
                case .runTimes:
                    homeBackButton("Run times")
                    RunTimesGridView { type in
                        runTimerType = type
                    }
                case .drills:
                    drillsScreen
                case .timer:
                    homeBackButton("Timer")
                    alertTimerModeSection
                }
            }
            .padding(.horizontal, 4)
        }
    }

    // MARK: Home dashboard: one big "Next up" card, then four big tiles

    @ViewBuilder
    private var homeDashboard: some View {
        homeStatusRow
        planCard
        HStack(spacing: 8) {
            homeTile(
                symbol: "bolt.fill",
                title: "Run times",
                subtitle: runTimes.records.isEmpty ? "Tap to time" : "\(runTimes.records.count) saved"
            ) {
                homeScreen = .runTimes
            }
            homeTile(
                symbol: "list.bullet",
                title: "Drills",
                subtitle: "\(model.rotationDrills.count) drills"
            ) {
                drillGroupFilter = nil
                homeScreen = .drills
            }
        }
        HStack(spacing: 8) {
            homeTile(symbol: "timer", title: "Timer", subtitle: "Alert timer") {
                homeScreen = .timer
            }
            homeTile(
                symbol: "arrow.triangle.2.circlepath",
                title: "Sync",
                subtitle: model.lastSyncedLabel.isEmpty ? "Tap to sync" : model.lastSyncedLabel
            ) {
                model.requestSyncFromPhone()
            }
        }
    }

    private var syncColor: Color {
        if model.pendingSyncCount > 0 { return .orange }
        return model.isPhoneReachable ? .green : .secondary
    }

    private var syncLabel: String {
        if model.pendingSyncCount > 0 { return "\(model.pendingSyncCount) to sync" }
        return model.isPhoneReachable ? "Synced" : "Offline"
    }

    private var homeStatusRow: some View {
        HStack {
            Text("Today")
                .font(.system(size: 13, weight: .bold, design: .rounded))
                .foregroundColor(.secondary)
            Spacer()
            HStack(spacing: 4) {
                Circle()
                    .fill(syncColor)
                    .frame(width: 7, height: 7)
                Text(syncLabel)
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundColor(syncColor)
                    .lineLimit(1)
            }
        }
    }

    private func plannedSeconds(_ drill: WatchDrillItem) -> Double {
        if drill.isIntervalDrill {
            return (drill.workSeconds + drill.recoverySeconds) * Double(max(1, drill.rounds))
        }
        return drill.durationSeconds
    }

    @ViewBuilder
    private var planCard: some View {
        let hasPlan = !model.connectedPlanId.isEmpty
        let selected = model.selectedRotationDrills
        let planDrills = selected.isEmpty ? model.rotationDrills : selected
        let totalSeconds = planDrills.reduce(0.0) { $0 + plannedSeconds($1) }
        let minutes = Int((totalSeconds / 60.0).rounded())

        if hasPlan && !planDrills.isEmpty {
            Button(action: {
                model.startSelectedRotation()
            }) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Next up")
                        .font(.system(size: 13, weight: .bold, design: .rounded))
                    Text(model.planName)
                        .font(.system(size: 21, weight: .heavy, design: .rounded))
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                    Text("\(planDrills.count) drill\(planDrills.count == 1 ? "" : "s") · \(minutes) min")
                        .font(.system(size: 14, weight: .bold, design: .rounded))
                    HStack(spacing: 6) {
                        Image(systemName: "play.fill")
                            .font(.system(size: 14, weight: .black))
                        Text("Start")
                            .font(.system(size: 16, weight: .heavy, design: .rounded))
                    }
                    .padding(.top, 4)
                }
                .foregroundColor(.black)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(
                    RoundedRectangle(cornerRadius: 24)
                        .fill(voltGreen)
                )
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            VStack(spacing: 4) {
                Text("No plan yet")
                    .font(.system(size: 18, weight: .heavy, design: .rounded))
                Text("Send one from the InterchangeIQ app on your iPhone.")
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .padding(12)
            .background(
                RoundedRectangle(cornerRadius: 20)
                    .fill(Color.white.opacity(0.08))
            )
        }
    }

    private func homeTile(symbol: String, title: String, subtitle: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 3) {
                Image(systemName: symbol)
                    .font(.system(size: 17, weight: .bold))
                    .foregroundColor(voltGreen)
                Text(title)
                    .font(.system(size: 14, weight: .heavy, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(subtitle)
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 74, alignment: .leading)
            .padding(.horizontal, 10)
            .background(
                RoundedRectangle(cornerRadius: 16)
                    .fill(Color.white.opacity(0.12))
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func homeBackButton(_ title: String, action: (() -> Void)? = nil) -> some View {
        Button(action: {
            if let action = action {
                action()
            } else {
                homeScreen = .home
            }
        }) {
            HStack(spacing: 4) {
                Image(systemName: "chevron.left")
                    .font(.system(size: 12, weight: .bold))
                Text(title)
                    .font(.system(size: 15, weight: .heavy, design: .rounded))
                Spacer()
            }
            .foregroundColor(voltGreen)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Back")
    }

    // MARK: Drills grouped by type (Speed, Kicking, Handball, Running, Timers)

    private let drillGroups = ["Speed", "Kicking", "Handball", "Running", "Timers"]

    private func drillGroup(for drill: WatchDrillItem) -> String {
        if drill.kind == "timer" { return "Timers" }
        switch drill.category.lowercased() {
        case "kicking": return "Kicking"
        case "handball": return "Handball"
        case "running": return "Running"
        default: return "Speed"
        }
    }

    private var visibleRotationDrills: [WatchDrillItem] {
        guard let group = drillGroupFilter, group != "All" else { return model.rotationDrills }
        return model.rotationDrills.filter { drillGroup(for: $0) == group }
    }

    @ViewBuilder
    private var drillsScreen: some View {
        if let group = drillGroupFilter {
            homeBackButton(group == "All" ? "All drills" : group) {
                drillGroupFilter = nil
            }
            rotationModeSection
        } else {
            homeBackButton("Drills")
            ForEach(drillGroups, id: \.self) { group in
                let count = model.rotationDrills.filter { drillGroup(for: $0) == group }.count
                if count > 0 {
                    drillGroupRow(title: group, count: count) {
                        drillGroupFilter = group
                    }
                }
            }
            drillGroupRow(title: "All drills", count: model.rotationDrills.count) {
                drillGroupFilter = "All"
            }
        }
    }

    private func drillGroupRow(title: String, count: Int, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Text(title)
                    .font(.system(size: 15, weight: .heavy, design: .rounded))
                    .lineLimit(1)
                Spacer()
                Text("\(count)")
                    .font(.system(size: 13, weight: .bold, design: .rounded))
                    .foregroundColor(.secondary)
                Image(systemName: "chevron.right")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity, minHeight: 40)
            .padding(.horizontal, 12)
            .background(
                RoundedRectangle(cornerRadius: 14)
                    .fill(Color.white.opacity(0.12))
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var rotationModeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            // Plan Name + Auto-Next Quick Bar
            HStack {
                Text(model.planName)
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
                Spacer()
                Button(action: { model.selectAllRotationDrills() }) {
                    Text("All")
                        .font(.system(size: 9.5, weight: .bold))
                }
                .buttonStyle(.bordered)
                Button(action: { model.clearRotationDrills() }) {
                    Text("None")
                        .font(.system(size: 9.5, weight: .bold))
                }
                .buttonStyle(.bordered)
            }

            // Hero Rotation Launch Card
            let selectedCount = model.selectedRotationDrills.count
            Button(action: {
                model.startSelectedRotation()
            }) {
                HStack(spacing: 8) {
                    ZStack {
                        Circle()
                            .fill(voltGreen)
                            .frame(width: 28, height: 28)
                        Image(systemName: "play.fill")
                            .font(.system(size: 12, weight: .black))
                            .foregroundColor(.black)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(selectedCount > 0 ? "Start Rotation (\(selectedCount))" : "Start All (\(model.rotationDrills.count))")
                            .font(.system(size: 12.5, weight: .heavy, design: .rounded))
                            .foregroundColor(.white)
                        Text(model.autoAdvanceRotation ? "Auto-advance ON" : "Manual advance")
                            .font(.system(size: 9.5, weight: .semibold, design: .rounded))
                            .foregroundColor(voltGreen)
                    }
                    Spacer()
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(
                    RoundedRectangle(cornerRadius: 14)
                        .fill(voltGreen.opacity(0.18))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14)
                                .stroke(voltGreen.opacity(0.45), lineWidth: 1)
                        )
                )
            }
            .buttonStyle(.plain)

            Toggle("Auto-Next Drill", isOn: $model.autoAdvanceRotation)
                .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                .tint(.green)

            // Apple Workout Style Cards with top-right "..." Customize Button
            VStack(spacing: 7) {
                ForEach(visibleRotationDrills) { drill in
                    let isSelected = model.selectedRotationIds.contains(drill.id)
                    let accent = drill.isIntervalDrill ? voltGreen : (drill.kind == "timer" ? .cyan : Color(red: 0.25, green: 0.75, blue: 1.0))

                    VStack(alignment: .leading, spacing: 6) {
                        HStack(alignment: .top) {
                            // Icon Badge + Tap to Start
                            Button(action: {
                                model.startSingleDrill(drill)
                            }) {
                                HStack {
                                    ZStack {
                                        Circle()
                                            .fill(accent.opacity(0.22))
                                            .frame(width: 28, height: 28)
                                        DrillSymbol(name: workoutSymbolName(for: drill), size: 13)
                                            .foregroundColor(accent)
                                    }
                                    Spacer()
                                }
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)

                            // Apple Watch Workout "..." More / Edit Goal Button
                            Button(action: {
                                editingDrillId = drill.id
                            }) {
                                Image(systemName: "ellipsis")
                                    .font(.system(size: 11, weight: .bold))
                                    .foregroundColor(model.hasCustomTimingOverride(for: drill.id) ? .cyan : .white)
                                    .frame(width: 26, height: 26)
                                    .background(
                                        Circle()
                                            .fill(Color.white.opacity(0.14))
                                    )
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Adjust \(drill.title) timer")
                        }

                        // Tappable Title + Color-Coded Counters -> Starts 3-2-1 Workout Countdown
                        Button(action: {
                            model.startSingleDrill(drill)
                        }) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(drill.title)
                                    .font(.system(size: 12.5, weight: .bold, design: .rounded))
                                    .foregroundColor(.white)
                                    .lineLimit(2)
                                    .frame(maxWidth: .infinity, alignment: .leading)

                                if drill.isIntervalDrill {
                                    HStack(spacing: 4) {
                                        Text("\(Int(drill.workSeconds))s Work")
                                            .foregroundColor(voltGreen)
                                        Text("·")
                                            .foregroundColor(.secondary)
                                        Text("\(Int(drill.recoverySeconds))s Rest")
                                            .foregroundColor(.orange)
                                        Text("· \(drill.rounds)x")
                                            .foregroundColor(.cyan)
                                    }
                                    .font(.system(size: 10, weight: .bold, design: .rounded))
                                    .monospacedDigit()
                                } else {
                                    HStack(spacing: 4) {
                                        Text(formatShortDuration(Int(drill.durationSeconds)))
                                            .foregroundColor(accent)
                                        Text("· \(drill.category)")
                                            .foregroundColor(.secondary)
                                            .lineLimit(1)
                                    }
                                    .font(.system(size: 10, weight: .bold, design: .rounded))
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        // Bottom Card Footer: Start Tap Hint + Queue Membership Pill
                        HStack {
                            Button(action: {
                                model.startSingleDrill(drill)
                            }) {
                                Text("Tap to start")
                                    .font(.system(size: 9, weight: .semibold, design: .rounded))
                                    .foregroundColor(.secondary)
                            }
                            .buttonStyle(.plain)

                            Spacer()

                            Button(action: {
                                model.toggleDrillInRotation(drill)
                            }) {
                                HStack(spacing: 3) {
                                    Image(systemName: isSelected ? "checkmark.circle.fill" : "plus.circle")
                                        .font(.system(size: 10, weight: .bold))
                                    Text(isSelected ? "In Rotation" : "Add")
                                        .font(.system(size: 9.5, weight: .bold, design: .rounded))
                                }
                                .foregroundColor(isSelected ? .black : .white)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 3)
                                .background(
                                    Capsule()
                                        .fill(isSelected ? voltGreen : Color.white.opacity(0.14))
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(10)
                    .background(
                        RoundedRectangle(cornerRadius: 15)
                            .fill(Color.white.opacity(0.10))
                            .overlay(
                                RoundedRectangle(cornerRadius: 15)
                                    .stroke(isSelected ? accent.opacity(0.40) : Color.white.opacity(0.08), lineWidth: 1)
                            )
                    )
                }
            }
        }
    }

    // MARK: - 5. Custom Workout Goal Sheet ("..." Button)

    private func drillTimerAdjustSheet(drillId: String) -> some View {
        let current = model.drill(for: drillId)
        return ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                if let drill = current {
                    Text(drill.title)
                        .font(.system(size: 13, weight: .heavy, design: .rounded))
                        .lineLimit(2)

                    // Work / Duration Control
                    VStack(alignment: .leading, spacing: 4) {
                        Text(drill.isIntervalDrill ? "WORK CAP" : "TIMER GOAL")
                            .font(.system(size: 9.5, weight: .heavy, design: .rounded))
                            .foregroundColor(voltGreen)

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
                            .font(.system(size: 20, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundColor(voltGreen)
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

                    // Rest Timer Control
                    VStack(alignment: .leading, spacing: 4) {
                        Text("RECOVERY CAP")
                            .font(.system(size: 9.5, weight: .heavy, design: .rounded))
                            .foregroundColor(.orange)

                        HStack {
                            Button("-5s") { model.adjustDrillRestSeconds(drillId: drillId, by: -5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                            Spacer()
                            Text(formatClock(Int(drill.recoverySeconds)))
                                .font(.system(size: 20, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .foregroundColor(.orange)
                            Spacer()
                            Button("+5s") { model.adjustDrillRestSeconds(drillId: drillId, by: 5) }
                                .font(.system(size: 10.5, weight: .bold))
                                .buttonStyle(.bordered)
                                .tint(.orange)
                        }
                    }

                    // Rounds Control
                    VStack(alignment: .leading, spacing: 4) {
                        Text("REPEATS")
                            .font(.system(size: 9.5, weight: .heavy, design: .rounded))
                            .foregroundColor(.cyan)

                        HStack {
                            Button("-1") { model.adjustDrillRounds(drillId: drillId, by: -1) }
                                .font(.system(size: 11, weight: .bold))
                                .buttonStyle(.bordered)
                            Spacer()
                            Text("\(drill.rounds)x")
                                .font(.system(size: 18, weight: .heavy, design: .rounded))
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
                            Text("Start Workout")
                        }
                        .font(.system(size: 12, weight: .bold, design: .rounded))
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

    // MARK: - 6. Alert Timer Drill Mode

    private var alertTimerModeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Quick Alert Timer")
                .font(.system(size: 11, weight: .bold, design: .rounded))
                .foregroundColor(.secondary)

            HStack {
                Button(action: { model.adjustAlertTimerSeconds(by: -30) }) {
                    Image(systemName: "minus")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)

                Spacer()

                Text(formatClock(Int(model.alertTimerSeconds)))
                    .font(.system(size: 26, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundColor(.cyan)

                Spacer()

                Button(action: { model.adjustAlertTimerSeconds(by: 30) }) {
                    Image(systemName: "plus")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)
            }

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
                .font(.system(size: 11, weight: .semibold, design: .rounded))
                .tint(.cyan)

            Button(action: {
                model.startAlertTimerDrill()
            }) {
                HStack {
                    Image(systemName: "bell.badge.fill")
                    Text("Start Alert Timer")
                }
                .font(.system(size: 12, weight: .bold, design: .rounded))
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)

            Button(action: {
                model.addAlertTimerToRotation()
                homeScreen = .home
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
