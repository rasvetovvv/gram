import AppKit
import Foundation

// Ignore the system status bar and home indicator. A fully black launch screen may still
// contain those, even though the first SwiftUI view hasn't drawn anything.
guard CommandLine.arguments.count == 2,
      let data = try? Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
      let bitmap = NSBitmapImageRep(data: data),
      bitmap.pixelsHigh > 600 && bitmap.pixelsWide > 300 else {
    exit(2)
}
var lit = 0
let crop = bitmap.pixelsHigh / 12
for y in stride(from: crop, to: bitmap.pixelsHigh - crop, by: 8) {
    for x in stride(from: 20, to: bitmap.pixelsWide - 20, by: 8) {
        if let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB),
           max(color.redComponent, color.greenComponent, color.blueComponent) > 0.35 {
            lit += 1
            if lit >= 45 { exit(0) }
        }
    }
}
exit(1)
