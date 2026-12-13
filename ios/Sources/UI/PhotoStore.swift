import SwiftUI
import UIKit
import ImageIO

/// Decode previews off the main thread, applying EXIF rotation before measuring the aspect ratio.
actor PhotoStore {
    static let shared = PhotoStore()
    private let cache = NSCache<NSString, UIImage>()

    init() { cache.totalCostLimit = 56 * 1024 * 1024 }

    func image(_ url: URL, maxPixel: Int) async throws -> UIImage {
        guard url.host == API.origin.host, url.scheme == "https" else { throw URLError(.badURL) }
        let key = "\(maxPixel)|\(url.absoluteString)" as NSString
        if let cached = cache.object(forKey: key) { return cached }
        let data = try await original(url)
        return try decode(data, key: key, maxPixel: maxPixel)
    }

    func original(_ url: URL) async throws -> Data {
        guard url.host == API.origin.host, url.scheme == "https" else { throw URLError(.badURL) }
        let data: Data
        #if targetEnvironment(simulator)
        if Demo.enabled, url.path.hasPrefix("/demo/image-") {
            data = try await DemoPhoto.data(url.lastPathComponent)
        } else {
            data = try await download(url)
        }
        #else
        data = try await download(url)
        #endif
        return data
    }

    private func decode(_ data: Data, key: NSString, maxPixel: Int) throws -> UIImage {
        try Task.checkCancellation()
        let settings: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
            kCGImageSourceShouldCacheImmediately: true
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, settings as CFDictionary) else {
            throw URLError(.cannotDecodeContentData)
        }
        let picture = UIImage(cgImage: cg)
        cache.setObject(picture, forKey: key, cost: cg.bytesPerRow * cg.height)
        return picture
    }

    func clear() { cache.removeAllObjects() }

    private func download(_ url: URL) async throws -> Data {
        let (data, response) = try await URLSession.shared.data(from: url)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }
}

/// Only small square cells and quotation previews crop. The bubble and viewer always fit.
struct SharedPhotoTile: View {
    let path: String
    @State private var picture: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            Theme.tile
            if let picture {
                Image(uiImage: picture).resizable().scaledToFill()
            } else if failed {
                Image(systemName: "photo").foregroundStyle(Theme.muted)
            } else { ProgressView() }
        }
        .clipped()
        .task(id: path) {
            picture = nil
            failed = false
            guard let url = API.shared.media(path) else { failed = true; return }
            do {
                let image = try await PhotoStore.shared.image(url, maxPixel: 384)
                try Task.checkCancellation()
                picture = image
            } catch { if !Task.isCancelled { failed = true } }
        }
    }
}

private struct InlinePhotoLayout: Layout {
    let naturalSize: CGSize
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        PhotoSize.inline(naturalSize, available: proposal.width ?? PhotoSize.maxWidth)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
    }
}

/// Keep media, headers and caption under a single width proposal. A long
/// caption must wrap inside the picture, never widen the outgoing background.
struct ChatPhotoBubble<Content: View>: View {
    let url: URL
    let hasText: Bool
    @ViewBuilder let content: (ChatPhotoThumbnail) -> Content
    @State private var picture: UIImage?
    @State private var failed = false

    var body: some View {
        let width = picture.map { PhotoSize.bubbleWidth($0.size, hasText: hasText) } ?? 148
        content(ChatPhotoThumbnail(picture: picture, failed: failed))
            .frame(maxWidth: width)
            .task(id: url) {
                failed = false
                picture = nil
                do {
                    let decoded = try await PhotoStore.shared.image(url, maxPixel: 1080)
                    try Task.checkCancellation()
                    picture = decoded
                } catch { if !Task.isCancelled { failed = true } }
            }
    }
}

struct ChatPhotoThumbnail: View {
    let picture: UIImage?
    let failed: Bool

    var body: some View {
        Group {
            if let picture {
                InlinePhotoLayout(naturalSize: picture.size) {
                    Image(uiImage: picture).resizable().aspectRatio(contentMode: .fit)
                }
            } else {
                RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.1))
                    .frame(maxWidth: 148).frame(height: 125)
                    .overlay {
                        if failed { Label("Открыть", systemImage: "photo") }
                        else { ProgressView() }
                    }
            }
        }
        .accessibilityLabel("Открыть фотографию")
        .frame(maxWidth: .infinity)
        .background(Color.black.opacity(0.75))
    }
}

#if targetEnvironment(simulator)
/// A circle and an inset border make aspect distortion and cropping visible in simulator tests.
@MainActor private enum DemoPhoto {
    static func data(_ key: String) throws -> Data {
        let wide = key.contains("wide")
        let tall = key.contains("tall")
        let size = wide ? CGSize(width: 900, height: 450) : tall ? CGSize(width: 360, height: 720) : CGSize(width: 380, height: 380)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).pngData { renderer in
            let box = CGRect(origin: .zero, size: size)
            let c = renderer.cgContext
            let tone = wide ? UIColor.systemIndigo : tall ? UIColor.systemTeal : UIColor.systemPink
            c.setFillColor(tone.cgColor)
            c.fill(box)
            c.setStrokeColor(UIColor.white.withAlphaComponent(0.6).cgColor)
            c.setLineWidth(3)
            c.stroke(box.insetBy(dx: 14, dy: 14))
            let r = min(size.width, size.height) * 0.26
            c.setFillColor(UIColor.white.cgColor)
            c.fillEllipse(in: CGRect(x: box.midX - r, y: box.midY - r, width: r * 2, height: r * 2))
            let tag = (wide ? "2∶1" : tall ? "1∶2" : "1∶1") as NSString
            let style: [NSAttributedString.Key: Any] = [.foregroundColor: tone, .font: UIFont.boldSystemFont(ofSize: 48)]
            let textSize = tag.size(withAttributes: style)
            tag.draw(at: CGPoint(x: box.midX - textSize.width / 2, y: box.midY - textSize.height / 2), withAttributes: style)
        }
    }
}
#endif
