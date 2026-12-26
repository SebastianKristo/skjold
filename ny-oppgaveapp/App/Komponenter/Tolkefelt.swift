import SwiftUI
import UIKit

/// Tekstfeltet for en ny oppgave. Det appen har forstått, er markert, og et trykk på markeringen beholder ordene som tekst.
/// UITextView gir vanlig diktering, tastaturforslag, emoji og markør.
struct Tolkefelt: UIViewRepresentable {
    let tekst: String
    let spenn: [Tolket.Spenn]
    let endret: (String) -> Void
    let avvis: (Tolket.Spenn) -> Void
    let ferdig: () -> Void

    func makeCoordinator() -> Styrer { Styrer(self) }

    func makeUIView(context: Context) -> Felt {
        let v = Felt()
        v.delegate = context.coordinator
        let trykk = UITapGestureRecognizer(target: context.coordinator, action: #selector(Styrer.trykket))
        trykk.delegate = context.coordinator
        v.addGestureRecognizer(trykk)
        v.oppdater(tekst, spenn)
        return v
    }

    func updateUIView(_ v: Felt, context: Context) {
        context.coordinator.del = self
        v.oppdater(tekst, spenn)
        v.accessibilityCustomActions = spenn.compactMap { s in
            guard let ord = v.ord(s) else { return nil }
            return UIAccessibilityCustomAction(name: "Behold «\(ord)» som tekst") { [avvis] _ in avvis(s); return true }
        }
    }

    func sizeThatFits(_ forslag: ProposedViewSize, uiView v: Felt, context: Context) -> CGSize? {
        guard let b = forslag.width, b.isFinite, b > 0 else { return nil }
        return CGSize(width: b, height: max(44, v.sizeThatFits(CGSize(width: b, height: .greatestFiniteMagnitude)).height))
    }

    @MainActor
    final class Styrer: NSObject, UITextViewDelegate, UIGestureRecognizerDelegate {
        var del: Tolkefelt
        init(_ d: Tolkefelt) { del = d }

        func textViewDidChange(_ v: UITextView) {
            (v as? Felt)?.plassholder.isHidden = !v.text.isEmpty
            (v as? Felt)?.harSkrevet = true
            del.endret(v.text)
        }

        func textView(_ v: UITextView, shouldChangeTextIn omraade: NSRange, replacementText ny: String) -> Bool {
            guard ny.contains(where: \.isNewline) else { return true }
            // Linjeskift betyr ferdig. Limt tekst over flere linjer blir én linje.
            if ny.allSatisfy(\.isNewline) { del.ferdig(); return false }
            v.insertText(ny.split(whereSeparator: \.isNewline).joined(separator: " "))
            return false
        }

        @objc func trykket(_ g: UITapGestureRecognizer) {
            guard let v = g.view as? Felt, v.markedTextRange == nil else { return }
            let p = g.location(in: v)
            if let s = del.spenn.first(where: { v.rammer($0).contains { $0.insetBy(dx: -2, dy: -6).contains(p) } }) {
                Haptikk.spill(.valg)
                del.avvis(s)
            }
        }

        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith annen: UIGestureRecognizer) -> Bool { true }
    }

    @MainActor
    final class Felt: UITextView {
        let plassholder = UILabel()
        private var vist: [Tolket.Spenn] = []
        private var harFokusert = false
        /// Når brukeren har skrevet, er det teksten i feltet som gjelder.
        var harSkrevet = false

        private static let skrift: UIFont = {
            let f = UIFont(name: "HankenGrotesk-SemiBold", size: 22) ?? .systemFont(ofSize: 22, weight: .semibold)
            return UIFontMetrics(forTextStyle: .title3).scaledFont(for: f)
        }()

        private var grunnlag: [NSAttributedString.Key: Any] { [.font: Self.skrift, .foregroundColor: UIColor(Farge.tekst)] }

        init() {
            super.init(frame: .zero, textContainer: nil)
            backgroundColor = .clear
            isScrollEnabled = false
            textContainerInset = .init(top: 10, left: 0, bottom: 10, right: 0)
            textContainer.lineFragmentPadding = 2
            adjustsFontForContentSizeCategory = true
            typingAttributes = grunnlag
            tintColor = UIColor(Farge.tone)
            returnKeyType = .done
            autocapitalizationType = .sentences
            accessibilityLabel = "Hva skal du huske?"
            accessibilityIdentifier = "nytekst"
            setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            plassholder.text = "Hva skal du huske?"
            plassholder.font = Self.skrift
            plassholder.textColor = UIColor(Farge.dempet)
            plassholder.adjustsFontForContentSizeCategory = true
            plassholder.adjustsFontSizeToFitWidth = true
            plassholder.minimumScaleFactor = 0.6
            plassholder.isAccessibilityElement = false
            addSubview(plassholder)
        }

        @available(*, unavailable) required init?(coder: NSCoder) { nil }

        override func layoutSubviews() {
            super.layoutSubviews()
            plassholder.frame = CGRect(x: 2, y: 10, width: max(0, bounds.width - 4), height: plassholder.intrinsicContentSize.height)
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil, !harFokusert else { return }
            harFokusert = true
            Task { [weak self] in self?.becomeFirstResponder() }
        }

        func oppdater(_ ny: String, _ spenn: [Tolket.Spenn]) {
            // Halvferdige tegn fra tastaturet eller dikteringen skal være i fred.
            guard markedTextRange == nil else { return }
            var endret = spenn != vist
            if text != ny {
                // Brukeren rakk å skrive mer før denne oppdateringen kom. Den neste har hele teksten.
                if harSkrevet { return }
                text = ny
                typingAttributes = grunnlag
                endret = true
            }
            plassholder.isHidden = !text.isEmpty
            guard endret else { return }
            vist = spenn
            let hele = NSRange(location: 0, length: textStorage.length)
            textStorage.beginEditing()
            textStorage.setAttributes(grunnlag, range: hele)
            for s in spenn where s.til <= hele.length {
                textStorage.addAttribute(.backgroundColor, value: UIColor(Farge.merket), range: NSRange(location: s.fra, length: s.til - s.fra))
            }
            textStorage.endEditing()
            typingAttributes = grunnlag
        }

        private func omraade(_ s: Tolket.Spenn) -> UITextRange? {
            guard let a = position(from: beginningOfDocument, offset: s.fra), let b = position(from: beginningOfDocument, offset: s.til) else { return nil }
            return textRange(from: a, to: b)
        }

        func ord(_ s: Tolket.Spenn) -> String? { omraade(s).flatMap { text(in: $0) } }
        func rammer(_ s: Tolket.Spenn) -> [CGRect] { omraade(s).map { selectionRects(for: $0).map(\.rect) } ?? [] }
    }
}
