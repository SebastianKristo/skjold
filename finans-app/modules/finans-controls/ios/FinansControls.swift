import WidgetKit
import ExpoModulesCore
import UIKit
import UserNotifications
import PDFKit
import Vision
import VisionKit
import ImageIO

// Vision returns text boxes, often an entire column of names before the prices.
private func scanRows(_ uri: String) throws -> String {
  guard let url = URL(string:uri), url.isFileURL,
        url.resolvingSymlinksInPath().path.hasPrefix(URL(fileURLWithPath:NSHomeDirectory()).resolvingSymlinksInPath().path+"/"),
        let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { throw LabError.invalid }
  let metadata = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString:Any]
  let orientation = CGImagePropertyOrientation(rawValue: (metadata?[kCGImagePropertyOrientation] as? UInt32) ?? 1) ?? .up
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.minimumTextHeight = 0.003
  let supported = try request.supportedRecognitionLanguages()
  let languages = ["nb-NO", "nn-NO", "sv-SE", "en-US"].filter { supported.contains($0) }
  if !languages.isEmpty { request.recognitionLanguages = languages }
  try VNImageRequestHandler(url:url, orientation:orientation, options:[:]).perform([request])
  let boxes = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
  var rows: [[VNRecognizedTextObservation]] = []
  for box in boxes {
    if let anchor = rows.last?.first?.boundingBox,
       abs(anchor.midY - box.boundingBox.midY) < 0.55 * min(anchor.height, box.boundingBox.height) {
      rows[rows.count - 1].append(box)
    } else {
      rows.append([box])
    }
  }
  return rows.map { row in
    row.sorted { $0.boundingBox.minX < $1.boundingBox.minX }
      .compactMap { $0.topCandidates(1).first?.string }.joined(separator:" ")
  }.joined(separator:"\n")
}


private func receiptText(_ uri: String) throws -> String {
  guard let url = URL(string:uri), url.isFileURL,
        url.resolvingSymlinksInPath().path.hasPrefix(URL(fileURLWithPath:NSHomeDirectory()).resolvingSymlinksInPath().path+"/"),
        let pdf = PDFDocument(url:url), !pdf.isLocked else { throw LabError.invalid }
  var text = ""
  for index in 0..<min(5,pdf.pageCount) {
    guard let page = pdf.page(at:index) else { continue }
    var line = page.string ?? ""
    if line.trimmingCharacters(in:.whitespacesAndNewlines).count < 16,
       let image = page.thumbnail(of:CGSize(width:1400,height:1900),for:.mediaBox).cgImage {
      let read = VNRecognizeTextRequest()
      read.recognitionLevel = .accurate
      try VNImageRequestHandler(cgImage:image, options:[:]).perform([read])
      line = (read.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator:"\n")
    }
    text += "\n" + line.prefix(6000)
  }
  return text
}

private func trialReminder(_ id:String, _ date:String, _ days:Int) async throws -> String {
  let center = UNUserNotificationCenter.current()
  let key = "finans.trial." + id
  if days == 0 {
    center.removePendingNotificationRequests(withIdentifiers:[key])
    return "off"
  }
  let parts = date.split(separator:"-").compactMap { Int($0) }
  let calendar = Calendar(identifier:.gregorian)
  guard parts.count == 3, let end = calendar.date(from:DateComponents(year:parts[0],month:parts[1],day:parts[2],hour:9)),
        let fire = calendar.date(byAdding:.day,value:-days,to:end), fire > Date() else { return "late" }
  guard try await center.requestAuthorization(options:[.alert,.sound]) else { return "denied" }
  let content = UNMutableNotificationContent()
  content.title = "Prøveperioden utløper snart"
  content.body = days == 1 ? "Første trekk er i morgen. Sjekk avtalen i Finans." : "Det er \(days) dager til første trekk. Sjekk avtalen i Finans."
  content.sound = .default
  let trigger = UNCalendarNotificationTrigger(dateMatching:calendar.dateComponents([.year,.month,.day,.hour,.minute], from:fire),repeats:false)
  try await center.add(UNNotificationRequest(identifier:key,content:content,trigger:trigger))
  return "ok"
}


