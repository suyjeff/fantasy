#if TEST_LEAGUES
import Design
import Screens
import SwiftUI
import TestLeagues

/// The speed test (plans/ios/PLAN.md, task 2.4): each job twenty times on this phone, against its budget, and a file to
/// share. `-timings` opens the app on it, and `-runs 1` runs each once.
struct TimingsScreen: View {
    var close: (@MainActor () -> Void)?
    #if DEBUG
    @State private var run = TimingRun(build: "Debug")
    #else
    @State private var run = TimingRun(build: "Timings")
    #endif

    @State private var running: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    #if DEBUG
                    Panel { Callout(.howTo, "A Debug build is slow. Run the Timings scheme for times that count.") }
                    #endif
                    Panel {
                        if let doing = run.doing {
                            HStack(spacing: 10) {
                                ProgressView()
                                Text(doing).detailed()
                            }
                            .frame(minHeight: 44)
                        } else {
                            Button("Run") { running = Task { await run.run(times: times) } }.contentAction().controlSize(.large)
                        }
                        if let trouble = run.trouble { Text(trouble).textRole(.rowDetail).toned(.neg) }
                    }
                    if !run.report.timings.isEmpty { results }
                }
            }
            .background(Color.page)
            .navigationTitle("Speed Test")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let close { ToolbarItem(placement: .topBarLeading) { Button("Close", systemImage: "xmark", action: close) } }
                if let file = run.file { ToolbarItem(placement: .topBarTrailing) { ShareLink(item: file) { Label("Share", systemImage: "square.and.arrow.up") } } }
            }
        }
        // A phone that locks stops the clock.
        .onChange(of: run.doing != nil) { _, running in UIApplication.shared.isIdleTimerDisabled = running }
        .onDisappear {
            running?.cancel()
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }

    private var times: Int {
        let runs = UserDefaults.standard.integer(forKey: "runs")
        return runs > 0 ? runs : 20
    }

    @ViewBuilder private var results: some View {
        ForEach(leagues, id: \.self) { league in
            Panel(league) {
                Lines(run.report.timings.filter { $0.league == league }) { timing in
                    result(timing.job, figure: "\(Timing.shown(timing.p95)) ms", detail: "Median \(Timing.shown(timing.median))", budget: timing.budget, passes: timing.passes)
                }
            }
        }
        Panel("Memory") {
            result(
                "Peak", figure: "\(Timing.shown(run.report.memory.peak)) MB", detail: "Before \(Timing.shown(run.report.memory.before))",
                budget: TimingReport.memoryBudget, passes: run.report.memoryPasses)
        }
    }

    private var leagues: [String] { run.report.timings.reduce(into: []) { if !$0.contains($1.league) { $0.append($1.league) } } }

    private func result(_ name: String, figure: String, detail: String, budget: Double?, passes: Bool?) -> some View {
        Beside {
            VStack(alignment: .leading, spacing: 2) {
                Text(name).textRole(.rowName)
                Text(detail).detailed()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 2) {
                Text(figure).textRole(.rowFigure).lineLimit(1)
                if let budget, let passes {
                    Text("\(passes ? "Under" : "Over") \(Timing.shown(budget))").textRole(.rowDetail).toned(passes ? .pos : .neg)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
#endif
