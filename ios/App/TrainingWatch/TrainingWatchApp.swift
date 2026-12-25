import SwiftUI

@main
struct TrainingWatchApp: App {
    @StateObject private var timerModel = WatchTimerModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(timerModel)
        }
    }
}