private final class ReceiptCamera: NSObject, VNDocumentCameraViewControllerDelegate {
  var completion: ((Result<[String], Error>) -> Void)?

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    finish(controller, .success([]))
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
    finish(controller, .failure(error))
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
    var pages: [URL] = []
    do {
      for index in 0..<scan.pageCount {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
        try autoreleasepool {
          guard let data = scan.imageOfPage(at: index).jpegData(compressionQuality: 0.95) else { throw LabError.invalid }
          try data.write(to: file, options: [.atomic, .completeFileProtection])
        }
        pages.append(file)
      }
      finish(controller, .success(pages.map { $0.absoluteString }))
    } catch {
      for file in pages { try? FileManager.default.removeItem(at: file) }
      finish(controller, .failure(error))
    }
  }

  private func finish(_ controller: UIViewController, _ result: Result<[String], Error>) {
    let callback = completion
    completion = nil
    controller.dismiss(animated: true) { callback?(result) }
  }
}

public class FinansControlsModule: Module {
  private var camera: ReceiptCamera?
  public func definition() -> ModuleDefinition {
    Name("FinansControls")
    Function("widgetSnapshot") { (text: String) in
      if WidgetCache.write(text) { WidgetCenter.shared.reloadAllTimelines() }
    }
    Events("labEvent")
    AsyncFunction("sharedDomain") { () throws -> String in try SharedDomain.read() }
    AsyncFunction("saveSharedDomain") { (domain: String) -> Bool in SharedDomain.save(domain) }
    AsyncFunction("scanDocuments") { (promise: Promise) in
      guard VNDocumentCameraViewController.isSupported else { promise.resolve(nil); return }
      guard self.camera == nil, let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("CAMERA_BUSY", "Kameraet er opptatt")
        return
      }
      let controller = VNDocumentCameraViewController()
      let delegate = ReceiptCamera()
      delegate.completion = { [weak self] result in
        self?.camera = nil
        switch result {
        case .success(let urls): promise.resolve(urls)
        case .failure(let error): promise.reject("CAMERA_FAILED", error.localizedDescription)
        }
      }
      self.camera = delegate
      controller.delegate = delegate
      presenter.present(controller, animated: true)
    }.runOnQueue(.main)
    AsyncFunction("scanRows") { (uri: String) async throws -> String in
      try await Task.detached(priority: .userInitiated) { try scanRows(uri) }.value
    }
    AsyncFunction("planPDF") { (uri:String) async throws -> String in
      try await Task.detached(priority:.userInitiated) { try receiptText(uri) }.value
    }
    AsyncFunction("trial") { (id:String,date:String,days:Int) async throws -> String in
      try await trialReminder(id,date,days)
    }
    AsyncFunction("finance") { [weak self] (action: String, fields: [String:String]) async throws -> String in
      do {
        return try await LabClient.shared.run(action, fields) { event, data in
          self?.sendEvent("labEvent", ["id":fields["id"] ?? "", "event":event, "data":data])
        }
      } catch let error as LabError { return error.rawValue }
      catch { return "offline" }
    }
    View(FinansPhotoEdge.self) {}
    View(FinansOriginal.self) {
      Prop("receiptId") { (view, id:String) in view.show(id) }
    }
    View(FinansTransaction.self) {
      Events("onOpen")
      Prop("details") { (view, value: [String:String]) in view.details = value }
    }
    View(FinansTabs.self) {
      Events("onPick")
      Prop("current") { (view, value: Int) in view.select(value) }
      Prop("dark") { (view, value: Bool) in view.overrideUserInterfaceStyle = value ? .dark : .light }
    }
    View(FinansButton.self) {
      Events("onAction", "onHold")
      Prop("options") { (view, value: [String:String]) in view.configure(value) }
    }
    View(FinansInterval.self) {
      Events("onPick")
      Prop("current") { (view, value: Int) in view.control.selectedSegmentIndex = value }
    }
  }
}

final class FinansTabs: ExpoView, UITabBarControllerDelegate {
  let onPick = EventDispatcher()
  private let tabs = UITabBarController()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let items = [("Oversikt","house"),("Poster","receipt"),("Søk","magnifyingglass"),("Avtaler","arrow.2.squarepath")]
    tabs.viewControllers = items.enumerated().map { index, pair in
      let page = UIViewController()
      page.view.backgroundColor = .clear
      page.tabBarItem = UITabBarItem(title: pair.0, image: UIImage(systemName: pair.1), tag: index)
      page.tabBarItem.accessibilityLabel = pair.0
      return page
    }
    tabs.delegate = self
    tabs.view.backgroundColor = .clear
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil else {
      if tabs.parent != nil {
        tabs.willMove(toParent: nil)
        tabs.view.removeFromSuperview()
        tabs.removeFromParent()
      }
      return
    }
    var owner: UIResponder? = next
    while let node = owner, !(node is UIViewController) { owner = node.next }
    guard let host = owner as? UIViewController, tabs.parent == nil else { return }
    host.addChild(tabs)
    tabs.view.frame = bounds
    tabs.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(tabs.view)
    tabs.didMove(toParent: host)
  }

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    let bar = tabs.tabBar
    return bar.point(inside: bar.convert(point, from: self), with: event)
  }

  func select(_ index: Int) {
    guard let pages = tabs.viewControllers, pages.indices.contains(index), tabs.selectedIndex != index else { return }
    tabs.selectedIndex = index
  }

  func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
    onPick(["index": tabBarController.selectedIndex])
  }
}

