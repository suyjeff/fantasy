import Foundation
import Screens
@preconcurrency import UserNotifications

/// The phone's own notification for the week's Power Rank. It is set again whenever the league is read, since a game that is
/// moved moves the drop with it, and there is only ever the one.
@MainActor
final class Notices: NSObject, UNUserNotificationCenterDelegate {
    private static let id = "reveal"
    private let opened: @MainActor (URL) -> Void

    init(opened: @escaping @MainActor (URL) -> Void) {
        self.opened = opened
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    /// Asks once; after that iOS answers with what was said then.
    func allowed() async -> Bool { (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false }

    func set(_ notice: RevealNotice) {
        let content = UNMutableNotificationContent()
        (content.title, content.body, content.sound) = (notice.title, notice.body, .default)
        if let link = notice.link { content.userInfo = ["link": link.absoluteString] }
        let at = Calendar(identifier: .gregorian).dateComponents(in: .gmt, from: notice.at)
        let when = DateComponents(calendar: at.calendar, timeZone: .gmt, year: at.year, month: at.month, day: at.day, hour: at.hour, minute: at.minute)
        let request = UNNotificationRequest(identifier: Self.id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false))
        UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
    }
    func clear() { UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.id]) }

    // Said over the app too.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound])
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let link = (response.notification.request.content.userInfo["link"] as? String).flatMap { URL(string: $0) }
        Task { @MainActor in if let link { opened(link) } }
        done()
    }
}
