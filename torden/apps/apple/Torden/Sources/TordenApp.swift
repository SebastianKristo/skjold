import SwiftUI

/* ---------------- Skjold Torden for iPhone, iPad og Mac ---------------- */
// Været for stedene dine, fra din egen Torden-server. Data fra MET Norway (CC BY 4.0).
// Værsiden er den samme som i Skjoldlab-appen (Vaer/Lab). På Mac kjører appen som Mac Catalyst (samme kode som iPad).

@main
struct TordenApp: App {
    @State private var store: TordenStore
    /// Værsiden fra Skjoldlab leser og skriver `Store` (Vaer/Tilpasning/LabStore.swift).
    @State private var lab: Store
    #if os(iOS) && !targetEnvironment(macCatalyst)
    @Environment(\.scenePhase) private var appFase
    #endif

    init() {
        #if os(iOS) && !targetEnvironment(macCatalyst)
        // Velg Forhold før værkortene leser lagret modus ved oppstart.
        TVModus.nullstill()
        #endif
        let t = TordenStore()
        _store = State(initialValue: t)
        _lab = State(initialValue: Store(torden: t))
    }

    var body: some Scene {
        WindowGroup {
            RotView()
                .task { await store.start() }
                // Oppstarten fra Studio (Skjold-OS/Studio/Oppstart.html, appen Torden): 1350 ms, 180 ms med «Reduser bevegelse».
                // Sola (#ffb12e) kommer nedenfra fra 135 ms, skya (#c7e5ff) fra høyre fra 265 ms. Også på Mac.
                .modifier(SkjoldLaunch(name:"TORDEN",accent:Color(red:0.2,green:0.612,blue:1)){ f in
                    Canvas { c,size in
                        c.scaleBy(x:size.width/100,y:size.height/100)
                        let sun=CGRect(x:19,y:19+16.2*(1-f.spring(135,length:420)),width:32,height:32)
                        c.fill(Path(ellipseIn:sun),with:.color(Color(red:1,green:0.694,blue:0.18)))
                        c.translateBy(x:14.7*(1-f.spring(265)),y:0)
                        var cloud=Path(roundedRect:CGRect(x:22,y:56,width:58,height:20),cornerRadius:10)
                        for (x,y,r) in [(38,58,13),(55,51,17),(70,61,11)] {
                            cloud.addEllipse(in:CGRect(x:x-r,y:y-r,width:2*r,height:2*r))
                        }
                        c.fill(cloud,with:.color(Color(red:0.78,green:0.898,blue:1)))
                    }.frame(width:136,height:136)
                })
                .environment(store)
                .environment(lab)
        }
        #if os(iOS) && !targetEnvironment(macCatalyst)
        .onChange(of: appFase) { _, ny in
            // Appens samlede fase: ikke nullstill når bare ett iPad-vindu eller et systemark blir inaktivt.
            // Gjør Forhold klart før appen åpnes igjen fra bakgrunnen.
            if ny == .background { TVModus.nullstill() }
        }
        #endif
    }
}