final class FinansInterval: ExpoView {
  let control = UISegmentedControl(items: ["Mnd.", "År"])
  let onPick = EventDispatcher()
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.overrideUserInterfaceStyle = .dark
    control.selectedSegmentIndex = 0
    control.selectedSegmentTintColor = UIColor(red:0.84, green:0.98, blue:0.5, alpha:1)
    control.setTitleTextAttributes([.foregroundColor: UIColor.black], for:.selected)
    control.addTarget(self, action:#selector(pick), for:.valueChanged)
    addSubview(control)
  }
  @objc private func pick() { onPick(["index":control.selectedSegmentIndex]) }
  override func layoutSubviews() {
    super.layoutSubviews()
    control.frame = bounds
  }
}

// Keep original files inside the authenticated native client. PDFView supports zoom and multiple pages.
final class FinansOriginal: ExpoView {
  private let viewer = PDFView()
  private let message = UILabel()
  private var task: Task<Void, Never>?
  private var current: String?
  required init(appContext: AppContext? = nil) {
    super.init(appContext:appContext)
    viewer.autoScales = true
    viewer.backgroundColor = .black
    viewer.displayMode = .singlePageContinuous
    message.textColor = .white
    message.textAlignment = .center
    message.numberOfLines = 0
    addSubview(viewer)
    addSubview(message)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    viewer.frame = bounds
    message.frame = bounds.insetBy(dx:20,dy:0)
  }
  deinit { task?.cancel() }
  func show(_ id:String) {
    guard current != id else { return }
    current = id
    viewer.document = nil
    message.text = "Henter originalkvittering …"
    task?.cancel()
    task = Task { @MainActor [weak self] in
      do {
        let raw = try await LabClient.shared.run("receiptFile", ["receiptId":id]) { _,_ in }
        guard !Task.isCancelled, let self, current == id else { return }
        guard let data = Data(base64Encoded:raw) else { throw LabError.invalid }
        let doc: PDFDocument
        if let image = UIImage(data:data), let page = PDFPage(image:image) {
          doc = PDFDocument()
          doc.insert(page,at:0)
        } else if let pdf = PDFDocument(data:data), !pdf.isLocked, pdf.pageCount > 0 {
          doc = pdf
        } else { throw LabError.invalid }
        viewer.document = doc
        viewer.autoScales = true
        message.text = nil
      } catch {
        if !Task.isCancelled { self?.message.text = "Kunne ikke åpne originalen. Lukk og prøv igjen." }
      }
    }
  }
}

