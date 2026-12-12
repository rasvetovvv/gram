import SwiftUI
import UIKit

/// The outer page handles horizontal swipes at 1x. UIKit handles pan and anchored pinch
/// inside the image once it is enlarged.
struct ZoomPhoto: UIViewRepresentable {
    let image: UIImage
    var active: Bool
    let tap: () -> Void
    let drag: (CGFloat) -> Void
    let release: (CGFloat, CGFloat) -> Void

    func makeUIView(context: Context) -> PhotoScroll {
        PhotoScroll()
    }

    func updateUIView(_ view: PhotoScroll, context: Context) {
        view.tap = tap
        view.drag = drag
        view.release = release
        view.display(image, active: active)
    }
}

final class PhotoScroll: UIScrollView, UIScrollViewDelegate {
    var tap: (() -> Void)?
    var drag: ((CGFloat) -> Void)?
    var release: ((CGFloat, CGFloat) -> Void)?
    private let picture = UIImageView()
    private var lastSize: CGSize = .zero
    private lazy var dismissPan = UIPanGestureRecognizer(target: self, action: #selector(slide(_:)))

    override init(frame: CGRect) {
        super.init(frame: frame)
        delegate = self
        minimumZoomScale = 1
        maximumZoomScale = 6
        bouncesZoom = true
        contentInsetAdjustmentBehavior = .never
        showsVerticalScrollIndicator = false
        showsHorizontalScrollIndicator = false
        backgroundColor = .clear
        picture.contentMode = .scaleAspectFit
        picture.accessibilityLabel = "Фотография"
        picture.accessibilityIdentifier = "viewer.image"
        picture.accessibilityValue = "100%"
        picture.isAccessibilityElement = true
        addSubview(picture)
        panGestureRecognizer.isEnabled = false
        let single = UITapGestureRecognizer(target: self, action: #selector(toggleControls))
        let double = UITapGestureRecognizer(target: self, action: #selector(zoomHere(_:)))
        double.numberOfTapsRequired = 2
        single.require(toFail: double)
        addGestureRecognizer(single)
        addGestureRecognizer(double)
        dismissPan.maximumNumberOfTouches = 1
        addGestureRecognizer(dismissPan)
    }

    required init?(coder: NSCoder) { nil }

    func display(_ photo: UIImage, active: Bool) {
        if picture.image !== photo {
            picture.image = photo
            lastSize = .zero
            setNeedsLayout()
        }
        if !active && zoomScale > 1 { setZoomScale(1, animated: false) }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.size != lastSize, bounds.width > 0, bounds.height > 0,
              let size = picture.image?.size, size.width > 0, size.height > 0 else { return }
        lastSize = bounds.size
        setZoomScale(1, animated: false)
        let fit = min(bounds.width / size.width, bounds.height / size.height)
        picture.frame = CGRect(origin: .zero, size: CGSize(width: size.width * fit, height: size.height * fit))
        contentSize = picture.frame.size
        centerImage()
    }

    private func centerImage() {
        let x = max(0, (bounds.width - picture.frame.width) / 2)
        let y = max(0, (bounds.height - picture.frame.height) / 2)
        contentInset = UIEdgeInsets(top: y, left: x, bottom: y, right: x)
        if zoomScale <= 1 && !isZooming { contentOffset = CGPoint(x: -x, y: -y) }
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }
    func scrollViewDidZoom(_ scrollView: UIScrollView) {
        centerImage()
        picture.accessibilityValue = "\(Int((zoomScale * 100).rounded()))%"
        let magnified = zoomScale > 1.001
        if panGestureRecognizer.isEnabled != magnified { panGestureRecognizer.isEnabled = magnified }
    }

    override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        if gestureRecognizer === dismissPan {
            let velocity = dismissPan.velocity(in: self)
            return zoomScale <= 1.001 && !isZooming && velocity.y > abs(velocity.x) * 1.3
        }
        return super.gestureRecognizerShouldBegin(gestureRecognizer)
    }

    @objc private func toggleControls() { tap?() }

    @objc private func zoomHere(_ gesture: UITapGestureRecognizer) {
        if zoomScale > 1.001 {
            setZoomScale(1, animated: !UIAccessibility.isReduceMotionEnabled)
        } else {
            let pt = gesture.location(in: picture)
            let size = CGSize(width: bounds.width / 3, height: bounds.height / 3)
            let x = min(picture.bounds.width, max(0, pt.x)) - size.width / 2
            let y = min(picture.bounds.height, max(0, pt.y)) - size.height / 2
            zoom(to: CGRect(origin: CGPoint(x: x, y: y), size: size), animated: !UIAccessibility.isReduceMotionEnabled)
        }
    }

    @objc private func slide(_ sender: UIPanGestureRecognizer) {
        let dy = max(0, sender.translation(in: window).y)
        switch sender.state {
        case .changed: drag?(dy)
        case .ended: release?(dy, sender.velocity(in: window).y)
        case .cancelled, .failed: release?(0, 0)
        default: break
        }
    }
}
