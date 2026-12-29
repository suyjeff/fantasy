import XCTest

extension XCTestCase {
    /// Keeps a picture, which CI publishes under its name (.github/workflows/ios.yml).
    @MainActor
    func keep(_ screenshot: XCUIScreenshot, as name: String) {
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

extension CGImage {
    /// How far apart the lightest and the darkest point of a part of a screen are, from 0 to 255. The part is in points.
    func spread(in part: CGRect, of width: CGFloat) -> Int {
        let scale = CGFloat(self.width) / width
        guard let cut = cropping(to: part.applying(CGAffineTransform(scaleX: scale, y: scale)).integral) else { return 0 }
        var grays = [UInt8](repeating: 0, count: cut.width * cut.height)
        grays.withUnsafeMutableBytes { bytes in
            CGContext(
                data: bytes.baseAddress, width: cut.width, height: cut.height, bitsPerComponent: 8, bytesPerRow: cut.width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue)?.draw(cut, in: CGRect(x: 0, y: 0, width: cut.width, height: cut.height))
        }
        return Int(grays.max() ?? 0) - Int(grays.min() ?? 0)
    }
}