final class FinansButton: ExpoView {
  let onAction = EventDispatcher()
  let onHold = EventDispatcher()
  private let button = UIButton(type: .system)
  private var propertySurface: UIVisualEffectView?
  private lazy var hold = UILongPressGestureRecognizer(target:self, action:#selector(held(_:)))
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.addTarget(self, action:#selector(pressed), for:.primaryActionTriggered)
    button.addGestureRecognizer(hold)
    addSubview(button)
  }
  @objc private func pressed() { onAction([:]) }
  @objc private func held(_ recognizer: UILongPressGestureRecognizer) {
    if recognizer.state == .began { onHold([:]) }
  }
  func configure(_ values: [String:String]) {
    guard #available(iOS 26.0, *) else { return }
    let tone = values["tone"] ?? ""
    var config: UIButton.Configuration = tone.isEmpty ? .glass() : .prominentGlass()
    if tone == "property" {
      config = .plain()
      if propertySurface == nil {
        let glass = UIGlassEffect(style: .regular)
        glass.isInteractive = true
        glass.tintColor = UIColor.label.withAlphaComponent(0.12)
        let surface = UIVisualEffectView(effect: glass)
        surface.frame = bounds
        surface.cornerConfiguration = .capsule()
        surface.clipsToBounds = true
        surface.contentView.backgroundColor = UIColor.white.withAlphaComponent(0.10)
        surface.layer.borderWidth = 0.8
        surface.layer.borderColor = UIColor.white.withAlphaComponent(0.36).cgColor
        surface.layer.cornerRadius = bounds.height / 2
        insertSubview(surface, at: 0)
        surface.contentView.addSubview(button)
        propertySurface = surface
      }
    } else if let surface = propertySurface {
      addSubview(button)
      surface.removeFromSuperview()
      propertySurface = nil
    }
    if tone == "clearSearch" { config = .plain() }
    overrideUserInterfaceStyle = values["dark"] == "yes" ? .dark : .light
    config.cornerStyle = .capsule
    config.title = values["title"]
    config.image = values["symbol"].flatMap { UIImage(systemName:$0) }
    config.imagePadding = config.title == nil ? 0 : 6
    config.contentInsets = .init(top:0,leading:4,bottom:0,trailing:4)
    config.preferredSymbolConfigurationForImage = .init(pointSize: values["large"] == "yes" ? 23 : 17, weight:.medium)
    config.baseForegroundColor = tone == "clearSearch" ? .secondaryLabel : .label
    if tone == "poster" {
      // Bruk samme kontrastpar for glassflaten og symbolet, også i mørk modus.
      let dark = values["dark"] == "yes"
      let glyph: UIColor = dark ? .black : .white
      config.baseBackgroundColor = dark ? .white : .black
      config.baseForegroundColor = glyph
      config.image = config.image?.withTintColor(glyph, renderingMode: .alwaysOriginal)
    }
    if tone == "red" { config.baseBackgroundColor = .systemRed; config.baseForegroundColor = .white }
    if tone == "lime" { config.baseBackgroundColor = UIColor(red:0.84,green:0.98,blue:0.5,alpha:1); config.baseForegroundColor = .black }
    if tone == "ink" { config.baseBackgroundColor = UIColor(red:0.06,green:0.16,blue:0.36,alpha:1); config.baseForegroundColor = .white }
    button.tintColor = config.baseBackgroundColor
    button.configuration = config
    button.accessibilityLabel = values["label"]
    hold.isEnabled = values["hold"] == "yes"
    setNeedsLayout()
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    propertySurface?.frame = bounds
    propertySurface?.layer.cornerRadius = bounds.height / 2
    button.frame = bounds
  }
}

final class FinansTransaction: ExpoView, UIContextMenuInteractionDelegate {
  let onOpen = EventDispatcher()
  var details: [String:String] = [:]

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addInteraction(UIContextMenuInteraction(delegate: self))
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(openRow)))
  }

  @objc private func openRow() { onOpen([:]) }
  override func accessibilityActivate() -> Bool { openRow(); return true }

  func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
      configurationForMenuAtLocation location: CGPoint) -> UIContextMenuConfiguration? {
    let merchant = details["merchant"] ?? ""
    let amount = details["amount"] ?? ""
    let date = details["date"] ?? ""
    return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
      let show = UIAction(title: "Vis detaljer", image: UIImage(systemName: "doc.text")) { [weak self] _ in self?.openRow() }
      let price = UIAction(title: "Kopier beløp", image: UIImage(systemName: "doc.on.doc")) { _ in
        UIPasteboard.general.string = amount
      }
      let name = UIAction(title: "Kopier navn", image: UIImage(systemName: "textformat")) { _ in
        UIPasteboard.general.string = merchant
      }
      return UIMenu(title: merchant + " · " + date, children: [show, price, name])
    }
  }

  func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
      previewForHighlightingMenuWithConfiguration configuration: UIContextMenuConfiguration) -> UITargetedPreview? {
    let params = UIPreviewParameters()
    params.backgroundColor = details["light"] == "yes" ? .white : .secondarySystemBackground.resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark))
    params.visiblePath = UIBezierPath(roundedRect: bounds.insetBy(dx: -6, dy: -3), cornerRadius: 18)
    return UITargetedPreview(view: self, parameters: params)
  }
}


// Keep the system scroll-edge tint off the full-bleed landscape only.
final class FinansPhotoEdge: ExpoView {
  private weak var owner: UIScrollView?
  private var wasHidden = false

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard #available(iOS 26.0, *) else { return }
    owner?.topEdgeEffect.isHidden = wasHidden
    owner = nil
    guard window != nil else { return }
    var parent = superview
    while let view = parent {
      if let scroll = view as? UIScrollView {
        wasHidden = scroll.topEdgeEffect.isHidden
        scroll.topEdgeEffect.isHidden = true
        owner = scroll
        break
      }
      parent = view.superview
    }
  }
}