struct RotView: View {
    @State private var studioDemo=false
    /// «Andre måter å komme i gang på»: serveradresse, passord, oppsett og Torden uten server (InnloggingView).
    /// Kjenner en Skjold-app på enheten domenet fra før, hopper appen over velkomsten med domenefeltet.
    @State private var andreValg = !SkjoldDeltDomene.les().isEmpty
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            switch store.tilstand {
            case .starter:
                // Samme himmel som værsiden (sist kjente vær, ellers delvis skyet etter klokka), så oppstarten går
                // rett over i værsiden uten et fargeskifte.
                ZStack {
                    TVHimmel(w: lab.weatherFull)
                    ProgressView().tint(.white)
                }
            case .server, .innlogging, .oppsett:
                // Velkomsten fra Studio først, på iPhone, iPad og Mac. De andre valgene ligger ett trykk unna.
                // En kjent server går rett til «Velkommen tilbake» eller «Opprett konto».
                if andreValg || store.tilstand != .server {
                    InnloggingView()
                        .safeAreaInset(edge: .bottom) {
                            if store.tilstand == .server {
                                Button("Tilbake til velkomsten") { andreValg=false }
                                    .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                                    .frame(minHeight: 44).padding(.bottom, 4)
                            }
                        }
                } else {
                    Color.clear.modifier(StudioIntro(enabled:true,adopt:{ url,token,_ in
                        Konto.adresse=url.absoluteString
                        Konto.okt=token
                        await store.start()
                        guard store.tilstand == .klar else { throw URLError(.badServerResponse) }
                    },demo:{ studioDemo=true },other:{ andreValg=true })).sheet(isPresented:$studioDemo) { EksempelVaer() }
                }
            case .klar:
                HovedView()
            }
        }
        .preferredColorScheme(.dark)
        // Ny bruker eller ny server: værsiden starter på nytt med stedene til den nye kontoen.
        .onChange(of: store.bruker?.id) { gammel, ny in
            if gammel != nil, gammel != ny { lab.nullstill() }
        }
        // Neste gang innloggingen trengs, starter den på velkomsten igjen.
        .onChange(of: store.tilstand) { _, ny in
            if ny == .klar { andreValg=false }
        }
        .onChange(of: fase) { _, ny in
            // Tilbake i appen etter en stund: hent været på nytt.
            if ny == .active, store.tilstand == .klar, let w = lab.weatherFull, Date().timeIntervalSince(w.loadedAt) > 15 * 60 {
                Task { await lab.loadWeatherFull(force: true) }
            }
        }
    }
}



// The root stays mounted while a single display-linked clock drives all layers.
@MainActor private var launchPlayed = false

struct SkjoldLaunch<Logo: View>: ViewModifier {
    let name: String
    let accent: Color
    @ViewBuilder let logo: (LaunchFrame) -> Logo
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorScheme) private var scheme
    @State private var visible = !launchPlayed
    @State private var start = Date()
    private static var duration: Double { 1.35 }

    func body(content: Content) -> some View {
        content.overlay {
            if visible {
                TimelineView(.animation) { context in
                    let f = LaunchFrame(ms: max(0, context.date.timeIntervalSince(start)*1000), reduced: reduced)
                    ZStack {
                        (scheme == .dark ? Color(red: 12/255, green: 12/255, blue: 14/255) : .white)
                        // Gløden er svakere i lys modus (0,12 mot 0,18 i fasiten).
                        Circle().fill(RadialGradient(colors: [accent.opacity(0.18), accent.opacity(0.12), accent.opacity(0.035), accent.opacity(0)], center: .center, startRadius: 0, endRadius: 190))
                            .frame(width: 380, height: 380).opacity(f.ease(0, 490) * (scheme == .dark ? 1 : 0.67))
                        logo(f).scaleEffect(f.scale)
                        let label = f.ease(459, 297)
                        HStack(spacing: 6) {
                            Text("SKJOLD").foregroundStyle(scheme == .dark ? Color.white : .black)
                            Text(name.uppercased()).foregroundStyle(accent)
                        }
                        .font(.system(size:16,weight:.bold)).tracking(3)
                        .offset(y: 90 + 9*(1-label)).opacity(label)
                    }.opacity(1-f.exit)
                }
                .ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
                .task {
                    launchPlayed = true
                    start = Date()
                    try? await Task.sleep(for: .seconds(reduced ? 0.18 : Self.duration))
                    visible = false
                }
            }
        }
    }
}

struct LaunchFrame {
    let ms: Double
    let reduced: Bool
    func ease(_ delay: Double, _ length: Double) -> Double {
        if reduced { return 1 }
        let t = min(1,max(0,(ms-delay)/length))
        return 1 - pow(1-t,3)
    }
    func spring(_ delay: Double, length: Double = 410) -> Double {
        let t = min(1,max(0,(ms-delay)/length)) - 1
        return reduced ? 1 : 1 + 2.2*t*t*t + 1.2*t*t
    }
    /// Myk inn og ut (smoothstep), som i fasiten.
    func smooth(_ delay: Double, _ length: Double) -> Double {
        let t = min(1,max(0,(ms-delay)/length))
        return t*t*(3-2*t)
    }
    var exit: Double {
        let t = min(1,max(0,reduced ? ms/180 : (ms-1053)/297))
        return t*t*(3-2*t)
    }
    var scale: Double {
        reduced ? 1 : 0.65 + 0.395*ease(0,310) - 0.045*smooth(310,176) + 0.08*exit
    }
}
